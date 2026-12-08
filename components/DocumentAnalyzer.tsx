import React, { useState, useRef } from 'react';
import { Download, AlertTriangle, ListChecks, ShieldCheck } from 'lucide-react';
import { DocIcon, AttachmentIcon, CheckIcon, SendIcon } from './Icons';

interface ExtractedField {
  label: string;
  value: string;
  category?: string;
}

interface RiskFlag {
  severity: 'High' | 'Medium' | 'Low';
  clause: string;
  recommendation: string;
}

interface ActionPlanItem {
  action: string;
  owner: string;
  deadline: string;
  priority: 'High' | 'Medium' | 'Low';
}

interface DocAnalysisResponse {
  summary: string;
  answer?: string;
  documentType?: string;
  keyPoints: string[];
  extractedFields: ExtractedField[];
  riskFlags?: RiskFlag[];
  actionPlan?: ActionPlanItem[];
  culturalNotes?: string;
  suggestedQuestions?: string[];
}

interface QAEntry {
  question: string;
  answer: string;
  timestamp: string;
}

type DocMode = 'summary' | 'extract' | 'compliance_audit' | 'action_plan' | 'qa';

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
};

function resolveMimeType(file: File): string {
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  const lower = file.name.toLowerCase();
  const ext = Object.keys(MIME_BY_EXT).find((e) => lower.endsWith(e));
  return ext ? MIME_BY_EXT[ext] : 'application/pdf';
}

function escapeCsv(val: string) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const DocumentAnalyzer: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    size: number;
    base64Data: string;
  } | null>(null);
  const [mode, setMode] = useState<DocMode>('summary');
  const [targetLang, setTargetLang] = useState('English');
  const [question, setQuestion] = useState('');
  const [qaHistory, setQaHistory] = useState<QAEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DocAnalysisResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    setQaHistory([]);
    const mimeType = resolveMimeType(file);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const str = String(reader.result || '');
          resolve(str.includes(',') ? str.split(',')[1] : str);
        };
        reader.onerror = () => reject(new Error('Could not read uploaded file.'));
        reader.readAsDataURL(file);
      });
      setSelectedFile({ name: file.name, mimeType, size: file.size, base64Data });
    } catch (err: any) {
      setError(err?.message || 'File read failed.');
    }
  };

  const runAnalysis = async (overrideMode?: DocMode, overrideQuestion?: string) => {
    if (!selectedFile) return;
    const activeMode = overrideMode || mode;
    const activeQuestion = overrideQuestion !== undefined ? overrideQuestion : question;
    if (activeMode === 'qa' && !activeQuestion.trim()) {
      setError('Enter a question to ask about the document.');
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/docs/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: selectedFile.name,
          mimeType: selectedFile.mimeType,
          base64Data: selectedFile.base64Data,
          mode: activeMode,
          question: activeQuestion,
          targetLang,
        }),
      });
      const data: DocAnalysisResponse & { error?: string } = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Document analysis failed (${res.status}).`);
      }
      setResult(data);
      if (activeMode === 'qa' && activeQuestion.trim() && data.answer) {
        setQaHistory((prev) => [
          {
            question: activeQuestion.trim(),
            answer: data.answer || '',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          ...prev,
        ]);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to analyze document.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportCsv = () => {
    if (!result?.extractedFields?.length) return;
    const rows = [
      ['Category', 'Field Label', 'Extracted Value'].join(','),
      ...result.extractedFields.map((f) => [escapeCsv(f.category || 'General'), escapeCsv(f.label), escapeCsv(f.value)].join(',')),
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedFile?.name || 'document'}-fields.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportMarkdown = () => {
    if (!result) return;
    const lines = [
      `# Document Intelligence Report: ${selectedFile?.name || 'Uploaded File'}`,
      `Type: ${result.documentType || 'Unclassified'} | Output Language: ${targetLang}`,
      ``,
      `## Executive Summary`,
      result.summary,
      ``,
      `## Key Takeaways`,
      ...(result.keyPoints || []).map((k) => `- ${k}`),
    ];
    if (result.riskFlags?.length) {
      lines.push('', '## Compliance & Risk Audit', ...result.riskFlags.map((r) => `- **[${r.severity}]** ${r.clause} — *Recommendation:* ${r.recommendation}`));
    }
    if (result.actionPlan?.length) {
      lines.push('', '## Operational Action Plan', ...result.actionPlan.map((a) => `- **[${a.priority}]** ${a.action} (Owner: ${a.owner}, Deadline: ${a.deadline})`));
    }
    if (result.extractedFields?.length) {
      lines.push('', '## Extracted Structured Fields', ...result.extractedFields.map((f) => `- **${f.label}:** ${f.value}`));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedFile?.name || 'document'}-report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full animate-fade-in p-4 sm:p-6 max-w-6xl mx-auto w-full overflow-y-auto custom-scrollbar space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div>
          <h1 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight">
            Document &amp; Compliance Intelligence
          </h1>
          <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1">
            Audit contracts &amp; SLAs, extract operational action plans, structure tabular data, and query files with grounded citations
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.04] flex-wrap">
          {(
            [
              { id: 'summary', label: 'Summarize' },
              { id: 'extract', label: 'Extract Data' },
              { id: 'compliance_audit', label: 'Compliance Audit' },
              { id: 'action_plan', label: 'Action Plan' },
              { id: 'qa', label: 'Ask Document' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                mode === tab.id
                  ? 'bg-[#2563EB] dark:bg-[#397BFF] text-white'
                  : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Upload & Config Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFilePick(e.dataTransfer.files?.[0]);
          }}
          className="lg:col-span-7 p-5 rounded-2xl border border-dashed border-slate-300 dark:border-white/20 bg-white dark:bg-[#0B1424]/50 hover:border-[#2563EB] dark:hover:border-[#397BFF] cursor-pointer transition-colors flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] flex items-center justify-center shrink-0">
              <DocIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA] truncate">
                {selectedFile ? selectedFile.name : 'Choose or drop an operational document'}
              </p>
              <p className="text-xs text-[#475569] dark:text-[#A7B0C0] truncate font-mono-tabular">
                {selectedFile
                  ? `${selectedFile.mimeType} · ${(selectedFile.size / 1024).toFixed(1)} KB`
                  : 'Supports .pdf, .docx, .xlsx, .pptx, .csv, .txt'}
              </p>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-lg bg-slate-900/[0.05] dark:bg-white/[0.07] text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] flex items-center gap-1.5 whitespace-nowrap shrink-0">
            <AttachmentIcon className="w-3.5 h-3.5" /> Browse
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv"
            className="hidden"
            onChange={(e) => handleFilePick(e.target.files?.[0])}
          />
        </div>

        <div className="lg:col-span-5 p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 flex flex-col justify-between gap-3">
          <div className="flex items-center gap-3">
            <label className="text-xs font-medium text-[#475569] dark:text-[#A7B0C0] whitespace-nowrap">Output Language</label>
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-slate-900/[0.04] dark:bg-white/[0.05] text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none"
            >
              {['English', 'French', 'Swahili', 'Portuguese', 'Arabic', 'Yoruba', 'Hausa', 'Zulu', 'Amharic'].map((lang) => (
                <option key={lang} value={lang} className="bg-white dark:bg-[#0B1424]">
                  {lang}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => runAnalysis()}
              disabled={!selectedFile || isLoading}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
            >
              {isLoading ? 'Running Intelligence...' : 'Execute Analysis'}
            </button>
            {result && (
              <>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] hover:border-[#2563EB] flex items-center gap-1 whitespace-nowrap"
                  title="Export full report as Markdown"
                >
                  <Download className="w-3.5 h-3.5" /> .md
                </button>
                {result.extractedFields?.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium text-[#0B1424] dark:text-[#F5F7FA] hover:border-[#2563EB] flex items-center gap-1 whitespace-nowrap"
                    title="Export extracted fields as CSV"
                  >
                    <Download className="w-3.5 h-3.5" /> .csv
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Question Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setMode('qa');
          runAnalysis('qa', question);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a grounded question about liability clauses, payment milestones, penalties, or regulatory jurisdiction..."
          className="flex-1 px-4 py-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none focus:ring-1 focus:ring-[#2563EB]"
        />
        <button
          type="submit"
          disabled={!selectedFile || !question.trim() || isLoading}
          className="px-4 py-3 rounded-xl bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold hover:bg-[#1D4ED8] disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap"
        >
          <SendIcon className="w-3.5 h-3.5" /> Ask File
        </button>
      </form>

      {error && <div className="p-3.5 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-medium">{error}</div>}

      {isLoading && (
        <div className="p-12 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/40 flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-[#475569] dark:text-[#A7B0C0]">Reading file contents and auditing operational structure...</span>
        </div>
      )}

      {!isLoading && result && (
        <div className="space-y-6">
          {/* Persistent Grounded Q&A Thread */}
          {qaHistory.length > 0 && (
            <div className="space-y-3">
              {qaHistory.map((qa, i) => (
                <div key={i} className="p-5 rounded-2xl border border-[#2563EB]/25 dark:border-[#397BFF]/30 bg-[#2563EB]/[0.04] dark:bg-[#397BFF]/[0.07] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#2563EB] dark:text-[#4DE4E8]">Q: {qa.question}</span>
                    <span className="font-mono-tabular text-[#475569] dark:text-[#A7B0C0]">{qa.timestamp}</span>
                  </div>
                  <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA] leading-relaxed whitespace-pre-wrap">{qa.answer}</p>
                </div>
              ))}
            </div>
          )}

          {/* Compliance & Risk Flags */}
          {result.riskFlags && result.riskFlags.length > 0 && (
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <span>Compliance &amp; Clause Risk Matrix ({result.riskFlags.length})</span>
              </div>
              <div className="overflow-x-auto border border-slate-200 dark:border-white/10 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03] text-[#475569] dark:text-[#A7B0C0]">
                    <tr>
                      <th className="p-2.5 font-semibold">Severity</th>
                      <th className="p-2.5 font-semibold">Clause / Exposure</th>
                      <th className="p-2.5 font-semibold">Operational Recommendation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                    {result.riskFlags.map((flag, idx) => (
                      <tr key={idx}>
                        <td
                          className={`p-2.5 font-semibold whitespace-nowrap ${
                            flag.severity === 'High'
                              ? 'text-red-600 dark:text-red-400'
                              : flag.severity === 'Medium'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {flag.severity}
                        </td>
                        <td className="p-2.5 text-[#0B1424] dark:text-[#F5F7FA]">{flag.clause}</td>
                        <td className="p-2.5 text-[#475569] dark:text-[#A7B0C0]">{flag.recommendation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Execution Action Plan */}
          {result.actionPlan && result.actionPlan.length > 0 && (
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                <ListChecks className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8]" />
                <span>Operational Action Plan ({result.actionPlan.length})</span>
              </div>
              <div className="overflow-x-auto border border-slate-200 dark:border-white/10 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/[0.03] dark:bg-white/[0.03] text-[#475569] dark:text-[#A7B0C0]">
                    <tr>
                      <th className="p-2.5 font-semibold">Action</th>
                      <th className="p-2.5 font-semibold">Owner</th>
                      <th className="p-2.5 font-semibold">Deadline</th>
                      <th className="p-2.5 font-semibold">Priority</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                    {result.actionPlan.map((step, idx) => (
                      <tr key={idx}>
                        <td className="p-2.5 text-[#0B1424] dark:text-[#F5F7FA]">{step.action}</td>
                        <td className="p-2.5 text-[#475569] dark:text-[#A7B0C0] whitespace-nowrap">{step.owner}</td>
                        <td className="p-2.5 font-mono-tabular text-[#475569] dark:text-[#A7B0C0] whitespace-nowrap">{step.deadline}</td>
                        <td className="p-2.5 font-semibold text-[#2563EB] dark:text-[#4DE4E8] whitespace-nowrap">{step.priority}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-4">
              <div className="flex items-center justify-between text-xs text-[#475569] dark:text-[#A7B0C0]">
                <span className="font-semibold text-[#0B1424] dark:text-[#F5F7FA] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8]" />
                  Executive Summary
                </span>
                {result.documentType && <span>{result.documentType}</span>}
              </div>
              <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA] leading-relaxed whitespace-pre-wrap">{result.summary}</p>

              {result.keyPoints?.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2">
                  <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Key Takeaways</h3>
                  <ul className="space-y-2">
                    {result.keyPoints.map((pt, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-xs text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
                        <CheckIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#4DE4E8] shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.culturalNotes && (
                <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Regional &amp; Cultural Context</h3>
                  <p className="text-xs text-[#475569] dark:text-[#A7B0C0] leading-relaxed">{result.culturalNotes}</p>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-5">
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-3">
                <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Extracted Structured Fields</h3>
                {result.extractedFields?.length > 0 ? (
                  <div className="divide-y divide-slate-200 dark:divide-white/10">
                    {result.extractedFields.map((field, idx) => (
                      <div key={idx} className="py-2.5 flex items-baseline justify-between gap-4 text-xs">
                        <span className="text-[#475569] dark:text-[#A7B0C0] shrink-0">{field.label}</span>
                        <span className="font-medium text-[#0B1424] dark:text-[#F5F7FA] text-right font-mono-tabular">
                          {field.value}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#475569] dark:text-[#A7B0C0]">No structured key-value fields found.</p>
                )}
              </div>

              {result.suggestedQuestions && result.suggestedQuestions.length > 0 && (
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1424]/50 space-y-2.5">
                  <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Operational Drilldown Prompts</h3>
                  <div className="space-y-1.5">
                    {result.suggestedQuestions.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setQuestion(q);
                          setMode('qa');
                          runAnalysis('qa', q);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg bg-slate-900/[0.03] dark:bg-white/[0.04] hover:bg-[#2563EB]/10 dark:hover:bg-[#397BFF]/15 text-xs text-[#0B1424] dark:text-[#F5F7FA] transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DocumentAnalyzer;
