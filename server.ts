import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  Type,
  type FunctionDeclaration,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Shared server-side client for Interactions API (PDF extraction, snap-grade, recheck)
const ai = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Gemini Live API (BidiGenerateContent)
const liveAi = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Please check your Gemini API key in Settings > Secrets and try again.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Rate limit reached on the Gemini API free tier. Wait a few seconds and retry, or select a billing-enabled key in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: raw || 'An unexpected error occurred while contacting Gemini.',
  };
}

function parseJsonSafe<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (fenced) {
      try {
        return JSON.parse(fenced[1]) as T;
      } catch {
        // continue
      }
    }
    const braced = trimmed.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (braced) {
      try {
        return JSON.parse(braced[1]) as T;
      } catch {
        // continue
      }
    }
    return fallback;
  }
}

interface IncomingDoc {
  name?: string;
  mimeType?: string;
  base64Data?: string;
}

interface RubricQuestionInput {
  questionNumber: string;
  section?: string;
  questionText: string;
  maxMarks: number;
  memoAnswer: string;
  markingCriteria: string[];
  acceptedAlternatives: string[];
}

interface RubricPayload {
  assessmentTitle: string;
  subject: string;
  gradeLevel: string;
  totalMarks: number;
  questions: RubricQuestionInput[];
  sourceSummary: string;
}

function formatRubricContext(rubric: RubricPayload | null): string {
  if (!rubric || !Array.isArray(rubric.questions) || rubric.questions.length === 0) {
    return 'No formal rubric has been uploaded yet. Read the visible test paper and answer carefully, ask the teacher to confirm max marks per question, and still evaluate mathematically or conceptually equivalent alternative answers fairly.';
  }
  const lines: string[] = [
    `ASSESSMENT: ${rubric.assessmentTitle || 'Untitled Assessment'}`,
    `SUBJECT: ${rubric.subject || 'General'} | LEVEL: ${rubric.gradeLevel || 'Unspecified'} | TOTAL MARKS: ${rubric.totalMarks}`,
    'OFFICIAL QUESTION & MARKING MEMORANDUM:',
  ];
  for (const q of rubric.questions) {
    lines.push(
      `\nQuestion ${q.questionNumber} (${q.maxMarks} mark${q.maxMarks === 1 ? '' : 's'}): ${q.questionText}`,
      `  Official Memo Answer: ${q.memoAnswer}`,
      `  Marking Criteria: ${(q.markingCriteria || []).join('; ') || 'Match memo intent'}`,
      `  Accepted Alternative Methods/Equivalents: ${(q.acceptedAlternatives || []).join('; ') || 'Any mathematically or conceptually equivalent valid answer'}`,
    );
  }
  return lines.join('\n');
}

const app = express();
app.use(express.json({ limit: '40mb' }));

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasApiKey: Boolean(GEMINI_API_KEY) });
});

// 1. Extract structured Rubric from Question Paper + Marking Memo (PDFs, images, or text)
app.post('/api/rubric/extract', async (req, res) => {
  if (!GEMINI_API_KEY) {
    res.status(400).json({ error: 'Gemini API key is not configured. Check Settings > Secrets.' });
    return;
  }

  try {
    const {
      questionPaperDoc,
      memoDoc,
      questionPaperText,
      memoText,
    }: {
      questionPaperDoc?: IncomingDoc | null;
      memoDoc?: IncomingDoc | null;
      questionPaperText?: string;
      memoText?: string;
    } = req.body ?? {};

    const inputParts: Array<
      | { type: 'document'; mime_type: string; data: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];

    if (questionPaperDoc?.base64Data) {
      const mime = questionPaperDoc.mimeType || 'application/pdf';
      inputParts.push({ type: 'text', text: `DOCUMENT 1 — QUESTION PAPER (${questionPaperDoc.name || 'Question Paper'}):` });
      if (mime.startsWith('image/')) {
        inputParts.push({ type: 'image', mime_type: mime, data: questionPaperDoc.base64Data });
      } else {
        inputParts.push({ type: 'document', mime_type: mime, data: questionPaperDoc.base64Data });
      }
    } else if (questionPaperText?.trim()) {
      inputParts.push({ type: 'text', text: `DOCUMENT 1 — QUESTION PAPER (Text):\n${questionPaperText.trim()}` });
    }

    if (memoDoc?.base64Data) {
      const mime = memoDoc.mimeType || 'application/pdf';
      inputParts.push({ type: 'text', text: `DOCUMENT 2 — OFFICIAL MARKING MEMORANDUM (${memoDoc.name || 'Memo'}):` });
      if (mime.startsWith('image/')) {
        inputParts.push({ type: 'image', mime_type: mime, data: memoDoc.base64Data });
      } else {
        inputParts.push({ type: 'document', mime_type: mime, data: memoDoc.base64Data });
      }
    } else if (memoText?.trim()) {
      inputParts.push({ type: 'text', text: `DOCUMENT 2 — OFFICIAL MARKING MEMORANDUM (Text):\n${memoText.trim()}` });
    }

    if (inputParts.length === 0) {
      res.status(400).json({ error: 'Upload at least one PDF/image or paste text for the Question Paper or Memo.' });
      return;
    }

    inputParts.push({
      type: 'text',
      text: `Extract every question and sub-question (e.g., 1.1, 1.2, 2.1) into a unified structured marking rubric JSON.
For each question:
- Preserve exact question numbering as printed.
- State the exact maximum marks.
- Capture the official marking memo answer and step-by-step mark allocation criteria.
- Proactively list 2–4 valid alternative methods, equivalent forms, or conceptually equivalent phrasings a learner might write that deserve full credit even if not explicitly printed in the memo.
- Compute totalMarks as the exact sum of all sub-question maxMarks.`,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputParts,
      system_instruction: 'You are an expert curriculum examiner extracting a precise, faithful marking rubric from a Question Paper and Official Marking Memorandum. Preserve exact numbers, formulas, units, and mark allocations.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            assessmentTitle: { type: 'string' },
            subject: { type: 'string' },
            gradeLevel: { type: 'string' },
            totalMarks: { type: 'number' },
            sourceSummary: { type: 'string' },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  questionNumber: { type: 'string' },
                  section: { type: 'string' },
                  questionText: { type: 'string' },
                  maxMarks: { type: 'number' },
                  memoAnswer: { type: 'string' },
                  markingCriteria: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  acceptedAlternatives: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                },
                required: [
                  'questionNumber',
                  'questionText',
                  'maxMarks',
                  'memoAnswer',
                  'markingCriteria',
                  'acceptedAlternatives',
                ],
              },
            },
          },
          required: ['assessmentTitle', 'subject', 'totalMarks', 'questions', 'sourceSummary'],
        },
      },
    });

    const parsed = parseJsonSafe<RubricPayload | null>(interaction.output_text, null);
    if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
      res.status(502).json({
        error: 'Could not extract structured questions from the uploaded documents. Try clearer PDFs or include text notes.',
      });
      return;
    }

    const computedTotal = parsed.questions.reduce((acc, q) => acc + (Number(q.maxMarks) || 0), 0);
    res.json({
      ...parsed,
      totalMarks: parsed.totalMarks || computedTotal,
      extractedAt: new Date().toISOString(),
    });
  } catch (err) {
    const info = formatGeminiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 2. Single-frame Snap & Grade endpoint (deterministic JSON evaluation)
app.post('/api/grade-frame', async (req, res) => {
  if (!GEMINI_API_KEY) {
    res.status(400).json({ error: 'Gemini API key is not configured. Check Settings > Secrets.' });
    return;
  }

  try {
    const {
      imageBase64,
      mimeType = 'image/jpeg',
      rubric,
      targetQuestionNumber,
      systemInstructions,
      teacherNote,
    }: {
      imageBase64: string;
      mimeType?: string;
      rubric: RubricPayload | null;
      targetQuestionNumber?: string;
      systemInstructions?: string;
      teacherNote?: string;
    } = req.body ?? {};

    if (!imageBase64) {
      res.status(400).json({ error: 'No camera frame or script photo was provided.' });
      return;
    }

    const rubricText = formatRubricContext(rubric);
    const promptLines = [
      rubricText,
      '',
      targetQuestionNumber
        ? `FOCUS ON QUESTION: ${targetQuestionNumber} (if another question is clearly shown instead, report the actual visible questionNumber).`
        : 'Identify which question number(s) are clearly visible in this learner script photo and grade the primary clearly visible answer.',
      teacherNote ? `TEACHER NOTE: ${teacherNote}` : '',
      'Carefully transcribe the handwritten answer, compare it to the Official Memo, AND check whether it is mathematically or conceptually equivalent via an alternative method not explicitly printed in the memo.',
      'Give a concise, warm spoken-style reasoning string (1–2 sentences) suitable to read aloud to a teacher holding a red pen.',
    ].filter(Boolean);

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        { type: 'image', mime_type: mimeType, data: imageBase64 },
        { type: 'text', text: promptLines.join('\n') },
      ],
      system_instruction:
        systemInstructions ||
        'You are RedPen Live, an accurate and fair grading assistant. Always award full credit for mathematically or conceptually equivalent valid answers even when not listed verbatim in the marking memo.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            questionNumber: { type: 'string' },
            awardedMarks: { type: 'number' },
            maxMarks: { type: 'number' },
            status: {
              type: 'string',
              enum: ['correct', 'partial', 'alternative', 'incorrect', 'recheck'],
            },
            learnerAnswer: { type: 'string' },
            reasoning: { type: 'string' },
            alternativeUsed: { type: 'boolean' },
            alternativeNote: { type: 'string' },
            spokenSummary: { type: 'string' },
          },
          required: [
            'questionNumber',
            'awardedMarks',
            'maxMarks',
            'status',
            'learnerAnswer',
            'reasoning',
            'alternativeUsed',
            'spokenSummary',
          ],
        },
      },
    });

    const result = parseJsonSafe<Record<string, unknown> | null>(interaction.output_text, null);
    if (!result) {
      res.status(502).json({ error: 'Received an unreadable grading response from Gemini. Please snap the page again.' });
      return;
    }

    res.json(result);
  } catch (err) {
    const info = formatGeminiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// 3. Deep Recheck & Explain endpoint (re-verifies a saved question frame)
app.post('/api/recheck', async (req, res) => {
  if (!GEMINI_API_KEY) {
    res.status(400).json({ error: 'Gemini API key is not configured. Check Settings > Secrets.' });
    return;
  }

  try {
    const {
      imageBase64,
      mimeType = 'image/jpeg',
      rubric,
      questionNumber,
      previousGrade,
      teacherPrompt,
      systemInstructions,
    }: {
      imageBase64?: string;
      mimeType?: string;
      rubric: RubricPayload | null;
      questionNumber: string;
      previousGrade?: Record<string, unknown>;
      teacherPrompt?: string;
      systemInstructions?: string;
    } = req.body ?? {};

    const matchingQ = rubric?.questions?.find(
      (q) => q.questionNumber.toLowerCase() === String(questionNumber).toLowerCase(),
    );

    const inputParts: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];

    if (imageBase64) {
      inputParts.push({ type: 'image', mime_type: mimeType, data: imageBase64 });
    }

    inputParts.push({
      type: 'text',
      text: [
        `RECHECK REQUEST FOR QUESTION ${questionNumber}`,
        matchingQ
          ? `Official Question: ${matchingQ.questionText}\nMax Marks: ${matchingQ.maxMarks}\nOfficial Memo: ${matchingQ.memoAnswer}\nCriteria: ${matchingQ.markingCriteria.join('; ')}\nKnown Alternatives: ${matchingQ.acceptedAlternatives.join('; ')}`
          : formatRubricContext(rubric),
        previousGrade ? `Previous Assessment: ${JSON.stringify(previousGrade)}` : '',
        teacherPrompt ? `Teacher's Question: "${teacherPrompt}"` : 'Teacher asked to recheck this answer and explain the reasoning step by step.',
        'Re-examine the learner work critically from first principles. Check for valid alternative methods, sign errors, unit omissions, or method marks. State clearly whether the mark should stay the same or change and explain why in a warm, natural voice.',
      ]
        .filter(Boolean)
        .join('\n\n'),
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputParts,
      system_instruction:
        systemInstructions ||
        'You are RedPen Live conducting a fair, transparent moderation recheck with a teacher.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            questionNumber: { type: 'string' },
            awardedMarks: { type: 'number' },
            maxMarks: { type: 'number' },
            status: {
              type: 'string',
              enum: ['correct', 'partial', 'alternative', 'incorrect', 'recheck'],
            },
            markChanged: { type: 'boolean' },
            learnerAnswer: { type: 'string' },
            reasoning: { type: 'string' },
            alternativeUsed: { type: 'boolean' },
            alternativeNote: { type: 'string' },
            spokenSummary: { type: 'string' },
          },
          required: [
            'questionNumber',
            'awardedMarks',
            'maxMarks',
            'status',
            'markChanged',
            'learnerAnswer',
            'reasoning',
            'alternativeUsed',
            'spokenSummary',
          ],
        },
      },
    });

    const result = parseJsonSafe<Record<string, unknown> | null>(interaction.output_text, null);
    if (!result) {
      res.status(502).json({ error: 'Could not complete the recheck analysis. Please try again.' });
      return;
    }

    res.json(result);
  } catch (err) {
    const info = formatGeminiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

// Create HTTP server so Express & WebSocket share port 3000
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws/live' });

// Live API Function Declarations (omitting thinkingConfig for fast default dialogue)
const recordGradeTool: FunctionDeclaration = {
  name: 'record_grade',
  description:
    'Records or updates the awarded mark for a specific question after inspecting the learner handwritten answer on camera against the official memo and valid alternative methods.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      questionNumber: {
        type: Type.STRING,
        description: 'Exact question number such as 1.1, 1.2, 2, etc.',
      },
      awardedMarks: {
        type: Type.NUMBER,
        description: 'Numeric mark awarded (cannot exceed maxMarks).',
      },
      maxMarks: {
        type: Type.NUMBER,
        description: 'Maximum possible marks for this question from the memo.',
      },
      status: {
        type: Type.STRING,
        enum: ['correct', 'partial', 'alternative', 'incorrect', 'recheck'],
        description: 'Grading outcome category. Use "alternative" when awarding credit for a valid method not printed verbatim in the memo.',
      },
      learnerAnswer: {
        type: Type.STRING,
        description: 'Short transcription of the learner handwritten work seen on screen.',
      },
      reasoning: {
        type: Type.STRING,
        description: 'Concise rationale explaining how marks map to the memo or equivalent alternative method.',
      },
      alternativeUsed: {
        type: Type.BOOLEAN,
        description: 'True if the learner used a valid mathematically or conceptually equivalent method not explicitly listed in the memo.',
      },
      alternativeNote: {
        type: Type.STRING,
        description: 'Optional brief note describing the valid alternative method accepted.',
      },
    },
    required: [
      'questionNumber',
      'awardedMarks',
      'maxMarks',
      'status',
      'learnerAnswer',
      'reasoning',
      'alternativeUsed',
    ],
  },
};

const getQuestionEvidenceTool: FunctionDeclaration = {
  name: 'get_question_evidence',
  description:
    'Retrieves the saved camera snapshot, previous mark, learner transcription, and memo criteria for a previously viewed question so you can recheck it and explain your reasoning aloud when the teacher asks to go back.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      questionNumber: {
        type: Type.STRING,
        description: 'The question number to recall and recheck, e.g. 1.1.',
      },
    },
    required: ['questionNumber'],
  },
};

interface CachedEvidence {
  questionNumber: string;
  awardedMarks: number;
  maxMarks: number;
  status: string;
  learnerAnswer: string;
  reasoning: string;
  alternativeUsed: boolean;
  alternativeNote?: string;
  frameBase64?: string;
  timestamp: string;
}

wss.on('connection', (clientWs: WebSocket) => {
  let geminiSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  let lastVideoFrameBase64: string | null = null;
  const evidenceMemory = new Map<string, CachedEvidence>();
  let currentRubric: RubricPayload | null = null;
  let isClosed = false;

  const safeSend = (payload: Record<string, unknown>) => {
    if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  clientWs.on('message', async (rawData) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = String(msg.type || '');

    // Initialize live session with rubric + custom system instructions + voice
    if (type === 'start') {
      if (!GEMINI_API_KEY) {
        safeSend({
          type: 'error',
          message: 'Gemini API key is not configured. Check Settings > Secrets.',
        });
        return;
      }

      if (geminiSession) {
        try {
          geminiSession.close();
        } catch {
          // ignore
        }
        geminiSession = null;
      }

      currentRubric = (msg.rubric as RubricPayload | null) ?? null;
      const customInstructions = String(msg.systemInstructions || '').trim();
      const voiceName = String(msg.voiceName || 'Zephyr');

      // Hydrate any prior evidence grades passed by the client
      const initialGrades = Array.isArray(msg.existingGrades)
        ? (msg.existingGrades as Array<Record<string, unknown>>)
        : [];
      for (const g of initialGrades) {
        const qn = String(g.questionNumber || '');
        if (!qn) continue;
        evidenceMemory.set(qn.toLowerCase(), {
          questionNumber: qn,
          awardedMarks: Number(g.awardedMarks) || 0,
          maxMarks: Number(g.maxMarks) || 0,
          status: String(g.status || 'recheck'),
          learnerAnswer: String(g.learnerAnswer || ''),
          reasoning: String(g.reasoning || ''),
          alternativeUsed: Boolean(g.alternativeUsed),
          alternativeNote: g.alternativeNote ? String(g.alternativeNote) : undefined,
          frameBase64: typeof g.frameBase64 === 'string' ? g.frameBase64 : undefined,
          timestamp: String(g.timestamp || new Date().toISOString()),
        });
      }

      const fullSystemInstruction = [
        customInstructions ||
          'You are RedPen Live, a warm, collaborative AI grading assistant helping a teacher grade handwritten scripts live on camera.',
        '',
        'ACTIVE RUBRIC & MEMORANDUM CONTEXT:',
        formatRubricContext(currentRubric),
        '',
        'LIVE TOOL RULES:',
        '- Whenever you grade or update a question, immediately call record_grade with the exact mark, status, learner answer transcription, and reasoning.',
        '- Whenever the teacher asks to go back to an earlier question (e.g., "Go back to Question 1.1, recheck it, and explain why"), immediately call get_question_evidence with that questionNumber before answering so you inspect the stored snapshot and exact prior reasoning.',
      ].join('\n');

      try {
        geminiSession = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: [recordGradeTool, getQuestionEvidenceTool] }],
            systemInstruction: fullSystemInstruction,
          },
          callbacks: {
            onopen: () => {
              safeSend({ type: 'ready', voiceName });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;

              // Forward live audio chunks (24kHz PCM base64)
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', data: part.inlineData.data });
                }
              }

              // Forward transcripts
              if (content?.inputTranscription?.text) {
                safeSend({
                  type: 'transcript',
                  speaker: 'teacher',
                  text: content.inputTranscription.text,
                });
              }
              if (content?.outputTranscription?.text) {
                safeSend({
                  type: 'transcript',
                  speaker: 'assistant',
                  text: content.outputTranscription.text,
                });
              }

              // Forward interruption & turnComplete events
              if (content?.interrupted) {
                safeSend({ type: 'interrupted' });
              }
              if (content?.turnComplete) {
                safeSend({ type: 'turnComplete' });
              }

              // Handle tool calls from gemini-4-live
              const calls = message.toolCall?.functionCalls ?? [];
              if (calls.length > 0 && geminiSession) {
                const responses = [];
                for (const call of calls) {
                  const args = (call.args || {}) as Record<string, unknown>;

                  if (call.name === 'record_grade') {
                    const qn = String(args.questionNumber || 'Unknown');
                    const record: CachedEvidence = {
                      questionNumber: qn,
                      awardedMarks: Number(args.awardedMarks) || 0,
                      maxMarks: Number(args.maxMarks) || 0,
                      status: String(args.status || 'correct'),
                      learnerAnswer: String(args.learnerAnswer || ''),
                      reasoning: String(args.reasoning || ''),
                      alternativeUsed: Boolean(args.alternativeUsed),
                      alternativeNote: args.alternativeNote ? String(args.alternativeNote) : undefined,
                      frameBase64: lastVideoFrameBase64 || undefined,
                      timestamp: new Date().toISOString(),
                    };
                    evidenceMemory.set(qn.toLowerCase(), record);

                    safeSend({
                      type: 'gradeRecorded',
                      record: {
                        questionNumber: record.questionNumber,
                        awardedMarks: record.awardedMarks,
                        maxMarks: record.maxMarks,
                        status: record.status,
                        learnerAnswer: record.learnerAnswer,
                        reasoning: record.reasoning,
                        alternativeUsed: record.alternativeUsed,
                        alternativeNote: record.alternativeNote,
                        timestamp: record.timestamp,
                      },
                      captureSnapshot: true,
                    });

                    responses.push({
                      id: call.id,
                      name: call.name,
                      response: {
                        saved: true,
                        questionNumber: qn,
                        awardedMarks: record.awardedMarks,
                        maxMarks: record.maxMarks,
                      },
                    });
                  } else if (call.name === 'get_question_evidence') {
                    const qn = String(args.questionNumber || '');
                    const cached = evidenceMemory.get(qn.toLowerCase());
                    const rubricItem = currentRubric?.questions?.find(
                      (q) => q.questionNumber.toLowerCase() === qn.toLowerCase(),
                    );

                    // Re-inject the cached JPEG frame into the live video stream so Gemini sees it again
                    if (cached?.frameBase64 && geminiSession) {
                      try {
                        geminiSession.sendRealtimeInput({
                          video: { data: cached.frameBase64, mimeType: 'image/jpeg' },
                        });
                      } catch {
                        // continue with textual record
                      }
                    }

                    safeSend({ type: 'recheckFocus', questionNumber: qn });

                    responses.push({
                      id: call.id,
                      name: call.name,
                      response: cached
                        ? {
                            found: true,
                            questionNumber: cached.questionNumber,
                            previousMark: `${cached.awardedMarks}/${cached.maxMarks}`,
                            status: cached.status,
                            learnerAnswerSeen: cached.learnerAnswer,
                            previousReasoning: cached.reasoning,
                            alternativeUsed: cached.alternativeUsed,
                            snapshotReinjected: Boolean(cached.frameBase64),
                            memoCriteria: rubricItem || null,
                          }
                        : {
                            found: false,
                            questionNumber: qn,
                            memoCriteria: rubricItem || null,
                            note: 'No prior camera snapshot saved yet for this question. Ask the teacher to show that page under the camera.',
                          },
                    });
                  } else {
                    responses.push({
                      id: call.id,
                      name: call.name,
                      response: { error: `Unknown tool: ${call.name}` },
                    });
                  }
                }

                try {
                  geminiSession.sendToolResponse({ functionResponses: responses });
                } catch {
                  // ignore if socket closed
                }
              }
            },
            onerror: (err) => {
              const info = formatGeminiError(err);
              safeSend({ type: 'error', message: info.message });
            },
            onclose: () => {
              safeSend({ type: 'closed' });
            },
          },
        });

        // Trigger a warm opening greeting so the AI greets the teacher immediately by voice
        geminiSession.sendClientContent({
          turns: [
            {
              role: 'user',
              parts: [
                {
                  text: currentRubric?.questions?.length
                    ? `The teacher just started the live grading session for "${currentRubric.assessmentTitle}" (${currentRubric.questions.length} questions, ${currentRubric.totalMarks} marks total). Warmly greet the teacher in one short sentence and let them know you're ready for Question ${currentRubric.questions[0].questionNumber}.`
                    : 'The teacher just started the live grading session. Warmly greet them in one short sentence and ask them to place the first script page under the camera.',
                },
              ],
            },
          ],
          turnComplete: true,
        });
      } catch (err) {
        const info = formatGeminiError(err);
        safeSend({ type: 'error', message: info.message });
      }
      return;
    }

    if (!geminiSession) return;

    if (type === 'audio' && typeof msg.data === 'string') {
      try {
        geminiSession.sendRealtimeInput({
          audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
        });
      } catch {
        // ignore transient errors
      }
    } else if (type === 'video' && typeof msg.data === 'string') {
      lastVideoFrameBase64 = msg.data;
      try {
        geminiSession.sendRealtimeInput({
          video: { data: msg.data, mimeType: 'image/jpeg' },
        });
      } catch {
        // ignore transient errors
      }
    } else if (type === 'text' && typeof msg.text === 'string') {
      try {
        geminiSession.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: msg.text }] }],
          turnComplete: true,
        });
        safeSend({ type: 'transcript', speaker: 'teacher', text: msg.text });
      } catch {
        // ignore
      }
    } else if (type === 'stop') {
      try {
        geminiSession.close();
      } catch {
        // ignore
      }
      geminiSession = null;
      safeSend({ type: 'closed' });
    }
  });

  clientWs.on('close', () => {
    isClosed = true;
    if (geminiSession) {
      try {
        geminiSession.close();
      } catch {
        // ignore
      }
      geminiSession = null;
    }
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RedPen Live server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
