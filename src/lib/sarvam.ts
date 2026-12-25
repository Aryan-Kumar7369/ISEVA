import { SarvamAIClient, SarvamAIError } from "sarvamai";
import type { VoiceServiceStatus } from "@/types/iseva";

let cachedClient: SarvamAIClient | null = null;
let cachedKey = "";

export function getSarvamClient(): SarvamAIClient | null {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) return null;

  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new SarvamAIClient({ apiSubscriptionKey: apiKey });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export function getSarvamModels() {
  return {
    sttModel: process.env.SARVAM_STT_MODEL?.trim() || "saaras:v4",
    chatModel:
      process.env.SARVAM_CHAT_MODEL?.trim() || "sarvam-105b-conversations",
    ttsModel: process.env.SARVAM_TTS_MODEL?.trim() || "bulbul:v4-flash",
    ttsSpeaker:
      process.env.SARVAM_TTS_SPEAKER?.trim() || "simran_en_customer",
    languageCode: process.env.SARVAM_LANGUAGE_CODE?.trim() || "en-IN",
  };
}

export function getVoiceServiceStatus(): VoiceServiceStatus {
  const hasKey = Boolean(process.env.SARVAM_API_KEY?.trim());

  const hasGemini = Boolean(
    process.env.GEMINI_API_KEY?.trim() &&
      process.env.GEMINI_CHAT_URL?.trim() &&
      process.env.GEMINI_MODEL?.trim()
  );
  const hasGroq = Boolean(
    process.env.GROQ_API_KEY?.trim() &&
      process.env.GROQ_CHAT_URL?.trim() &&
      process.env.GROQ_MODEL?.trim()
  );

  return {
    sttConfigured: hasKey,
    tutorConfigured: hasKey,
    ttsConfigured: hasKey,
    fallbackLlm: hasGemini ? "gemini" : hasGroq ? "groq" : null,
    missingSarvamEnv: hasKey ? [] : ["SARVAM_API_KEY"],
  };
}

export function formatSarvamError(
  err: unknown,
  serviceLabel: string
): { status: number; message: string } {
  if (err instanceof SarvamAIError) {
    const code = err.statusCode ?? 502;
    if (code === 403) {
      return {
        status: 403,
        message: `${serviceLabel} rejected SARVAM_API_KEY (HTTP 403 invalid_api_key_error). Check your key in the Sarvam dashboard.`,
      };
    }
    if (code === 429) {
      return {
        status: 429,
        message: `${serviceLabel} rate limit hit (HTTP 429). Wait a few seconds and try again.`,
      };
    }
    if (code === 413) {
      return {
        status: 413,
        message: `${serviceLabel} clip is too large. Keep turns under 30 seconds.`,
      };
    }
    if (code === 400) {
      return {
        status: 400,
        message: `${serviceLabel} bad request: ${err.message}`,
      };
    }
    return {
      status: code >= 400 && code < 600 ? code : 502,
      message: `${serviceLabel} error (HTTP ${code}): ${err.message}`,
    };
  }

  const msg = err instanceof Error ? err.message : "Unknown upstream error.";
  return { status: 502, message: `${serviceLabel} request failed: ${msg}` };
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 20000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}