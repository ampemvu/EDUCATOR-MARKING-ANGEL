import { useEffect, useRef } from 'react';
import type { OrbState } from '../types.ts';

interface VoiceOrbProps {
  state: OrbState;
  amplitudeRef: React.MutableRefObject<number>;
  size?: number;
  label?: string;
  compact?: boolean;
  teacherName?: string;
  countdown?: number | null;
}

const STATE_LABELS: Record<OrbState, string> = {
  idle: 'Live',
  connecting: 'Loading',
  listening: 'Listening',
  thinking: 'Thinking...',
  speaking: 'Speaking',
  shock: 'Surprise!',
  squint: 'Can’t see clearly',
  wink: 'Got it!',
  reading: 'Reading script',
  glance: 'Look here',
  error: 'Attention',
};

const STATE_SUBTITLES: Record<OrbState, string> = {
  idle: 'Watching & ready',
  connecting: 'Preparing memo',
  listening: 'Voice active',
  thinking: 'Checking carefully',
  speaking: 'Interrupt anytime',
  shock: 'Alternative method!',
  squint: 'Clean lens / focus',
  wink: 'Guiding next step',
  reading: 'Scanning handwriting',
  glance: 'Follow highlight',
  error: 'Check camera or mic',
};

function drawMiniBook(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  accentColor: string,
  coverColor: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + Math.PI / 2);

  const w = 6.2 * scale;
  const h = 4.4 * scale;

  ctx.fillStyle = coverColor;
  ctx.beginPath();
  ctx.roundRect(-w * 0.56, -h * 0.54, w * 1.12, h * 1.08, 1.1 * scale);
  ctx.fill();

  ctx.fillStyle = '#F8F6F1';
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.36);
  ctx.quadraticCurveTo(-w * 0.28, -h * 0.52, -w * 0.46, -h * 0.36);
  ctx.lineTo(-w * 0.46, h * 0.38);
  ctx.quadraticCurveTo(-w * 0.28, h * 0.22, 0, h * 0.38);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, -h * 0.36);
  ctx.quadraticCurveTo(w * 0.28, -h * 0.52, w * 0.46, -h * 0.36);
  ctx.lineTo(w * 0.46, h * 0.38);
  ctx.quadraticCurveTo(w * 0.28, h * 0.22, 0, h * 0.38);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = Math.max(0.7, 0.9 * scale);
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.38);
  ctx.lineTo(0, h * 0.4);
  ctx.stroke();

  ctx.restore();
}

export function VoiceOrb({
  state,
  amplitudeRef,
  size = 148,
  label,
  compact = false,
  teacherName,
  countdown = null,
}: VoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedAmpRef = useRef(0);
  const opennessRef = useRef(1);
  const lowerLiftRef = useRef(0);
  const pupilScaleRef = useRef(1);
  const bookSpinRef = useRef(0);
  const gazeXRef = useRef(0);
  const gazeYRef = useRef(0);
  const phaseRef = useRef(0);
  const blinkRef = useRef<{ active: boolean; start: number; nextAt: number; duration: number }>({
    active: false,
    start: 0,
    nextAt: performance.now() + 2400,
    duration: 185,
  });
  const gazeTargetRef = useRef<{ x: number; y: number; nextAt: number }>({
    x: 0,
    y: 0,
    nextAt: performance.now() + 1900,
  });

  const canvasW = compact ? Math.round(size * 1.48) : Math.round(size * 1.72);
  const canvasH = compact ? Math.round(size * 1.05) : Math.round(size * 1.12);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvasW * dpr;
    canvas.height = canvasH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;

    const draw = (now: number) => {
      const cx = canvasW / 2;
      const cy = canvasH * 0.43;
      const eyeHalfW = canvasW * 0.36;
      const baseEyeHalfH = canvasH * 0.25;

      // Audio amplitude smoothing
      const targetAmp =
        state === 'speaking'
          ? Math.max(0.32, amplitudeRef.current)
          : state === 'listening'
            ? Math.max(0.08, amplitudeRef.current)
            : state === 'connecting' || state === 'reading'
              ? 0.22
              : 0;
      smoothedAmpRef.current += (targetAmp - smoothedAmpRef.current) * 0.24;
      const amp = smoothedAmpRef.current;
      phaseRef.current +=
        state === 'speaking'
          ? 0.14
          : state === 'connecting'
            ? 0.08
            : state === 'reading'
              ? 0.09
              : 0.045;
      const t = prefersReduced ? 0 : phaseRef.current;

      // Natural human blinking cadence (live, listening, speaking, glance)
      let blinkFactor = 1;
      if (
        !prefersReduced &&
        (state === 'idle' || state === 'listening' || state === 'speaking' || state === 'glance')
      ) {
        const b = blinkRef.current;
        if (!b.active && now >= b.nextAt) {
          b.active = true;
          b.start = now;
          b.duration = 165 + Math.random() * 85;
        }
        if (b.active) {
          const p = (now - b.start) / b.duration;
          if (p >= 1) {
            b.active = false;
            const doubleBlink = Math.random() < 0.18;
            b.nextAt = now + (doubleBlink ? 220 : 2200 + Math.random() * 3200);
          } else {
            blinkFactor = p < 0.42 ? 1 - p / 0.42 : (p - 0.42) / 0.58;
            blinkFactor = Math.max(0.04, blinkFactor * blinkFactor);
          }
        }
      }

      // Expressive gaze choreography per human eye behavior
      if (!prefersReduced) {
        if (state === 'reading') {
          // Left-to-right scanning saccades like a teacher reading lines of handwriting
          const scan = ((now % 1800) / 1800);
          gazeTargetRef.current.x = (scan < 0.82 ? (scan / 0.82) * 2 - 1 : 1 - ((scan - 0.82) / 0.18) * 2) * eyeHalfW * 0.34;
          gazeTargetRef.current.y = baseEyeHalfH * 0.18;
        } else if (state === 'glance') {
          gazeTargetRef.current.x = eyeHalfW * 0.32;
          gazeTargetRef.current.y = baseEyeHalfH * 0.22;
        } else if (state === 'shock') {
          gazeTargetRef.current.x = 0;
          gazeTargetRef.current.y = -baseEyeHalfH * 0.08;
        } else if (state === 'thinking' || state === 'wink') {
          gazeTargetRef.current.x = 0;
          gazeTargetRef.current.y = 0;
        } else if (now >= gazeTargetRef.current.nextAt) {
          gazeTargetRef.current.x = (Math.random() - 0.5) * eyeHalfW * 0.22;
          gazeTargetRef.current.y = (Math.random() - 0.5) * baseEyeHalfH * 0.18;
          gazeTargetRef.current.nextAt = now + 1700 + Math.random() * 2500;
        }
      }

      gazeXRef.current += (gazeTargetRef.current.x - gazeXRef.current) * 0.11;
      gazeYRef.current += (gazeTargetRef.current.y - gazeYRef.current) * 0.11;

      // Target eyelid openness, lower-lid lift (smiling eye/squint), iris scale & book spin
      let targetOpen = 1.0 * blinkFactor;
      let targetLowerLift = 0;
      let targetPupil = 1.0;
      let spinSpeed = 0.005;

      if (state === 'thinking') {
        targetOpen = 0.05; // Gently closed eye
        targetPupil = 0.94;
        spinSpeed = 0.022;
      } else if (state === 'wink') {
        // Warm smiling cheek-lifted closed eye / friendly wink
        targetOpen = 0.1;
        targetLowerLift = 0.35;
        spinSpeed = 0.014;
      } else if (state === 'squint') {
        // Narrowed focused squint when camera lens is dirty / handwriting unclear
        targetOpen = 0.44;
        targetLowerLift = 0.26;
        targetPupil = 0.9;
        spinSpeed = 0.008;
      } else if (state === 'shock') {
        // Wide-open surprise
        targetOpen = 1.46;
        targetPupil = 0.85;
        spinSpeed = 0.01;
      } else if (state === 'connecting') {
        targetOpen = 0.92;
        targetPupil = 1.08;
        spinSpeed = 0.072; // Smooth circular book-ring loading motion
      } else if (state === 'reading') {
        targetOpen = 0.88;
        targetPupil = 1.02;
        spinSpeed = 0.028;
      } else if (state === 'speaking') {
        targetOpen = (1.06 + amp * 0.14) * blinkFactor;
        targetPupil = 1.0 + amp * 0.09;
        spinSpeed = 0.02 + amp * 0.02;
      } else if (state === 'listening') {
        targetOpen = (1.03 + amp * 0.08) * blinkFactor;
        targetPupil = 1.0 + amp * 0.08;
        spinSpeed = 0.012;
      } else if (state === 'glance') {
        targetOpen = 1.02 * blinkFactor;
        spinSpeed = 0.012;
      } else if (state === 'error') {
        targetOpen = 0.62;
        targetLowerLift = 0.14;
        spinSpeed = 0;
      }

      opennessRef.current += (targetOpen - opennessRef.current) * 0.2;
      lowerLiftRef.current += (targetLowerLift - lowerLiftRef.current) * 0.18;
      pupilScaleRef.current += (targetPupil - pupilScaleRef.current) * 0.18;
      if (!prefersReduced) {
        bookSpinRef.current += spinSpeed;
      }

      const open = opennessRef.current;
      const lowerLift = lowerLiftRef.current;
      const topLidY = cy - baseEyeHalfH * open;
      const botLidY = cy + baseEyeHalfH * Math.max(0.18, Math.min(1.22, open * 0.96 - lowerLift * 0.6));

      ctx.clearRect(0, 0, canvasW, canvasH);

      // Subtle atmospheric aura around the eye
      const glowColor =
        state === 'shock'
          ? 'rgba(220, 38, 38, 0.30)'
          : state === 'connecting'
            ? 'rgba(217, 119, 6, 0.28)'
            : state === 'squint'
              ? 'rgba(245, 158, 11, 0.24)'
              : state === 'wink'
                ? 'rgba(16, 185, 129, 0.22)'
                : state === 'speaking'
                  ? 'rgba(200, 30, 30, 0.24)'
                  : state === 'reading'
                    ? 'rgba(248, 113, 113, 0.18)'
                    : 'rgba(255, 255, 255, 0.08)';
      const bgGlow = ctx.createRadialGradient(cx, cy, eyeHalfW * 0.18, cx, cy, eyeHalfW * 1.2);
      bgGlow.addColorStop(0, glowColor);
      bgGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bgGlow;
      ctx.beginPath();
      ctx.ellipse(cx, cy, eyeHalfW * 1.2, baseEyeHalfH * 1.9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Expressive eyebrow arch reacting to every human mood
      const browLift =
        state === 'shock'
          ? baseEyeHalfH * 0.6
          : state === 'squint'
            ? -baseEyeHalfH * 0.34
            : state === 'thinking'
              ? -baseEyeHalfH * 0.16
              : state === 'wink'
                ? baseEyeHalfH * 0.22
                : state === 'speaking'
                  ? baseEyeHalfH * (0.2 + amp * 0.16)
                  : baseEyeHalfH * 0.1;
      const browY = cy - baseEyeHalfH * 1.28 - browLift;
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 245, 244, 0.46)';
      ctx.lineWidth = Math.max(1.5, canvasW * 0.015);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - eyeHalfW * 0.86, browY + (state === 'shock' ? 4 : state === 'squint' ? 8 : 6));
      ctx.quadraticCurveTo(
        cx - eyeHalfW * 0.08,
        browY - (state === 'shock' ? 12 : state === 'squint' ? -4 : state === 'thinking' ? 2 : 7),
        cx + eyeHalfW * 0.86,
        browY + (state === 'squint' ? 3 : state === 'thinking' ? 2 : 5),
      );
      ctx.stroke();
      ctx.restore();

      const traceEyePath = () => {
        ctx.beginPath();
        ctx.moveTo(cx - eyeHalfW, cy);
        ctx.bezierCurveTo(
          cx - eyeHalfW * 0.52,
          topLidY,
          cx + eyeHalfW * 0.52,
          topLidY,
          cx + eyeHalfW,
          cy,
        );
        ctx.bezierCurveTo(
          cx + eyeHalfW * 0.52,
          botLidY,
          cx - eyeHalfW * 0.52,
          botLidY,
          cx - eyeHalfW,
          cy,
        );
        ctx.closePath();
      };

      // Open eye anatomy: Sclera -> Deep Iris -> Circular Book Ring -> Pupil -> Corneal Catchlights
      if (open > 0.15) {
        ctx.save();
        traceEyePath();
        ctx.clip();

        const scleraGrad = ctx.createRadialGradient(
          cx,
          cy - baseEyeHalfH * 0.1,
          baseEyeHalfH * 0.2,
          cx,
          cy,
          eyeHalfW * 1.05,
        );
        scleraGrad.addColorStop(0, '#FFFFFF');
        scleraGrad.addColorStop(0.75, '#F2F0EC');
        scleraGrad.addColorStop(1, '#D6D2CB');
        ctx.fillStyle = scleraGrad;
        ctx.fillRect(cx - eyeHalfW - 4, cy - baseEyeHalfH * 2, eyeHalfW * 2 + 8, baseEyeHalfH * 4);

        const ix = cx + gazeXRef.current;
        const iy = cy + gazeYRef.current;
        const irisR = baseEyeHalfH * 0.96 * pupilScaleRef.current;

        const irisGrad = ctx.createRadialGradient(ix, iy, irisR * 0.12, ix, iy, irisR);
        if (state === 'connecting' || state === 'squint') {
          irisGrad.addColorStop(0, '#1C140C');
          irisGrad.addColorStop(0.55, '#92400E');
          irisGrad.addColorStop(0.92, '#451A03');
          irisGrad.addColorStop(1, '#1C1917');
        } else if (state === 'shock') {
          irisGrad.addColorStop(0, '#1A0808');
          irisGrad.addColorStop(0.55, '#DC2626');
          irisGrad.addColorStop(0.92, '#7F1D1D');
          irisGrad.addColorStop(1, '#2B0A0A');
        } else if (state === 'error') {
          irisGrad.addColorStop(0, '#111827');
          irisGrad.addColorStop(0.7, '#7F1D1D');
          irisGrad.addColorStop(1, '#1F0A0A');
        } else {
          irisGrad.addColorStop(0, '#121318');
          irisGrad.addColorStop(0.5, '#7F1D1D');
          irisGrad.addColorStop(0.84, '#991B1B');
          irisGrad.addColorStop(1, '#271215');
        }
        ctx.fillStyle = irisGrad;
        ctx.beginPath();
        ctx.arc(ix, iy, irisR, 0, Math.PI * 2);
        ctx.fill();

        // Circular ring of 8 miniature open books crafting the medium pupil/iris
        const bookCount = 8;
        const bookOrbitR = irisR * 0.64;
        const bookScale = Math.max(0.52, (irisR / 26) * 0.95);
        for (let i = 0; i < bookCount; i++) {
          const a = bookSpinRef.current + (i / bookCount) * Math.PI * 2;
          const bx = ix + Math.cos(a) * bookOrbitR;
          const by = iy + Math.sin(a) * bookOrbitR;
          drawMiniBook(
            ctx,
            bx,
            by,
            a,
            bookScale,
            state === 'connecting' || state === 'squint' ? '#D97706' : '#C81E1E',
            state === 'connecting' || state === 'squint' ? '#FDE68A' : '#3B0D0D',
          );
        }

        // Inner dark pupil
        const pupilR = irisR * (state === 'shock' ? 0.28 : 0.35);
        ctx.fillStyle = '#0D0E12';
        ctx.beginPath();
        ctx.arc(ix, iy, pupilR, 0, Math.PI * 2);
        ctx.fill();

        // Spinning dashed focus ring during loading
        if (state === 'connecting' || state === 'reading') {
          ctx.strokeStyle =
            state === 'connecting' ? 'rgba(253, 230, 138, 0.85)' : 'rgba(254, 202, 202, 0.68)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(
            ix,
            iy,
            pupilR + 3,
            -bookSpinRef.current * 2,
            -bookSpinRef.current * 2 + Math.PI * 2,
          );
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Natural dual corneal catchlights
        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.beginPath();
        ctx.ellipse(
          ix - irisR * 0.24,
          iy - irisR * 0.24,
          Math.max(1.8, irisR * 0.14),
          Math.max(1.3, irisR * 0.1),
          -0.45,
          0,
          Math.PI * 2,
        );
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.54)';
        ctx.beginPath();
        ctx.arc(ix + irisR * 0.22, iy + irisR * 0.2, Math.max(0.9, irisR * 0.055), 0, Math.PI * 2);
        ctx.fill();

        // Upper lid soft shadow
        const lidShadow = ctx.createLinearGradient(cx, topLidY, cx, topLidY + baseEyeHalfH * 0.48);
        lidShadow.addColorStop(0, 'rgba(15, 17, 21, 0.34)');
        lidShadow.addColorStop(1, 'rgba(15, 17, 21, 0)');
        ctx.fillStyle = lidShadow;
        ctx.fillRect(cx - eyeHalfW - 4, topLidY - 2, eyeHalfW * 2 + 8, baseEyeHalfH * 0.6);

        ctx.restore();

        // Outer lid outline & lashes
        ctx.save();
        traceEyePath();
        ctx.strokeStyle = 'rgba(24, 26, 31, 0.85)';
        ctx.lineWidth = Math.max(1.6, canvasW * 0.014);
        ctx.stroke();

        // Upper eyelashes curving organically outward
        const upperLashCount = 9;
        ctx.strokeStyle = 'rgba(245, 245, 244, 0.88)';
        ctx.lineCap = 'round';
        for (let i = 0; i < upperLashCount; i++) {
          const u = 0.1 + (i / (upperLashCount - 1)) * 0.8;
          const inv = 1 - u;
          const p0x = cx - eyeHalfW;
          const p1x = cx - eyeHalfW * 0.52;
          const p2x = cx + eyeHalfW * 0.52;
          const p3x = cx + eyeHalfW;
          const bx = inv ** 3 * p0x + 3 * inv ** 2 * u * p1x + 3 * inv * u ** 2 * p2x + u ** 3 * p3x;
          const by = inv ** 3 * cy + 3 * inv ** 2 * u * topLidY + 3 * inv * u ** 2 * topLidY + u ** 3 * cy;

          const spread = (u - 0.5) * 1.18;
          const len =
            baseEyeHalfH *
            (0.28 + Math.sin(u * Math.PI) * 0.26) *
            (state === 'shock' ? 1.2 : state === 'squint' ? 0.82 : 1);
          const tipX = bx + Math.sin(spread) * len;
          const tipY = by - Math.cos(spread * 0.65) * len;
          const ctrlX = bx + Math.sin(spread * 0.5) * len * 0.45;
          const ctrlY = by - len * 0.42;

          ctx.lineWidth = Math.max(1.0, canvasW * 0.0092);
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.stroke();
        }

        // Delicate lower eyelashes
        const lowerLashCount = 5;
        ctx.strokeStyle = 'rgba(229, 231, 235, 0.45)';
        for (let i = 0; i < lowerLashCount; i++) {
          const u = 0.22 + (i / (lowerLashCount - 1)) * 0.56;
          const inv = 1 - u;
          const p0x = cx - eyeHalfW;
          const p1x = cx - eyeHalfW * 0.52;
          const p2x = cx + eyeHalfW * 0.52;
          const p3x = cx + eyeHalfW;
          const bx = inv ** 3 * p0x + 3 * inv ** 2 * u * p1x + 3 * inv * u ** 2 * p2x + u ** 3 * p3x;
          const by = inv ** 3 * cy + 3 * inv ** 2 * u * botLidY + 3 * inv * u ** 2 * botLidY + u ** 3 * cy;

          const spread = (u - 0.5) * 0.7;
          const len = baseEyeHalfH * 0.16;
          ctx.lineWidth = Math.max(0.85, canvasW * 0.007);
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + Math.sin(spread) * len, by + Math.cos(spread) * len);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        // Closed eyelids: peaceful downward arc (thinking) vs cheerful upward arch (wink/smile)
        const isHappy = state === 'wink';
        ctx.save();
        ctx.strokeStyle = isHappy ? 'rgba(110, 231, 183, 0.92)' : 'rgba(245, 245, 244, 0.78)';
        ctx.lineWidth = Math.max(2.0, canvasW * 0.017);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - eyeHalfW * 0.95, cy + (isHappy ? 4 : -1));
        ctx.quadraticCurveTo(
          cx,
          cy + (isHappy ? -baseEyeHalfH * 0.42 : baseEyeHalfH * 0.3),
          cx + eyeHalfW * 0.95,
          cy + (isHappy ? 4 : -1),
        );
        ctx.stroke();

        // Resting lashes along the curved lid
        const lashCount = 7;
        ctx.lineWidth = Math.max(1.0, canvasW * 0.0085);
        ctx.strokeStyle = isHappy ? 'rgba(167, 243, 208, 0.72)' : 'rgba(229, 231, 235, 0.62)';
        for (let i = 0; i < lashCount; i++) {
          const u = 0.14 + (i / (lashCount - 1)) * 0.72;
          const x = cx - eyeHalfW * 0.9 + u * eyeHalfW * 1.8;
          const arcY = cy + Math.sin(u * Math.PI) * (isHappy ? -baseEyeHalfH * 0.2 : baseEyeHalfH * 0.15);
          const fan = (u - 0.5) * 0.68;
          const len = baseEyeHalfH * (0.28 + Math.sin(u * Math.PI) * 0.16);
          ctx.beginPath();
          ctx.moveTo(x, arcY);
          ctx.lineTo(
            x + Math.sin(fan) * len * 0.75,
            arcY + (isHappy ? -Math.cos(fan) * len : Math.cos(fan) * len),
          );
          ctx.stroke();
        }
        ctx.restore();
      }

      // Outer dashed spinning halo while loading
      if (state === 'connecting') {
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 230, 138, 0.4)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.ellipse(
          cx,
          cy,
          eyeHalfW * 1.12,
          baseEyeHalfH * 1.52,
          0,
          bookSpinRef.current,
          bookSpinRef.current + Math.PI * 2,
        );
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Real-time pulse line BENEATH the eye (or crisp countdown numbers 3 · 2 · 1 when recording!)
      const pulseY = canvasH * 0.87;
      if (countdown !== null) {
        ctx.save();
        ctx.fillStyle = '#F87171';
        ctx.font = `700 ${Math.round(canvasH * 0.23)}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(countdown), cx, pulseY);
        ctx.restore();
      } else {
        const pulseHalfW = canvasW * 0.43;
        const waveHeight =
          state === 'speaking'
            ? Math.max(5.5, amp * (canvasH * 0.17))
            : state === 'listening'
              ? Math.max(3, amp * (canvasH * 0.13))
              : state === 'connecting'
                ? 4.4
                : state === 'shock'
                  ? 5.8
                  : state === 'reading'
                    ? 3.2
                    : state === 'squint'
                      ? 2.2
                      : state === 'thinking'
                        ? 1.8
                        : 0.9;

        ctx.save();
        ctx.beginPath();
        const samples = 56;
        for (let i = 0; i <= samples; i++) {
          const p = i / samples;
          const x = cx - pulseHalfW + p * pulseHalfW * 2;
          const envelope = Math.sin(p * Math.PI);
          let dy = 0;
          if (state === 'speaking') {
            dy =
              (Math.sin(p * Math.PI * 8 - t * 2.8) * 0.65 +
                Math.sin(p * Math.PI * 14 + t * 1.7) * 0.35) *
              waveHeight *
              envelope;
          } else if (state === 'listening') {
            dy = Math.sin(p * Math.PI * 6 - t * 1.9) * waveHeight * envelope;
          } else if (state === 'connecting') {
            dy = Math.sin(p * Math.PI * 5 - t * 2.7) * waveHeight * envelope;
          } else if (state === 'shock') {
            dy = Math.sin(p * Math.PI * 10 - t * 3.4) * waveHeight * envelope * 0.85;
          } else if (state === 'reading' || state === 'squint') {
            dy = Math.sin(p * Math.PI * 4 - t * 1.6) * waveHeight * envelope;
          } else if (state === 'thinking') {
            dy = Math.sin(p * Math.PI * 3 - t * 0.9) * waveHeight * envelope;
          }
          if (i === 0) ctx.moveTo(x, pulseY + dy);
          else ctx.lineTo(x, pulseY + dy);
        }
        ctx.strokeStyle =
          state === 'speaking'
            ? '#F87171'
            : state === 'connecting' || state === 'squint'
              ? '#FBBF24'
              : state === 'wink'
                ? '#34D399'
                : state === 'shock'
                  ? '#EF4444'
                  : state === 'listening'
                    ? 'rgba(254, 202, 202, 0.88)'
                    : 'rgba(148, 163, 184, 0.4)';
        ctx.lineWidth = state === 'speaking' ? 2.4 : 1.6;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [state, amplitudeRef, canvasW, canvasH, countdown]);

  const statusText =
    countdown !== null
      ? 'Get ready to speak...'
      : label ||
        (state === 'connecting' && teacherName
          ? `Loading, ${teacherName}...`
          : STATE_LABELS[state]);

  if (compact) {
    return (
      <div className="flex items-center gap-2.5 min-w-0">
        <canvas
          ref={canvasRef}
          style={{ width: canvasW, height: canvasH }}
          aria-label={`RedPen Live eye is ${statusText}`}
          className="shrink-0"
        />
        <div className="min-w-0">
          <div className="text-xs font-semibold text-white whitespace-nowrap truncate">
            {statusText}
          </div>
          <div className="text-[11px] text-neutral-400 whitespace-nowrap">
            {countdown !== null ? 'Recording starts after 1' : STATE_SUBTITLES[state]}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <canvas
        ref={canvasRef}
        style={{ width: canvasW, height: canvasH }}
        aria-label={`RedPen Live eye is ${statusText}`}
        className="shrink-0"
      />
      <span className="text-xs font-semibold tracking-wide text-neutral-100">{statusText}</span>
      <span className="text-[11px] text-neutral-400">
        {countdown !== null ? 'Listening starts after 1' : STATE_SUBTITLES[state]}
      </span>
    </div>
  );
}
