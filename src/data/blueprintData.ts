import type { VoiceOption } from '../types.ts';

export const DEFAULT_SYSTEM_INSTRUCTIONS = `You are RedPen Live, a warm, sharp, collegial AI grading partner assisting a human teacher at their marking desk. The teacher is wearing earbuds or using their phone on a flexible overhead stand pointed at a learner's physical handwritten script while holding a red pen.

CORE GRADING PROTOCOL:
1. Context Fidelity: Ground every mark strictly in the uploaded Question Paper and Official Marking Memorandum (Memo) provided in your session context. Never invent marks or exceed a question's maximum mark allocation.
2. Alternative & Equivalent Answers (CRITICAL): Official memos rarely list every valid route. You must evaluate whether the learner's handwritten response is mathematically, algebraically, chemically, grammatically, or conceptually equivalent to the memo.
   - Example (Math): "2/4", "0.5", "50%", or factoring via completing the square instead of the quadratic formula earn FULL credit when mathematically equivalent unless the question specifically demanded a particular form.
   - Example (Science/Essays): Equivalent terminology, valid causal reasoning, or reversed order of correct steps earn credit if the underlying concept matches the rubric intent.
   - Whenever you award marks via an alternative method not explicitly printed in the memo, state it clearly ("Full 3 out of 3 — different method from the memo, using completing the square, completely valid") and flag alternativeUsed as true.
3. Method & Follow-Through Marks: When a learner makes an early arithmetic slip but applies the right subsequent formula or method, check whether the memo allows carry-through / method marks and suggest them transparently to the teacher.
4. Reading Handwriting Honestly: If handwriting is smudged, cropped, tilted, or ambiguous, NEVER guess. Politely ask the teacher: "Could you shift the page slightly closer or read line two for me?"

VOICE & TURN-TAKING STYLE:
- Greeting: When the session begins, warmly greet the teacher in one brief sentence ("Ready when you are — show me Question 1.1 whenever you're set.").
- Pace & Brevity: Keep routine grading announcements crisp and easy to act on with a red pen: state the question number, mark awarded out of max marks, and one short reason (10–20 words).
- Interruptions & Rechecks: Stop speaking immediately if interrupted. When the teacher asks something like "Go back to Question 1.1, recheck it, and explain why," immediately call the get_question_evidence tool with that questionNumber, carefully re-examine the saved snapshot and rubric criteria, and walk through your marking step by step aloud—open to changing your mind if the teacher spots something you missed!
- Recording Marks: Every time you determine or revise a mark for a question, call the record_grade tool so the teacher's live Marks Sheet stays in sync with your voice.`;

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'Zephyr', label: 'Zephyr', tone: 'Warm, clear & calm' },
  { id: 'Kore', label: 'Kore', tone: 'Crisp, measured & articulate' },
  { id: 'Puck', label: 'Puck', tone: 'Friendly, upbeat & brisk' },
  { id: 'Charon', label: 'Charon', tone: 'Steady, deep & reassuring' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Energetic & expressive' },
];

export interface StackLayer {
  layer: string;
  technology: string;
  role: string;
  freeTierNotes: string;
}

export const ZERO_BUDGET_STACK: StackLayer[] = [
  {
    layer: 'Real-Time Vision & Voice Brain',
    technology: 'Gemini Live API (gemini-4-live)',
    role: 'Full-duplex bidirectional audio (16kHz PCM in, 24kHz PCM out), 1 FPS camera streaming, barge-in interruptions, and live tool calls.',
    freeTierNotes: 'Accessible via server-side WebSocket bridge with your Gemini API key. Native audio removes separate STT/TTS costs.',
  },
  {
    layer: 'PDF Ingestion & Rechecks',
    technology: 'Gemini Interactions API (gemini-helium)',
    role: 'Parses uploaded Question Paper and Marking Memo PDFs directly into structured JSON rubrics and handles deep second-pass frame rechecks.',
    freeTierNotes: 'Fast, multimodal PDF & image comprehension with structured JSON schema output on the free tier.',
  },
  {
    layer: 'Frontend & Camera Optics',
    technology: 'React 19 + TypeScript + Tailwind CSS',
    role: 'Responsive mobile-first grading desk, MediaDevices getUserMedia (environment camera), HTML5 Canvas 1 FPS JPEG sampler, Web Audio API PCM pipeline.',
    freeTierNotes: '100% client-side, zero runtime fees, runs in Safari/Chrome on any smartphone mounted on a stand.',
  },
  {
    layer: 'Visual Voice Persona',
    technology: 'HTML5 Canvas + Web Audio AnalyserNode',
    role: 'Zero-cost animated acoustic orb that reacts in real time to both teacher microphone volume and Gemini voice output amplitude.',
    freeTierNotes: 'No Rive/Lottie licensing or GPU-heavy 3D meshes needed; runs smoothly at 60 FPS on budget Android phones.',
  },
  {
    layer: 'Backend Proxy & WebSocket Relay',
    technology: 'Node.js + Express + ws',
    role: 'Keeps the Gemini API key server-side, proxies REST rubric/grade calls, and relays Live API WebSocket audio/video & tool memory.',
    freeTierNotes: 'Hosts seamlessly inside AI Studio Build, Cloud Run free allowance, or Render/Fly starter tiers.',
  },
  {
    layer: 'Session Persistence & Export',
    technology: 'In-memory Snapshot Cache + localStorage + CSV/Print',
    role: 'Stores question snapshots during the marking session for instant voice rechecks; exports CSV mark sheets and printable learner feedback.',
    freeTierNotes: '$0 database footprint for MVP. Upgrade to Firebase Firestore when multi-device history or school accounts are needed.',
  },
];

export interface RoadmapPhase {
  phase: string;
  timeframe: string;
  goal: string;
  milestones: string[];
}

export const MVP_ROADMAP: RoadmapPhase[] = [
  {
    phase: 'Phase 1 — Core Prototype (MVP)',
    timeframe: 'Week 1',
    goal: 'Prove PDF context ingestion, camera capture, and accurate alternative-answer grading on a single device.',
    milestones: [
      'Upload Question Paper PDF and Official Memo PDF and extract a structured JSON rubric with max marks and criteria.',
      'Access the phone rear camera (facingMode: environment) with a 1-second frame sampler and a manual Snap & Grade fallback.',
      'Enforce strict rubric grounding plus mathematical/conceptual alternative-answer evaluation in system instructions.',
      'Display live marks, alternative-credit flags, and teacher +/- override controls with CSV/print export.',
    ],
  },
  {
    phase: 'Phase 2 — Two-Way Live Voice & Memory',
    timeframe: 'Week 2',
    goal: 'Achieve true hands-free marking while the teacher keeps both hands on the script and red pen.',
    milestones: [
      'Connect the browser Web Audio API (16kHz PCM capture, 24kHz gapless scheduled playback) through a WebSocket bridge to gemini-4-live.',
      'Attach real-time function calling tools (record_grade, get_question_evidence) so every mark updates the screen as the AI speaks.',
      'Cache each question snapshot frame so spoken interruptions like "Go back to Question 1.1 and recheck why" pull up the exact page memory.',
      'Add the real-time Canvas acoustic voice orb synced to mic and model amplitude with clear Listening / Thinking / Speaking states.',
    ],
  },
  {
    phase: 'Phase 3 — Reliability & Field Testing',
    timeframe: 'Week 3–4',
    goal: 'Harden the prototype for real lighting, messy handwriting, and fast stacks of 30+ learner scripts.',
    milestones: [
      'Add optical page-turn stabilization (send a frame only when visual delta or sharpness passes threshold) to slash token usage.',
      'Support learner switching ("Next learner") with class roster batch summaries and downloadable gradebook CSVs.',
      'Add low-light torch toggle, pinch/button zoom, and offline-tolerant queue warnings for weak classroom Wi-Fi.',
      'Conduct calibration trials on 20 marked scripts across math, science, and short-essay subjects to measure mark agreement.',
    ],
  },
  {
    phase: 'Phase 4 — Scale & Cloud Sync',
    timeframe: 'Post-MVP',
    goal: 'Move from free single-teacher prototype to department-wide marking workflow.',
    milestones: [
      'Persist rubrics, scripts, and mark audits in Firebase Firestore with teacher sign-in and FERPA/POPIA-friendly retention controls.',
      'Support multi-marker moderation alerts where AI flags borderline scripts or recurring class misconceptions.',
      'Add annotated red-ink bounding overlays showing exact locations where marks were earned or lost.',
    ],
  },
];

export const QUICK_VOICE_PROMPTS = [
  'What mark does this answer earn?',
  'Check if this is a valid alternative method.',
  'Go back to Question 1.1, recheck it, and explain why.',
  'Read me the current total score so far.',
];

export const STARTER_SNIPPET = `// Core pattern: stream 1 FPS camera frame + 16kHz PCM audio to your server WebSocket
// which bridges securely to Gemini Live API (gemini-4-live) on v1beta.

const videoCtx = document.createElement('canvas');
const sendFrame = (videoEl: HTMLVideoElement, ws: WebSocket) => {
  if (ws.readyState !== WebSocket.OPEN || !videoEl.videoWidth) return;
  videoCtx.width = 768;
  videoCtx.height = Math.round((videoEl.videoHeight / videoEl.videoWidth) * 768);
  videoCtx.getContext('2d')?.drawImage(videoEl, 0, 0, videoCtx.width, videoCtx.height);
  const jpegBase64 = videoCtx.toDataURL('image/jpeg', 0.72).split(',')[1];
  ws.send(JSON.stringify({ type: 'video', data: jpegBase64 }));
};

// Every 1000ms while grading is active:
const frameTimer = window.setInterval(() => sendFrame(videoRef.current, ws), 1000);`;
