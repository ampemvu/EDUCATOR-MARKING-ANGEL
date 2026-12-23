import { useState, useEffect, useCallback, useRef } from 'react';
import { Header } from './components/Header.tsx';
import { EyeMasterControl } from './components/EyeMasterControl.tsx';
import { SetupView } from './components/SetupView.tsx';
import { LiveDeskView } from './components/LiveDeskView.tsx';
import { MarksSheetView } from './components/MarksSheetView.tsx';
import { BlueprintView } from './components/BlueprintView.tsx';
import { DEFAULT_SYSTEM_INSTRUCTIONS } from './data/blueprintData.ts';
import { formatFormalName } from './data/eyePhrases.ts';
import type {
  EducatorProfile,
  GradeRecord,
  GuideTarget,
  NavTab,
  OrbState,
  RubricData,
  TranscriptEntry,
  UploadedDoc,
} from './types.ts';

const STORAGE_KEYS = {
  rubric: 'redpen_rubric_v1',
  instructions: 'redpen_system_instructions_v1',
  voice: 'redpen_voice_v1',
  gradesMeta: 'redpen_grades_meta_v1',
  profile: 'redpen_educator_profile_v1',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('setup');
  const [questionPaperDoc, setQuestionPaperDoc] = useState<UploadedDoc | null>(null);
  const [memoDoc, setMemoDoc] = useState<UploadedDoc | null>(null);
  const [questionPaperText, setQuestionPaperText] = useState('');
  const [memoText, setMemoText] = useState('');

  const [rubric, setRubric] = useState<RubricData | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.rubric);
      return saved ? (JSON.parse(saved) as RubricData) : null;
    } catch {
      return null;
    }
  });

  const [systemInstructions, setSystemInstructions] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.instructions) || DEFAULT_SYSTEM_INSTRUCTIONS;
    } catch {
      return DEFAULT_SYSTEM_INSTRUCTIONS;
    }
  });

  const [voiceName, setVoiceName] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.voice) || 'Zephyr';
    } catch {
      return 'Zephyr';
    }
  });

  const [profile, setProfile] = useState<EducatorProfile | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.profile);
      return saved ? (JSON.parse(saved) as EducatorProfile) : null;
    } catch {
      return null;
    }
  });

  const [grades, setGrades] = useState<Record<string, GradeRecord>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.gradesMeta);
      return saved ? (JSON.parse(saved) as Record<string, GradeRecord>) : {};
    } catch {
      return {};
    }
  });

  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [connectSignal, setConnectSignal] = useState(0);
  const [disconnectSignal, setDisconnectSignal] = useState(0);
  const [extractSignal, setExtractSignal] = useState(0);
  const [gradeSignal, setGradeSignal] = useState(0);
  const [exportCsvSignal, setExportCsvSignal] = useState(0);

  // Angel Master Control coordination
  const [guideTarget, setGuideTarget] = useState<GuideTarget>(null);
  const [eyeExternalState, setEyeExternalState] = useState<OrbState | null>(null);
  const [eyeExternalMessage, setEyeExternalMessage] = useState<string | null>(null);
  const speakFnRef = useRef<((text: string, state?: OrbState) => void) | null>(null);

  const formalName = formatFormalName(profile);

  const handleEyeEvent = useCallback(
    (state: OrbState, message?: string, speakAloud?: boolean) => {
      setEyeExternalState(state);
      if (message) {
        setEyeExternalMessage(message);
        if (speakAloud && speakFnRef.current) {
          speakFnRef.current(message, state);
        }
      }
    },
    [],
  );

  useEffect(() => {
    try {
      if (rubric) localStorage.setItem(STORAGE_KEYS.rubric, JSON.stringify(rubric));
      else localStorage.removeItem(STORAGE_KEYS.rubric);
    } catch {
      // ignore quota errors
    }
  }, [rubric]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.instructions, systemInstructions);
    } catch {
      // ignore
    }
  }, [systemInstructions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.voice, voiceName);
    } catch {
      // ignore
    }
  }, [voiceName]);

  useEffect(() => {
    try {
      if (profile) localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
      else localStorage.removeItem(STORAGE_KEYS.profile);
    } catch {
      // ignore
    }
  }, [profile]);

  useEffect(() => {
    try {
      const stripped: Record<string, GradeRecord> = {};
      for (const [key, val] of Object.entries(grades)) {
        const { snapshotDataUrl: _omit, ...rest } = val;
        stripped[key] = rest;
      }
      localStorage.setItem(STORAGE_KEYS.gradesMeta, JSON.stringify(stripped));
    } catch {
      // ignore
    }
  }, [grades]);

  const handleUpsertGrade = useCallback((record: GradeRecord) => {
    setGrades((prev) => ({
      ...prev,
      [record.questionNumber]: record,
    }));
  }, []);

  const handleAddTranscript = useCallback(
    (entry: Omit<TranscriptEntry, 'id' | 'timestamp'>) => {
      setTranscript((prev) => [
        ...prev,
        {
          ...entry,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    },
    [],
  );

  const handlePrimaryHeaderAction = () => {
    if (isLiveActive) {
      setDisconnectSignal((n) => n + 1);
    } else {
      setActiveTab('live');
      setGuideTarget('camera-stage');
      window.setTimeout(() => setConnectSignal((n) => n + 1), 60);
    }
  };

  const handleResetScript = () => {
    setGrades({});
    setTranscript([]);
  };

  const totalScore = Object.values(grades).reduce((s, g) => s + (Number(g.awardedMarks) || 0), 0);
  const alternativeCount = Object.values(grades).filter((g) => g.alternativeUsed).length;

  const appSnapshot = {
    activeTab,
    hasQuestionPaper: Boolean(questionPaperDoc || questionPaperText.trim()),
    hasMemo: Boolean(memoDoc || memoText.trim()),
    rubricTitle: rubric?.assessmentTitle ?? null,
    totalQuestions: rubric?.questions?.length ?? 0,
    totalMarks: rubric?.totalMarks ?? 0,
    gradedCount: Object.keys(grades).length,
    currentScore: totalScore,
    alternativeCount,
    isLiveActive,
  };

  return (
    <div className="min-h-screen bg-[#F6F6F2] text-[#181A1F] flex flex-col">
      <Header
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setGuideTarget(null);
        }}
        isLiveActive={isLiveActive}
        onPrimaryAction={handlePrimaryHeaderAction}
      />

      {/* Persistent Centerpiece: Angel (Book-Iris Eye Master Control) */}
      <EyeMasterControl
        profile={profile}
        appSnapshot={appSnapshot}
        externalState={eyeExternalState}
        externalMessage={eyeExternalMessage}
        onSaveProfile={(nextProfile) => setProfile(nextProfile)}
        onNavigate={(tab) => setActiveTab(tab)}
        onSetGuideTarget={setGuideTarget}
        onTriggerExtract={() => setExtractSignal((n) => n + 1)}
        onTriggerGrade={() => setGradeSignal((n) => n + 1)}
        onTriggerLive={() => {
          setActiveTab('live');
          window.setTimeout(() => setConnectSignal((n) => n + 1), 100);
        }}
        onStopLive={() => setDisconnectSignal((n) => n + 1)}
        onTriggerExportCsv={() => setExportCsvSignal((n) => n + 1)}
        onTriggerResetScript={handleResetScript}
        onSpeakRegister={(fn) => {
          speakFnRef.current = fn;
        }}
      />

      <main className="flex-1">
        {activeTab === 'setup' && (
          <SetupView
            questionPaperDoc={questionPaperDoc}
            memoDoc={memoDoc}
            questionPaperText={questionPaperText}
            memoText={memoText}
            rubric={rubric}
            voiceName={voiceName}
            teacherName={formalName}
            guideTarget={guideTarget}
            extractSignal={extractSignal}
            onSetGuideTarget={setGuideTarget}
            onEyeEvent={handleEyeEvent}
            onSetQuestionPaperDoc={setQuestionPaperDoc}
            onSetMemoDoc={setMemoDoc}
            onSetQuestionPaperText={setQuestionPaperText}
            onSetMemoText={setMemoText}
            onSetRubric={setRubric}
            onSetVoiceName={setVoiceName}
            onSetTeacherName={(name) => {
              // Sync manual Setup input into surname cleanly if edited there
              setProfile({
                title: profile?.title ?? '',
                firstName: profile?.firstName ?? '',
                surname: name,
              });
            }}
            onProceedToLive={() => {
              setActiveTab('live');
              setGuideTarget('camera-stage');
            }}
          />
        )}

        {/* Keep LiveDeskView mounted so WebSocket & audio stay alive while viewing Marks Sheet */}
        <div className={activeTab === 'live' ? 'block' : 'hidden'}>
          <LiveDeskView
            rubric={rubric}
            systemInstructions={systemInstructions}
            voiceName={voiceName}
            teacherName={formalName}
            grades={grades}
            transcript={transcript}
            isLiveActive={isLiveActive}
            connectSignal={connectSignal}
            disconnectSignal={disconnectSignal}
            gradeSignal={gradeSignal}
            guideTarget={guideTarget}
            onEyeEvent={handleEyeEvent}
            onLiveStateChange={setIsLiveActive}
            onUpsertGrade={handleUpsertGrade}
            onAddTranscript={handleAddTranscript}
            onOpenMarks={() => setActiveTab('marks')}
          />
        </div>

        {activeTab === 'marks' && (
          <MarksSheetView
            rubric={rubric}
            grades={grades}
            systemInstructions={systemInstructions}
            exportCsvSignal={exportCsvSignal}
            onUpsertGrade={handleUpsertGrade}
            onResetScript={handleResetScript}
            onGoToLive={() => setActiveTab('live')}
          />
        )}

        {activeTab === 'blueprint' && (
          <BlueprintView
            systemInstructions={systemInstructions}
            onChangeSystemInstructions={setSystemInstructions}
          />
        )}
      </main>
    </div>
  );
}
