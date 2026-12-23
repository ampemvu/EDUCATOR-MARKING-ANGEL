import { useState, useEffect, useRef } from 'react';
import { Download, Printer, RotateCcw, Trash2, Loader2, CheckCircle2, AlertTriangle, XCircle, X, BookOpen, ExternalLink } from 'lucide-react';
import type { GradeRecord, ReferenceSource, RubricData } from '../types.ts';

interface MarksSheetViewProps {
  rubric: RubricData | null;
  grades: Record<string, GradeRecord>;
  systemInstructions: string;
  exportCsvSignal?: number;
  onUpsertGrade: (record: GradeRecord) => void;
  onResetScript: () => void;
  onGoToLive: () => void;
}

export function MarksSheetView({
  rubric,
  grades,
  systemInstructions,
  exportCsvSignal = 0,
  onUpsertGrade,
  onResetScript,
  onGoToLive,
}: MarksSheetViewProps) {
  const [recheckingQn, setRecheckingQn] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<GradeRecord | null>(null);
  const [recheckPrompt, setRecheckPrompt] = useState('');
  const [recheckError, setRecheckError] = useState<string | null>(null);
  const [verifyingCurriculum, setVerifyingCurriculum] = useState(false);
  const [curriculumSummary, setCurriculumSummary] = useState<string | null>(null);
  const [curriculumError, setCurriculumError] = useState<string | null>(null);
  const lastExportSignalRef = useRef(exportCsvSignal);

  const orderedRows: Array<{
    questionNumber: string;
    questionText: string;
    maxMarks: number;
    record?: GradeRecord;
  }> = [];

  const seen = new Set<string>();
  if (rubric?.questions?.length) {
    for (const q of rubric.questions) {
      seen.add(q.questionNumber.toLowerCase());
      orderedRows.push({
        questionNumber: q.questionNumber,
        questionText: q.questionText,
        maxMarks: q.maxMarks,
        record: grades[q.questionNumber],
      });
    }
  }
  for (const g of Object.values(grades)) {
    if (!seen.has(g.questionNumber.toLowerCase())) {
      orderedRows.push({
        questionNumber: g.questionNumber,
        questionText: 'Graded from live camera',
        maxMarks: g.maxMarks,
        record: g,
      });
    }
  }

  const totalAwarded = Object.values(grades).reduce((s, g) => s + (Number(g.awardedMarks) || 0), 0);
  const totalPossible = orderedRows.reduce((s, r) => s + (Number(r.maxMarks) || 0), 0);
  const percentage = totalPossible > 0 ? Math.round((totalAwarded / totalPossible) * 100) : 0;
  const alternativeCount = Object.values(grades).filter((g) => g.alternativeUsed).length;

  const handleExportCsv = () => {
    const header = ['Question', 'Awarded', 'Max', 'Status', 'Alternative Used', 'Learner Answer', 'Reasoning'];
    const rows = orderedRows.map((row) => [
      row.questionNumber,
      row.record ? String(row.record.awardedMarks) : '',
      String(row.maxMarks),
      row.record?.status ?? 'pending',
      row.record?.alternativeUsed ? 'Yes' : 'No',
      `"${(row.record?.learnerAnswer ?? '').replace(/"/g, '""')}"`,
      `"${(row.record?.reasoning ?? '').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(rubric?.assessmentTitle || 'redpen-marks').toLowerCase().replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (exportCsvSignal !== lastExportSignalRef.current) {
      lastExportSignalRef.current = exportCsvSignal;
      if (orderedRows.length > 0) {
        handleExportCsv();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportCsvSignal]);

  const handleRecheck = async (record: GradeRecord, prompt: string) => {
    setRecheckingQn(record.questionNumber);
    setRecheckError(null);
    try {
      const imageBase64 = record.snapshotDataUrl?.includes(',')
        ? record.snapshotDataUrl.split(',')[1]
        : undefined;
      const response = await fetch('/api/recheck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          rubric,
          questionNumber: record.questionNumber,
          previousGrade: record,
          teacherPrompt:
            prompt.trim() ||
            `Recheck Question ${record.questionNumber} carefully and explain why this mark is fair.`,
          systemInstructions,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Recheck failed.');

      const updated: GradeRecord = {
        ...record,
        awardedMarks: Number(data.awardedMarks) || 0,
        maxMarks: Number(data.maxMarks) || record.maxMarks,
        status: data.status || record.status,
        learnerAnswer: String(data.learnerAnswer || record.learnerAnswer),
        reasoning: String(data.reasoning || record.reasoning),
        alternativeUsed: Boolean(data.alternativeUsed),
        alternativeNote: data.alternativeNote ? String(data.alternativeNote) : record.alternativeNote,
        sources: Array.isArray(data.sources) ? (data.sources as ReferenceSource[]) : record.sources,
        timestamp: new Date().toISOString(),
      };
      onUpsertGrade(updated);
      setSelectedRecord(updated);
      setRecheckPrompt('');
    } catch (e) {
      setRecheckError(e instanceof Error ? e.message : 'Recheck failed.');
    } finally {
      setRecheckingQn(null);
    }
  };

  const handleVerifyCurriculum = async (record: GradeRecord) => {
    setVerifyingCurriculum(true);
    setCurriculumError(null);
    setCurriculumSummary(null);
    try {
      const matchingQ = rubric?.questions?.find(
        (q) => q.questionNumber.toLowerCase() === record.questionNumber.toLowerCase(),
      );
      const response = await fetch('/api/curriculum-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionText: matchingQ?.questionText || `Question ${record.questionNumber}`,
          memoAnswer: matchingQ?.memoAnswer || '',
          learnerAnswer: record.learnerAnswer,
          subject: rubric?.subject || '',
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not check textbook sources.');

      const returnedSources: ReferenceSource[] = Array.isArray(data.sources) ? data.sources : [];
      setCurriculumSummary(String(data.summary || 'Checked Siyavula and DBE textbook references.'));
      if (returnedSources.length > 0) {
        const updated: GradeRecord = {
          ...record,
          sources: returnedSources,
          timestamp: new Date().toISOString(),
        };
        onUpsertGrade(updated);
        setSelectedRecord(updated);
      }
    } catch (e) {
      setCurriculumError(e instanceof Error ? e.message : 'Could not check textbook sources.');
    } finally {
      setVerifyingCurriculum(false);
    }
  };

  const handleAdjust = (row: { questionNumber: string; maxMarks: number; record?: GradeRecord }, delta: number) => {
    const next = Math.max(0, Math.min(row.maxMarks, (row.record?.awardedMarks ?? 0) + delta));
    onUpsertGrade({
      questionNumber: row.questionNumber,
      awardedMarks: next,
      maxMarks: row.maxMarks,
      status:
        next === row.maxMarks
          ? row.record?.alternativeUsed
            ? 'alternative'
            : 'correct'
          : next > 0
            ? 'partial'
            : 'incorrect',
      learnerAnswer: row.record?.learnerAnswer ?? 'Entered manually',
      reasoning: row.record?.reasoning ?? 'Teacher override.',
      alternativeUsed: row.record?.alternativeUsed ?? false,
      alternativeNote: row.record?.alternativeNote,
      teacherOverride: true,
      snapshotDataUrl: row.record?.snapshotDataUrl,
      timestamp: new Date().toISOString(),
    });
  };

  const renderStatus = (record?: GradeRecord) => {
    if (!record) {
      return <span className="text-xs text-[#8A909E]">Pending</span>;
    }
    if (record.status === 'correct' || record.status === 'alternative') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#047857]">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {record.alternativeUsed ? 'Alternative credited' : 'Correct'}
        </span>
      );
    }
    if (record.status === 'partial' || record.status === 'recheck') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309]">
          <AlertTriangle className="w-3.5 h-3.5" />
          {record.status === 'recheck' ? 'Review' : 'Partial'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#C81E1E]">
        <XCircle className="w-3.5 h-3.5" />
        Incorrect
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 pb-24 md:pb-12 print-full">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#181A1F]">
            Marks Sheet
          </h1>
          <p className="text-sm text-[#565C68] mt-1">
            {rubric?.assessmentTitle || 'Current Script'} · {Object.keys(grades).length} graded
            {alternativeCount > 0 ? ` · ${alternativeCount} alternative method${alternativeCount === 1 ? '' : 's'} credited` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={orderedRows.length === 0}
            className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E3DC] bg-white text-xs font-semibold text-[#181A1F] hover:bg-[#F6F6F2] disabled:opacity-45 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={orderedRows.length === 0}
            className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E3DC] bg-white text-xs font-semibold text-[#181A1F] hover:bg-[#F6F6F2] disabled:opacity-45 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Print
          </button>
          <button
            type="button"
            onClick={onResetScript}
            disabled={Object.keys(grades).length === 0}
            className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E3DC] bg-white text-xs font-semibold text-[#C81E1E] hover:bg-[#FEF2F2] disabled:opacity-45 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Next Learner
          </button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-4 mb-6 bg-white border border-[#E2E3DC] rounded-2xl p-5">
        <div>
          <div className="text-xs text-[#565C68]">Total Score</div>
          <div className="font-mono text-2xl sm:text-3xl font-semibold text-[#181A1F] tabular-nums mt-0.5">
            {totalAwarded}
            <span className="text-base font-normal text-[#565C68]"> / {totalPossible || 0}</span>
          </div>
        </div>
        <div>
          <div className="text-xs text-[#565C68]">Percentage</div>
          <div className="font-mono text-2xl sm:text-3xl font-semibold text-[#C81E1E] tabular-nums mt-0.5">
            {totalPossible > 0 ? `${percentage}%` : '—'}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#565C68]">Alt. Methods Credited</div>
          <div className="font-mono text-2xl sm:text-3xl font-semibold text-[#047857] tabular-nums mt-0.5">
            {alternativeCount}
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-[#E2E3DC] rounded-2xl overflow-hidden">
        {orderedRows.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm font-medium text-[#181A1F]">No marks recorded yet</p>
            <p className="text-xs text-[#565C68] mt-1.5 max-w-sm mx-auto">
              Start a Live Desk session to stream answers or upload your rubric in Setup to pre-populate the mark sheet.
            </p>
            <button
              type="button"
              onClick={onGoToLive}
              className="mt-4 min-h-[42px] px-4 py-2 rounded-lg bg-[#C81E1E] text-white text-xs font-semibold hover:bg-[#9B1C1C] cursor-pointer"
            >
              Go to Live Desk
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E3DC] bg-[#FBFBF9] text-xs font-semibold text-[#565C68]">
                  <th className="py-3 px-4">Question</th>
                  <th className="py-3 px-4">Snapshot</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Learner Answer &amp; Reasoning</th>
                  <th className="py-3 px-4 text-right">Mark</th>
                  <th className="py-3 px-4 text-right no-print">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E3DC] text-sm">
                {orderedRows.map((row) => (
                  <tr key={row.questionNumber} className="align-top hover:bg-[#FBFBF9]">
                    <td className="py-3.5 px-4 font-mono font-semibold text-[#181A1F] whitespace-nowrap">
                      Q{row.questionNumber}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {row.record?.snapshotDataUrl ? (
                        <button
                          type="button"
                          onClick={() => setSelectedRecord(row.record!)}
                          className="block rounded-lg overflow-hidden border border-[#E2E3DC] w-16 h-12 cursor-pointer"
                        >
                          <img
                            src={row.record.snapshotDataUrl}
                            alt={`Script snapshot for Question ${row.questionNumber}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ) : (
                        <span className="text-xs text-[#8A909E]">—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">{renderStatus(row.record)}</td>
                    <td className="py-3.5 px-4 max-w-md">
                      {row.record ? (
                        <div className="space-y-1">
                          <div className="text-xs font-medium text-[#181A1F]">
                            {row.record.learnerAnswer}
                          </div>
                          <div className="text-xs text-[#565C68] leading-relaxed">
                            {row.record.reasoning}
                          </div>
                          {row.record.alternativeNote && (
                            <div className="text-xs text-[#047857]">
                              Alternative note: {row.record.alternativeNote}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[#565C68]">{row.questionText}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAdjust(row, -0.5)}
                          className="no-print w-6 h-6 rounded border border-[#E2E3DC] text-xs font-mono hover:bg-[#EFEFE9] cursor-pointer"
                        >
                          −
                        </button>
                        <span className="font-mono font-semibold tabular-nums text-[#181A1F] min-w-[44px] text-center">
                          {row.record ? row.record.awardedMarks : '—'} / {row.maxMarks}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAdjust(row, 0.5)}
                          className="no-print w-6 h-6 rounded border border-[#E2E3DC] text-xs font-mono hover:bg-[#EFEFE9] cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap no-print">
                      {row.record && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRecord(row.record!);
                            setRecheckError(null);
                            setCurriculumSummary(null);
                            setCurriculumError(null);
                          }}
                          className="min-h-[34px] px-2.5 py-1 inline-flex items-center gap-1 rounded-lg bg-[#FEF2F2] text-xs font-semibold text-[#9B1C1C] hover:bg-[#FEE2E2] cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Recheck
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recheck Evidence Drawer / Modal */}
      {selectedRecord && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recheck-title"
        >
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#E2E3DC] flex items-center justify-between gap-3">
              <div>
                <h2 id="recheck-title" className="text-base font-semibold text-[#181A1F]">
                  Recheck Question {selectedRecord.questionNumber}
                </h2>
                <p className="text-xs text-[#565C68] tabular-nums">
                  Current mark: {selectedRecord.awardedMarks} / {selectedRecord.maxMarks}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRecord(null);
                  setCurriculumSummary(null);
                  setCurriculumError(null);
                }}
                aria-label="Close recheck dialog"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#565C68] hover:bg-[#F6F6F2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {selectedRecord.snapshotDataUrl && (
                <img
                  src={selectedRecord.snapshotDataUrl}
                  alt={`Saved script frame for Question ${selectedRecord.questionNumber}`}
                  className="w-full max-h-56 object-contain rounded-xl bg-[#0F1115]"
                />
              )}

              <div className="text-sm space-y-1.5">
                <p className="font-medium text-[#181A1F]">
                  Seen: <span className="font-normal">{selectedRecord.learnerAnswer}</span>
                </p>
                <p className="text-xs text-[#565C68] leading-relaxed">
                  {selectedRecord.reasoning}
                </p>
              </div>

              {(curriculumSummary || (selectedRecord.sources && selectedRecord.sources.length > 0)) && (
                <div className="rounded-xl border border-[#E2E3DC] bg-[#FBFBF9] p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#181A1F]">
                    <BookOpen className="w-3.5 h-3.5 text-[#047857]" />
                    <span>Siyavula &amp; DBE References</span>
                  </div>
                  {curriculumSummary && (
                    <p className="text-xs text-[#3C414D] leading-relaxed">
                      {curriculumSummary}
                    </p>
                  )}
                  {selectedRecord.sources && selectedRecord.sources.length > 0 && (
                    <ul className="space-y-1">
                      {selectedRecord.sources.map((src) => {
                        let host = src.url;
                        try {
                          host = new URL(src.url).hostname.replace(/^www\./, '');
                        } catch {
                          // keep raw
                        }
                        return (
                          <li key={src.url}>
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#9B1C1C] hover:underline"
                            >
                              <span className="truncate max-w-[340px]">{src.title || host}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="recheck-ask" className="block text-xs font-semibold text-[#181A1F] mb-1.5">
                  Ask Gemini to recheck something specific
                </label>
                <textarea
                  id="recheck-ask"
                  rows={2}
                  value={recheckPrompt}
                  onChange={(e) => setRecheckPrompt(e.target.value)}
                  placeholder="e.g. Did they use a valid alternative formula on line 2? Explain why."
                  className="w-full rounded-xl border border-[#D4D6CD] bg-[#FBFBF9] px-3 py-2 text-sm text-[#181A1F] focus:outline-none focus:ring-2 focus:ring-[#C81E1E]/30"
                />
              </div>

              {(recheckError || curriculumError) && (
                <p className="text-xs text-[#991B1B] bg-[#FEF2F2] rounded-lg px-3 py-2">
                  {recheckError || curriculumError}
                </p>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#E2E3DC] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={verifyingCurriculum}
                onClick={() => handleVerifyCurriculum(selectedRecord)}
                className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E3DC] bg-white text-xs font-semibold text-[#181A1F] hover:bg-[#F6F6F2] disabled:opacity-50 cursor-pointer"
              >
                {verifyingCurriculum ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Checking...
                  </>
                ) : (
                  <>
                    <BookOpen className="w-3.5 h-3.5 text-[#047857]" />
                    Check Siyavula / DBE
                  </>
                )}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRecord(null);
                    setCurriculumSummary(null);
                    setCurriculumError(null);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold text-[#565C68] hover:bg-[#F6F6F2] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={recheckingQn === selectedRecord.questionNumber}
                  onClick={() => handleRecheck(selectedRecord, recheckPrompt)}
                  className="min-h-[40px] px-4 py-2 inline-flex items-center gap-1.5 rounded-lg bg-[#C81E1E] text-white text-xs font-semibold hover:bg-[#9B1C1C] disabled:opacity-50 cursor-pointer"
                >
                  {recheckingQn === selectedRecord.questionNumber ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Rechecking...
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      Run Recheck
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
