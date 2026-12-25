import { NextRequest, NextResponse } from "next/server";
import { fetchWithTimeout, getSarvamAuthHeaders } from "@/lib/sarvam";


const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: NextRequest) {
  const authHeaders = getSarvamAuthHeaders();
  const sttUrl = process.env.SARVAM_STT_URL?.trim();

  if (!authHeaders || !sttUrl) {
    return NextResponse.json(
      {
        code: "STT_NOT_CONFIGURED",
        error:
          "Sarvam STT is not configured yet. Add SARVAM_API_KEY, SARVAM_AUTH_HEADER, and SARVAM_STT_URL in .env.local (or type your reply below).",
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
      { error: "Audio clip exceeds the 10 MB limit. Keep turns concise." },
      { status: 413 }
    );
  }


// Strip parameters like ";codecs=opus" so strict MIME allowlists don't reject the upload
  const cleanMime =
    (audio.type || "audio/wav").split(";")[0].trim() || "audio/wav";
  const fileBuffer = await audio.arrayBuffer();
  const cleanFile = new File([fileBuffer], audio.name || "recording.wav", {
    type: cleanMime,
  });

  const upstream = new FormData();
  upstream.append("file", cleanFile);

  const sttModel = process.env.SARVAM_STT_MODEL?.trim();
  if (sttModel) upstream.append("model", sttModel);

  const lang =
    (typeof incoming.get("language_code") === "string"
      ? (incoming.get("language_code") as string).trim()
      : "") || process.env.SARVAM_LANGUAGE_CODE?.trim();
  if (lang) upstream.append("language_code", lang);

  try {
    const res = await fetchWithTimeout(sttUrl, {
      method: "POST",
      headers: authHeaders,
      body: upstream,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("Sarvam STT error:", res.status, errText.slice(0, 300));
      return NextResponse.json(
        { error: `STT upstream returned HTTP ${res.status}.` },
        { status: 502 }
      );
    }

    const data = (await res.json()) as Record<string, unknown>;
    const transcript =
      typeof data.transcript === "string"
        ? data.transcript.trim()
        : typeof data.text === "string"
        ? data.text.trim()
        : "";

    if (!transcript) {
      return NextResponse.json(
        { error: "No speech detected. Try speaking slightly closer to the mic." },
        { status: 422 }
      );
    }

    return NextResponse.json({ transcript, provider: "sarvam" });
  } catch (err) {
    const message =
      err instanceof Error && err.name === "AbortError"
        ? "STT request timed out."
        : "Failed to reach STT service.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}