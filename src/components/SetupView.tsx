import { useState, useRef, useEffect, useCallback } from 'react';
import { Upload, FileText, X, Check, AlertCircle, Loader2, ArrowRight, Plus, Trash2 } from 'lucide-react';
import type { GuideTarget, OrbState, RubricData, RubricQuestion, UploadedDoc } from '../types.ts';
import { VOICE_OPTIONS } from '../data/blueprintData.ts';
import { EYE_PHRASES } from '../data/eyePhrases.ts';
import { formatBytes, readFileAsBase64 } from '../utils/audioPcm.ts';
import { VoiceOrb } from './VoiceOrb.tsx';

interface SetupViewProps {
  questionPaperDoc: UploadedDoc | null;
  memoDoc: UploadedDoc | null;
  questionPaperText: string;
  memoText: string;
  rubric: RubricData | null;
  voiceName: string;
  teacherName: string;
  guideTarget: GuideTarget;
  extractSignal: number;
  onSetGuideTarget: (target: GuideTarget) => void;
  onEyeEvent: (state: OrbState, message?: string, speakAloud?: boolean) => void;
  onSetQuestionPaperDoc: (doc: UploadedDoc | null) => void;
  onSetMemoDoc: (doc: UploadedDoc | null) => void;
  onSetQuestionPaperText: (text: string) => void;
  onSetMemoText: (text: string) => void;
  onSetRubric: (rubric: RubricData | null) => void;
  onSetVoiceName: (voice: string) => void;
  onSetTeacherName: (name: string) => void;
  onProceedToLive: () => void;
}

export function SetupView({
  questionPaperDoc,
  memoDoc,
  questionPaperText,
  memoText,
  rubric,
  voiceName,
  teacherName,
  guideTarget,
  extractSignal,
  onSetGuideTarget,
  onEyeEvent,
  onSetQuestionPaperDoc,
  onSetMemoDoc,
  onSetQuestionPaperText,
  onSetMemoText,
  onSetRubric,
  onSetVoiceName,
  onSetTeacherName,
  onProceedToLive,
}: SetupViewProps) {
  const [inputMode, setInputMode] = useState<'files' | 'text'>('files');
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<OrbState>('idle');
  const previewAmpRef = useRef(0.42);
  const lastExtractSignalRef = useRef(extractSignal);

  const qpInputRef = useRef<HTMLInputElement | null>(null);
  const memoInputRef = useRef<HTMLInputElement | null>(null);

  const handleFilePicked = async (
    file: File | undefined,
    setter: (doc: UploadedDoc | null) => void,
    otherLoaded: boolean,
  ) => {
    if (!file) return;
    setError(null);
    if (file.size > 20 * 1024 * 1024) {
      setError(`${file.name} is larger than 20 MB. Please upload a smaller PDF or photo.`);
      onEyeEvent('squint', `${file.name} is over 20 MB. Please pick a smaller PDF or photo.`, true);
      return;
    }
    try {
      const base64Data = await readFileAsBase64(file);
      setter({
        name: file.name,
        mimeType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
        size: file.size,
        base64Data,
      });
      if (otherLoaded) {
        onSetGuideTarget('extract-rubric');
        onEyeEvent('wink', EYE_PHRASES.guideExtract(), true);
      } else {
        onEyeEvent('wink', `Loaded ${file.name}. Now upload the second document.`, true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to read file.');
    }
  };

  const canExtract =
    inputMode === 'files'
      ? Boolean(questionPaperDoc || memoDoc)
      : Boolean(questionPaperText.trim() || memoText.trim());

  const handleExtractRubric = useCallback(async () => {
    if (!canExtract) {
      setError('Upload your Question Paper and Marking Memo (or paste text) before building the rubric.');
      onSetGuideTarget('upload-pdfs');
      onEyeEvent('squint', EYE_PHRASES.guideUpload(teacherName), true);
      return;
    }
    setExtracting(true);
    setError(null);
    onEyeEvent('connecting', EYE_PHRASES.thinking(), true);

    try {
      const response = await fetch('/api/rubric/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionPaperDoc: inputMode === 'files' ? questionPaperDoc : null,
          memoDoc: inputMode === 'files' ? memoDoc : null,
          questionPaperText: inputMode === 'text' ? questionPaperText : '',
          memoText: inputMode === 'text' ? memoText : '',
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not extract the rubric from your documents.');
      }
      onSetRubric(data as RubricData);
      onSetGuideTarget('open-live');
      onEyeEvent('wink', EYE_PHRASES.guideOpenLive(), true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Extraction failed.';
      setError(msg);
      onEyeEvent('shock', msg, true);
    } finally {
      setExtracting(false);
    }
  }, [
    canExtract,
    inputMode,
    questionPaperDoc,
    memoDoc,
    questionPaperText,
    memoText,
    onSetRubric,
    onSetGuideTarget,
    onEyeEvent,
    teacherName,
  ]);

  useEffect(() => {
    if (extractSignal !== lastExtractSignalRef.current) {
      lastExtractSignalRef.current = extractSignal;
      handleExtractRubric();
    }
  }, [extractSignal, handleExtractRubric]);

  const handleUpdateQuestionMark = (index: number, newMax: number) => {
    if (!rubric) return;
    const updated = rubric.questions.map((q, i) =>
      i === index ? { ...q, maxMarks: Math.max(0.5, newMax) } : q,
    );
    const totalMarks = updated.reduce((sum, q) => sum + (Number(q.maxMarks) || 0), 0);
    onSetRubric({ ...rubric, questions: updated, totalMarks });
  };

  const handleRemoveQuestion = (index: number) => {
    if (!rubric) return;
    const updated = rubric.questions.filter((_, i) => i !== index);
    const totalMarks = updated.reduce((sum, q) => sum + (Number(q.maxMarks) || 0), 0);
    onSetRubric({ ...rubric, questions: updated, totalMarks });
  };

  const handleAddBlankQuestion = () => {
    const nextIdx = (rubric?.questions.length || 0) + 1;
    const newQ: RubricQuestion = {
      questionNumber: `${nextIdx}`,
      questionText: 'Enter question prompt',
      maxMarks: 2,
      memoAnswer: 'Official memo answer',
      markingCriteria: ['Award method and final accuracy mark'],
      acceptedAlternatives: ['Any mathematically or conceptually equivalent method'],
    };
    if (!rubric) {
      onSetRubric({
        assessmentTitle: 'Custom Marking Rubric',
        subject: 'General',
        gradeLevel: 'Unspecified',
        totalMarks: 2,
        questions: [newQ],
        sourceSummary: 'Created manually by teacher.',
        extractedAt: new Date().toISOString(),
      });
    } else {
      const updated = [...rubric.questions, newQ];
      onSetRubric({
        ...rubric,
        questions: updated,
        totalMarks: updated.reduce((sum, q) => sum + (Number(q.maxMarks) || 0), 0),
      });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 pb-24 md:pb-12">
      {/* Opening editorial headline + single focal instruction */}
      <div className="max-w-3xl mb-8">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#181A1F] leading-tight">
          Prepare your marking desk
        </h1>
        <p className="mt-2.5 text-[15px] sm:text-base text-[#565C68] leading-relaxed">
          Upload the Question Paper and Official Marking Memorandum before mounting your phone over a script. Equivalent alternative methods are evaluated automatically so no learner loses fair credit.
        </p>
      </div>

      {/* Main 2-column split on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left: Document ingestion & voice setup */}
        <div className="lg:col-span-7 space-y-6">
          <div
            className={`bg-white border rounded-2xl p-5 sm:p-6 transition-all ${
              guideTarget === 'upload-pdfs'
                ? 'border-[#C81E1E] ring-4 ring-[#C81E1E]/20'
                : 'border-[#E2E3DC]'
            }`}
          >
            {guideTarget === 'upload-pdfs' && (
              <div className="mb-3 text-xs font-semibold text-[#C81E1E]">
                Next step: Upload your Question Paper and Official Marking Memo PDFs below
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E2E3DC]">
              <div>
                <h2 className="text-lg font-semibold text-[#181A1F]">1. Assessment Documents</h2>
                <p className="text-xs sm:text-sm text-[#565C68] mt-0.5">
                  PDFs or clear page photos (up to 20 MB each)
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#EFEFE9] rounded-lg">
                <button
                  type="button"
                  onClick={() => setInputMode('files')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === 'files'
                      ? 'bg-white text-[#181A1F] shadow-sm'
                      : 'text-[#565C68] hover:text-[#181A1F]'
                  }`}
                >
                  Upload PDFs
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('text')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === 'text'
                      ? 'bg-white text-[#181A1F] shadow-sm'
                      : 'text-[#565C68] hover:text-[#181A1F]'
                  }`}
                >
                  Paste Text
                </button>
              </div>
            </div>

            {inputMode === 'files' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
                {/* Question Paper Slot */}
                <div className="flex flex-col">
                  <label className="text-xs font-semibold text-[#181A1F] mb-2">
                    Question Paper
                  </label>
                  <input
                    ref={qpInputRef}
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      handleFilePicked(e.target.files?.[0], onSetQuestionPaperDoc, Boolean(memoDoc));
                      e.target.value = '';
                    }}
                  />
                  {questionPaperDoc ? (
                    <div className="flex items-start justify-between gap-3 p-4 rounded-xl bg-[#F6F6F2] border border-[#D4D6CD] min-h-[120px]">
                      <div className="min-w-0">
                        <FileText className="w-5 h-5 text-[#C81E1E] mb-2" />
                        <p className="text-sm font-medium text-[#181A1F] truncate">
                          {questionPaperDoc.name}
                        </p>
                        <p className="text-xs text-[#565C68] mt-1 font-mono tabular-nums">
                          {formatBytes(questionPaperDoc.size)} · Ready
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSetQuestionPaperDoc(null)}
                        aria-label="Remove Question Paper"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#565C68] hover:text-[#C81E1E] hover:bg-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => qpInputRef.current?.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleFilePicked(e.dataTransfer.files?.[0], onSetQuestionPaperDoc, Boolean(memoDoc));
                      }}
                      className="flex flex-col items-center justify-center text-center p-5 rounded-xl border border-dashed border-[#C6C9BE] hover:border-[#C81E1E] hover:bg-[#FEF2F2]/40 transition-colors min-h-[120px] cursor-pointer"
                    >
                      <Upload className="w-5 h-5 text-[#565C68] mb-2" />
                      <span className="text-sm font-medium text-[#181A1F]">
                        Choose PDF or photo
                      </span>
                      <span className="text-xs text-[#565C68] mt-0.5">
                        Drag and drop here
                      </span>
                    </button>
                  )}
                </div>

                {/* Official Marking Memo Slot */}
                <div className="flex flex-col">
                  <label className="text-xs font-semibold text-[#181A1F] mb-2">
                    Official Marking Memo
                  </label>
                  <input
                    ref={memoInputRef}
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      handleFilePicked(e.target.files?.[0], onSetMemoDoc, Boolean(questionPaperDoc));
                      e.target.value = '';
                    }}
                  />
                  {memoDoc ? (
                    <div className="flex items-start justify-between gap-3 p-4 rounded-xl bg-[#F6F6F2] border border-[#D4D6CD] min-h-[120px]">
                      <div className="min-w-0">
                        <Check className="w-5 h-5 text-[#047857] mb-2" />
                        <p className="text-sm font-medium text-[#181A1F] truncate">
                          {memoDoc.name}
                        </p>
                        <p className="text-xs text-[#565C68] mt-1 font-mono tabular-nums">
                          {formatBytes(memoDoc.size)} · Ready
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSetMemoDoc(null)}
                        aria-label="Remove Marking Memo"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#565C68] hover:text-[#C81E1E] hover:bg-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => memoInputRef.current?.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleFilePicked(e.dataTransfer.files?.[0], onSetMemoDoc, Boolean(questionPaperDoc));
                      }}
                      className="flex flex-col items-center justify-center text-center p-5 rounded-xl border border-dashed border-[#C6C9BE] hover:border-[#C81E1E] hover:bg-[#FEF2F2]/40 transition-colors min-h-[120px] cursor-pointer"
                    >
                      <Upload className="w-5 h-5 text-[#565C68] mb-2" />
                      <span className="text-sm font-medium text-[#181A1F]">
                        Choose PDF or photo
                      </span>
                      <span className="text-xs text-[#565C68] mt-0.5">
                        Drag and drop here
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 mt-5">
                <div>
                  <label htmlFor="qp-text" className="block text-xs font-semibold text-[#181A1F] mb-1.5">
                    Question Paper Text
                  </label>
                  <textarea
                    id="qp-text"
                    rows={4}
                    value={questionPaperText}
                    onChange={(e) => onSetQuestionPaperText(e.target.value)}
                    placeholder="e.g. Question 1.1: Solve for x: x^2 - 5x + 6 = 0 (3 marks)..."
                    className="w-full rounded-xl border border-[#D4D6CD] bg-[#FBFBF9] px-3.5 py-2.5 text-sm text-[#181A1F] placeholder:text-[#8A909E] focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30 focus:border-[#C81E1E]"
                  />
                </div>
                <div>
                  <label htmlFor="memo-text" className="block text-xs font-semibold text-[#181A1F] mb-1.5">
                    Official Marking Memo Text
                  </label>
                  <textarea
                    id="memo-text"
                    rows={4}
                    value={memoText}
                    onChange={(e) => onSetMemoText(e.target.value)}
                    placeholder="e.g. Q1.1: (x - 2)(x - 3) = 0 [1 mark], x = 2 [1 mark], x = 3 [1 mark]..."
                    className="w-full rounded-xl border border-[#D4D6CD] bg-[#FBFBF9] px-3.5 py-2.5 text-sm text-[#181A1F] placeholder:text-[#8A909E] focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30 focus:border-[#C81E1E]"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="mt-4 flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E2E3DC]">
              <button
                type="button"
                onClick={handleExtractRubric}
                disabled={extracting || !canExtract}
                className={`min-h-[44px] px-5 py-2.5 inline-flex items-center justify-center gap-2 rounded-lg bg-[#181A1F] text-white text-sm font-semibold hover:bg-[#2E323B] disabled:opacity-45 disabled:cursor-not-allowed transition-all cursor-pointer ${
                  guideTarget === 'extract-rubric' ? 'ring-4 ring-[#C81E1E]/35 bg-[#C81E1E] hover:bg-[#9B1C1C]' : ''
                }`}
              >
                {extracting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Parsing PDFs with Gemini...
                  </>
                ) : (
                  'Extract Marking Rubric'
                )}
              </button>

              <button
                type="button"
                onClick={onProceedToLive}
                className={`min-h-[44px] px-4 py-2.5 inline-flex items-center gap-1.5 text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                  guideTarget === 'open-live'
                    ? 'bg-[#C81E1E] text-white ring-4 ring-[#C81E1E]/25 hover:bg-[#9B1C1C]'
                    : 'text-[#C81E1E] hover:text-[#9B1C1C]'
                }`}
              >
                Open Live Desk
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Voice Persona & Teacher Name + Eye Companion Preview */}
          <div className="bg-white border border-[#E2E3DC] rounded-2xl p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-[#181A1F]">2. Educator Name &amp; Assistant Voice</h2>
              <p className="text-xs sm:text-sm text-[#565C68] mt-0.5">
                Optional name used for warm greetings and loading cues. Connects automatically to the registered profile name when integrated.
              </p>
              <input
                type="text"
                value={teacherName}
                onChange={(e) => onSetTeacherName(e.target.value)}
                placeholder="Your name (optional)"
                aria-label="Educator name for voice greetings"
                className="mt-3 w-full sm:max-w-xs min-h-[42px] rounded-xl border border-[#D4D6CD] bg-[#FBFBF9] px-3.5 py-2 text-sm text-[#181A1F] placeholder:text-[#8A909E] focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30 focus:border-[#C81E1E]"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {VOICE_OPTIONS.map((v) => {
                const selected = voiceName === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onSetVoiceName(v.id)}
                    className={`p-3 rounded-xl border text-left transition-colors min-h-[68px] cursor-pointer ${
                      selected
                        ? 'border-[#C81E1E] bg-[#FEF2F2]'
                        : 'border-[#E2E3DC] bg-[#FBFBF9] hover:border-[#C6C9BE]'
                    }`}
                  >
                    <div className={`text-sm font-semibold ${selected ? 'text-[#9B1C1C]' : 'text-[#181A1F]'}`}>
                      {v.label}
                    </div>
                    <div className="text-[11px] text-[#565C68] mt-0.5 leading-snug">
                      {v.tone}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Interactive Book-Iris Eye Expression Preview */}
            <div className="rounded-xl bg-[#0F1115] border border-[#232730] p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <VoiceOrb
                state={previewState}
                amplitudeRef={previewAmpRef}
                size={96}
                teacherName={teacherName.trim() || undefined}
              />
              <div className="flex-1 min-w-0 text-center sm:text-left">
                <div className="text-sm font-semibold text-white">
                  Test Human Eye Behaviours
                </div>
                <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                  Preview natural blinking, reading saccades, squinting when lens is unclear, warm winks, glances, closed-eye thinking, circular book-ring loading, shock, and live voice pulses.
                </p>
                <div className="mt-3 flex flex-wrap justify-center sm:justify-start gap-1.5">
                  {(
                    [
                      ['idle', 'Live Blink'],
                      ['connecting', 'Loading'],
                      ['thinking', 'Thinking'],
                      ['reading', 'Reading'],
                      ['squint', 'Squint'],
                      ['wink', 'Wink'],
                      ['glance', 'Glance'],
                      ['shock', 'Shock'],
                      ['speaking', 'Speaking'],
                    ] as Array<[OrbState, string]>
                  ).map(([s, label]) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setPreviewState(s);
                        if (s === 'connecting') onEyeEvent('connecting', EYE_PHRASES.loading(teacherName), true);
                        else if (s === 'thinking') onEyeEvent('thinking', EYE_PHRASES.thinking(), true);
                        else if (s === 'squint') onEyeEvent('squint', EYE_PHRASES.lensDirty(), true);
                        else if (s === 'reading') onEyeEvent('reading', EYE_PHRASES.reading(), true);
                        else if (s === 'wink') onEyeEvent('wink', EYE_PHRASES.fullMarks('1.1'), true);
                        else if (s === 'shock') onEyeEvent('shock', EYE_PHRASES.alternativeFound('1.1'), true);
                        else onEyeEvent(s);
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        previewState === s
                          ? 'bg-[#C81E1E] text-white'
                          : 'bg-white/10 text-neutral-200 hover:bg-white/20'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Extracted Rubric Preview */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-[#E2E3DC] rounded-2xl p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#E2E3DC]">
              <div>
                <h2 className="text-lg font-semibold text-[#181A1F]">Active Rubric</h2>
                {rubric ? (
                  <p className="text-xs text-[#565C68] mt-0.5 tabular-nums">
                    {rubric.subject} · {rubric.questions.length} questions · {rubric.totalMarks} marks total
                  </p>
                ) : (
                  <p className="text-xs text-[#565C68] mt-0.5">
                    No rubric loaded yet
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleAddBlankQuestion}
                className="min-h-[36px] px-2.5 py-1.5 inline-flex items-center gap-1 rounded-lg border border-[#E2E3DC] text-xs font-medium text-[#181A1F] hover:bg-[#F6F6F2] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Q
              </button>
            </div>

            {!rubric ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#181A1F]">
                  Ready to read your memo
                </p>
                <p className="text-xs text-[#565C68] mt-1.5 max-w-xs mx-auto leading-relaxed">
                  Upload both PDFs and select Extract Marking Rubric. Gemini will map question numbers, max marks, memo keys, and valid alternative approaches automatically.
                </p>
                <p className="text-xs text-[#565C68] mt-4">
                  You can also open Live Desk immediately to test camera grading freehand.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4 max-h-[540px] overflow-y-auto pr-1">
                <div className="text-xs text-[#565C68] leading-relaxed">
                  <span className="font-semibold text-[#181A1F]">{rubric.assessmentTitle}</span>
                  {' — '}
                  {rubric.sourceSummary}
                </div>

                {rubric.questions.map((q, idx) => (
                  <div
                    key={`${q.questionNumber}-${idx}`}
                    className="pt-4 border-t border-[#E2E3DC] first:pt-2 first:border-t-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="font-mono text-sm font-semibold text-[#C81E1E] shrink-0">
                          Q{q.questionNumber}
                        </span>
                        <p className="text-sm font-medium text-[#181A1F] leading-snug">
                          {q.questionText}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          min={0.5}
                          step={0.5}
                          aria-label={`Maximum marks for Question ${q.questionNumber}`}
                          value={q.maxMarks}
                          onChange={(e) => handleUpdateQuestionMark(idx, parseFloat(e.target.value) || 0.5)}
                          className="w-12 rounded border border-[#E2E3DC] bg-[#FBFBF9] px-1.5 py-0.5 text-xs font-mono text-right tabular-nums text-[#181A1F]"
                        />
                        <span className="text-[11px] text-[#565C68]">mk</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveQuestion(idx)}
                          aria-label={`Remove Question ${q.questionNumber}`}
                          className="p-1 text-[#8A909E] hover:text-[#C81E1E] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-[#181A1F] bg-[#F6F6F2] rounded-lg px-3 py-2 leading-relaxed">
                      <span className="font-semibold">Memo: </span>
                      {q.memoAnswer}
                    </p>

                    {q.acceptedAlternatives.length > 0 && (
                      <p className="mt-1.5 text-xs text-[#047857] leading-relaxed">
                        <span className="font-semibold">Alternatives accepted: </span>
                        {q.acceptedAlternatives.join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
