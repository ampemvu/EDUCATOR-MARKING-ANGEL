import { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header.tsx';
import { SetupView } from './components/SetupView.tsx';
import { LiveDeskView } from './components/LiveDeskView.tsx';
import { MarksSheetView } from './components/MarksSheetView.tsx';
import { BlueprintView } from './components/BlueprintView.tsx';
import { DEFAULT_SYSTEM_INSTRUCTIONS } from './data/blueprintData.ts';
import type { GradeRecord, NavTab, RubricData, TranscriptEntry, UploadedDoc } from './types.ts';

const STORAGE_KEYS = {
  rubric: 'redpen_rubric_v1',
  instructions: 'redpen_system_instructions_v1',
  voice: 'redpen_voice_v1',
  gradesMeta: 'redpen_grades_meta_v1',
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

  // Persist rubric, system instructions, voice, and grade metadata (excluding large snapshot base64)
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
      // Defer connect slightly so LiveDeskView mounts cleanly before receiving the signal
      window.setTimeout(() => setConnectSignal((n) => n + 1), 60);
    }
  };

  const handleResetScript = () => {
    setGrades({});
    setTranscript([]);
  };

  return (
    <div className="min-h-screen bg-[#F6F6F2] text-[#181A1F] flex flex-col">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isLiveActive={isLiveActive}
        onPrimaryAction={handlePrimaryHeaderAction}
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
            onSetQuestionPaperDoc={setQuestionPaperDoc}
            onSetMemoDoc={setMemoDoc}
            onSetQuestionPaperText={setQuestionPaperText}
            onSetMemoText={setMemoText}
            onSetRubric={setRubric}
            onSetVoiceName={setVoiceName}
            onProceedToLive={() => setActiveTab('live')}
          />
        )}

        {/* Keep LiveDeskView mounted cleanly when active so WebSocket & audio don't drop while checking Marks Sheet */}
        <div className={activeTab === 'live' ? 'block' : 'hidden'}>
          <LiveDeskView
            rubric={rubric}
            systemInstructions={systemInstructions}
            voiceName={voiceName}
            grades={grades}
            transcript={transcript}
            isLiveActive={isLiveActive}
            connectSignal={connectSignal}
            disconnectSignal={disconnectSignal}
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
