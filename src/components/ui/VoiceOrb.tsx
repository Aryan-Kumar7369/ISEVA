"use client";

import { useEffect, useRef } from "react";
import type { OrbState } from "@/types/iseva";
import { cn } from "@/lib/utils";

interface VoiceOrbProps {
  state: OrbState;
  size?: number;
  audioStream?: MediaStream | null;
  className?: string;
}

export function VoiceOrb({
  state,
  size = 280,
  audioStream = null,
  className,
}: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, active: false });
  const stateRef = useRef<OrbState>(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Optional live microphone analyzer
    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let freqData: Uint8Array<ArrayBuffer> | null = null;

    if (audioStream) {
      try {
        audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(audioStream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        analyser = null;
      }
    }

    let frameId = 0;
    let t = 0;
    let smoothedLevel = 0;

    const readThemePalette = () => {
      const styles = getComputedStyle(document.documentElement);
      const isDark = document.documentElement.classList.contains("dark");
      return {
        accent: styles.getPropertyValue("--accent").trim() || "#F59E0B",
        ink: styles.getPropertyValue("--ink").trim() || "#18181B",
        isDark,
      };
    };

    const draw = () => {
      const current = stateRef.current;
      const { isDark } = readThemePalette();
      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = size * 0.28;

      // Compute simulated or live amplitude
      let targetLevel = 0.08;
      if (current === "listening") {
        if (analyser && freqData) {
          analyser.getByteFrequencyData(freqData);
          let sum = 0;
          for (let i = 0; i < freqData.length; i++) sum += freqData[i];
          targetLevel = Math.min(1, (sum / freqData.length) / 140);
        } else {
          targetLevel = 0.35 + Math.abs(Math.sin(t * 3.1)) * 0.42;
        }
      } else if (current === "speaking") {
        targetLevel =
          0.42 +
          Math.abs(Math.sin(t * 4.4)) * 0.26 +
          Math.abs(Math.sin(t * 7.2 + 1.1)) * 0.18;
      } else if (current === "thinking") {
        targetLevel = 0.22 + Math.sin(t * 5) * 0.06;
      } else {
        targetLevel = 0.06 + Math.sin(t * 1.15) * 0.035;
      }

      smoothedLevel += (targetLevel - smoothedLevel) * 0.12;
      t += current === "thinking" ? 0.032 : 0.018;

      ctx.clearRect(0, 0, size, size);

      const offsetX = pointerRef.current.active ? pointerRef.current.x * 8 : 0;
      const offsetY = pointerRef.current.active ? pointerRef.current.y * 8 : 0;
      const ox = cx + offsetX;
      const oy = cy + offsetY;

      // Subtle outer halo
      const haloRadius = baseRadius * (1.72 + smoothedLevel * 0.52);
      const halo = ctx.createRadialGradient(ox, oy, baseRadius * 0.4, ox, oy, haloRadius);
      if (current === "idle") {
        halo.addColorStop(0, isDark ? "rgba(245, 158, 11, 0.22)" : "rgba(245, 158, 11, 0.16)");
        halo.addColorStop(1, "rgba(245, 158, 11, 0)");
      } else {
        halo.addColorStop(0, isDark ? "rgba(245, 158, 11, 0.40)" : "rgba(245, 158, 11, 0.30)");
        halo.addColorStop(0.6, "rgba(245, 158, 11, 0.08)");
        halo.addColorStop(1, "rgba(245, 158, 11, 0)");
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(ox, oy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // Tactile concentric outer calibration ring
      ctx.save();
      ctx.translate(ox, oy);
      if (current === "thinking") {
        ctx.rotate(t * 2.2);
      } else {
        ctx.rotate(t * 0.2);
      }
      ctx.strokeStyle = isDark ? "rgba(244, 244, 245, 0.12)" : "rgba(24, 24, 27, 0.1)";
      ctx.lineWidth = 1;
      ctx.setLineDash(current === "thinking" ? [10, 12] : [2, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 1.48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Multi-layered fluid harmonic contours
      const layers = current === "thinking" ? 4 : 3;
      for (let l = 0; l < layers; l++) {
        ctx.save();
        ctx.translate(ox, oy);
        const speedMul = current === "thinking" ? 1.8 : 1;
        ctx.rotate((l * Math.PI) / layers + t * (l % 2 === 0 ? 0.45 : -0.35) * speedMul);

        ctx.beginPath();
        const points = 96;
        for (let i = 0; i <= points; i++) {
          const theta = (i / points) * Math.PI * 2;
          let ripple = 0;
          if (current === "idle") {
            ripple = Math.sin(theta * 3 + t * 1.4 + l) * (baseRadius * 0.045);
          } else if (current === "listening") {
            ripple =
              Math.sin(theta * 5 + t * 3.5 + l * 1.3) * baseRadius * smoothedLevel * 0.24 +
              Math.cos(theta * 3 - t * 2.2) * baseRadius * 0.04;
          } else if (current === "thinking") {
            // Tight geometric polygon-ish breathing
            ripple = Math.cos(theta * (3 + l) + t * 3.8) * (baseRadius * 0.11);
          } else if (current === "speaking") {
            ripple =
              Math.sin(theta * 4 + t * 5.2 + l * 1.7) * baseRadius * smoothedLevel * 0.26 +
              Math.sin(theta * 7 - t * 4.1) * baseRadius * smoothedLevel * 0.09;
          }

          const r =
            baseRadius * (1 + l * 0.045 + smoothedLevel * 0.14) + ripple;
          const x = Math.cos(theta) * r;
          const y = Math.sin(theta) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();

        if (l === layers - 1) {
          // Core tactile sphere
          const core = ctx.createRadialGradient(
            -baseRadius * 0.28,
            -baseRadius * 0.28,
            baseRadius * 0.12,
            0,
            0,
            baseRadius * 1.15
          );
          if (isDark) {
            core.addColorStop(0, "#FCD34D");
            core.addColorStop(0.45, "#F59E0B");
            core.addColorStop(0.85, "#92400E");
            core.addColorStop(1, "#1C1917");
          } else {
            core.addColorStop(0, "#FEF3C7");
            core.addColorStop(0.42, "#F59E0B");
            core.addColorStop(0.82, "#B45309");
            core.addColorStop(1, "#27272A");
          }
          ctx.fillStyle = core;
          ctx.fill();
        } else {
          ctx.strokeStyle =
            l === 0
              ? isDark
                ? "rgba(251, 191, 36, 0.42)"
                : "rgba(217, 119, 6, 0.35)"
              : isDark
              ? "rgba(244, 244, 245, 0.18)"
              : "rgba(24, 24, 27, 0.14)";
          ctx.lineWidth = current === "thinking" ? 1.5 : 1.15;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Inner specular acoustic arc
      ctx.save();
      ctx.translate(ox, oy);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
      ctx.lineWidth = 1.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.62, -Math.PI * 0.85, -Math.PI * 0.35);
      ctx.stroke();
      ctx.restore();

      frameId = requestAnimationFrame(draw);
    };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      draw();
    } else {
      frameId = requestAnimationFrame(draw);
    }

    return () => {
      cancelAnimationFrame(frameId);
      if (audioCtx) void audioCtx.close();
    };
  }, [size, audioStream]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      x: ((e.clientX - rect.left) / rect.width - 0.5) * 2,
      y: ((e.clientY - rect.top) / rect.height - 0.5) * 2,
      active: true,
    };
  };

  const handlePointerLeave = () => {
    pointerRef.current = { x: 0, y: 0, active: false };
  };

  return (
    <div
      className={cn("relative inline-flex items-center justify-center select-none", className)}
      style={{ width: size, height: size }}
    >
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        aria-label={`ISEVA Voice Orb — status: ${state}`}
        role="img"
        className="h-full w-full cursor-pointer touch-none"
      />
    </div>
  );
}