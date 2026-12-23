import { useState } from 'react';
import { Copy, Check, RotateCcw } from 'lucide-react';
import {
  DEFAULT_SYSTEM_INSTRUCTIONS,
  MVP_ROADMAP,
  STARTER_SNIPPET,
  ZERO_BUDGET_STACK,
} from '../data/blueprintData.ts';

interface BlueprintViewProps {
  systemInstructions: string;
  onChangeSystemInstructions: (value: string) => void;
}

export function BlueprintView({
  systemInstructions,
  onChangeSystemInstructions,
}: BlueprintViewProps) {
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const handleCopy = async (text: string, which: 'prompt' | 'snippet') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'prompt') {
        setCopiedPrompt(true);
        window.setTimeout(() => setCopiedPrompt(false), 1800);
      } else {
        setCopiedSnippet(true);
        window.setTimeout(() => setCopiedSnippet(false), 1800);
      }
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 pb-24 md:pb-12 space-y-12">
      <div className="max-w-3xl">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#181A1F] leading-tight">
          Architecture, roadmap &amp; grading prompt
        </h1>
        <p className="mt-2.5 text-[15px] sm:text-base text-[#565C68] leading-relaxed">
          Everything behind this $0-budget prototype — the free-tier Gemini stack, phased build plan, and the live System Instructions prompt powering the assistant. Edits you make below apply immediately to your next Live Desk session.
        </p>
      </div>

      {/* Section 1: Editable System Instructions Prompt */}
      <section className="bg-white border border-[#E2E3DC] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E2E3DC]">
          <div>
            <h2 className="text-lg font-semibold text-[#181A1F]">
              01. Live System Instructions (Grading Brain)
            </h2>
            <p className="text-xs sm:text-sm text-[#565C68] mt-0.5">
              Copy this directly into Google AI Studio or customize it for your subject rules. Changes sync live with the grading desk.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onChangeSystemInstructions(DEFAULT_SYSTEM_INSTRUCTIONS)}
              className="min-h-[38px] px-3 py-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E3DC] text-xs font-medium text-[#565C68] hover:text-[#181A1F] hover:bg-[#F6F6F2] whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={() => handleCopy(systemInstructions, 'prompt')}
              className="min-h-[38px] px-3.5 py-1.5 inline-flex items-center gap-1.5 rounded-lg bg-[#181A1F] text-white text-xs font-semibold hover:bg-[#2E323B] whitespace-nowrap cursor-pointer"
            >
              {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPrompt ? 'Copied' : 'Copy Prompt'}
            </button>
          </div>
        </div>

        <textarea
          aria-label="System instructions for the AI grading brain"
          value={systemInstructions}
          onChange={(e) => onChangeSystemInstructions(e.target.value)}
          rows={13}
          className="mt-4 w-full rounded-xl border border-[#D4D6CD] bg-[#FBFBF9] p-4 font-mono text-xs sm:text-[13px] leading-relaxed text-[#181A1F] focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30 focus:border-[#C81E1E]"
        />
      </section>

      {/* Section 2: $0-Budget Tech Stack */}
      <section>
        <div className="mb-4">
          <h2 className="text-xl font-semibold text-[#181A1F]">02. $0-Budget Tech Stack</h2>
          <p className="text-sm text-[#565C68] mt-1">
            Built with standard browser APIs and free-tier Gemini models — zero paid TTS, STT, avatar, or database services required for the prototype.
          </p>
        </div>

        <div className="bg-white border border-[#E2E3DC] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E3DC] bg-[#FBFBF9] text-xs font-semibold text-[#565C68]">
                  <th className="py-3 px-4">Layer</th>
                  <th className="py-3 px-4">Technology</th>
                  <th className="py-3 px-4">Role in App</th>
                  <th className="py-3 px-4">Cost Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E3DC] text-sm">
                {ZERO_BUDGET_STACK.map((item) => (
                  <tr key={item.layer} className="align-top">
                    <td className="py-3.5 px-4 font-semibold text-[#181A1F] whitespace-nowrap">
                      {item.layer}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#C81E1E] whitespace-nowrap">
                      {item.technology}
                    </td>
                    <td className="py-3.5 px-4 text-[#181A1F] leading-relaxed min-w-[240px]">
                      {item.role}
                    </td>
                    <td className="py-3.5 px-4 text-[#565C68] leading-relaxed min-w-[220px]">
                      {item.freeTierNotes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 3: MVP Development Roadmap */}
      <section>
        <div className="mb-4">
          <h2 className="text-xl font-semibold text-[#181A1F]">03. Step-by-Step MVP Roadmap</h2>
          <p className="text-sm text-[#565C68] mt-1">
            Phases 1 and 2 are already wired inside this live prototype so you can test with a real paper today.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {MVP_ROADMAP.map((phase) => (
            <div key={phase.phase} className="bg-white border border-[#E2E3DC] rounded-2xl p-5 sm:p-6">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-base font-semibold text-[#181A1F]">{phase.phase}</h3>
                <span className="font-mono text-xs text-[#565C68] whitespace-nowrap shrink-0">
                  {phase.timeframe}
                </span>
              </div>
              <p className="mt-2 text-sm text-[#565C68] leading-relaxed">{phase.goal}</p>
              <ul className="mt-4 space-y-2 border-t border-[#E2E3DC] pt-3.5 text-sm text-[#181A1F]">
                {phase.milestones.map((m) => (
                  <li key={m} className="leading-relaxed flex gap-2.5">
                    <span className="text-[#C81E1E] font-mono text-xs mt-1 shrink-0">—</span>
                    <span>{m}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Section 4: Core Live Camera Streaming Pattern */}
      <section className="bg-white border border-[#E2E3DC] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E3DC]">
          <div>
            <h2 className="text-lg font-semibold text-[#181A1F]">04. Core Frame-Streaming Pattern</h2>
            <p className="text-xs sm:text-sm text-[#565C68] mt-0.5">
              1 FPS JPEG sampling balances crisp handwriting legibility with zero free-tier throttling.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy(STARTER_SNIPPET, 'snippet')}
            className="min-h-[38px] px-3.5 py-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E3DC] text-xs font-medium text-[#181A1F] hover:bg-[#F6F6F2] whitespace-nowrap cursor-pointer"
          >
            {copiedSnippet ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSnippet ? 'Copied' : 'Copy Snippet'}
          </button>
        </div>
        <pre className="mt-4 overflow-x-auto rounded-xl bg-[#0F1115] text-[#E5E7EB] p-4 font-mono text-xs leading-relaxed">
          <code>{STARTER_SNIPPET}</code>
        </pre>
      </section>
    </div>
  );
}
