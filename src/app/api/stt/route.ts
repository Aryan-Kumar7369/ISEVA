import { NextRequest, NextResponse } from "next/server";
import {
  formatSarvamError,
  getSarvamClient,
  getSarvamModels,
} from "@/lib/sarvam";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: NextRequest) {
  const client = getSarvamClient();
  if (!client) {
    return NextResponse.json(
      {
        code: "STT_NOT_CONFIGURED",
        error:
          "Sarvam STT is not configured yet. Add SARVAM_API_KEY in .env.local (or type your reply below).",
      },
      { status: 503 }
    );
  }

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart form data with an audio file." },
      { status: 400 }
    );
  }

  const audio = incoming.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return NextResponse.json(
      { error: "No audio recording received." },
      { status: 400 }
    );
  }

  if (audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Audio clip exceeds the 10 MB limit. Keep turns under 30 seconds." },
      { status: 413 }
    );
  }

  const cleanMime =
    (audio.type || "audio/wav").split(";")[0].trim() || "audio/wav";
  const fileBuffer = await audio.arrayBuffer();
  const cleanFile = new File([fileBuffer], audio.name || "iseva-turn.wav", {
    type: cleanMime,
  });

  const { sttModel } = getSarvamModels();
  console.log("[STT upload]", {
    name: cleanFile.name,
    type: cleanFile.type,
    bytes: cleanFile.size,
    model: sttModel,
  });

  try {
    // Tip: saaras:v4 auto-detects language when language_code is omitted.
    const response = await client.speechToText.transcribe({
      file: cleanFile,
      model: sttModel as "saaras:v4",
      mode: "transcribe",
    });

    console.log("[STT response]", JSON.stringify(response));

    const transcript =
      typeof response.transcript === "string" ? response.transcript.trim() : "";

    if (!transcript) {
      return NextResponse.json(
        { error: "No speech detected. Try speaking slightly closer to the mic." },
        { status: 422 }
      );
    }

    return NextResponse.json({
      transcript,
      languageCode: response.language_code ?? null,
      provider: "sarvam",
    });
  } catch (err) {
    const mapped = formatSarvamError(err, "Sarvam STT");
    console.error("[STT error]", mapped.status, mapped.message, err);
    return NextResponse.json(
      { error: mapped.message },
      { status: mapped.status }
    );
  }
}