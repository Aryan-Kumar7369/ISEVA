import { NextRequest, NextResponse } from "next/server";
import {
  buildDemoSocraticReply,
  buildSocraticSystemPrompt,
  detectPauseRequest,
} from "@/lib/prompts";
import {
  fetchWithTimeout,
  formatSarvamError,
  getSarvamClient,
  getSarvamModels,
} from "@/lib/sarvam";
import type { ContractStep, HintLadderStage, SkillLevel } from "@/types/iseva";

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface TutorRequestBody {
  messages?: unknown;
  topic?: unknown;
  hintStage?: unknown;
  failedAttempts?: unknown;
  requestNextHint?: unknown;
  currentStep?: unknown;
}

const VALID_STAGES = new Set<HintLadderStage>([
  "pause",
  "nudge",
  "analogy",
  "direct",
]);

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
  messages: { role: "system" | "user" | "assistant"; content: string }[]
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
      temperature: 0.4,
      max_tokens: 300,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const reply = extractChatText(await res.json());
  if (!reply) throw new Error("Empty fallback response.");
  return reply;
}

export async function POST(request: NextRequest) {
  let raw: TutorRequestBody;
  try {
    raw = (await request.json()) as TutorRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!Array.isArray(raw.messages)) {
    return NextResponse.json(
      { error: "Missing messages array." },
      { status: 400 }
    );
  }

  const messages: IncomingMessage[] = raw.messages
    .filter(
      (m): m is IncomingMessage =>
        Boolean(m) &&
        typeof m === "object" &&
        ((m as IncomingMessage).role === "user" ||
          (m as IncomingMessage).role === "assistant") &&
        typeof (m as IncomingMessage).content === "string" &&
        (m as IncomingMessage).content.trim().length > 0
    )
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 1500) }));

  if (messages.length === 0) {
    return NextResponse.json(
      { error: "Provide at least one non-empty message." },
      { status: 400 }
    );
  }

  const topic =
    typeof raw.topic === "string" && raw.topic.trim()
      ? raw.topic.trim().slice(0, 120)
      : "Rate Limiting";

  const currentStage: HintLadderStage =
    typeof raw.hintStage === "string" &&
    VALID_STAGES.has(raw.hintStage as HintLadderStage)
      ? (raw.hintStage as HintLadderStage)
      : "nudge";

  let failedAttempts =
    typeof raw.failedAttempts === "number" &&
    Number.isFinite(raw.failedAttempts) &&
    raw.failedAttempts >= 0
      ? Math.floor(raw.failedAttempts)
      : 0;

  const latestUserText =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

  let nextStage: HintLadderStage = currentStage;
  if (detectPauseRequest(latestUserText)) {
    nextStage = "pause";
  } else if (raw.requestNextHint === true) {
    failedAttempts += 1;
    nextStage = failedAttempts >= 2 ? "direct" : "analogy";
  } else if (currentStage === "pause") {
    nextStage = "nudge";
  }

let currentStep: ContractStep | null = null;
if (raw.currentStep && typeof raw.currentStep === "object") {
  const rec = raw.currentStep as Record<string, unknown>;
  const title =
    typeof rec.title === "string" ? rec.title.trim().slice(0, 180) : "";
  const levelRaw =
    typeof rec.level === "string" ? rec.level.trim().toLowerCase() : "basics";
  const level: SkillLevel =
    levelRaw === "basics" ||
    levelRaw === "core" ||
    levelRaw === "intermediate" ||
    levelRaw === "advanced"
      ? levelRaw
      : "basics";
  const focus =
    typeof rec.focus === "string" ? rec.focus.trim().slice(0, 220) : "";
  if (title) currentStep = { level, title, focus };
}

const flagForRetry = nextStage === "direct";
const systemPrompt = buildSocraticSystemPrompt(
  topic,
  nextStage,
  failedAttempts,
  currentStep
);

  const fullMessages: {
    role: "system" | "user" | "assistant";
    content: string;
  }[] = [{ role: "system", content: systemPrompt }, ...messages];

  const warnings: string[] = [];

  // 1. Primary: Official sarvamai SDK (client.chat.completions)
  const client = getSarvamClient();
  const { chatModel } = getSarvamModels();

  if (client) {
    try {
      const response = await client.chat.completions({
        model: chatModel as "sarvam-105b-conversations",
        messages: fullMessages,
        temperature: 0.4,
        max_tokens: 400,
      });

      const reply = response.choices?.[0]?.message?.content?.trim() ?? "";
      if (!reply) {
        throw new Error(
          `Empty content (finish_reason=${response.choices?.[0]?.finish_reason ?? "unknown"}).`
        );
      }

      return NextResponse.json({
        reply,
        hintStage: nextStage,
        failedAttempts,
        flagForRetry,
        provider: "sarvam",
      });
    } catch (err) {
      const mapped = formatSarvamError(err, "Sarvam LLM");
      console.error("[Tutor error]", mapped.status, mapped.message, err);
      warnings.push(mapped.message);
    }
  }



  // Local Demo Fallback
  return NextResponse.json({
    reply: buildDemoSocraticReply(topic, nextStage, currentStep),
    hintStage: nextStage,
    failedAttempts,
    flagForRetry,
    provider: "demo-fallback",
    warning:
      warnings.join(" ") ||
      "SARVAM_API_KEY not configured — using local Socratic demo mode.",
  });
}