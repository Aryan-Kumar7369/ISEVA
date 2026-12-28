import { NextRequest, NextResponse } from "next/server";
import { buildScenarioGeneratorPrompt } from "@/lib/incidents";
import {
  formatSarvamError,
  getSarvamClient,
  getSarvamModels,
} from "@/lib/sarvam";
import type {
  IncidentClue,
  IncidentClueSource,
  IncidentDifficulty,
  IncidentScenario,
} from "@/types/iseva";

const ALLOWED_SOURCES = new Set<IncidentClueSource>([
  "Logs",
  "Metrics",
  "Deploy",
  "Database",
  "Infra",
  "Config",
]);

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

function normalizeSource(value: unknown, idx: number): IncidentClueSource {
  const defaults: IncidentClueSource[] = ["Deploy", "Metrics", "Logs", "Database"];
  if (typeof value === "string") {
    const trimmed = value.trim();
    for (const allowed of ALLOWED_SOURCES) {
      if (allowed.toLowerCase() === trimmed.toLowerCase()) return allowed;
    }
  }
  return defaults[idx % defaults.length];
}

export async function POST(request: NextRequest) {
  let topic = "";
  let difficulty: IncidentDifficulty = "Senior";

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
      { error: "Describe a system or failure mode (at least 3 characters)." },
      { status: 400 }
    );
  }

  const client = getSarvamClient();
  if (!client) {
    return NextResponse.json(
      {
        error:
          "Custom scenario generation is unavailable right now. Pick one of the built-in incidents instead.",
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
          content: buildScenarioGeneratorPrompt(topic.slice(0, 140), difficulty),
        },
        {
          role: "user",
          content: `Generate a realistic ${difficulty} incident scenario about: ${topic.slice(0, 140)}`,
        },
      ],
      temperature: 0.45,
      max_tokens: 950,
    });

    const rawText = response.choices?.[0]?.message?.content?.trim() ?? "";
    if (!rawText) throw new Error("Empty model output.");

    const data = extractJsonObject(rawText) as Record<string, unknown>;
    const title = typeof data.title === "string" ? data.title.trim() : "";
    const summary = typeof data.summary === "string" ? data.summary.trim() : "";
    const openingLine =
      typeof data.openingLine === "string" ? data.openingLine.trim() : "";
    const rootCause =
      typeof data.rootCause === "string" ? data.rootCause.trim() : "";
    const resolutionSummary =
      typeof data.resolutionSummary === "string"
        ? data.resolutionSummary.trim()
        : "";

    const rawClues = Array.isArray(data.clues) ? data.clues : [];
    const clues: IncidentClue[] = rawClues
      .slice(0, 5)
      .map((item, idx): IncidentClue | null => {
        if (!item || typeof item !== "object") return null;
        const c = item as Record<string, unknown>;
        const label = typeof c.label === "string" ? c.label.trim() : "";
        const detail = typeof c.detail === "string" ? c.detail.trim() : "";
        if (!label || !detail) return null;
        return {
          id:
            typeof c.id === "string" && c.id.trim()
              ? c.id.trim().replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 32)
              : `clue-${idx + 1}`,
          source: normalizeSource(c.source, idx),
          label: label.slice(0, 60),
          detail: detail.slice(0, 280),
          isRootCause: Boolean(c.isRootCause),
        };
      })
      .filter((c): c is IncidentClue => c !== null);

    if (!title || !summary || !openingLine || !rootCause || clues.length < 3) {
      throw new Error("Generated scenario was incomplete.");
    }

    const scenario: IncidentScenario = {
      id: `custom-${crypto.randomUUID()}`,
      title: title.slice(0, 72),
      role:
        typeof data.role === "string" && data.role.trim()
          ? data.role.trim().slice(0, 40)
          : "On-Call Engineer",
      severity: data.severity === "SEV-2" ? "SEV-2" : "SEV-1",
      difficulty,
      durationMinutes: 5,
      alertTime:
        typeof data.alertTime === "string" && data.alertTime.trim()
          ? data.alertTime.trim().slice(0, 12)
          : "02:37 AM",
      summary: summary.slice(0, 240),
      openingLine: openingLine.slice(0, 260),
      initialSymptoms: Array.isArray(data.initialSymptoms)
        ? data.initialSymptoms
            .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 48))
            .slice(0, 4)
        : ["Latency spike detected", "Investigating telemetry"],
      clues,
      rootCause: rootCause.slice(0, 280),
      expectedChecks: Array.isArray(data.expectedChecks)
        ? data.expectedChecks
            .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 140))
            .slice(0, 5)
        : ["Check recent changes", "Inspect logs and metrics", "Verify recovery"],
      resolutionSummary:
        resolutionSummary.slice(0, 300) ||
        "Mitigate the trigger first, verify recovery on key metrics, then implement the permanent fix.",
      isCustom: true,
    };

    return NextResponse.json({ scenario });
  } catch (err) {
    const mapped = formatSarvamError(err, "Custom scenario generator");
    console.error("[Incident generate error]", mapped.status, mapped.message, err);
    return NextResponse.json(
      {
        error:
          "Couldn't generate that scenario right now. Try again or pick one of the built-in incidents.",
      },
      { status: 500 }
    );
  }
}