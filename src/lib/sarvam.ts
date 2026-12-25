import type { VoiceServiceStatus } from "@/types/iseva";

export function getSarvamAuthHeaders(): Record<string, string> | null {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  const headerName = process.env.SARVAM_AUTH_HEADER?.trim();
  const prefix = process.env.SARVAM_AUTH_PREFIX?.trim();

  if (!apiKey || !headerName) return null;

  return {
    [headerName]: prefix ? `${prefix} ${apiKey}` : apiKey,
  };
}

export function getVoiceServiceStatus(): VoiceServiceStatus {
  const hasKey = Boolean(process.env.SARVAM_API_KEY?.trim());
  const hasHeader = Boolean(process.env.SARVAM_AUTH_HEADER?.trim());
  const hasSttUrl = Boolean(process.env.SARVAM_STT_URL?.trim());
  const hasChatUrl = Boolean(process.env.SARVAM_CHAT_URL?.trim());
  const hasChatModel = Boolean(process.env.SARVAM_CHAT_MODEL?.trim());
  const hasTtsUrl = Boolean(process.env.SARVAM_TTS_URL?.trim());

  const missing: string[] = [];
  if (!hasKey) missing.push("SARVAM_API_KEY");
  if (!hasHeader) missing.push("SARVAM_AUTH_HEADER");
  if (!hasSttUrl) missing.push("SARVAM_STT_URL");
  if (!hasChatUrl) missing.push("SARVAM_CHAT_URL");
  if (!hasChatModel) missing.push("SARVAM_CHAT_MODEL");
  if (!hasTtsUrl) missing.push("SARVAM_TTS_URL");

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
    sttConfigured: hasKey && hasHeader && hasSttUrl,
    tutorConfigured: hasKey && hasHeader && hasChatUrl && hasChatModel,
    ttsConfigured: hasKey && hasHeader && hasTtsUrl,
    fallbackLlm: hasGemini ? "gemini" : hasGroq ? "groq" : null,
    missingSarvamEnv: missing,
  };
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