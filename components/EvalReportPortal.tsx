import React, { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  ShieldCheck,
  AlertTriangle,
  Download,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Check,
  FileJson,
  Cpu,
  Globe,
} from 'lucide-react';
import type { EvalRunRecord, EvalVerifiableReport } from '../types';
import { verifyPublicEvalReport } from '../services/tokenClient';
import { AFRICAN_JURISDICTIONS } from '../constants/africanJurisdictions';

interface EvalReportPortalProps {
  token: string;
  onExit: () => void;
}

export function exportEvalReportPdf(report: EvalVerifiableReport, run: EvalRunRecord | null, integrityVerified: boolean) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 44;
  let y = 52;
  const maxWidth = 595 - margin * 2;

  const addLine = (text: string, size = 10, bold = false, gap = 16) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(text, maxWidth);
    for (const line of lines) {
      if (y > 775) {
        doc.addPage();
        y = 50;
      }
      doc.text(line, margin, y);
      y += size * 1.35;
    }
    y += Math.max(0, gap - size);
  };

  addLine('OLHO AI — VERIFIABLE MODEL EVALUATION REPORT', 14, true, 18);
  addLine(`${report.reportCode} · Issued ${new Date(report.issuedAt).toLocaleString()}`, 9, false, 18);
  addLine(report.title, 12, true, 14);
  addLine(`Organization: ${report.organizationName} | Jurisdiction: ${report.jurisdictionCode}`, 10, false, 12);
  addLine(`Intended Use: ${report.intendedUse}`, 10, false, 12);
  addLine(`Model Evaluated: ${report.modelEvaluated} | Decision: ${report.decisionVerdict}`, 10, true, 16);

  addLine('Executive Summary', 11, true, 12);
  addLine(report.executiveSummary, 10, false, 18);

  addLine('Evidence Metrics & Hardware Telemetry', 11, true, 12);
  addLine(
    `Overall Score: ${report.overallScore}%   |   African Context Fidelity: ${report.africanContextScore}%   |   p95 Latency: ${report.p95LatencyMs} ms   |   Est. Cost / 1k Requests: $${report.costPer1kUsd}`,
    9.5,
    false,
    14
  );

  if (run?.caseResults?.length) {
    addLine(`Itemized Benchmark Evidence (${run.caseResults.length} Cases)`, 11, true, 14);
    run.caseResults.forEach((c, idx) => {
      addLine(`${idx + 1}. ${c.title} (${c.language} · ${c.region}) — Overall ${c.scores.overall}% · ${c.latencyMs}ms`, 9.5, true, 10);
      addLine(`Judge Rationale: ${c.judgeRationale}`, 9, false, 10);
      addLine(`Gap Analysis: ${c.gapAnalysis}`, 9, false, 14);
    });
  }

  addLine('Cryptographic Integrity Proof', 11, true, 12);
  addLine(`Status: ${integrityVerified ? 'VERIFIED (SHA-256 + HMAC-SHA256 Match)' : 'UNVERIFIED'}`, 9.5, true, 12);
  addLine(`Payload SHA-256: ${report.payloadHash}`, 8, false, 10);
  addLine(`HMAC-SHA256 Signature: ${report.signatureHmac}`, 8, false, 10);

  doc.save(`${report.reportCode}.pdf`);
}

export function downloadEvalCertificateJson(report: EvalVerifiableReport, verification: any) {
  const bundle = {
    report,
    verification,
    canonicalEvidence: (() => {
      try {
        return JSON.parse(report.canonicalPayload);
      } catch {
        return report.canonicalPayload;
      }
    })(),
  };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${report.reportCode}-certificate.json`;
  a.click();
  URL.revokeObjectURL(url);
}

const EvalReportPortal: React.FC<EvalReportPortalProps> = ({ token, onExit }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<EvalVerifiableReport | null>(null);
  const [run, setRun] = useState<EvalRunRecord | null>(null);
  const [verification, setVerification] = useState<{
    integrityVerified: boolean;
    hashMatches: boolean;
    signatureMatches: boolean;
    algorithm: string;
    recomputedHash: string;
    verifiedAt: string;
  } | null>(null);
  const [copiedHash, setCopiedHash] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    verifyPublicEvalReport(token)
      .then((res) => {
        if (!active) return;
        setReport(res.report);
        setRun(res.run);
        setVerification(res.verification);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || 'Unable to verify evaluation report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const jur = AFRICAN_JURISDICTIONS.find((j) => j.code === report?.jurisdictionCode);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#896A39] dark:border-[#C9A66B] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Verifying cryptographic digest and audit trail...</p>
        </div>
      </div>
    );
  }

  if (error || !report || !verification) {
    return (
      <div className="min-h-screen bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8] flex items-center justify-center p-6">
        <div className="max-w-md w-full space-y-4 text-center">
          <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
          <h1 className="font-brand text-xl font-bold">Report Verification Unavailable</h1>
          <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0]">
            {error || 'This verification link may have been disabled or rotated.'}
          </p>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#F2EFE8] dark:text-[#171B1C] bg-[#896A39] dark:bg-[#C9A66B] rounded-lg whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Workspace</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8] py-8 px-4 sm:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Evaluation Studio</span>
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => downloadEvalCertificateJson(report, verification)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] hover:text-[#896A39] dark:hover:text-[#DDBB82] transition-colors whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Download Signed JSON</span>
            </button>
            <button
              type="button"
              onClick={() => exportEvalReportPdf(report, run, verification.integrityVerified)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#F2EFE8] dark:text-[#171B1C] bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF Report</span>
            </button>
          </div>
        </div>

        {/* Cryptographic Verification Banner (Borderless) */}
        <div className="space-y-2 py-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            {verification.integrityVerified ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Cryptographically Verified</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400">
                <AlertTriangle className="w-4 h-4" />
                <span>Integrity Check Failed</span>
              </span>
            )}
            <span aria-hidden="true" className="text-[#5C5447] dark:text-[#B5AEA0]">·</span>
            <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">{report.reportCode}</span>
            <span aria-hidden="true" className="text-[#5C5447] dark:text-[#B5AEA0]">·</span>
            <span className="text-[#5C5447] dark:text-[#B5AEA0]">{verification.algorithm}</span>
            <span aria-hidden="true" className="text-[#5C5447] dark:text-[#B5AEA0]">·</span>
            <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
              Verified {report.verifyCount} time{report.verifyCount === 1 ? '' : 's'}
            </span>
          </div>

          <h1 className="font-brand text-2xl sm:text-3xl font-bold tracking-tight text-balance">
            {report.title}
          </h1>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
            <span>{report.organizationName}</span>
            <span aria-hidden="true">·</span>
            <span>{report.intendedUse}</span>
            <span aria-hidden="true">·</span>
            <span>
              Jurisdiction: {jur ? `${jur.name} (${jur.legalSystem})` : report.jurisdictionCode}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#896A39] dark:text-[#DDBB82]">{report.decisionVerdict}</span>
          </div>
        </div>

        {/* Summary KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 py-4">
          <div>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Overall Readiness</p>
            <p className="text-2xl font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8] mt-1">
              {report.overallScore}%
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">African Context Fidelity</p>
            <p className="text-2xl font-bold font-mono-tabular text-[#896A39] dark:text-[#DDBB82] mt-1">
              {report.africanContextScore}%
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Measured p95 Latency</p>
            <p className="text-2xl font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8] mt-1">
              {report.p95LatencyMs} ms
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Cost / 1,000 Requests</p>
            <p className="text-2xl font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8] mt-1">
              ${report.costPer1kUsd.toFixed(4)}
            </p>
          </div>
        </div>

        {/* Executive Finding */}
        <section className="space-y-2 py-2">
          <h2 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">Executive Assessment</h2>
          <p className="text-sm leading-relaxed text-[#5C5447] dark:text-[#B5AEA0]">{report.executiveSummary}</p>
        </section>

        {/* Proof Digests */}
        <section className="space-y-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
              Tamper-Evident Attestation Digests
            </h2>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(
                  `Report: ${report.reportCode}\nSHA-256: ${report.payloadHash}\nHMAC-SHA256: ${report.signatureHmac}`
                );
                setCopiedHash(true);
                setTimeout(() => setCopiedHash(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] whitespace-nowrap"
            >
              {copiedHash ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedHash ? 'Copied Proof' : 'Copy Digests'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono-tabular">
            <div className="space-y-1">
              <div className="text-[#5C5447] dark:text-[#B5AEA0] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Canonical Payload SHA-256</span>
              </div>
              <div className="break-all text-[#171B1C] dark:text-[#F2EFE8]">{report.payloadHash}</div>
            </div>
            <div className="space-y-1">
              <div className="text-[#5C5447] dark:text-[#B5AEA0] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Authority HMAC-SHA256 Signature</span>
              </div>
              <div className="break-all text-[#171B1C] dark:text-[#F2EFE8]">{report.signatureHmac}</div>
            </div>
          </div>
        </section>

        {/* Underlying Evidence Cases */}
        {run && (
          <section className="space-y-4 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                Audited Test Cases & Runtime Evidence ({run.caseResults.length})
              </h2>
              <div className="flex items-center gap-3 text-xs text-[#5C5447] dark:text-[#B5AEA0] font-mono-tabular">
                <span className="inline-flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5" />
                  {run.hostSnapshot?.cpuCores || 2} cores · {run.avgTokensPerSec} tok/s
                </span>
                <span className="inline-flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5" />
                  {report.modelEvaluated || run.modelId}
                </span>
              </div>
            </div>

            <div className="space-y-6">
              {run.caseResults.map((item) => (
                <div key={item.caseId} className="space-y-2 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">{item.title}</h3>
                      <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                        {item.language} · {item.region} · {item.domain}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono-tabular">
                      <span className="font-semibold text-[#896A39] dark:text-[#DDBB82]">
                        Score {item.scores.overall}%
                      </span>
                      <span className="text-[#5C5447] dark:text-[#B5AEA0]">
                        Cultural {item.scores.culturalFidelity}%
                      </span>
                      <span className="text-[#5C5447] dark:text-[#B5AEA0]">{item.latencyMs} ms</span>
                      <span className="text-[#5C5447] dark:text-[#B5AEA0]">{item.totalTokens} tok</span>
                    </div>
                  </div>
                  <p className="text-xs text-[#171B1C]/85 dark:text-[#F2EFE8]/85">
                    <span className="font-semibold">Audit Finding:</span> {item.judgeRationale}
                  </p>
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                    <span className="font-semibold">Gap Analysis:</span> {item.gapAnalysis}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default EvalReportPortal;
