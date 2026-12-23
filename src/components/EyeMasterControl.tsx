import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Mic,
  Square,
  Volume2,
  Minimize2,
  Maximize2,
  Send,
  Pencil,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import type {
  AngelBrainResponse,
  EducatorProfile,
  GuideTarget,
  NavTab,
  OrbState,
  ReferenceSource,
} from '../types.ts';
import { VoiceOrb } from './VoiceOrb.tsx';
import {
  EYE_PHRASES,
  QUICK_EYE_COMMANDS,
  formatFormalName,
  resolveEyeCommand,
} from '../data/eyePhrases.ts';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface AngelChatTurn {
  role: 'teacher' | 'angel';
  text: string;
}

interface AppSnapshot {
  activeTab: NavTab;
  hasQuestionPaper: boolean;
  hasMemo: boolean;
  rubricTitle: string | null;
  totalQuestions: number;
  totalMarks: number;
  gradedCount: number;
  currentScore: number;
  alternativeCount: number;
  isLiveActive: boolean;
}

interface EyeMasterControlProps {
  profile: EducatorProfile | null;
  appSnapshot: AppSnapshot;
  externalState: OrbState | null;
  externalMessage: string | null;
  onSaveProfile: (profile: EducatorProfile) => void;
  onNavigate: (tab: NavTab) => void;
  onSetGuideTarget: (target: GuideTarget) => void;
  onTriggerExtract: () => void;
  onTriggerGrade: () => void;
  onTriggerLive: () => void;
  onStopLive: () => void;
  onTriggerExportCsv: () => void;
  onTriggerResetScript: () => void;
  onSpeakRegister?: (speakFn: (text: string, state?: OrbState) => void) => void;
}

const TITLE_OPTIONS = ['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Prof', ''];

export function EyeMasterControl({
  profile,
  appSnapshot,
  externalState,
  externalMessage,
  onSaveProfile,
  onNavigate,
  onSetGuideTarget,
  onTriggerExtract,
  onTriggerGrade,
  onTriggerLive,
  onStopLive,
  onTriggerExportCsv,
  onTriggerResetScript,
  onSpeakRegister,
}: EyeMasterControlProps) {
  const formalName = formatFormalName(profile);
  const needsOnboarding = !profile || (!profile.surname.trim() && !profile.firstName.trim());

  const [editingProfile, setEditingProfile] = useState(false);
  const [titleInput, setTitleInput] = useState(profile?.title ?? '');
  const [firstNameInput, setFirstNameInput] = useState(profile?.firstName ?? '');
  const [surnameInput, setSurnameInput] = useState(profile?.surname ?? '');

  const [eyeState, setEyeState] = useState<OrbState>('idle');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isThinkingAi, setIsThinkingAi] = useState(false);
  const [typedQuery, setTypedQuery] = useState('');
  const [spokenLine, setSpokenLine] = useState<string>(
    needsOnboarding
      ? EYE_PHRASES.askIdentity()
      : EYE_PHRASES.askHowToHelp(formalName),
  );
  const [lastHeard, setLastHeard] = useState<string>('');
  const [collapsed, setCollapsed] = useState(false);
  const [history, setHistory] = useState<AngelChatTurn[]>([]);
  const [sources, setSources] = useState<ReferenceSource[]>([]);

  const amplitudeRef = useRef(0);
  const pulseTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const sequenceTokenRef = useRef(0);

  const stopPulse = useCallback(() => {
    if (pulseTimerRef.current !== null) {
      window.clearInterval(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    amplitudeRef.current = 0;
  }, []);

  const speakAsync = useCallback(
    (text: string, visualState: OrbState = 'speaking'): Promise<void> =>
      new Promise((resolve) => {
        stopPulse();
        setSpokenLine(text);
        setEyeState(visualState);

        if (!text || !('speechSynthesis' in window)) {
          globalThis.setTimeout(() => resolve(), Math.min(2400, Math.max(700, text.length * 36)));
          return;
        }

        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 0.86;
        utter.pitch = 1.0;

        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          stopPulse();
          resolve();
        };

        utter.onstart = () => {
          if (visualState === 'speaking' || visualState === 'idle') {
            setEyeState('speaking');
          }
          pulseTimerRef.current = window.setInterval(() => {
            amplitudeRef.current = 0.36 + Math.random() * 0.46;
          }, 85);
        };
        utter.onend = finish;
        utter.onerror = finish;

        window.speechSynthesis.speak(utter);
        // Safety resolve if browser stalls synthesis end event
        globalThis.setTimeout(finish, Math.max(4500, text.length * 95));
      }),
    [stopPulse],
  );

  const speak = useCallback(
    (text: string, visualState: OrbState = 'speaking') => {
      sequenceTokenRef.current += 1;
      if (!text) {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        stopPulse();
        setEyeState('idle');
        return;
      }
      speakAsync(text, visualState).then(() => {
        setEyeState((prev) =>
          prev === 'speaking' || prev === 'wink' || prev === 'glance' ? 'idle' : prev,
        );
      });
    },
    [speakAsync, stopPulse],
  );

  useEffect(() => {
    onSpeakRegister?.(speak);
  }, [onSpeakRegister, speak]);

  useEffect(() => {
    if (externalState) setEyeState(externalState);
  }, [externalState]);

  useEffect(() => {
    if (externalMessage) setSpokenLine(externalMessage);
  }, [externalMessage]);

  useEffect(() => {
    setTitleInput(profile?.title ?? '');
    setFirstNameInput(profile?.firstName ?? '');
    setSurnameInput(profile?.surname ?? '');
  }, [profile]);

  useEffect(() => {
    return () => {
      stopPulse();
      if (countdownTimerRef.current !== null) window.clearInterval(countdownTimerRef.current);
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [stopPulse]);

  // Angel's signature warm onboarding sequence after educator enters Title, Name & Surname!
  const runAngelIntroduction = useCallback(
    async (savedFormalName: string) => {
      const token = ++sequenceTokenRef.current;

      await speakAsync(EYE_PHRASES.angelIntro(savedFormalName), 'wink');
      if (sequenceTokenRef.current !== token) return;

      // Silent human closed-eye thinking pause (no literal vocal filler text)
      stopPulse();
      setEyeState('thinking');
      setSpokenLine(EYE_PHRASES.thinkingPause());
      await new Promise<void>((resolve) => {
        globalThis.setTimeout(resolve, 1300);
      });
      if (sequenceTokenRef.current !== token) return;

      await speakAsync(EYE_PHRASES.askHowToHelp(savedFormalName), 'speaking');
      if (sequenceTokenRef.current !== token) return;

      setEyeState('idle');
    },
    [speakAsync, stopPulse],
  );

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: EducatorProfile = {
      title: titleInput.trim(),
      firstName: firstNameInput.trim(),
      surname: surnameInput.trim(),
    };
    if (!cleaned.surname && !cleaned.firstName) return;

    onSaveProfile(cleaned);
    setEditingProfile(false);

    const newFormal = formatFormalName(cleaned);
    setHistory((prev) => [
      ...prev.slice(-6),
      { role: 'angel', text: EYE_PHRASES.angelIntro(newFormal) },
    ]);
    runAngelIntroduction(newFormal);
  };

  // Intelligent Gemini-backed command execution with instant fallback
  const executeCommand = useCallback(
    async (commandText: string) => {
      const cleanMsg = commandText.trim();
      if (!cleanMsg) return;

      setLastHeard(cleanMsg);
      setTypedQuery('');
      setSources([]);
      setIsThinkingAi(true);
      setEyeState('thinking');
      setSpokenLine(EYE_PHRASES.thinking());

      const nextHistory: AngelChatTurn[] = [...history.slice(-6), { role: 'teacher', text: cleanMsg }];
      setHistory(nextHistory);

      try {
        const res = await fetch('/api/angel/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: cleanMsg,
            formalName,
            firstName: profile?.firstName ?? '',
            appState: appSnapshot,
            history: nextHistory,
          }),
        });

        if (!res.ok) throw new Error('Brain unreachable');
        const brain = (await res.json()) as AngelBrainResponse;
        setSources(Array.isArray(brain.sources) ? brain.sources : []);

        if (brain.navigateToTab && brain.navigateToTab !== 'stay') {
          onNavigate(brain.navigateToTab);
        }
        onSetGuideTarget(brain.guideTarget === 'none' ? null : brain.guideTarget);

        if (brain.triggerAction === 'silence') {
          if ('speechSynthesis' in window) window.speechSynthesis.cancel();
          stopPulse();
          setEyeState('idle');
          setSpokenLine('Standing by quietly.');
          return;
        }

        if (brain.spokenReply) {
          setHistory((prev) => [...prev.slice(-6), { role: 'angel', text: brain.spokenReply }]);
          speak(brain.spokenReply, brain.eyeState || 'speaking');
        } else {
          setEyeState(brain.eyeState || 'idle');
        }

        if (brain.triggerAction === 'extract_rubric') {
          window.setTimeout(() => onTriggerExtract(), 250);
        } else if (brain.triggerAction === 'start_live') {
          window.setTimeout(() => onTriggerLive(), 250);
        } else if (brain.triggerAction === 'stop_live') {
          onStopLive();
        } else if (brain.triggerAction === 'grade_frame') {
          window.setTimeout(() => onTriggerGrade(), 300);
        } else if (brain.triggerAction === 'export_csv') {
          window.setTimeout(() => onTriggerExportCsv(), 300);
        } else if (brain.triggerAction === 'reset_script') {
          window.setTimeout(() => onTriggerResetScript(), 250);
        }
      } catch {
        // Resilient local fallback if network or API hiccups
        const fallback = resolveEyeCommand(cleanMsg, {
          teacherName: formalName,
          hasDocs: appSnapshot.hasQuestionPaper || appSnapshot.hasMemo,
          hasRubric: appSnapshot.totalQuestions > 0,
        });
        if (fallback.silence) {
          if ('speechSynthesis' in window) window.speechSynthesis.cancel();
          stopPulse();
          setEyeState('idle');
          setSpokenLine('Standing by quietly.');
          return;
        }
        if (fallback.tab) onNavigate(fallback.tab);
        onSetGuideTarget(fallback.guideTarget);
        if (fallback.spoken) speak(fallback.spoken, fallback.eyeState);
        if (fallback.triggerExtract) window.setTimeout(() => onTriggerExtract(), 250);
        if (fallback.triggerLive) window.setTimeout(() => onTriggerLive(), 250);
        if (fallback.triggerGrade) window.setTimeout(() => onTriggerGrade(), 300);
        if (fallback.triggerExport) window.setTimeout(() => onTriggerExportCsv(), 300);
        if (fallback.triggerReset) window.setTimeout(() => onTriggerResetScript(), 250);
      } finally {
        setIsThinkingAi(false);
      }
    },
    [
      history,
      formalName,
      profile,
      appSnapshot,
      onNavigate,
      onSetGuideTarget,
      speak,
      stopPulse,
      onTriggerExtract,
      onTriggerLive,
      onStopLive,
      onTriggerGrade,
      onTriggerExportCsv,
      onTriggerResetScript,
    ],
  );

  const beginRecognition = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!Rec) {
      setIsRecording(false);
      speak(EYE_PHRASES.noMic(), 'squint');
      return;
    }

    try {
      const recognition = new Rec();
      recognitionRef.current = recognition;
      recognition.lang = 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      setIsRecording(true);
      setEyeState('listening');
      setSpokenLine('Listening... ask Angel anything or name a feature.');

      stopPulse();
      pulseTimerRef.current = window.setInterval(() => {
        amplitudeRef.current = 0.25 + Math.random() * 0.4;
      }, 110);

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        setIsRecording(false);
        stopPulse();
        if (transcript.trim()) {
          executeCommand(transcript.trim());
        } else {
          speak(EYE_PHRASES.didNotCatch(), 'squint');
        }
      };

      recognition.onerror = () => {
        setIsRecording(false);
        stopPulse();
        speak(EYE_PHRASES.didNotCatch(), 'squint');
      };

      recognition.onend = () => {
        setIsRecording(false);
        stopPulse();
      };

      recognition.start();
    } catch {
      setIsRecording(false);
      stopPulse();
      speak(EYE_PHRASES.noMic(), 'squint');
    }
  }, [executeCommand, speak, stopPulse]);

  const handleRecordPress = () => {
    if (isRecording) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsRecording(false);
      stopPulse();
      setEyeState('idle');
      return;
    }

    if (countdown !== null) {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setCountdown(null);
      setEyeState('idle');
      return;
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    stopPulse();

    // Clean 3 -> 2 -> 1 countdown right beneath the eye
    setCountdown(3);
    setEyeState('listening');
    setSpokenLine('Recording starts in...');

    let current = 3;
    countdownTimerRef.current = window.setInterval(() => {
      current -= 1;
      if (current >= 1) {
        setCountdown(current);
      } else {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdown(null);
        beginRecognition();
      }
    }, 850);
  };

  const showOnboardingForm = needsOnboarding || editingProfile;

  if (collapsed) {
    return (
      <div className="bg-[#0F1115] border-b border-[#232730] no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <VoiceOrb
              state={eyeState}
              amplitudeRef={amplitudeRef}
              size={48}
              compact
              teacherName={formalName || undefined}
              countdown={countdown}
            />
            <span className="hidden sm:inline text-xs text-neutral-300 truncate max-w-md">
              {spokenLine}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRecordPress}
              className="min-h-[38px] px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#C81E1E] text-white text-xs font-semibold hover:bg-[#9B1C1C] transition-colors cursor-pointer"
            >
              {isRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>
                {countdown !== null ? String(countdown) : isRecording ? 'Stop' : 'Ask Angel'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand Angel"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg bg-white/10 text-neutral-200 hover:bg-white/20 cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Angel Master Control"
      className="bg-[#0F1115] border-b border-[#232730] text-white no-print"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
        <div className="relative flex flex-col items-center text-center">
          {/* Top-right compact actions */}
          <div className="absolute right-0 top-0 flex items-center gap-1">
            {!needsOnboarding && !editingProfile && (
              <button
                type="button"
                onClick={() => setEditingProfile(true)}
                aria-label="Edit educator title and name"
                className="min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-lg text-[11px] font-medium text-neutral-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span className="hidden sm:inline">{formalName}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Minimize Angel"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>

          {/* Centerpiece Book-Iris Eye (Angel) */}
          <VoiceOrb
            state={eyeState}
            amplitudeRef={amplitudeRef}
            size={140}
            teacherName={formalName || undefined}
            countdown={countdown}
          />

          {/* Angel's live spoken line */}
          <p className="mt-2.5 text-sm sm:text-[15px] font-medium text-neutral-100 max-w-xl leading-snug">
            {spokenLine}
          </p>

          {/* Grounded Siyavula / Department of Basic Education textbook citations */}
          {sources.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 max-w-2xl text-[11px] text-neutral-300">
              <span className="text-neutral-500 font-medium">Textbook references:</span>
              {sources.map((src) => {
                let host = src.url;
                try {
                  host = new URL(src.url).hostname.replace(/^www\./, '');
                } catch {
                  // keep raw
                }
                return (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-red-300 hover:text-red-200 underline underline-offset-2"
                  >
                    <span className="truncate max-w-[180px]">{src.title || host}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                );
              })}
            </div>
          )}

          {/* Blank Title + First Name + Surname greeting form */}
          {showOnboardingForm ? (
            <form
              onSubmit={handleProfileSubmit}
              className="mt-4 w-full max-w-xl bg-[#171A21] border border-white/10 rounded-2xl p-4 text-left space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-3">
                  <label htmlFor="angel-title" className="block text-[11px] font-medium text-neutral-400 mb-1">
                    Title
                  </label>
                  <select
                    id="angel-title"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg bg-[#0F1115] border border-white/15 px-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#C81E1E]"
                  >
                    <option value="">Select</option>
                    {TITLE_OPTIONS.filter(Boolean).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor="angel-first" className="block text-[11px] font-medium text-neutral-400 mb-1">
                    First Name
                  </label>
                  <input
                    id="angel-first"
                    type="text"
                    value={firstNameInput}
                    onChange={(e) => setFirstNameInput(e.target.value)}
                    placeholder="First name"
                    className="w-full min-h-[42px] rounded-lg bg-[#0F1115] border border-white/15 px-3 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-[#C81E1E]"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label htmlFor="angel-surname" className="block text-[11px] font-medium text-neutral-400 mb-1">
                    Surname
                  </label>
                  <input
                    id="angel-surname"
                    type="text"
                    value={surnameInput}
                    onChange={(e) => setSurnameInput(e.target.value)}
                    placeholder="Surname"
                    className="w-full min-h-[42px] rounded-lg bg-[#0F1115] border border-white/15 px-3 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-[#C81E1E]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => speak(EYE_PHRASES.askIdentity(), 'speaking')}
                  className="min-h-[38px] px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-neutral-300 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Hear Greeting
                </button>
                <div className="flex items-center gap-2">
                  {editingProfile && !needsOnboarding && (
                    <button
                      type="button"
                      onClick={() => setEditingProfile(false)}
                      className="min-h-[40px] px-3 rounded-lg text-xs font-medium text-neutral-300 hover:bg-white/10 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!surnameInput.trim() && !firstNameInput.trim()}
                    className="min-h-[42px] px-5 rounded-lg bg-[#C81E1E] text-white text-xs sm:text-sm font-semibold hover:bg-[#9B1C1C] disabled:opacity-40 cursor-pointer"
                  >
                    Meet Angel
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <>
              {lastHeard && countdown === null && !isRecording && (
                <p className="mt-1 text-xs text-neutral-400">
                  You said: &ldquo;{lastHeard}&rdquo;
                </p>
              )}

              {/* Primary Record & Typed Command Bar powered by Gemini Brain */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  executeCommand(typedQuery);
                }}
                className="mt-3.5 w-full max-w-xl flex flex-wrap sm:flex-nowrap items-center gap-2"
              >
                <button
                  type="button"
                  onClick={handleRecordPress}
                  disabled={isThinkingAi}
                  className="min-h-[44px] px-4 py-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C81E1E] text-white text-xs sm:text-sm font-semibold hover:bg-[#9B1C1C] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isRecording ? (
                    <Square className="w-4 h-4" />
                  ) : isThinkingAi ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                  <span>
                    {countdown !== null
                      ? `In ${countdown}`
                      : isRecording
                        ? 'Stop'
                        : 'Record'}
                  </span>
                </button>

                <input
                  type="text"
                  value={typedQuery}
                  onChange={(e) => setTypedQuery(e.target.value)}
                  placeholder="Ask Angel anything or tell her where to go..."
                  aria-label="Talk or type to Angel"
                  className="flex-1 min-w-[160px] min-h-[44px] px-3.5 rounded-xl bg-[#171A21] border border-white/15 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-[#C81E1E]"
                />

                <button
                  type="submit"
                  disabled={!typedQuery.trim() || isThinkingAi}
                  aria-label="Send to Angel"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>

              {/* Quick conversational prompts + Replay Intro */}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 max-w-2xl">
                {QUICK_EYE_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    disabled={isThinkingAi}
                    onClick={() => executeCommand(cmd)}
                    className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-medium text-neutral-300 hover:bg-white/15 hover:text-white disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    &ldquo;{cmd}&rdquo;
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => runAngelIntroduction(formalName)}
                  className="min-h-[32px] px-2.5 py-1 inline-flex items-center gap-1 rounded-lg bg-white/5 border border-white/10 text-[11px] font-medium text-neutral-300 hover:bg-white/15 hover:text-white whitespace-nowrap cursor-pointer"
                >
                  <Volume2 className="w-3 h-3" />
                  Replay Intro
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
