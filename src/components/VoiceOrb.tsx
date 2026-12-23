import { useEffect, useRef } from 'react';
import type { OrbState } from '../types.ts';

interface VoiceOrbProps {
  state: OrbState;
  amplitudeRef: React.MutableRefObject<number>;
  size?: number;
  label?: string;
  compact?: boolean;
}

const STATE_LABELS: Record<OrbState, string> = {
  idle: 'Ready',
  connecting: 'Connecting',
  listening: 'Listening',
  thinking: 'Evaluating',
  speaking: 'Speaking',
  error: 'Attention',
};

const STATE_COLORS: Record<OrbState, { core: string; ring: string; accent: string; ink: string }> = {
  idle: {
    core: '#3B404C',
    ring: 'rgba(255, 255, 255, 0.22)',
    accent: 'rgba(200, 30, 30, 0.35)',
    ink: '#E2E4E9',
  },
  connecting: {
    core: '#B45309',
    ring: 'rgba(251, 191, 36, 0.4)',
    accent: 'rgba(245, 158, 11, 0.35)',
    ink: '#FDE68A',
  },
  listening: {
    core: '#C81E1E',
    ring: 'rgba(248, 113, 113, 0.55)',
    accent: 'rgba(200, 30, 30, 0.42)',
    ink: '#FECACA',
  },
  thinking: {
    core: '#92400E',
    ring: 'rgba(245, 158, 11, 0.5)',
    accent: 'rgba(217, 119, 6, 0.4)',
    ink: '#FDE68A',
  },
  speaking: {
    core: '#B91C1C',
    ring: 'rgba(252, 165, 165, 0.72)',
    accent: 'rgba(220, 38, 38, 0.55)',
    ink: '#FFFFFF',
  },
  error: {
    core: '#7F1D1D',
    ring: 'rgba(248, 113, 113, 0.5)',
    accent: 'rgba(185, 28, 28, 0.5)',
    ink: '#FCA5A5',
  },
};

export function VoiceOrb({ state, amplitudeRef, size = 76, label, compact = false }: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedAmpRef = useRef(0);
  const phaseRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;

    const draw = () => {
      const cx = size / 2;
      const cy = size / 2;
      const targetAmp = state === 'idle' ? 0.04 : Math.max(0.08, amplitudeRef.current);
      smoothedAmpRef.current += (targetAmp - smoothedAmpRef.current) * 0.22;
      const amp = smoothedAmpRef.current;

      phaseRef.current += state === 'thinking' ? 0.07 : state === 'speaking' ? 0.09 : state === 'connecting' ? 0.055 : 0.032;
      const t = prefersReduced ? 0 : phaseRef.current;

      const palette = STATE_COLORS[state];
      ctx.clearRect(0, 0, size, size);

      // Outer harmonic ring responding to real audio amplitude
      const baseR = size * 0.27;
      const outerR = baseR + size * 0.14 + amp * (size * 0.14);

      if (state === 'listening' || state === 'speaking') {
        ctx.beginPath();
        const points = 48;
        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * Math.PI * 2;
          const wave =
            Math.sin(angle * 4 + t * 2.2) * (2.2 + amp * 4.5) +
            Math.cos(angle * 3 - t * 1.4) * (1.2 + amp * 2.6);
          const r = outerR + wave;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = palette.ring;
        ctx.lineWidth = state === 'speaking' ? 2 : 1.5;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
        ctx.strokeStyle = palette.ring;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // Soft ambient halo
      const halo = ctx.createRadialGradient(cx, cy, baseR * 0.3, cx, cy, outerR + 6);
      halo.addColorStop(0, palette.accent);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR + 6, 0, Math.PI * 2);
      ctx.fill();

      // Core circular companion face
      const coreR = baseR + (state === 'speaking' ? amp * 3.5 : amp * 1.8);
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fillStyle = palette.core;
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Expressive inner voice bars (minimal, refined ink-meter aesthetic)
      const barCount = 5;
      const barSpacing = coreR * 0.3;
      const barWidth = Math.max(2, size * 0.032);
      ctx.fillStyle = palette.ink;
      for (let i = 0; i < barCount; i++) {
        const offset = (i - (barCount - 1) / 2) * barSpacing;
        let h = coreR * 0.24;
        if (state === 'speaking') {
          h = coreR * (0.28 + Math.abs(Math.sin(t * 2.4 + i * 0.9)) * (0.45 + amp * 0.55));
        } else if (state === 'listening') {
          h = coreR * (0.22 + Math.abs(Math.sin(t * 1.7 + i * 0.7)) * (0.22 + amp * 0.65));
        } else if (state === 'thinking' || state === 'connecting') {
          h = coreR * (0.24 + Math.abs(Math.sin(t * 1.5 + i * 1.1)) * 0.32);
        } else {
          h = coreR * (0.18 + (i === 2 ? 0.14 : i === 1 || i === 3 ? 0.06 : 0));
        }
        const x = cx + offset - barWidth / 2;
        const y = cy - h / 2;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, h, barWidth / 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [state, amplitudeRef, size]);

  const statusText = label || STATE_LABELS[state];

  if (compact) {
    return (
      <div className="flex items-center gap-2.5">
        <canvas
          ref={canvasRef}
          style={{ width: size, height: size }}
          aria-hidden="true"
          className="shrink-0"
        />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white whitespace-nowrap">{statusText}</div>
          <div className="text-[11px] text-neutral-400 whitespace-nowrap">
            {state === 'speaking'
              ? 'Interrupt anytime'
              : state === 'listening'
                ? 'Voice active'
                : state === 'thinking'
                  ? 'Checking memo'
                  : 'RedPen Companion'}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <canvas
        ref={canvasRef}
        style={{ width: size, height: size }}
        aria-label={`Voice assistant is ${statusText}`}
        className="shrink-0"
      />
      <span className="text-xs font-medium tracking-wide text-neutral-200">{statusText}</span>
    </div>
  );
}
