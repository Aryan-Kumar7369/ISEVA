import { NextRequest, NextResponse } from "next/server";
import { buildPredictDeckPrompt } from "@/lib/predictDecks";
import {
  formatSarvamError,
  getSarvamClient,
  getSarvamModels,
} from "@/lib/sarvam";
import type {
  PredictDeck,
  PredictDifficulty,
  PredictStep,
} from "@/types/iseva";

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
    throw new Error("No JSON object found.");
  }
}

export async function POST(request: NextRequest) {
  let topic = "";
  let difficulty: PredictDifficulty = "Core";

  try {
    const body = (await request.json()) as {
      topic?: unknown;
      difficulty?: unknown;
    };
    topic = typeof body.topic === "string" ? body.topic.trim() : "";
    if (
      body.difficulty === "Core" ||
      body.difficulty === "Senior" ||
      body.difficulty === "Staff"
    ) {
      difficulty = body.difficulty;
    }
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (topic.length < 3) {
    return NextResponse.json(
      { error: "Enter a concept or pattern (at least 3 characters)." },
      { status: 400 }
    );
  }

  const client = getSarvamClient();
  if (!client) {
    return NextResponse.json(
      {
        error:
          "Custom walkthrough generation is unavailable right now. Pick one of the built-in walkthroughs instead.",
      },
      { status: 503 }
    );
  }

  const { chatModel } = getSarvamModels();

  try {
    const response = await client.chat.completions({
      model: chatModel as "sarvam-105b-conversations",
      messages: [
        {
          role: "system",
          content: buildPredictDeckPrompt(topic.slice(0, 120), difficulty),
        },
        {
          role: "user",
          content: `Create a 4-step ${difficulty} Predict-Before-Reveal walkthrough for: ${topic.slice(0, 120)}`,
        },
      ],
      temperature: 0.35,
      max_tokens: 1100,
    });

    const rawText = response.choices?.[0]?.message?.content?.trim() ?? "";
    if (!rawText) throw new Error("Empty model output.");

    const data = extractJsonObject(rawText) as Record<string, unknown>;
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const summary = typeof data.summary === "string" ? data.summary.trim() : "";
    const category =
      typeof data.category === "string" && data.category.trim()
        ? data.category.trim().slice(0, 32)
        : "Engineering";

    const rawSteps = Array.isArray(data.steps) ? data.steps : [];
    const steps: PredictStep[] = rawSteps
      .slice(0, 5)
      .map((item, idx): PredictStep | null => {
        if (!item || typeof item !== "object") return null;
        const s = item as Record<string, unknown>;
        const stepTitle = typeof s.title === "string" ? s.title.trim() : "";
        const prompt = typeof s.prompt === "string" ? s.prompt.trim() : "";
        const revealAnswer =
          typeof s.revealAnswer === "string" ? s.revealAnswer.trim() : "";
        const revealDetail =
          typeof s.revealDetail === "string" ? s.revealDetail.trim() : "";
        const keyTakeaway =
          typeof s.keyTakeaway === "string" ? s.keyTakeaway.trim() : "";

        if (!stepTitle || !prompt || !revealAnswer) return null;

        const codeSnippet =
          typeof s.codeSnippet === "string" && s.codeSnippet.trim()
            ? s.codeSnippet.trim().slice(0, 900)
            : undefined;
        const codeHighlightLines = Array.isArray(s.codeHighlightLines)
          ? s.codeHighlightLines
              .filter(
                (n): n is number =>
                  typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 30
              )
              .slice(0, 6)
          : undefined;

        return {
          id: `custom-step-${idx + 1}`,
          title: stepTitle.slice(0, 64),
          prompt: prompt.slice(0, 260),
          hint:
            typeof s.hint === "string" && s.hint.trim()
              ? s.hint.trim().slice(0, 180)
              : undefined,
          revealAnswer: revealAnswer.slice(0, 240),
          revealDetail: (revealDetail || revealAnswer).slice(0, 320),
          keyTakeaway: (keyTakeaway || revealAnswer).slice(0, 180),
          codeSnippet,
          codeLanguage:
            typeof s.codeLanguage === "string" && s.codeLanguage.trim()
              ? s.codeLanguage.trim().slice(0, 16)
              : "txt",
          codeHighlightLines,
        };
      })
      .filter((s): s is PredictStep => s !== null);

    if (!title || !summary || steps.length < 2) {
      throw new Error("Generated walkthrough was incomplete.");
    }

    const deck: PredictDeck = {
      id: `custom-${crypto.randomUUID()}`,
      title: title.slice(0, 72),
      category,
      difficulty,
      summary: summary.slice(0, 220),
      visualMode: "code",
      steps,
      isCustom: true,
    };

    return NextResponse.json({ deck });
  } catch (err) {
    const mapped = formatSarvamError(err, "Walkthrough generator");
    console.error("[Predict generate error]", mapped.status, mapped.message, err);
    return NextResponse.json(
      {
        error:
          "Couldn't generate that walkthrough right now. Try again or pick one of the built-in decks.",
      },
      { status: 500 }
    );
  }
}