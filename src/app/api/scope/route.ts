import { NextRequest, NextResponse } from "next/server";
import { pickFallbackPreset } from "@/lib/presets";
import { buildTopicScoperSystemPrompt } from "@/lib/prompts";
import {
  fetchWithTimeout,
  formatSarvamError,
  getSarvamClient,
  getSarvamModels,
} from "@/lib/sarvam";
import type {
  ContractStep,
  MicroContract,
  ScopeApiResponse,
  SkillLevel,
} from "@/types/iseva";

const LEVEL_ORDER: SkillLevel[] = [
  "basics",
  "core",
  "intermediate",
  "advanced",
];

function parseSkillLevel(value: unknown, fallback: SkillLevel): SkillLevel {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "basics" ||
    normalized === "core" ||
    normalized === "intermediate" ||
    normalized === "advanced"
  ) {
    return normalized;
  }
  return fallback;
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
    throw new Error("No JSON object found in model response.");
  }
}

function inferDefaultLevel(idx: number, total: number, start: SkillLevel): SkillLevel {
  const startIdx = Math.max(0, LEVEL_ORDER.indexOf(start));
  const available = LEVEL_ORDER.slice(startIdx);
  if (available.length === 1) return available[0];
  const mapped = Math.min(
    available.length - 1,
    Math.floor((idx / Math.max(1, total - 1)) * (available.length - 1))
  );
  return available[mapped];
}

function validateContract(
  parsed: unknown,
  requestedTopic: string,
  startingLevel: SkillLevel,
  source: "sarvam" 
): MicroContract | null {
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Record<string, unknown>;

  const skillTitle =
    typeof record.skillTitle === "string" ? record.skillTitle.trim() : "";
  const summary =
    typeof record.summary === "string" ? record.summary.trim() : "";
  const narrowingNote =
    typeof record.narrowingNote === "string"
      ? record.narrowingNote.trim()
      : "";

  let stepDetails: ContractStep[] = [];

  if (Array.isArray(record.stepDetails) && record.stepDetails.length > 0) {
    const rawItems = record.stepDetails.slice(0, 5);
    stepDetails = rawItems
      .map((item, idx): ContractStep | null => {
        if (!item || typeof item !== "object") return null;
        const obj = item as Record<string, unknown>;
        const title =
          typeof obj.title === "string" ? obj.title.trim().slice(0, 180) : "";
        if (!title) return null;
        const defaultLevel = inferDefaultLevel(idx, rawItems.length, startingLevel);
        const level = parseSkillLevel(obj.level, defaultLevel);
        const focus =
          typeof obj.focus === "string" ? obj.focus.trim().slice(0, 220) : "";
        return { level, title, focus };
      })
      .filter((s): s is ContractStep => s !== null);
  } else if (Array.isArray(record.steps) && record.steps.length > 0) {
    const rawItems = record.steps
      .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      .slice(0, 5);
    stepDetails = rawItems.map((title, idx) => ({
      level: inferDefaultLevel(idx, rawItems.length, startingLevel),
      title: title.trim().slice(0, 180),
      focus: "",
    }));
  }

  if (!skillTitle || !summary || stepDetails.length < 3) {
    return null;
  }

  // Keep progression strictly non-decreasing (basics -> core -> intermediate -> advanced)
  stepDetails.sort(
    (a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)
  );

  const rawSessions = Number(record.estimatedSessions);
  const estimatedSessions = Number.isFinite(rawSessions)
    ? Math.max(2, Math.min(6, Math.round(rawSessions)))
    : stepDetails.length;

  return {
    id: crypto.randomUUID(),
    requestedTopic,
    skillTitle: skillTitle.slice(0, 80),
    summary: summary.slice(0, 260),
    narrowingNote: narrowingNote
      ? narrowingNote.slice(0, 220)
      : `Structured progression starting from ${startingLevel} up to advanced.`,
    startingLevel,
    steps: stepDetails.map((s) => s.title),
    stepDetails,
    completedSteps: [],
    estimatedSessions,
    locked: true,
    masteryStatus: "active",
    source,
    createdAt: new Date().toISOString(),
  };
}

function extractChatText(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const record = data as Record<string, unknown>;
  if (Array.isArray(record.choices) && record.choices.length > 0) {
    const first = record.choices[0] as Record<string, unknown>;
    const msg = first.message as Record<string, unknown> | undefined;
    if (typeof msg?.content === "string") return msg.content.trim();
  }
  return "";
}

async function callFallbackOpenAiCompat(
  url: string,
  apiKey: string,
  model: string,
  messages: { role: "system" | "user"; content: string }[]
): Promise<string> {
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      max_tokens: 750,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const reply = extractChatText(await res.json());
  if (!reply) throw new Error("Empty fallback response.");
  return reply;
}

export async function POST(request: NextRequest) {
  let requestedTopic = "";
  let startingLevel: SkillLevel = "basics";

  try {
    const body = (await request.json()) as {
      topic?: unknown;
      startingLevel?: unknown;
    };
    requestedTopic = typeof body.topic === "string" ? body.topic.trim() : "";
    startingLevel = parseSkillLevel(body.startingLevel, "basics");
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (requestedTopic.length < 2) {
    return NextResponse.json(
      { error: "Describe or say a topic (at least 2 characters)." },
      { status: 400 }
    );
  }

  const clippedTopic = requestedTopic.slice(0, 200);
  const messages: { role: "system" | "user"; content: string }[] = [
    { role: "system", content: buildTopicScoperSystemPrompt(startingLevel) },
    {
      role: "user",
      content: `Create a progressive ${startingLevel}-to-advanced path for this exact topic: ${clippedTopic}`,
    },
  ];

  const warnings: string[] = [];

  // 1. Primary: Official sarvamai SDK
  const client = getSarvamClient();
  const { chatModel } = getSarvamModels();

  if (client) {
    try {
      const response = await client.chat.completions({
        model: chatModel as "sarvam-105b-conversations",
        messages,
        temperature: 0.3,
        max_tokens: 850,
      });

      const content = response.choices?.[0]?.message?.content?.trim() ?? "";
      if (!content) throw new Error("Empty model response.");

      const contract = validateContract(
        extractJsonObject(content),
        clippedTopic,
        startingLevel,
        "sarvam"
      );
      if (contract) {
        return NextResponse.json<ScopeApiResponse>({
          contract,
          provider: "sarvam",
          usedFallback: false,
        });
      }

      warnings.push(
        "Sarvam response did not match the progressive contract format."
      );
    } catch (err) {
      const mapped = formatSarvamError(err, "Sarvam Topic Scoper");
      console.error("[Scope error]", mapped.status, mapped.message, err);
      warnings.push(mapped.message);
    }
  }

  

  // 4. Topic-anchored progressive fallback (never jumps to an unrelated preset)
  const fallbackContract = pickFallbackPreset(clippedTopic, startingLevel);
  return NextResponse.json<ScopeApiResponse>({
    contract: fallbackContract,
    provider: "preset-fallback",
    usedFallback: true,
    warning:
      warnings.join(" ") ||
      `AI scoping unavailable — created a progressive ${startingLevel}-to-advanced plan for your topic.`,
  });
}