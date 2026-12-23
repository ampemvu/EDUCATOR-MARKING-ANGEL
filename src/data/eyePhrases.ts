import type { EducatorProfile, GuideTarget, NavTab, OrbState } from '../types.ts';

/**
 * Formats an educator's formal spoken address (e.g. "Mr. Dlamini", "Mrs. Naidoo", "Dr. Patel").
 * Falls back cleanly to firstName if surname/title aren't provided.
 */
export function formatFormalName(profile: EducatorProfile | null | undefined): string {
  if (!profile) return '';
  const title = profile.title.trim();
  const surname = profile.surname.trim();
  const firstName = profile.firstName.trim();

  if (title && surname) {
    const cleanTitle = title.endsWith('.') || title === 'Miss' ? title : `${title}.`;
    return `${cleanTitle} ${surname}`;
  }
  if (surname) return surname;
  if (title && firstName) {
    const cleanTitle = title.endsWith('.') || title === 'Miss' ? title : `${title}.`;
    return `${cleanTitle} ${firstName}`;
  }
  return firstName;
}

function withName(name: string | undefined, lead: string, tail = ''): string {
  const clean = name?.trim();
  if (!clean) return `${lead}${tail}`;
  return `${lead}, ${clean}${tail}`;
}

export const EYE_PHRASES = {
  askIdentity: () =>
    'Hello! Before we begin, please choose your title and enter your name and surname right below me so I know how to address you properly.',
  angelIntro: (formalName: string) =>
    `Hello ${formalName}! My name is Angel. I'm going to assist you, help you look cool, finish marking your scripts on time, and keep you company. I hope we will work well together.`,
  thinkingPause: () => 'Thinking...',
  askHowToHelp: (formalName?: string) =>
    formalName
      ? `What can I help you with, ${formalName}?`
      : 'What can I help you with?',
  welcome: (name?: string) =>
    `${withName(name, 'Hello', '')}. What can I help you with? Would you like us to mark scripts today?`,
  loading: (name?: string) =>
    `${withName(name, 'Loading your grading desk', '')}.`,
  thinking: () => 'Thinking...',
  reading: () => 'Let me scan through this page carefully.',
  lensDirty: () =>
    "I can't see clearly. Please wipe clean your camera lens or move the script closer — handwriting not detected.",
  guideUpload: (name?: string) =>
    `${withName(name, 'Wonderful', '')}! I've highlighted the upload boxes below. Please upload your Question Paper and Official Marking Memo in PDF form.`,
  guideExtract: () =>
    'Great, your documents are ready! Tap Extract Marking Rubric so I can learn every mark and valid alternative method.',
  guideOpenLive: () =>
    'Your marking memo is locked in. Mount your phone over a script and tap Open Live Desk, or say live desk.',
  guideMarks: () =>
    'Here is your Marks Sheet. You can adjust any mark with red-pen controls, recheck a saved snapshot, verify with Siyavula and Department of Education textbooks, or export CSV.',
  guideBlueprint: () =>
    'Here is the Blueprint — your free-tier stack, roadmap, and live grading prompt.',
  guideCamera: () =>
    'Opening your live grading desk. Point your camera straight down at the learner script, or upload a script photo.',
  alternativeFound: (qNum: string) =>
    `Valid alternative method detected for Question ${qNum}. Awarding fair credit!`,
  fullMarks: (qNum: string) =>
    `Lovely work! Question ${qNum} earns full marks.`,
  helpTour: () =>
    'I can answer general curriculum questions, verify alternative answers using Siyavula and Department of Basic Education textbooks, upload PDFs, extract your rubric, open the live camera, grade pages, recheck questions, and export CSV.',
  didNotCatch: () =>
    'I did not catch that clearly. Press record or type below and tell me what you need.',
  noMic: () =>
    'Voice recording is unavailable in this browser. You can type straight to me or tap any quick command below.',
};

export interface NavigationAction {
  tab?: NavTab;
  guideTarget: GuideTarget;
  eyeState: OrbState;
  spoken: string;
  triggerGrade?: boolean;
  triggerExtract?: boolean;
  triggerLive?: boolean;
  triggerExport?: boolean;
  triggerReset?: boolean;
  silence?: boolean;
}

export function resolveEyeCommand(
  rawText: string,
  context: {
    teacherName?: string;
    hasDocs: boolean;
    hasRubric: boolean;
  },
): NavigationAction {
  const text = rawText.toLowerCase().trim();

  if (/\b(stop|quiet|silence|shh|mute)\b/.test(text)) {
    return { guideTarget: null, eyeState: 'idle', spoken: '', silence: true };
  }

  if (/\b(export|download csv|csv)\b/.test(text)) {
    return {
      tab: 'marks',
      guideTarget: 'marks-sheet',
      eyeState: 'wink',
      spoken: 'Exporting your marks sheet as a CSV right now.',
      triggerExport: true,
    };
  }

  if (/\b(next learner|reset script|clear marks)\b/.test(text)) {
    return {
      tab: 'marks',
      guideTarget: null,
      eyeState: 'wink',
      spoken: 'Clearing the previous learner marks so you are ready for the next script.',
      triggerReset: true,
    };
  }

  if (/\b(help|what can you do|commands|tour|guide|how|features)\b/.test(text)) {
    return { guideTarget: null, eyeState: 'glance', spoken: EYE_PHRASES.helpTour() };
  }

  if (/\b(marks|mark sheet|score|scores|total|results|print)\b/.test(text)) {
    return {
      tab: 'marks',
      guideTarget: 'marks-sheet',
      eyeState: 'wink',
      spoken: EYE_PHRASES.guideMarks(),
    };
  }

  if (/\b(blueprint|prompt|roadmap|stack|settings|instructions)\b/.test(text)) {
    return {
      tab: 'blueprint',
      guideTarget: null,
      eyeState: 'glance',
      spoken: EYE_PHRASES.guideBlueprint(),
    };
  }

  if (/\b(grade|check this|mark this|scan this|read this|snap)\b/.test(text)) {
    return {
      tab: 'live',
      guideTarget: 'grade-button',
      eyeState: 'reading',
      spoken: EYE_PHRASES.reading(),
      triggerGrade: true,
    };
  }

  if (/\b(live|camera|desk|voice|start session|start grading)\b/.test(text)) {
    return {
      tab: 'live',
      guideTarget: 'camera-stage',
      eyeState: 'connecting',
      spoken: EYE_PHRASES.guideCamera(),
      triggerLive: true,
    };
  }

  if (/\b(extract|build rubric|parse|read pdf)\b/.test(text)) {
    return {
      tab: 'setup',
      guideTarget: 'extract-rubric',
      eyeState: 'thinking',
      spoken: context.hasDocs ? EYE_PHRASES.thinking() : EYE_PHRASES.guideUpload(context.teacherName),
      triggerExtract: context.hasDocs,
    };
  }

  if (/\b(upload|pdf|memo|question paper|setup|document|paper)\b/.test(text)) {
    return {
      tab: 'setup',
      guideTarget: 'upload-pdfs',
      eyeState: 'wink',
      spoken: EYE_PHRASES.guideUpload(context.teacherName),
    };
  }

  if (/\b(yes|yeah|yep|sure|okay|ok|please|mark scripts|let's mark|lets mark|start|begin|ready)\b/.test(text)) {
    if (!context.hasDocs && !context.hasRubric) {
      return {
        tab: 'setup',
        guideTarget: 'upload-pdfs',
        eyeState: 'wink',
        spoken: EYE_PHRASES.guideUpload(context.teacherName),
      };
    }
    if (context.hasDocs && !context.hasRubric) {
      return {
        tab: 'setup',
        guideTarget: 'extract-rubric',
        eyeState: 'wink',
        spoken: EYE_PHRASES.guideExtract(),
      };
    }
    return {
      tab: 'live',
      guideTarget: 'camera-stage',
      eyeState: 'wink',
      spoken: EYE_PHRASES.guideOpenLive(),
    };
  }

  if (/\b(no|not now|later|cancel)\b/.test(text)) {
    return {
      guideTarget: null,
      eyeState: 'idle',
      spoken: 'No problem at all. I am right here keeping you company whenever you are ready.',
    };
  }

  return { guideTarget: null, eyeState: 'squint', spoken: EYE_PHRASES.didNotCatch() };
}

export const QUICK_EYE_COMMANDS = [
  'I want to mark scripts',
  'What can you do?',
  'Upload PDFs',
  'Open Live Desk',
  'Check my score',
  'Export CSV',
];
