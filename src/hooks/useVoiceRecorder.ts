"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { convertBlobToWav } from "@/lib/audio";

export interface RecordedTurn {
  blob: Blob;
  filename: string;
  durationSec: number;
  peak: number;
  rms: number;
}

export interface MicDevice {
  deviceId: string;
  label: string;
}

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

export function useVoiceRecorder(preferredDeviceId?: string) {
  const [isRecording, setIsRecording] = useState(false);
  const [audioStream, setAudioStream] = useState<MediaStream | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MicDevice[]>([]);
  const [lastClipUrl, setLastClipUrl] = useState<string | null>(null);
  const [lastClipStats, setLastClipStats] = useState<{
    durationSec: number;
    peak: number;
    rms: number;
  } | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const mimeRef = useRef<string>("");
  const lastClipUrlRef = useRef<string | null>(null);
  const activeTrackLabelRef = useRef<string>("Unknown mic");

  const refreshDevices = useCallback(async () => {
    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.enumerateDevices
    ) {
      return;
    }
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list
        .filter((d) => d.kind === "audioinput")
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      setDevices(inputs);
    } catch {
      // Ignore device enumeration errors
    }
  }, []);

  const releaseResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterFrameRef.current !== null) {
      cancelAnimationFrame(meterFrameRef.current);
      meterFrameRef.current = null;
    }
    if (meterCtxRef.current) {
      void meterCtxRef.current.close().catch(() => {});
      meterCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setAudioStream(null);
    setIsRecording(false);
    setRecordingSeconds(0);
    setMicLevel(0);
  }, []);

  const clearLastClip = useCallback(() => {
    if (lastClipUrlRef.current) {
      URL.revokeObjectURL(lastClipUrlRef.current);
      lastClipUrlRef.current = null;
    }
    setLastClipUrl(null);
    setLastClipStats(null);
  }, []);

  useEffect(() => {
    void refreshDevices();
    return () => {
      releaseResources();
      if (lastClipUrlRef.current) {
        URL.revokeObjectURL(lastClipUrlRef.current);
        lastClipUrlRef.current = null;
      }
    };
  }, [refreshDevices, releaseResources]);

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
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
        channelCount: 1,
        ...(preferredDeviceId
          ? { deviceId: { exact: preferredDeviceId } }
          : {}),
      };

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
      });

      const audioTrack = stream.getAudioTracks()[0];
      activeTrackLabelRef.current =
        audioTrack?.label || "Default Microphone";
      console.log("[Mic track]", {
        label: activeTrackLabelRef.current,
        muted: audioTrack?.muted,
        enabled: audioTrack?.enabled,
        readyState: audioTrack?.readyState,
      });

      // Populate full device labels once permission is granted
      void refreshDevices();

      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mimeRef.current = recorder.mimeType || mimeType || "audio/webm";
      streamRef.current = stream;
      recorderRef.current = recorder;

      // Live RMS input level meter
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          if (ctx.state === "suspended") void ctx.resume();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const buf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
          meterCtxRef.current = ctx;

          const tick = () => {
            analyser.getByteTimeDomainData(buf);
            let sumSq = 0;
            for (let i = 0; i < buf.length; i++) {
              const centered = (buf[i] - 128) / 128;
              sumSq += centered * centered;
            }
            const rms = Math.sqrt(sumSq / buf.length);
            setMicLevel(Math.min(1, rms * 4.5));
            meterFrameRef.current = requestAnimationFrame(tick);
          };
          meterFrameRef.current = requestAnimationFrame(tick);
        }
      } catch {
        // Non-fatal meter error
      }

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      // Single continuous container produces cleaner WebM/MP4 headers for decodeAudioData
      recorder.start();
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
          : "Could not access the selected microphone. Try switching mics or typing below.";
      setPermissionError(msg);
      releaseResources();
      return false;
    }
  }, [preferredDeviceId, refreshDevices, releaseResources]);

  const stopRecording = useCallback(async (): Promise<RecordedTurn | null> => {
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
          setPermissionError("Recording was empty. Try speaking again.");
          resolve(null);
          return;
        }

        try {
          const encoded = await convertBlobToWav(rawBlob);
          if (lastClipUrlRef.current) {
            URL.revokeObjectURL(lastClipUrlRef.current);
          }
          const url = URL.createObjectURL(encoded.blob);
          lastClipUrlRef.current = url;
          setLastClipUrl(url);
          setLastClipStats({
            durationSec: encoded.durationSec,
            peak: encoded.peak,
            rms: encoded.rms,
          });

          if (encoded.isSilent) {
            setPermissionError(
              encoded.peak === 0
                ? `Dead silence (peak 0) on "${activeTrackLabelRef.current}" (${encoded.durationSec}s). That mic is muted, disconnected, or the wrong device.`
                : `Very low signal on "${activeTrackLabelRef.current}" (peak ${encoded.peak}, rms ${encoded.rms}, ${encoded.durationSec}s). Press Play below or switch microphones.`
            );
            resolve(null);
            return;
          }

          resolve({
            blob: encoded.blob,
            filename: "iseva-turn.wav",
            durationSec: encoded.durationSec,
            peak: encoded.peak,
            rms: encoded.rms,
          });
        } catch (err) {
          const code = err instanceof Error ? err.message : "";
          if (code === "TOO_SHORT") {
            setPermissionError(
              "Recording was too short. Speak a full phrase for at least 1 second."
            );
          } else {
            setPermissionError(
              "Could not decode the microphone recording into WAV. Switch microphones or try another browser."
            );
          }
          resolve(null);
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
    micLevel,
    permissionError,
    devices,
    lastClipUrl,
    lastClipStats,
    clearLastClip,
    startRecording,
    stopRecording,
    cancelRecording,
  };
}