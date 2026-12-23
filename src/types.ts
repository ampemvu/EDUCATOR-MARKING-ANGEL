export type NavTab = 'setup' | 'live' | 'marks' | 'blueprint';

export type OrbState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'shock'
  | 'squint'
  | 'wink'
  | 'reading'
  | 'glance'
  | 'error';

export type GuideTarget =
  | null
  | 'upload-pdfs'
  | 'extract-rubric'
  | 'open-live'
  | 'camera-stage'
  | 'grade-button'
  | 'marks-sheet';

export interface EducatorProfile {
  title: string;
  firstName: string;
  surname: string;
}

export type AngelTriggerAction =
  | 'none'
  | 'extract_rubric'
  | 'start_live'
  | 'stop_live'
  | 'grade_frame'
  | 'export_csv'
  | 'reset_script'
  | 'silence';

export interface ReferenceSource {
  url: string;
  title?: string;
}

export interface AngelBrainResponse {
  spokenReply: string;
  eyeState: OrbState;
  navigateToTab: NavTab | 'stay';
  guideTarget: Exclude<GuideTarget, null> | 'none';
  triggerAction: AngelTriggerAction;
  questionRef?: string;
  sources?: ReferenceSource[];
}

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
  sources?: ReferenceSource[];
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
