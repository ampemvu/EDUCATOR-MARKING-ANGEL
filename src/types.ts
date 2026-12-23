export type NavTab = 'setup' | 'live' | 'marks' | 'blueprint';

export type OrbState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error';

export type GradeStatus = 'pending' | 'correct' | 'partial' | 'alternative' | 'incorrect' | 'recheck';

export interface RubricQuestion {
  questionNumber: string;
  section?: string;
  questionText: string;
  maxMarks: number;
  memoAnswer: string;
  markingCriteria: string[];
  acceptedAlternatives: string[];
}

export interface RubricData {
  assessmentTitle: string;
  subject: string;
  gradeLevel: string;
  totalMarks: number;
  questions: RubricQuestion[];
  sourceSummary: string;
  extractedAt: string;
}

export interface UploadedDoc {
  name: string;
  mimeType: string;
  size: number;
  base64Data: string;
}

export interface GradeRecord {
  questionNumber: string;
  awardedMarks: number;
  maxMarks: number;
  status: Exclude<GradeStatus, 'pending'>;
  learnerAnswer: string;
  reasoning: string;
  alternativeUsed: boolean;
  alternativeNote?: string;
  teacherOverride?: boolean;
  snapshotDataUrl?: string;
  timestamp: string;
}

export interface TranscriptEntry {
  id: string;
  speaker: 'teacher' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  questionRef?: string;
}

export interface VoiceOption {
  id: string;
  label: string;
  tone: string;
}
