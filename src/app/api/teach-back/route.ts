import { NextRequest, NextResponse } from "next/server";
import { buildTeachBackFeedbackPrompt } from "@/lib/prompts";
import {
  fetchWithTimeout,
  formatSarvamError,
  getSarvamClient,
  getSarvamModels,
} from "@/lib/sarvam";
import type {
  TeachBackApiResponse,
  TeachBackRubricScore,
  TeachBackStatus,
} from "@/types/iseva";

const PRISM_ENDPOINT = "https://api.sarvam.ai/v2/systemone";
const UNCERTAINTY_THRESHOLD = 0.65;
const MAX_EXPLANATION_CHARS = 3500;

const CLARITY_LEVELS = [
  "Unclear, jumbled, or off-topic",
  "Surface-level buzzwords without clear logic",
  "Mostly clear with minor hand-waving",
  "Crystal clear and easy for a junior engineer to follow",
];

const ACCURACY_LEVELS = [
  "Factually wrong or major misconception",
  "Mixed accuracy with noticeable errors",
  "Mostly accurate with small gaps",
  "Technically accurate throughout",
];

const COMPLETENESS_LEVELS = [
  "Missing core concepts",
  "Covers only the basic definition",
  "Covers the core flow and at least one trade-off",
  "Complete coverage including trade-offs and edge cases",
];

interface PrismChoiceAnswer {
  type: "choice";
  choice: string;
  confidence?: number;
  probabilities: Record<string, number>;
}

interface PrismNoulAnswer {
  type: "noul";
  noul: number;
}

interface PrismScoreAnswer {
  type: "score";
  score: number;
  confidence?: number;
  legend?: Record<string, string>;
  probabilities?: Record<string, number>;
}

interface PrismResponseBody {
  model?: string;
  answers?: {
    verdict?: PrismChoiceAnswer;
    mastery_pass?: PrismNoulAnswer;
    clarity?: PrismScoreAnswer;
    accuracy?: PrismScoreAnswer;
    completeness?: PrismScoreAnswer;
  };
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

function clampProb(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function parseRubricScore(
  answer: PrismScoreAnswer | undefined,
  levels: string[]
): TeachBackRubricScore {
  const maxScore = levels.length - 1;
  const rawScore = Number(answer?.score);
  const score = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(maxScore, rawScore))
    : 0;
  const roundedIdx = Math.max(0, Math.min(maxScore, Math.round(score)));
  const label =
    answer?.legend?.[String(roundedIdx)] ?? levels[roundedIdx] ?? levels[0];

  return {
    score: Number(score.toFixed(2)),
    maxScore,
    label,
    confidence: clampProb(answer?.confidence, 0),
    probabilities: answer?.probabilities ?? {},
  };
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("No JSON object found in reviewer feedback.");
  }
}

function buildRubricFallbackFeedback(
  topic: string,
  verdict: TeachBackStatus,
  rubric: TeachBackApiResponse["rubric"]
): { feedbackBullets: string[]; followUpQuestion: string } {
  const dims = [
    { name: "Clarity", data: rubric.clarity },
    { name: "Accuracy", data: rubric.accuracy },
    { name: "Completeness", data: rubric.completeness },
  ].sort((a, b) => a.data.score - b.data.score);

  const weakest = dims[0];
  const strongest = dims[2];

  if (verdict === "pass") {
    return {
      feedbackBullets: [
        `Strongest signal: ${strongest.name} scored ${strongest.data.score.toFixed(1)}/3 — ${strongest.data.label.toLowerCase()}.`,
        `To push even further on ${topic}, tighten ${weakest.name.toLowerCase()} (${weakest.data.score.toFixed(1)}/3) by naming one failure mode or edge case.`,
      ],
      followUpQuestion: `Under heavy production load, what breaks first in your ${topic} explanation?`,
    };
  }

  if (verdict === "hint") {
    return {
      feedbackBullets: [
        `Right now ${weakest.name.toLowerCase()} is too thin (${weakest.data.score.toFixed(1)}/3) to verify real understanding of ${topic}.`,
        `Start with one plain-English sentence: what problem does ${topic} solve before anything breaks?`,
      ],
      followUpQuestion: `If you had to explain ${topic} to a new intern without jargon, what single problem would you start with?`,
    };
  }

  return {
    feedbackBullets: [
      `Your ${strongest.name.toLowerCase()} is coming through (${strongest.data.score.toFixed(1)}/3 — ${strongest.data.label.toLowerCase()}).`,
      `Tighten ${weakest.name.toLowerCase()} (${weakest.data.score.toFixed(1)}/3): ${weakest.data.label.toLowerCase()}.`,
    ],
    followUpQuestion: `Can you walk step-by-step through how ${topic} works and name one trade-off it forces you to accept?`,
  };
}

function buildLocalFallback(
  topic: string,
  explanation: string,
  languageCode: string | null,
  warning: string
): TeachBackApiResponse {
  const words = explanation.trim().split(/\s+/).filter(Boolean).length;
  const verdict: TeachBackStatus =
    words >= 35 ? "retry" : "hint";
  const clarityVal = words >= 35 ? 1.5 : 0.7;
  const accuracyVal = words >= 35 ? 1.4 : 0.6;
  const completenessVal = words >= 35 ? 1.2 : 0.5;

  const rubric = {
    clarity: {
      score: clarityVal,
      maxScore: 3,
      label: CLARITY_LEVELS[Math.round(clarityVal)],
      confidence: 0,
      probabilities: {},
    },
    accuracy: {
      score: accuracyVal,
      maxScore: 3,
      label: ACCURACY_LEVELS[Math.round(accuracyVal)],
      confidence: 0,
      probabilities: {},
    },
    completeness: {
      score: completenessVal,
      maxScore: 3,
      label: COMPLETENESS_LEVELS[Math.round(completenessVal)],
      confidence: 0,
      probabilities: {},
    },
  };

  const fallback = buildRubricFallbackFeedback(topic, verdict, rubric);
  return {
    verdict,
    probabilities:
      verdict === "hint"
        ? { pass: 0.05, retry: 0.25, hint: 0.7 }
        : { pass: 0.2, retry: 0.6, hint: 0.2 },
    topProbability: verdict === "hint" ? 0.7 : 0.6,
    passProbability: verdict === "hint" ? 0.05 : 0.2,
    isUncertain: true,
    rubric,
    feedbackBullets: fallback.feedbackBullets,
    followUpQuestion: fallback.followUpQuestion,
    scorerProvider: "local-fallback",
    feedbackProvider: "local-fallback",
    languageCode,
    warning,
  };
}

export async function POST(request: NextRequest) {
  let topic = "";
  let explanation = "";
  let expectedSteps: string[] = [];
  let languageCode: string | null = null;

  try {
    const body = (await request.json()) as {
      topic?: unknown;
      explanation?: unknown;
      expectedSteps?: unknown;
      languageCode?: unknown;
    };
    topic = typeof body.topic === "string" ? body.topic.trim() : "";
    explanation =
      typeof body.explanation === "string" ? body.explanation.trim() : "";
    if (Array.isArray(body.expectedSteps)) {
      expectedSteps = body.expectedSteps
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 180))
        .slice(0, 6);
    }
    if (typeof body.languageCode === "string" && body.languageCode.trim()) {
      languageCode = body.languageCode.trim();
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (topic.length < 2) {
    return NextResponse.json(
      { error: "Provide a topic to evaluate." },
      { status: 400 }
    );
  }

  if (explanation.length < 8) {
    return NextResponse.json(
      {
        error:
          "Your explanation is too short to grade. Speak or write at least a full sentence.",
      },
      { status: 400 }
    );
  }

  const clippedTopic = topic.slice(0, 120);
  const clippedExplanation = explanation.slice(0, MAX_EXPLANATION_CHARS);
  const apiKey = process.env.SARVAM_API_KEY?.trim() || "";
  const warnings: string[] = [];

  if (!apiKey) {
    return NextResponse.json<TeachBackApiResponse>(
      buildLocalFallback(
        clippedTopic,
        clippedExplanation,
        languageCode,
        "SARVAM_API_KEY is not configured yet — showing local fallback feedback."
      )
    );
  }

  // 1. Primary calibrated verdict via Sarvam Prism (POST /v2/systemone)
  let prismResult: {
    verdict: TeachBackStatus;
    probabilities: Record<TeachBackStatus, number>;
    topProbability: number;
    passProbability: number;
    isUncertain: boolean;
    rubric: TeachBackApiResponse["rubric"];
    inputTokens?: number;
  } | null = null;

  try {
    const prismPayload = {
      model: "sarvam-prism",
      state: {
        topic: clippedTopic,
        expected_steps: expectedSteps,
        learner_explanation: clippedExplanation,
        language_code: languageCode ?? "auto-detect",
      },
      questions: {
        verdict: {
          type: "choice",
          instructions:
            "As a skeptical Staff Engineer evaluating a Feynman Teach-Back explanation, choose the calibrated mastery verdict.",
          criteria: {
            pass: "Explains the core mechanism accurately in their own words with clear cause-and-effect and no major misconceptions.",
            retry:
              "Partially right, vague, or missing an important mechanism or trade-off, or contains a misconception—needs another attempt.",
            hint: "Very confused, off-topic, too thin to evaluate, or stuck—needs a targeted guiding hint before trying again.",
          },
        },
        mastery_pass: {
          type: "noul",
          instructions:
            "Would a skeptical Staff Engineer sign off that this explanation demonstrates genuine understanding rather than vague buzzwords?",
          criteria: {
            true: "Genuine, accurate explanation in the learner's own words.",
            false: "Incomplete, inaccurate, buzzword-heavy, or too vague.",
          },
        },
        clarity: {
          type: "score",
          instructions:
            "Rate how clearly the learner explained the concept in plain language.",
          criteria: CLARITY_LEVELS,
        },
        accuracy: {
          type: "score",
          instructions:
            "Rate the technical accuracy of the learner's explanation.",
          criteria: ACCURACY_LEVELS,
        },
        completeness: {
          type: "score",
          instructions:
            "Rate how completely the explanation covers the core concept and at least one trade-off or failure mode.",
          criteria: COMPLETENESS_LEVELS,
        },
      },
    };

    const res = await fetchWithTimeout(PRISM_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify(prismPayload),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Prism HTTP ${res.status}: ${errText.slice(0, 220)}`);
    }

    const body = (await res.json()) as PrismResponseBody;
    const answers = body.answers;
    if (!answers?.verdict?.probabilities) {
      throw new Error("Prism returned an unexpected response shape.");
    }

    const passP = clampProb(answers.verdict.probabilities.pass, 0);
    const retryP = clampProb(answers.verdict.probabilities.retry, 0);
    const hintP = clampProb(answers.verdict.probabilities.hint, 0);
    const probabilities: Record<TeachBackStatus, number> = {
      pass: Number(passP.toFixed(4)),
      retry: Number(retryP.toFixed(4)),
      hint: Number(hintP.toFixed(4)),
    };

    const rawChoice = answers.verdict.choice;
    let verdict: TeachBackStatus =
      rawChoice === "pass" || rawChoice === "retry" || rawChoice === "hint"
        ? rawChoice
        : passP >= retryP && passP >= hintP
        ? "pass"
        : retryP >= hintP
        ? "retry"
        : "hint";

    const passProbability = Number(
      clampProb(answers.mastery_pass?.noul, passP).toFixed(4)
    );

    // Prevent false passes when binary noul contradicts a borderline choice
    if (verdict === "pass" && passProbability < 0.5) {
      verdict = "retry";
    }

    const topProbability = probabilities[verdict];
    const isUncertain = topProbability < UNCERTAINTY_THRESHOLD;

    prismResult = {
      verdict,
      probabilities,
      topProbability,
      passProbability,
      isUncertain,
      rubric: {
        clarity: parseRubricScore(answers.clarity, CLARITY_LEVELS),
        accuracy: parseRubricScore(answers.accuracy, ACCURACY_LEVELS),
        completeness: parseRubricScore(
          answers.completeness,
          COMPLETENESS_LEVELS
        ),
      },
      inputTokens:
        typeof body.usage?.input_tokens === "number"
          ? body.usage.input_tokens
          : undefined,
    };
  } catch (err) {
    const mapped = formatSarvamError(err, "Sarvam Prism");
    console.error("[Teach-Back Prism error]", mapped.status, mapped.message, err);
    warnings.push(mapped.message);
  }

  // If Prism failed, return an honest non-passing fallback (never fake a pass)
  if (!prismResult) {
    return NextResponse.json<TeachBackApiResponse>(
      buildLocalFallback(
        clippedTopic,
        clippedExplanation,
        languageCode,
        warnings.join(" ") || "Sarvam Prism was unavailable."
      )
    );
  }

  // 2. Qualitative feedback (2 specific bullets + 1 follow-up) via Sarvam 105B
  let feedbackBullets: string[] | null = null;
  let followUpQuestion: string | null = null;
  let feedbackProvider: TeachBackApiResponse["feedbackProvider"] =
    "prism-rubric-fallback";

  const client = getSarvamClient();
  const { chatModel } = getSarvamModels();

  if (client) {
    try {
      const systemPrompt = buildTeachBackFeedbackPrompt({
        topic: clippedTopic,
        verdict: prismResult.verdict,
        clarityScore: prismResult.rubric.clarity.score,
        accuracyScore: prismResult.rubric.accuracy.score,
        completenessScore: prismResult.rubric.completeness.score,
        clarityLabel: prismResult.rubric.clarity.label,
        accuracyLabel: prismResult.rubric.accuracy.label,
        completenessLabel: prismResult.rubric.completeness.label,
        expectedSteps,
      });

      const response = await client.chat.completions({
        model: chatModel as "sarvam-105b-conversations",
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: `Here is my explanation of ${clippedTopic}:\n${clippedExplanation}`,
          },
        ],
        temperature: 0.3,
        max_tokens: 420,
      });

      const rawText = response.choices?.[0]?.message?.content?.trim() ?? "";
      if (!rawText) throw new Error("Empty feedback response.");

      const parsed = extractJsonObject(rawText) as {
        feedbackBullets?: unknown;
        followUpQuestion?: unknown;
      };

      const bullets = Array.isArray(parsed.feedbackBullets)
        ? parsed.feedbackBullets
            .filter(
              (b): b is string => typeof b === "string" && b.trim().length > 0
            )
            .map((b) => b.trim().slice(0, 220))
            .slice(0, 2)
        : [];

      const followUp =
        typeof parsed.followUpQuestion === "string" &&
        parsed.followUpQuestion.trim().length > 0
          ? parsed.followUpQuestion.trim().slice(0, 220)
          : "";

      if (bullets.length === 2 && followUp) {
        feedbackBullets = bullets;
        followUpQuestion = followUp;
        feedbackProvider = "sarvam";
      } else {
        warnings.push("Reviewer feedback fell back to Prism rubric summary.");
      }
    } catch (err) {
      const mapped = formatSarvamError(err, "Sarvam Reviewer Feedback");
      console.error("[Teach-Back feedback error]", mapped.message, err);
      warnings.push("Qualitative feedback temporarily used rubric summary.");
    }
  }

  if (!feedbackBullets || !followUpQuestion) {
    const rubricFallback = buildRubricFallbackFeedback(
      clippedTopic,
      prismResult.verdict,
      prismResult.rubric
    );
    feedbackBullets = rubricFallback.feedbackBullets;
    followUpQuestion = rubricFallback.followUpQuestion;
  }

  return NextResponse.json<TeachBackApiResponse>({
    verdict: prismResult.verdict,
    probabilities: prismResult.probabilities,
    topProbability: prismResult.topProbability,
    passProbability: prismResult.passProbability,
    isUncertain: prismResult.isUncertain,
    rubric: prismResult.rubric,
    feedbackBullets,
    followUpQuestion,
    scorerProvider: "sarvam-prism",
    feedbackProvider,
    inputTokens: prismResult.inputTokens,
    languageCode,
    warning: warnings.length > 0 ? warnings.join(" ") : undefined,
  });
}