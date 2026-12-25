import { NextRequest, NextResponse } from "next/server";
import {
  buildDemoSocraticReply,
  buildSocraticSystemPrompt,
  detectPauseRequest,
} from "@/lib/prompts";
import { fetchWithTimeout, getSarvamAuthHeaders } from "@/lib/sarvam";
import type { HintLadderStage } from "@/types/iseva";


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

  // Standard chat-completions shape
  if (Array.isArray(record.choices) && record.choices.length > 0) {
    const first = record.choices[0] as Record<string, unknown>;
    const msg = first.message as Record<string, unknown> | undefined;
    if (typeof msg?.content === "string") return msg.content.trim();
    if (typeof first.text === "string") return first.text.trim();
  }

  if (typeof record.output_text === "string") return record.output_text.trim();
  if (typeof record.text === "string") return record.text.trim();
  return "";
}

async function callChatEndpoint(
  url: string,
  headers: Record<string, string>,
  model: string,
  messages: { role: "system" | "user" | "assistant"; content: string }[]
): Promise<string> {
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.4,
      max_tokens: 180,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
  }

  const data = await res.json();
  const reply = extractChatText(data);
  if (!reply) throw new Error("Empty chat completion payload.");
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

  const flagForRetry = nextStage === "direct";
  const systemPrompt = buildSocraticSystemPrompt(
    topic,
    nextStage,
    failedAttempts
  );
  const fullMessages: {
    role: "system" | "user" | "assistant";
    content: string;
  }[] = [{ role: "system", content: systemPrompt }, ...messages];

  const warnings: string[] = [];

  // 1. Primary: Sarvam AI
  const sarvamHeaders = getSarvamAuthHeaders();
  const sarvamUrl = process.env.SARVAM_CHAT_URL?.trim();
  const sarvamModel = process.env.SARVAM_CHAT_MODEL?.trim();

  if (sarvamHeaders && sarvamUrl && sarvamModel) {
    try {
      const reply = await callChatEndpoint(
        sarvamUrl,
        sarvamHeaders,
        sarvamModel,
        fullMessages
      );
      return NextResponse.json({
        reply,
        hintStage: nextStage,
        failedAttempts,
        flagForRetry,
        provider: "sarvam",
      });
    } catch (err) {
      console.error("Sarvam LLM error:", err);
      warnings.push("Sarvam LLM unavailable; trying fallback.");
    }
  }

  // 2. Backup: Gemini (OpenAI-compatible endpoint)
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const geminiUrl = process.env.GEMINI_CHAT_URL?.trim();
  const geminiModel = process.env.GEMINI_MODEL?.trim();

  if (geminiKey && geminiUrl && geminiModel) {
    try {
      const reply = await callChatEndpoint(
        geminiUrl,
        { Authorization: `Bearer ${geminiKey}` },
        geminiModel,
        fullMessages
      );
      return NextResponse.json({
        reply,
        hintStage: nextStage,
        failedAttempts,
        flagForRetry,
        provider: "gemini",
        warning: warnings.join(" ") || undefined,
      });
    } catch (err) {
      console.error("Gemini fallback error:", err);
      warnings.push("Gemini fallback failed.");
    }
  }

  // 3. Backup: Groq (OpenAI-compatible endpoint)
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const groqUrl = process.env.GROQ_CHAT_URL?.trim();
  const groqModel = process.env.GROQ_MODEL?.trim();

  if (groqKey && groqUrl && groqModel) {
    try {
      const reply = await callChatEndpoint(
        groqUrl,
        { Authorization: `Bearer ${groqKey}` },
        groqModel,
        fullMessages
      );
      return NextResponse.json({
        reply,
        hintStage: nextStage,
        failedAttempts,
        flagForRetry,
        provider: "groq",
        warning: warnings.join(" ") || undefined,
      });
    } catch (err) {
      console.error("Groq fallback error:", err);
      warnings.push("Groq fallback failed.");
    }
  }

  // 4. Local Day 1 Demo Mode (keeps UI testable without keys)
  return NextResponse.json({
    reply: buildDemoSocraticReply(topic, nextStage),
    hintStage: nextStage,
    failedAttempts,
    flagForRetry,
    provider: "demo-fallback",
    warning:
      warnings.join(" ") ||
      "No LLM API env vars configured yet — using local Socratic demo mode.",
  });
}