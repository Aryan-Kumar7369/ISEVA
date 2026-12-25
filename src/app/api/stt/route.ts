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
  if (!(audio instanceof File) || audio.size <= 44) {
    return NextResponse.json(
      { error: "Audio recording was empty or invalid." },
      { status: 400 }
    );
  }

  if (audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      {
        error:
          "Audio clip exceeds the 10 MB limit. Keep turns under 30 seconds.",
      },
      { status: 413 }
    );
  }

  const cleanMime =
    (audio.type || "audio/wav").split(";")[0].trim() || "audio/wav";
  const fileBuffer = await audio.arrayBuffer();
  const cleanFile = new File([fileBuffer], audio.name || "iseva-turn.wav", {
    type: cleanMime,
  });

  // Keep auto-detect active unless the caller explicitly chooses a specific language
  const rawLang = incoming.get("language_code");
  const requestedLanguage =
    typeof rawLang === "string" &&
    rawLang.trim() &&
    rawLang.trim() !== "auto" &&
    rawLang.trim() !== "unknown"
      ? rawLang.trim()
      : undefined;

  const { sttModel } = getSarvamModels();
  console.log("[STT upload]", {
    name: cleanFile.name,
    type: cleanFile.type,
    bytes: cleanFile.size,
    model: sttModel,
    languageCode: requestedLanguage ?? "auto-detect",
  });

  try {
    type TranscribeArgs = Parameters<typeof client.speechToText.transcribe>[0];
    const params: TranscribeArgs = {
      file: cleanFile,
      model: sttModel as TranscribeArgs["model"],
      mode: "transcribe",
      ...(requestedLanguage
        ? {
            language_code:
              requestedLanguage as TranscribeArgs["language_code"],
          }
        : {}),
    };

    const response = await client.speechToText.transcribe(params);
    console.log("[STT response]", JSON.stringify(response));

    const transcript =
      typeof response.transcript === "string" ? response.transcript.trim() : "";

    if (!transcript) {
      return NextResponse.json(
        {
          error:
            "No speech detected. Play your last clip to confirm the mic captured clear voice.",
        },
        { status: 422 }
      );
    }

    const languageProbability =
      typeof (response as { language_probability?: unknown })
        .language_probability === "number"
        ? (response as { language_probability: number }).language_probability
        : null;

    return NextResponse.json({
      transcript,
      languageCode: response.language_code ?? null,
      languageProbability,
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