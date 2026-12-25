import { NextRequest, NextResponse } from "next/server";
import {
  formatSarvamError,
  getSarvamClient,
  getSarvamModels,
} from "@/lib/sarvam";

const MAX_TTS_CHARS = 1200; // Guardrail: stay well under Bulbul's 2,500-char REST cap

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

  const client = getSarvamClient();
  if (!client) {
    return NextResponse.json({
      audioBase64: null,
      fallbackToBrowser: true,
      provider: "browser-fallback",
      reason: "SARVAM_API_KEY not configured yet.",
    });
  }

  const defaults = getSarvamModels();
  const clippedText = text.slice(0, MAX_TTS_CHARS);

  try {
    const selectedSpeaker = speaker || defaults.ttsSpeaker;

    const response = await client.textToSpeech.convert({
      text: clippedText,
      language_code: (languageCode || defaults.languageCode) as "en-IN",
      model: defaults.ttsModel as "bulbul:v4-flash",
      speaker: selectedSpeaker as Parameters<
        typeof client.textToSpeech.convert
      >[0]["speaker"],
    });

    const audioBase64 = response.audios?.[0];
    if (!audioBase64) {
      return NextResponse.json({
        audioBase64: null,
        fallbackToBrowser: true,
        provider: "browser-fallback",
        reason: "TTS response did not include audio.",
      });
    }

    return NextResponse.json({
      audioBase64,
      mimeType: "audio/wav",
      provider: "sarvam",
    });
  } catch (err) {
    const mapped = formatSarvamError(err, "Sarvam TTS");
    console.error("[TTS error]", mapped.status, mapped.message, err);
    return NextResponse.json({
      audioBase64: null,
      fallbackToBrowser: true,
      provider: "browser-fallback",
      reason: mapped.message,
    });
  }
}