const TARGET_SAMPLE_RATE = 16000;
const MIN_DURATION_SEC = 0.45;
const MIN_PEAK = 0.005; // Only block true silence / barely audible floor

export interface EncodedWavResult {
  blob: Blob;
  durationSec: number;
  peak: number;
  rms: number;
  isSilent: boolean;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function encodeMonoPcmWav(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 =
      clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function measureSignal(samples: Float32Array): { peak: number; rms: number } {
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const val = samples[i];
    const abs = Math.abs(val);
    if (abs > peak) peak = abs;
    sumSq += val * val;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, samples.length));
  return { peak, rms };
}

export async function convertBlobToWav(blob: Blob): Promise<EncodedWavResult> {
  const AudioCtx =
    window.AudioContext ||
    (window as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioCtx) {
    throw new Error("AUDIO_UNSUPPORTED");
  }

  const audioCtx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);

    if (decoded.duration < MIN_DURATION_SEC) {
      throw new Error("TOO_SHORT");
    }

    let bestChannel = 0;
    let bestRms = -1;
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      const { rms } = measureSignal(decoded.getChannelData(ch));
      if (rms > bestRms) {
        bestRms = rms;
        bestChannel = ch;
      }
    }

    const monoSource = audioCtx.createBuffer(
      1,
      decoded.length,
      decoded.sampleRate
    );
    monoSource.getChannelData(0).set(decoded.getChannelData(bestChannel));

    const frameCount = Math.max(
      1,
      Math.ceil(decoded.duration * TARGET_SAMPLE_RATE)
    );
    const offlineCtx = new OfflineAudioContext(
      1,
      frameCount,
      TARGET_SAMPLE_RATE
    );
    const source = offlineCtx.createBufferSource();
    source.buffer = monoSource;
    source.connect(offlineCtx.destination);
    source.start(0);

    const rendered = await offlineCtx.startRendering();
    const rawSamples = rendered.getChannelData(0);
    const stats = measureSignal(rawSamples);
    const isSilent = stats.peak < MIN_PEAK;

    console.log("[WAV check]", {
      durationSec: Number(decoded.duration.toFixed(2)),
      sampleRate: decoded.sampleRate,
      channels: decoded.numberOfChannels,
      peak: Number(stats.peak.toFixed(4)),
      rms: Number(stats.rms.toFixed(4)),
      isSilent,
    });

    // Guard stats.peak > 0 to avoid dividing by zero on dead-silent captures
    const output = new Float32Array(rawSamples.length);
    const gain =
      stats.peak > 0 && stats.peak < 0.65
        ? Math.min(0.7 / stats.peak, 12)
        : 1;
    for (let i = 0; i < rawSamples.length; i++) {
      output[i] = Math.max(-1, Math.min(1, rawSamples[i] * gain));
    }

    return {
      blob: encodeMonoPcmWav(output, TARGET_SAMPLE_RATE),
      durationSec: Number(decoded.duration.toFixed(2)),
      peak: Number(stats.peak.toFixed(4)),
      rms: Number(stats.rms.toFixed(4)),
      isSilent,
    };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}