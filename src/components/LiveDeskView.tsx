import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  SwitchCamera,
  Upload,
  Sparkles,
  Loader2,
  Send,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import type { GradeRecord, GuideTarget, OrbState, RubricData, TranscriptEntry } from '../types.ts';
import { VoiceOrb } from './VoiceOrb.tsx';
import { QUICK_VOICE_PROMPTS } from '../data/blueprintData.ts';
import { EYE_PHRASES } from '../data/eyePhrases.ts';
import {
  GaplessPcmPlayer,
  computeRmsLevel,
  downsampleTo16k,
  float32ToPcm16Base64,
} from '../utils/audioPcm.ts';

interface LiveDeskViewProps {
  rubric: RubricData | null;
  systemInstructions: string;
  voiceName: string;
  teacherName: string;
  grades: Record<string, GradeRecord>;
  transcript: TranscriptEntry[];
  isLiveActive: boolean;
  connectSignal: number;
  disconnectSignal: number;
  gradeSignal: number;
  guideTarget: GuideTarget;
  onEyeEvent: (state: OrbState, message?: string, speakAloud?: boolean) => void;
  onLiveStateChange: (active: boolean) => void;
  onUpsertGrade: (record: GradeRecord) => void;
  onAddTranscript: (entry: Omit<TranscriptEntry, 'id' | 'timestamp'>) => void;
  onOpenMarks: () => void;
}

export function LiveDeskView({
  rubric,
  systemInstructions,
  voiceName,
  teacherName,
  grades,
  transcript,
  isLiveActive,
  connectSignal,
  disconnectSignal,
  gradeSignal,
  guideTarget,
  onEyeEvent,
  onLiveStateChange,
  onUpsertGrade,
  onAddTranscript,
  onOpenMarks,
}: LiveDeskViewProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isMuted, setIsMuted] = useState(false);
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [gradingFrame, setGradingFrame] = useState(false);
  const [selectedQuestionIdx, setSelectedQuestionIdx] = useState(0);
  const [textInput, setTextInput] = useState('');
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [framesSent, setFramesSent] = useState(0);
  const [lastLiveStatus, setLastLiveStatus] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const frameIntervalRef = useRef<number | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const playerRef = useRef<GaplessPcmPlayer | null>(null);
  const amplitudeRef = useRef(0);
  const isMutedRef = useRef(false);
  const orbStateRef = useRef<OrbState>('idle');
  const activeQuestionRef = useRef<string>('');
  const lastCapturedDataUrlRef = useRef<string | undefined>(undefined);
  const uploadedBase64Ref = useRef<string | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const gradesRef = useRef(grades);
  const lastConnectSignalRef = useRef(connectSignal);
  const lastDisconnectSignalRef = useRef(disconnectSignal);
  const lastGradeSignalRef = useRef(gradeSignal);

  const questions = rubric?.questions ?? [];
  const activeQuestion = questions[selectedQuestionIdx] ?? null;

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    orbStateRef.current = orbState;
  }, [orbState]);

  useEffect(() => {
    activeQuestionRef.current = activeQuestion?.questionNumber ?? '';
  }, [activeQuestion]);

  useEffect(() => {
    gradesRef.current = grades;
  }, [grades]);

  // Smooth amplitude ticker syncing the orb with Gemini 24kHz audio output when speaking
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (playerRef.current?.isPlaying) {
        amplitudeRef.current = playerRef.current.getOutputLevel();
      } else if (orbStateRef.current === 'idle') {
        amplitudeRef.current *= 0.85;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      setCameraError(null);
      setUploadedPreviewUrl(null);
      uploadedBase64Ref.current = null;

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is not available in this browser. Upload a script photo below to test grading.');
        return false;
      }

      stopCamera();
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any available video device
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Camera permission denied.';
        setCameraError(`${msg} You can still upload a script photo to test grading.`);
        return false;
      }
    },
    [facingMode, stopCamera],
  );

  const captureFrameBase64 = useCallback((): { base64: string; dataUrl: string } | null => {
    if (uploadedBase64Ref.current && uploadedPreviewUrl) {
      lastCapturedDataUrlRef.current = uploadedPreviewUrl;
      return { base64: uploadedBase64Ref.current, dataUrl: uploadedPreviewUrl };
    }
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return null;

    let canvas = captureCanvasRef.current;
    if (!canvas) {
      canvas = document.createElement('canvas');
      captureCanvasRef.current = canvas;
    }

    const targetWidth = 768;
    const scale = Math.min(1, targetWidth / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.74);
    const base64 = dataUrl.split(',')[1];
    lastCapturedDataUrlRef.current = dataUrl;
    return { base64, dataUrl };
  }, [uploadedPreviewUrl]);

  const stopLiveSession = useCallback(() => {
    if (frameIntervalRef.current !== null) {
      window.clearInterval(frameIntervalRef.current);
      frameIntervalRef.current = null;
    }
    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      micProcessorRef.current.onaudioprocess = null;
      micProcessorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== 'closed') {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    playerRef.current?.interrupt();
    onLiveStateChange(false);
    setOrbState('idle');
    setLastLiveStatus('');
  }, [onLiveStateChange]);

  const startLiveSession = useCallback(async () => {
    setSessionError(null);
    setOrbState('connecting');
    const displayName = teacherName.trim();
    const loadingText = EYE_PHRASES.loading(displayName);
    setLastLiveStatus(displayName ? `Loading, ${displayName}...` : 'Thinking...');
    onEyeEvent('connecting', loadingText, true);

    if (!cameraActive && !uploadedPreviewUrl) {
      await startCamera(facingMode);
    }

    if (!playerRef.current) {
      playerRef.current = new GaplessPcmPlayer();
    }
    playerRef.current.ensureContext();

    // Open microphone for bidirectional 16kHz PCM audio
    let micStream: MediaStream | null = null;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      micStreamRef.current = micStream;
    } catch {
      setSessionError('Microphone unavailable. You can still type voice commands and stream camera frames.');
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live`);
    wsRef.current = ws;

    ws.onopen = () => {
      const existingGradesPayload = Object.values(gradesRef.current).map((g) => ({
        questionNumber: g.questionNumber,
        awardedMarks: g.awardedMarks,
        maxMarks: g.maxMarks,
        status: g.status,
        learnerAnswer: g.learnerAnswer,
        reasoning: g.reasoning,
        alternativeUsed: g.alternativeUsed,
        alternativeNote: g.alternativeNote,
        frameBase64: g.snapshotDataUrl?.includes(',') ? g.snapshotDataUrl.split(',')[1] : undefined,
        timestamp: g.timestamp,
      }));

      ws.send(
        JSON.stringify({
          type: 'start',
          rubric,
          systemInstructions,
          voiceName,
          teacherName: teacherName.trim(),
          existingGrades: existingGradesPayload,
        }),
      );

      // Start 1 FPS camera frame streaming
      frameIntervalRef.current = window.setInterval(() => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const captured = captureFrameBase64();
        if (captured) {
          ws.send(JSON.stringify({ type: 'video', data: captured.base64 }));
          setFramesSent((c) => c + 1);
        }
      }, 1000);

      // Capture mic audio as 16kHz PCM16
      if (micStream) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const inputCtx = new AudioCtx({ sampleRate: 16000 });
        inputAudioCtxRef.current = inputCtx;
        const source = inputCtx.createMediaStreamSource(micStream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        micProcessorRef.current = processor;

        source.connect(processor);
        processor.connect(inputCtx.destination);

        processor.onaudioprocess = (event) => {
          if (ws.readyState !== WebSocket.OPEN || isMutedRef.current) return;
          const rawSamples = event.inputBuffer.getChannelData(0);
          const level = computeRmsLevel(rawSamples);
          if (!playerRef.current?.isPlaying && orbStateRef.current === 'listening') {
            amplitudeRef.current = level;
          }
          const downsampled = downsampleTo16k(rawSamples, inputCtx.sampleRate);
          const base64Pcm = float32ToPcm16Base64(downsampled);
          ws.send(JSON.stringify({ type: 'audio', data: base64Pcm }));
        };
      }
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      if (type === 'ready') {
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
        onLiveStateChange(true);
        setOrbState('listening');
        setLastLiveStatus(`Live voice active · ${String(msg.voiceName || voiceName)}`);
        // Push an initial frame immediately so Gemini sees the desk right away
        const firstFrame = captureFrameBase64();
        if (firstFrame && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'video', data: firstFrame.base64 }));
          setFramesSent((c) => c + 1);
        }
      } else if (type === 'audio' && typeof msg.data === 'string') {
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
        playerRef.current?.playBase64Chunk(msg.data, (playing) => {
          if (playing) setOrbState('speaking');
          else if (wsRef.current?.readyState === WebSocket.OPEN) setOrbState('listening');
        });
      } else if (type === 'interrupted') {
        playerRef.current?.interrupt();
        setOrbState('listening');
      } else if (type === 'turnComplete') {
        if (!playerRef.current?.isPlaying) {
          setOrbState('listening');
        }
      } else if (type === 'transcript') {
        const speaker = msg.speaker === 'teacher' ? 'teacher' : 'assistant';
        const text = String(msg.text || '').trim();
        if (text) {
          onAddTranscript({ speaker, text, questionRef: activeQuestionRef.current || undefined });
        }
      } else if (type === 'gradeRecorded' && msg.record) {
        const rec = msg.record as Omit<GradeRecord, 'snapshotDataUrl'>;
        const freshFrame = captureFrameBase64()?.dataUrl || lastCapturedDataUrlRef.current;
        onUpsertGrade({
          ...rec,
          snapshotDataUrl: freshFrame,
        });
        if (rec.alternativeUsed) {
          setOrbState('shock');
          window.setTimeout(() => {
            setOrbState((prev) => (prev === 'shock' ? (playerRef.current?.isPlaying ? 'speaking' : 'listening') : prev));
          }, 1800);
        }
        if (questions.length > 0) {
          const matchIdx = questions.findIndex(
            (q) => q.questionNumber.toLowerCase() === rec.questionNumber.toLowerCase(),
          );
          if (matchIdx >= 0) setSelectedQuestionIdx(matchIdx);
        }
      } else if (type === 'recheckFocus' && typeof msg.questionNumber === 'string') {
        const qn = msg.questionNumber;
        setOrbState('thinking');
        onAddTranscript({
          speaker: 'system',
          text: `Rechecking saved evidence for Question ${qn}...`,
          questionRef: qn,
        });
        const matchIdx = questions.findIndex(
          (q) => q.questionNumber.toLowerCase() === qn.toLowerCase(),
        );
        if (matchIdx >= 0) setSelectedQuestionIdx(matchIdx);
      } else if (type === 'error') {
        setSessionError(String(msg.message || 'Live voice session encountered an error.'));
        setOrbState('error');
        onLiveStateChange(false);
      } else if (type === 'closed') {
        if (wsRef.current === ws) {
          stopLiveSession();
        }
      }
    };

    ws.onerror = () => {
      setSessionError('Could not connect to the live voice server. Try Snap & Grade while retrying.');
      setOrbState('error');
      onLiveStateChange(false);
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        if (frameIntervalRef.current !== null) {
          window.clearInterval(frameIntervalRef.current);
          frameIntervalRef.current = null;
        }
        onLiveStateChange(false);
        setOrbState((prev) => (prev === 'error' ? 'error' : 'idle'));
      }
    };
  }, [
    cameraActive,
    uploadedPreviewUrl,
    startCamera,
    facingMode,
    rubric,
    systemInstructions,
    voiceName,
    teacherName,
    captureFrameBase64,
    onLiveStateChange,
    onAddTranscript,
    onUpsertGrade,
    onEyeEvent,
    questions,
    stopLiveSession,
  ]);

  // Respond to Header primary CTA signals
  useEffect(() => {
    if (connectSignal !== lastConnectSignalRef.current) {
      lastConnectSignalRef.current = connectSignal;
      startLiveSession();
    }
  }, [connectSignal, startLiveSession]);

  useEffect(() => {
    if (disconnectSignal !== lastDisconnectSignalRef.current) {
      lastDisconnectSignalRef.current = disconnectSignal;
      stopLiveSession();
    }
  }, [disconnectSignal, stopLiveSession]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopLiveSession();
      stopCamera();
      playerRef.current?.dispose();
    };
  }, [stopLiveSession, stopCamera]);

  const handleSnapAndGrade = async () => {
    setSessionError(null);
    let captured = captureFrameBase64();
    if (!captured) {
      const ok = await startCamera(facingMode);
      if (ok) {
        window.setTimeout(() => handleSnapAndGrade(), 650);
      } else {
        setSessionError('Start the camera or upload a photo of a handwritten answer first.');
      }
      return;
    }

    setGradingFrame(true);
    setOrbState('reading');
    onEyeEvent('reading', EYE_PHRASES.reading());
    try {
      const response = await fetch('/api/grade-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: captured.base64,
          mimeType: 'image/jpeg',
          rubric,
          targetQuestionNumber: activeQuestion?.questionNumber || undefined,
          systemInstructions,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not grade this frame.');
      }

      // Check for blurry lens / missing handwriting before grading
      if (data.handwritingDetected === false) {
        const warning = EYE_PHRASES.lensDirty();
        setOrbState('squint');
        onEyeEvent('squint', warning, true);
        onAddTranscript({
          speaker: 'assistant',
          text: `${warning}${data.visibilityIssue ? ` (${String(data.visibilityIssue)})` : ''}`,
        });
        return;
      }

      const record: GradeRecord = {
        questionNumber: String(data.questionNumber || activeQuestion?.questionNumber || '1'),
        awardedMarks: Number(data.awardedMarks) || 0,
        maxMarks: Number(data.maxMarks) || activeQuestion?.maxMarks || 1,
        status: data.status || 'correct',
        learnerAnswer: String(data.learnerAnswer || ''),
        reasoning: String(data.reasoning || ''),
        alternativeUsed: Boolean(data.alternativeUsed),
        alternativeNote: data.alternativeNote ? String(data.alternativeNote) : undefined,
        snapshotDataUrl: captured.dataUrl,
        timestamp: new Date().toISOString(),
      };
      onUpsertGrade(record);

      const spoken = String(data.spokenSummary || record.reasoning);
      onAddTranscript({
        speaker: 'assistant',
        text: `Q${record.questionNumber}: ${record.awardedMarks}/${record.maxMarks} — ${spoken}`,
        questionRef: record.questionNumber,
      });

      const celebrationState: OrbState = record.alternativeUsed
        ? 'shock'
        : record.awardedMarks >= record.maxMarks
          ? 'wink'
          : 'speaking';
      setOrbState(celebrationState);
      onEyeEvent(celebrationState, `Q${record.questionNumber}: ${record.awardedMarks}/${record.maxMarks} — ${spoken}`, !isLiveActive);
      if (record.alternativeUsed || record.awardedMarks >= record.maxMarks) {
        window.setTimeout(() => {
          setOrbState(isLiveActive ? 'listening' : 'idle');
        }, 1800);
      }
    } catch (e) {
      setSessionError(e instanceof Error ? e.message : 'Frame grading failed.');
      setOrbState(isLiveActive ? 'listening' : 'error');
    } finally {
      setGradingFrame(false);
    }
  };

  useEffect(() => {
    if (gradeSignal !== lastGradeSignalRef.current) {
      lastGradeSignalRef.current = gradeSignal;
      handleSnapAndGrade();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gradeSignal]);

  const handleSendPrompt = (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setTextInput('');

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
      setOrbState('thinking');
    } else {
      // If user asks to recheck a question while Live WS isn't running, hit REST /api/recheck!
      const match = trimmed.match(/(\d+(?:\.\d+)?)/);
      const qn = match ? match[1] : activeQuestion?.questionNumber;
      if (qn) {
        handleRestRecheck(qn, trimmed);
      } else {
        setSessionError('Start the live voice session or mention a question number (e.g., "Recheck Question 1.1") to ask aloud.');
      }
    }
  };

  const handleRestRecheck = async (questionNumber: string, teacherPrompt: string) => {
    const prev = gradesRef.current[questionNumber];
    const imageBase64 =
      prev?.snapshotDataUrl?.includes(',')
        ? prev.snapshotDataUrl.split(',')[1]
        : captureFrameBase64()?.base64;

    onAddTranscript({ speaker: 'teacher', text: teacherPrompt, questionRef: questionNumber });
    setOrbState('thinking');
    setGradingFrame(true);
    try {
      const response = await fetch('/api/recheck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          rubric,
          questionNumber,
          previousGrade: prev,
          teacherPrompt,
          systemInstructions,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Recheck failed.');

      const updated: GradeRecord = {
        questionNumber: String(data.questionNumber || questionNumber),
        awardedMarks: Number(data.awardedMarks) || 0,
        maxMarks: Number(data.maxMarks) || prev?.maxMarks || 1,
        status: data.status || 'recheck',
        learnerAnswer: String(data.learnerAnswer || prev?.learnerAnswer || ''),
        reasoning: String(data.reasoning || ''),
        alternativeUsed: Boolean(data.alternativeUsed),
        alternativeNote: data.alternativeNote ? String(data.alternativeNote) : undefined,
        snapshotDataUrl: prev?.snapshotDataUrl || lastCapturedDataUrlRef.current,
        timestamp: new Date().toISOString(),
      };
      onUpsertGrade(updated);

      const spoken = String(data.spokenSummary || updated.reasoning);
      onAddTranscript({
        speaker: 'assistant',
        text: `Recheck Q${updated.questionNumber}: ${updated.awardedMarks}/${updated.maxMarks} — ${spoken}`,
        questionRef: updated.questionNumber,
      });

      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(spoken);
        utter.onstart = () => setOrbState('speaking');
        utter.onend = () => setOrbState('idle');
        window.speechSynthesis.speak(utter);
      } else {
        setOrbState('idle');
      }
    } catch (e) {
      setSessionError(e instanceof Error ? e.message : 'Recheck failed.');
      setOrbState('error');
    } finally {
      setGradingFrame(false);
    }
  };

  const handlePhotoUpload = (file: File | undefined) => {
    if (!file) return;
    stopCamera();
    setCameraError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1];
      setUploadedPreviewUrl(dataUrl);
      uploadedBase64Ref.current = base64;
      lastCapturedDataUrlRef.current = dataUrl;
      if (wsRef.current?.readyState === WebSocket.OPEN && base64) {
        wsRef.current.send(JSON.stringify({ type: 'video', data: base64 }));
        setFramesSent((c) => c + 1);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAdjustMark = (qNum: string, delta: number, maxMarks: number) => {
    const existing = grades[qNum];
    const nextVal = Math.max(0, Math.min(maxMarks, (existing?.awardedMarks ?? 0) + delta));
    onUpsertGrade({
      questionNumber: qNum,
      awardedMarks: nextVal,
      maxMarks,
      status:
        nextVal === maxMarks
          ? existing?.alternativeUsed
            ? 'alternative'
            : 'correct'
          : nextVal > 0
            ? 'partial'
            : 'incorrect',
      learnerAnswer: existing?.learnerAnswer ?? 'Teacher manual mark',
      reasoning: existing?.reasoning ?? 'Adjusted manually with red pen.',
      alternativeUsed: existing?.alternativeUsed ?? false,
      alternativeNote: existing?.alternativeNote,
      teacherOverride: true,
      snapshotDataUrl: existing?.snapshotDataUrl ?? lastCapturedDataUrlRef.current,
      timestamp: new Date().toISOString(),
    });
  };

  const handleFlipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    startCamera(next);
  };

  const totalAwarded = Object.values(grades).reduce((sum, g) => sum + (Number(g.awardedMarks) || 0), 0);
  const totalPossible =
    rubric?.totalMarks || Object.values(grades).reduce((sum, g) => sum + (Number(g.maxMarks) || 0), 0);

  const activeGrade = activeQuestion ? grades[activeQuestion.questionNumber] : undefined;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-24 md:pb-10">
      {sessionError && (
        <div className="mb-4 flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="flex-1">{sessionError}</span>
          <button
            type="button"
            onClick={() => setSessionError(null)}
            className="text-xs font-semibold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Two-zone studio desk: 60% camera stage + 40% active rubric & transcript deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Left Zone: Live Camera Optics + Acoustic Voice Orb */}
        <div className="lg:col-span-7 space-y-4">
          <div
            className={`relative bg-[#0F1115] rounded-2xl overflow-hidden border transition-all ${
              guideTarget === 'camera-stage'
                ? 'border-[#C81E1E] ring-4 ring-[#C81E1E]/30'
                : 'border-[#232730]'
            }`}
          >
            {/* Viewfinder surface */}
            <div className="relative aspect-[4/3] sm:aspect-[16/10] w-full flex items-center justify-center bg-[#0F1115]">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />
              {uploadedPreviewUrl && !cameraActive && (
                <img
                  src={uploadedPreviewUrl}
                  alt="Uploaded learner script page"
                  className="w-full h-full object-contain bg-[#0F1115]"
                />
              )}

              {/* Subtle A4 corner alignment guides when streaming */}
              {(cameraActive || uploadedPreviewUrl) && (
                <div className="pointer-events-none absolute inset-5 sm:inset-8">
                  <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-white/55 rounded-tl-sm" />
                  <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-white/55 rounded-tr-sm" />
                  <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-white/55 rounded-bl-sm" />
                  <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-white/55 rounded-br-sm" />
                </div>
              )}

              {/* Empty camera idle prompt */}
              {!cameraActive && !uploadedPreviewUrl && (
                <div className="px-6 text-center max-w-sm">
                  <Camera className="w-8 h-8 text-neutral-400 mx-auto mb-3" strokeWidth={1.6} />
                  <p className="text-sm font-semibold text-white">
                    Point your camera at a learner script
                  </p>
                  <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed">
                    Mount your phone on a flexible stand pointing straight down, or upload a photo of a handwritten answer to test immediately.
                  </p>
                  {cameraError && (
                    <p className="mt-3 text-xs text-red-300 leading-relaxed">{cameraError}</p>
                  )}
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => startCamera(facingMode)}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-[#C81E1E] text-white text-xs sm:text-sm font-semibold hover:bg-[#9B1C1C] transition-colors cursor-pointer"
                    >
                      Enable Camera
                    </button>
                    <label className="min-h-[44px] px-4 py-2 rounded-lg bg-white/10 text-white text-xs sm:text-sm font-medium hover:bg-white/20 transition-colors cursor-pointer inline-flex items-center gap-1.5">
                      <Upload className="w-4 h-4" />
                      Upload Script Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handlePhotoUpload(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Minimal top overlay scrim */}
              {(cameraActive || uploadedPreviewUrl) && (
                <div className="absolute top-0 inset-x-0 p-3 bg-gradient-to-b from-black/70 to-transparent flex items-center justify-between gap-3">
                  <div className="text-xs text-neutral-100 font-medium truncate">
                    {isLiveActive
                      ? lastLiveStatus || 'Live voice active'
                      : cameraActive
                        ? 'Camera preview'
                        : 'Script photo loaded'}
                    {isLiveActive && framesSent > 0 && (
                      <span className="font-mono text-neutral-300 ml-2 tabular-nums">
                        · {framesSent} frames
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {cameraActive && (
                      <button
                        type="button"
                        onClick={handleFlipCamera}
                        aria-label="Switch front or rear camera"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/75 cursor-pointer"
                      >
                        <SwitchCamera className="w-4 h-4" />
                      </button>
                    )}
                    <label
                      aria-label="Upload a still script photo"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/75 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handlePhotoUpload(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {cameraActive && (
                      <button
                        type="button"
                        onClick={stopCamera}
                        aria-label="Stop camera"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-black/50 text-white hover:bg-black/75 cursor-pointer"
                      >
                        <CameraOff className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom studio control strip anchored with Book-Iris Eye Companion */}
            <div className="px-4 py-3 bg-[#171A21] border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              <VoiceOrb
                state={orbState}
                amplitudeRef={amplitudeRef}
                size={56}
                compact
                teacherName={teacherName.trim() || undefined}
              />

              <div className="flex items-center gap-2">
                {isLiveActive && (
                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                    className={`min-h-[42px] px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      isMuted
                        ? 'bg-amber-600/25 text-amber-200 border border-amber-500/40'
                        : 'bg-white/10 text-white hover:bg-white/15'
                    }`}
                  >
                    {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>{isMuted ? 'Muted' : 'Mic On'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSnapAndGrade}
                  disabled={gradingFrame}
                  className={`min-h-[42px] px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-white text-[#181A1F] text-xs font-semibold hover:bg-neutral-200 disabled:opacity-50 transition-all whitespace-nowrap cursor-pointer ${
                    guideTarget === 'grade-button' ? 'ring-4 ring-[#C81E1E]/50' : ''
                  }`}
                >
                  {gradingFrame ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-[#C81E1E]" />
                  )}
                  <span>{gradingFrame ? 'Grading...' : 'Grade Frame'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => (isLiveActive ? stopLiveSession() : startLiveSession())}
                  className={`min-h-[42px] px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isLiveActive
                      ? 'bg-[#2E323B] text-white hover:bg-[#3B404C]'
                      : 'bg-[#C81E1E] text-white hover:bg-[#9B1C1C]'
                  }`}
                >
                  <Volume2 className="w-4 h-4" />
                  <span>{isLiveActive ? 'Stop Voice' : 'Live Voice'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* One-tap voice command chips */}
          <div className="flex flex-wrap items-center gap-2">
            {QUICK_VOICE_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleSendPrompt(q)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E2E3DC] bg-white text-xs font-medium text-[#181A1F] hover:border-[#C81E1E] hover:text-[#9B1C1C] transition-colors cursor-pointer"
              >
                &ldquo;{q}&rdquo;
              </button>
            ))}
          </div>
        </div>

        {/* Right Zone: Active Question Rubric + Running Total + Live Transcript */}
        <div className="lg:col-span-5 space-y-4">
          {/* Running score & active question card */}
          <div className="bg-white border border-[#E2E3DC] rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E2E3DC]">
              <div>
                <div className="text-xs text-[#565C68]">Running Script Score</div>
                <div className="font-mono text-2xl font-semibold text-[#181A1F] tabular-nums leading-tight mt-0.5">
                  {totalAwarded}
                  <span className="text-base font-normal text-[#565C68]">
                    {totalPossible > 0 ? ` / ${totalPossible}` : ' marks'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenMarks}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E3DC] text-xs font-semibold text-[#181A1F] hover:bg-[#F6F6F2] whitespace-nowrap cursor-pointer"
              >
                Marks Sheet ({Object.keys(grades).length})
              </button>
            </div>

            {activeQuestion ? (
              <div className="pt-3.5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-sm font-semibold text-[#C81E1E]">
                      Question {activeQuestion.questionNumber}
                    </span>
                    <span className="text-xs text-[#565C68] tabular-nums">
                      · {activeQuestion.maxMarks} mk
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={selectedQuestionIdx === 0}
                      onClick={() => setSelectedQuestionIdx((i) => Math.max(0, i - 1))}
                      aria-label="Previous question"
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#E2E3DC] text-[#181A1F] disabled:opacity-35 hover:bg-[#F6F6F2] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={selectedQuestionIdx >= questions.length - 1}
                      onClick={() =>
                        setSelectedQuestionIdx((i) => Math.min(questions.length - 1, i + 1))
                      }
                      aria-label="Next question"
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-[#E2E3DC] text-[#181A1F] disabled:opacity-35 hover:bg-[#F6F6F2] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <p className="text-sm text-[#181A1F] leading-snug">{activeQuestion.questionText}</p>
                <p className="mt-2 text-xs text-[#565C68] bg-[#F6F6F2] rounded-lg px-3 py-2 leading-relaxed">
                  <span className="font-semibold text-[#181A1F]">Memo: </span>
                  {activeQuestion.memoAnswer}
                </p>

                {/* Red-pen manual override strip */}
                <div className="mt-3 pt-3 border-t border-[#E2E3DC] flex items-center justify-between gap-2">
                  <div className="text-xs">
                    {activeGrade ? (
                      <span
                        className={`font-semibold ${
                          activeGrade.status === 'alternative' || activeGrade.status === 'correct'
                            ? 'text-[#047857]'
                            : activeGrade.status === 'partial'
                              ? 'text-[#B45309]'
                              : 'text-[#C81E1E]'
                        }`}
                      >
                        {activeGrade.awardedMarks}/{activeGrade.maxMarks} ·{' '}
                        {activeGrade.alternativeUsed
                          ? 'Alternative method accepted'
                          : activeGrade.teacherOverride
                            ? 'Teacher override'
                            : activeGrade.status}
                      </span>
                    ) : (
                      <span className="text-[#565C68]">Not yet marked</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleAdjustMark(activeQuestion.questionNumber, -0.5, activeQuestion.maxMarks)
                      }
                      className="min-h-[34px] px-2.5 rounded-lg border border-[#E2E3DC] text-xs font-mono font-semibold text-[#181A1F] hover:bg-[#F6F6F2] cursor-pointer"
                    >
                      −0.5
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleAdjustMark(activeQuestion.questionNumber, 0.5, activeQuestion.maxMarks)
                      }
                      className="min-h-[34px] px-2.5 rounded-lg border border-[#E2E3DC] text-xs font-mono font-semibold text-[#181A1F] hover:bg-[#F6F6F2] cursor-pointer"
                    >
                      +0.5
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleRestRecheck(
                          activeQuestion.questionNumber,
                          `Recheck Question ${activeQuestion.questionNumber} and explain your marking step by step.`,
                        )
                      }
                      aria-label={`Recheck Question ${activeQuestion.questionNumber}`}
                      className="min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-lg bg-[#FEF2F2] text-xs font-semibold text-[#9B1C1C] hover:bg-[#FEE2E2] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Recheck
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="pt-3.5 text-xs text-[#565C68] leading-relaxed">
                No rubric uploaded yet. You can still stream the camera and tap Grade Frame — upload your Question Paper &amp; Memo PDFs in Setup for exact rubric scoring.
              </p>
            )}
          </div>

          {/* Live Voice Transcript & Follow-Up Bar */}
          <div className="bg-white border border-[#E2E3DC] rounded-2xl flex flex-col h-[320px] sm:h-[360px]">
            <div className="px-4 py-3 border-b border-[#E2E3DC] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#181A1F]">Live Conversation</h2>
              <span className="text-xs text-[#565C68]">
                {transcript.length} {transcript.length === 1 ? 'turn' : 'turns'}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-sm">
              {transcript.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4">
                  <p className="text-xs font-medium text-[#181A1F]">
                    Tap Live Voice to begin hands-free grading
                  </p>
                  <p className="text-xs text-[#565C68] mt-1 leading-relaxed">
                    The assistant will greet you warmly, call out marks as you flip pages, and recheck any question when you interrupt.
                  </p>
                </div>
              ) : (
                transcript.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex flex-col ${
                      entry.speaker === 'teacher' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <span className="text-[11px] text-[#565C68] mb-0.5">
                      {entry.speaker === 'teacher'
                        ? 'You'
                        : entry.speaker === 'assistant'
                          ? 'RedPen Live'
                          : 'System'}
                      {entry.questionRef ? ` · Q${entry.questionRef}` : ''}
                    </span>
                    <div
                      className={`max-w-[90%] px-3 py-2 rounded-xl text-[13px] leading-relaxed ${
                        entry.speaker === 'teacher'
                          ? 'bg-[#181A1F] text-white'
                          : entry.speaker === 'system'
                            ? 'bg-[#FEF2F2] text-[#9B1C1B] text-xs'
                            : 'bg-[#F6F6F2] text-[#181A1F]'
                      }`}
                    >
                      {entry.text}
                    </div>
                  </div>
                ))
              )}
              <div ref={transcriptEndRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendPrompt(textInput);
              }}
              className="p-2.5 border-t border-[#E2E3DC] flex items-center gap-2"
            >
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder='Ask "Recheck Question 1.1 and explain why"'
                className="flex-1 min-w-0 min-h-[40px] px-3 rounded-lg bg-[#F6F6F2] text-sm text-[#181A1F] placeholder:text-[#8A909E] focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30"
              />
              <button
                type="submit"
                disabled={!textInput.trim()}
                aria-label="Send message to assistant"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#C81E1E] text-white hover:bg-[#9B1C1C] disabled:opacity-40 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
