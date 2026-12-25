import { NextRequest, NextResponse } from "next/server";
import { fetchWithTimeout, getSarvamAuthHeaders } from "@/lib/sarvam";

export const runtime = "nodejs";

const MAX_TTS_CHARS = 1200; // Guardrail: never read long code/lectures aloud

function parseBase64AudioField(raw: string): {
  audioBase64: string;
  mimeType: string;
} {
  if (raw.startsWith("data:")) {
    const commaIdx = raw.indexOf(",");
    if (commaIdx !== -1) {
      const header = raw.slice(5, commaIdx);
      const mimeType = header.split(";")[0] || "audio/wav";
      return { audioBase64: raw.slice(commaIdx + 1), mimeType };
    }
  }
  return { audioBase64: raw, mimeType: "audio/wav" };
}

export async function POST(request: NextRequest) {
  let text = "";
  let languageCode = "";
  let speaker = "";

  try {
    const body = (await request.json()) as {
      text?: unknown;
      languageCode?: unknown;
      speaker?: unknown;
    };
    text = typeof body.text === "string" ? body.text.trim() : "";
    languageCode =
      typeof body.languageCode === "string" ? body.languageCode.trim() : "";
    speaker = typeof body.speaker === "string" ? body.speaker.trim() : "";
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!text) {
    return NextResponse.json(
      { error: "Text is required for TTS." },
      { status: 400 }
    );
  }

  const clippedText = text.slice(0, MAX_TTS_CHARS);
  const authHeaders = getSarvamAuthHeaders();
  const ttsUrl = process.env.SARVAM_TTS_URL?.trim();

  if (!authHeaders || !ttsUrl) {
    return NextResponse.json({
      audioBase64: null,
      fallbackToBrowser: true,
      provider: "browser-fallback",
      reason: "Sarvam TTS env vars not configured yet.",
    });
  }

  const lang = languageCode || process.env.SARVAM_LANGUAGE_CODE?.trim();
  const voice = speaker || process.env.SARVAM_TTS_SPEAKER?.trim();
  const model = process.env.SARVAM_TTS_MODEL?.trim();

  // Verify JSON field names against your current Sarvam Bulbul TTS docs
  const payload: Record<string, string> = { text: clippedText };
  if (lang) payload.target_language_code = lang;
  if (voice) payload.speaker = voice;
  if (model) payload.model = model;

  try {
    const res = await fetchWithTimeout(ttsUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("Sarvam TTS error:", res.status, errText.slice(0, 300));
      return NextResponse.json({
        audioBase64: null,
        fallbackToBrowser: true,
        provider: "browser-fallback",
        reason: `Sarvam TTS returned HTTP ${res.status}.`,
      });
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.startsWith("audio/")) {
      const buf = Buffer.from(await res.arrayBuffer());
      return NextResponse.json({
        audioBase64: buf.toString("base64"),
        mimeType: contentType.split(";")[0],
        provider: "sarvam",
      });
    }

    const data = (await res.json()) as Record<string, unknown>;
    const candidate =
      Array.isArray(data.audios) && typeof data.audios[0] === "string"
        ? data.audios[0]
        : typeof data.audio === "string"
        ? data.audio
        : typeof data.audio_base64 === "string"
        ? data.audio_base64
        : "";

    if (!candidate) {
      return NextResponse.json({
        audioBase64: null,
        fallbackToBrowser: true,
        provider: "browser-fallback",
        reason: "TTS response did not include audio bytes.",
      });
    }

    const parsed = parseBase64AudioField(candidate);
    return NextResponse.json({
      audioBase64: parsed.audioBase64,
      mimeType: parsed.mimeType,
      provider: "sarvam",
    });
  } catch (err) {
    console.error("Sarvam TTS fetch error:", err);
    return NextResponse.json({
      audioBase64: null,
      fallbackToBrowser: true,
      provider: "browser-fallback",
      reason: "Unable to reach Sarvam TTS service.",
    });
  }
}