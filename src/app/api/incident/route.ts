import { NextRequest, NextResponse } from "next/server";
import {
  buildIncidentReviewPrompt,
  buildIncidentTurnPrompt,
  matchCluesByKeywords,
} from "@/lib/incidents";
import {
  fetchWithTimeout,
  formatSarvamError,
  getSarvamClient,
  getSarvamModels,
} from "@/lib/sarvam";
import type {
  IncidentReview,
  IncidentScenario,
  IncidentTurnResponse,
} from "@/types/iseva";

const PRISM_ENDPOINT = "https://api.sarvam.ai/v2/systemone";

const RUBRIC_LEVELS = [
  "Not demonstrated",
  "Superficial or late",
  "Solid with minor gaps",
  "Sharp, senior-level execution",
];

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface PrismAnswerChoice {
  type: "choice";
  choice: string;
  probabilities?: Record<string, number>;
}

interface PrismAnswerScore {
  type: "score";
  score: number;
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
    throw new Error("No JSON object found in model output.");
  }
}

function sanitizeMessages(raw: unknown): IncomingMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (m): m is { role: unknown; content: unknown } =>
        Boolean(m && typeof m === "object")
    )
    .map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: typeof m.content === "string" ? m.content.trim().slice(0, 1200) : "",
    }))
    .filter((m) => m.content.length > 0)
    .slice(-18);
}

function sanitizeScenario(raw: unknown): IncidentScenario | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  if (typeof s.title !== "string" || !Array.isArray(s.clues) || s.clues.length === 0) {
    return null;
  }
  return s as unknown as IncidentScenario;
}

function clampScore3(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.max(0, Math.min(3, n)).toFixed(1));
}

function buildFallbackReview(
  scenario: IncidentScenario,
  messages: IncomingMessage[],
  revealedClueIds: string[]
): IncidentReview {
  const userTurns = messages.filter((m) => m.role === "user");
  const ratio =
    scenario.clues.length > 0
      ? revealedClueIds.length / scenario.clues.length
      : 0;
  const outcome: IncidentReview["outcome"] =
    ratio >= 0.75 && userTurns.length >= 2
      ? "resolved"
      : ratio >= 0.4
      ? "partial"
      : "incomplete";

  const triage = clampScore3(Math.min(3, userTurns.length >= 1 ? ratio * 3 : 0));
  const hypothesis = clampScore3(ratio * 2.6);
  const mitigation = clampScore3(
    userTurns.some((m) =>
      /rollback|revert|flag|cache|jitter|queue|constraint|timeout|mitigat|fix/i.test(
        m.content
      )
    )
      ? 2.2
      : 0.8
  );
  const verification = clampScore3(
    userTurns.some((m) =>
      /verify|confirm|monitor|watch|drop|metric|latency|rate|alert|recover/i.test(
        m.content
      )
    )
      ? 2.0
      : 0.6
  );

  const score = Math.round(((triage + hypothesis + mitigation + verification) / 12) * 100);
  const missed = scenario.clues
    .filter((c) => !revealedClueIds.includes(c.id))
    .slice(0, 2)
    .map((c) => `Inspect ${c.source}: ${c.label}.`);

  return {
    outcome,
    score,
    summary:
      outcome === "resolved"
        ? "Strong triage path—you uncovered the core signals before jumping to fixes."
        : outcome === "partial"
        ? "Good instincts on initial checks, though a couple of key signals were left unchecked."
        : "Try narrowing symptoms with concrete logs and metrics before proposing a fix.",
    strengths: [
      revealedClueIds.length > 0
        ? `Uncovered ${revealedClueIds.length} of ${scenario.clues.length} key evidence signals during triage.`
        : "Started walking through the outage symptoms methodically.",
    ],
    missedChecks:
      missed.length > 0
        ? missed
        : ["State explicitly how you would verify recovery after mitigation."],
    rootCauseNote: scenario.rootCause,
    processBreakdown: { triage, hypothesis, mitigation, verification },
  };
}

export async function POST(request: NextRequest) {
  let body: {
    action?: unknown;
    scenario?: unknown;
    messages?: unknown;
    revealedClueIds?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const scenario = sanitizeScenario(body.scenario);
  if (!scenario) {
    return NextResponse.json(
      { error: "Missing incident scenario data." },
      { status: 400 }
    );
  }

  const messages = sanitizeMessages(body.messages);
  const validClueIds = new Set(scenario.clues.map((c) => c.id));
  const revealedClueIds = Array.isArray(body.revealedClueIds)
    ? Array.from(
        new Set(
          body.revealedClueIds.filter(
            (id): id is string => typeof id === "string" && validClueIds.has(id)
          )
        )
      )
    : [];

  const action = body.action === "review" ? "review" : "turn";
  const client = getSarvamClient();
  const { chatModel } = getSarvamModels();

  // ---- MODE 1: Live investigation turn ----
  if (action === "turn") {
    const latestUser = [...messages].reverse().find((m) => m.role === "user");
    if (!latestUser) {
      return NextResponse.json(
        { error: "Send a question or check to begin the investigation." },
        { status: 400 }
      );
    }

    if (client) {
      try {
        const systemPrompt = buildIncidentTurnPrompt(scenario, revealedClueIds);
        const chatMessages: {
          role: "system" | "user" | "assistant";
          content: string;
        }[] = [
          { role: "system", content: systemPrompt },
          ...messages,
        ];

        const response = await client.chat.completions({
          model: chatModel as "sarvam-105b-conversations",
          messages: chatMessages,
          temperature: 0.35,
          max_tokens: 420,
        });

        const rawText = response.choices?.[0]?.message?.content?.trim() ?? "";
        if (!rawText) throw new Error("Empty simulator reply.");

        const parsed = extractJsonObject(rawText) as {
          reply?: unknown;
          revealClueIds?: unknown;
          rootCauseIdentified?: unknown;
        };

        const reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
        if (!reply) throw new Error("Missing reply field.");

        const lockedIds = new Set(
          scenario.clues
            .filter((c) => !revealedClueIds.includes(c.id))
            .map((c) => c.id)
        );

        const newlyRevealed = Array.isArray(parsed.revealClueIds)
          ? Array.from(
              new Set(
                parsed.revealClueIds.filter(
                  (id): id is string =>
                    typeof id === "string" && lockedIds.has(id)
                )
              )
            ).slice(0, 2)
          : [];

        return NextResponse.json<IncidentTurnResponse>({
          reply,
          revealedClueIds: newlyRevealed,
          rootCauseIdentified: Boolean(parsed.rootCauseIdentified),
        });
      } catch (err) {
        const mapped = formatSarvamError(err, "Incident simulator");
        console.error("[Incident turn error]", mapped.status, mapped.message, err);
      }
    }

    // Graceful deterministic clue reveal if the live model is unavailable
    const matched = matchCluesByKeywords(
      latestUser.content,
      scenario.clues,
      revealedClueIds
    );
    if (matched.length > 0) {
      const clue = matched[0];
      return NextResponse.json<IncidentTurnResponse>({
        reply: `Good check. Pulling ${clue.source.toLowerCase()} for ${clue.label}: ${clue.detail} What do you want to inspect or do next?`,
        revealedClueIds: [clue.id],
        rootCauseIdentified: false,
      });
    }

    const remainingSources = Array.from(
      new Set(
        scenario.clues
          .filter((c) => !revealedClueIds.includes(c.id))
          .map((c) => c.source)
      )
    );

    return NextResponse.json<IncidentTurnResponse>({
      reply:
        remainingSources.length > 0
          ? `That didn't surface a new anomaly yet. Try inspecting ${remainingSources.slice(0, 2).join(" or ")} to narrow down what changed.`
          : "You've uncovered all the key signals. Explain the root cause and how you would mitigate and verify recovery.",
      revealedClueIds: [],
      rootCauseIdentified: false,
    });
  }

  // ---- MODE 2: End-of-incident debugging review ----
  const userTranscript = messages
    .filter((m) => m.role === "user")
    .map((m, i) => `Engineer turn ${i + 1}: ${m.content}`)
    .join("\n");

  if (!userTranscript) {
    return NextResponse.json<IncidentReview>({
      outcome: "incomplete",
      score: 0,
      summary: "Ask at least one investigation question before ending for review.",
      strengths: [],
      missedChecks: scenario.expectedChecks.slice(0, 2),
      rootCauseNote: scenario.rootCause,
      processBreakdown: {
        triage: 0,
        hypothesis: 0,
        mitigation: 0,
        verification: 0,
      },
    });
  }

  const fallback = buildFallbackReview(scenario, messages, revealedClueIds);
  const apiKey = process.env.SARVAM_API_KEY?.trim() || "";

  let outcome = fallback.outcome;
  let processBreakdown = fallback.processBreakdown;

  // Calibrated process grading via Sarvam Prism (POST /v2/systemone)
  if (apiKey) {
    try {
      const prismRes = await fetchWithTimeout(PRISM_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          model: "sarvam-prism",
          state: {
            incident: scenario.title,
            root_cause: scenario.rootCause,
            expected_checks: scenario.expectedChecks,
            clues_uncovered: `${revealedClueIds.length}/${scenario.clues.length}`,
            engineer_transcript: messages
              .map((m) => `${m.role === "user" ? "Engineer" : "Sim"}: ${m.content}`)
              .join("\n"),
          },
          questions: {
            outcome: {
              type: "choice",
              instructions:
                "How thoroughly did the engineer diagnose and mitigate this production incident?",
              criteria: {
                resolved:
                  "Identified the real root cause based on evidence and proposed a sound mitigation.",
                partial:
                  "Found useful signals or proposed partial mitigation but missed the full root cause or key checks.",
                incomplete:
                  "Stayed superficial, guessed blindly, or stopped before narrowing down the cause.",
              },
            },
            triage: {
              type: "score",
              instructions: "Rate how systematically the engineer checked initial signals.",
              criteria: RUBRIC_LEVELS,
            },
            hypothesis: {
              type: "score",
              instructions: "Rate the quality of root-cause reasoning based on evidence.",
              criteria: RUBRIC_LEVELS,
            },
            mitigation: {
              type: "score",
              instructions: "Rate how well the engineer planned immediate containment and permanent fix.",
              criteria: RUBRIC_LEVELS,
            },
            verification: {
              type: "score",
              instructions: "Rate whether the engineer defined how to verify recovery.",
              criteria: RUBRIC_LEVELS,
            },
          },
        }),
      });

      if (prismRes.ok) {
        const body = (await prismRes.json()) as {
          answers?: {
            outcome?: PrismAnswerChoice;
            triage?: PrismAnswerScore;
            hypothesis?: PrismAnswerScore;
            mitigation?: PrismAnswerScore;
            verification?: PrismAnswerScore;
          };
        };
        const a = body.answers;
        if (
          a?.outcome?.choice === "resolved" ||
          a?.outcome?.choice === "partial" ||
          a?.outcome?.choice === "incomplete"
        ) {
          outcome = a.outcome.choice;
        }
        processBreakdown = {
          triage: clampScore3(a?.triage?.score, fallback.processBreakdown.triage),
          hypothesis: clampScore3(
            a?.hypothesis?.score,
            fallback.processBreakdown.hypothesis
          ),
          mitigation: clampScore3(
            a?.mitigation?.score,
            fallback.processBreakdown.mitigation
          ),
          verification: clampScore3(
            a?.verification?.score,
            fallback.processBreakdown.verification
          ),
        };
      }
    } catch (err) {
      console.error("[Incident review scoring error]", err);
    }
  }

  const score = Math.round(
    ((processBreakdown.triage +
      processBreakdown.hypothesis +
      processBreakdown.mitigation +
      processBreakdown.verification) /
      12) *
      100
  );

  let summary = fallback.summary;
  let strengths = fallback.strengths;
  let missedChecks = fallback.missedChecks;

  if (client) {
    try {
      const reviewPrompt = buildIncidentReviewPrompt({
        scenario,
        outcome,
        revealedCount: revealedClueIds.length,
        totalClues: scenario.clues.length,
      });

      const response = await client.chat.completions({
        model: chatModel as "sarvam-105b-conversations",
        messages: [
          { role: "system", content: reviewPrompt },
          {
            role: "user",
            content: messages
              .map((m) => `${m.role === "user" ? "Engineer" : "Sim"}: ${m.content}`)
              .join("\n"),
          },
        ],
        temperature: 0.3,
        max_tokens: 420,
      });

      const rawText = response.choices?.[0]?.message?.content?.trim() ?? "";
      if (rawText) {
        const parsed = extractJsonObject(rawText) as {
          summary?: unknown;
          strengths?: unknown;
          missedChecks?: unknown;
        };
        if (typeof parsed.summary === "string" && parsed.summary.trim()) {
          summary = parsed.summary.trim();
        }
        if (Array.isArray(parsed.strengths)) {
          const valid = parsed.strengths
            .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
            .slice(0, 3);
          if (valid.length > 0) strengths = valid;
        }
        if (Array.isArray(parsed.missedChecks)) {
          const valid = parsed.missedChecks
            .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
            .slice(0, 3);
          if (valid.length > 0) missedChecks = valid;
        }
      }
    } catch (err) {
      console.error("[Incident review feedback error]", err);
    }
  }

  return NextResponse.json<IncidentReview>({
    outcome,
    score,
    summary,
    strengths,
    missedChecks,
    rootCauseNote: scenario.rootCause,
    processBreakdown,
  });
}