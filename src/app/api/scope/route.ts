// Get your Sarvam AI API subscription key here: https://indus.sarvam.ai/key-management?ref=docs
import { NextRequest, NextResponse } from "next/server";
import { pickFallbackPreset } from "@/lib/presets";
import { buildTopicScoperSystemPrompt } from "@/lib/prompts";
import {
  fetchWithTimeout,
  formatSarvamError,
  getSarvamClient,
  getSarvamModels,
} from "@/lib/sarvam";
import type { MicroContract, ScopeApiResponse } from "@/types/iseva";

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

function validateContract(
  parsed: unknown,
  requestedTopic: string,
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

  const rawSteps = Array.isArray(record.steps) ? record.steps : [];
  const steps = rawSteps
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .map((s) => s.trim().slice(0, 180))
    .slice(0, 5);

  if (!skillTitle || !summary || steps.length < 3) {
    return null;
  }

  const rawSessions = Number(record.estimatedSessions);
  const estimatedSessions = Number.isFinite(rawSessions)
    ? Math.max(2, Math.min(6, Math.round(rawSessions)))
    : 4;

  return {
    id: crypto.randomUUID(),
    requestedTopic,
    skillTitle: skillTitle.slice(0, 80),
    summary: summary.slice(0, 260),
    narrowingNote: narrowingNote
      ? narrowingNote.slice(0, 220)
      : `Focused into ${estimatedSessions} short sessions instead of a broad course.`,
    steps,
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
      max_tokens: 550,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const reply = extractChatText(await res.json());
  if (!reply) throw new Error("Empty fallback response.");
  return reply;
}

export async function POST(request: NextRequest) {
  let requestedTopic = "";
  try {
    const body = (await request.json()) as { topic?: unknown };
    requestedTopic = typeof body.topic === "string" ? body.topic.trim() : "";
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
    { role: "system", content: buildTopicScoperSystemPrompt() },
    { role: "user", content: `Scope this learning request: ${clippedTopic}` },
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
        max_tokens: 650,
      });

      const content = response.choices?.[0]?.message?.content?.trim() ?? "";
      if (!content) throw new Error("Empty model response.");

      const parsed = extractJsonObject(content);
      const contract = validateContract(parsed, clippedTopic, "sarvam");
      if (contract) {
        return NextResponse.json<ScopeApiResponse>({
          contract,
          provider: "sarvam",
          usedFallback: false,
        });
      }

      warnings.push("Sarvam response did not match the 3-5 step contract format.");
    } catch (err) {
      const mapped = formatSarvamError(err, "Sarvam Topic Scoper");
      console.error("[Scope error]", mapped.status, mapped.message, err);
      warnings.push(mapped.message);
    }
  }

  

  // Standalone Guarantee: Curated preset fallback
  const fallbackContract = pickFallbackPreset(clippedTopic);
  return NextResponse.json<ScopeApiResponse>({
    contract: fallbackContract,
    provider: "preset-fallback",
    usedFallback: true,
    warning:
      warnings.join(" ") ||
      "AI scoping unavailable — loaded the closest curated preset skill.",
  });
}