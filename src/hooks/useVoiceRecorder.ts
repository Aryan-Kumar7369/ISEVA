"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { convertBlobToWav } from "@/lib/audio";

function pickSupportedMimeType(): string {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

function extensionForMime(mimeType: string): string {
  if (mimeType.includes("mp4")) return "mp4";
  if (mimeType.includes("ogg")) return "ogg";
  return "webm";
}

export function useVoiceRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [audioStream, setAudioStream] = useState<MediaStream | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const mimeRef = useRef<string>("");

  const releaseResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setAudioStream(null);
    setIsRecording(false);
    setRecordingSeconds(0);
  }, []);

  useEffect(() => {
    return () => {
      releaseResources();
    };
  }, [releaseResources]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    setPermissionError(null);

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setPermissionError(
        "Microphone recording is not supported in this browser. Type your reply below instead."
      );
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mimeRef.current = recorder.mimeType || mimeType || "audio/webm";
      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.start(250);
      setAudioStream(stream);
      setIsRecording(true);
      setRecordingSeconds(0);

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);

      return true;
    } catch (err) {
      const msg =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microphone permission was denied. Allow mic access in your browser bar (or use text input below)."
          : "Could not access a microphone device. Check your audio input or type below.";
      setPermissionError(msg);
      releaseResources();
      return false;
    }
  }, [releaseResources]);

  const stopRecording = useCallback(async (): Promise<{
    blob: Blob;
    filename: string;
  } | null> => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      releaseResources();
      return null;
    }

    return new Promise((resolve) => {
      recorder.onstop = async () => {
        const rawType =
          (mimeRef.current || "audio/webm").split(";")[0].trim() || "audio/webm";
        const rawBlob = new Blob(chunksRef.current, { type: rawType });
        chunksRef.current = [];
        releaseResources();

        if (rawBlob.size === 0) {
          resolve(null);
          return;
        }

        try {
          const wavBlob = await convertBlobToWav(rawBlob);
          resolve({ blob: wavBlob, filename: "iseva-turn.wav" });
        } catch {
          // Fallback with codec parameter already stripped
          resolve({
            blob: rawBlob,
            filename: `iseva-turn.${extensionForMime(rawType)}`,
          });
        }
      };
      recorder.stop();
    });
  }, [releaseResources]);

  const cancelRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      recorder.stop();
    }
    chunksRef.current = [];
    releaseResources();
  }, [releaseResources]);

  return {
    isRecording,
    audioStream,
    recordingSeconds,
    permissionError,
    startRecording,
    stopRecording,
    cancelRecording,
  };
}