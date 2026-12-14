import React, { useState, useEffect, useRef, useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import {
  FileSignature,
  Globe,
  CheckCircle2,
  XCircle,
  Printer,
  ArrowLeft,
  PenTool,
  Type as TypeIcon,
  RotateCcw,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import type { ContractRecord } from '../types';
import {
  fetchPublicContract,
  trackPublicContract,
  requestPublicContractOtp,
  signPublicContract,
  declinePublicContract,
} from '../services/tokenClient';
import OlhoLogo from './olho/OlhoLogo';

interface ContractSigningPortalProps {
  token: string;
  onExit?: () => void;
  embeddedPreview?: boolean;
}

const ContractSigningPortal: React.FC<ContractSigningPortalProps> = ({
  token,
  onExit,
  embeddedPreview = false,
}) => {
  const [contract, setContract] = useState<ContractRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewLocalized, setViewLocalized] = useState(false);

  // Signing form state
  const [sigMode, setSigMode] = useState<'draw' | 'type'>('draw');
  const [signerName, setSignerName] = useState('');
  const [signerTitle, setSignerTitle] = useState('');
  const [signerEmail, setSignerEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [typedSig, setTypedSig] = useState('');
  const [hasDrawn, setHasDrawn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');

  // Telemetry refs
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const maxScrollRef = useRef(0);
  const lastTrackedScrollRef = useRef(0);
  const lastBeatAtRef = useRef<number>(Date.now());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchPublicContract(token)
      .then((loaded) => {
        if (!active) return;
        setContract(loaded);
        setSignerName(loaded.signerName || loaded.counterpartyName || '');
        setSignerEmail(loaded.signerEmail || loaded.counterpartyEmail || '');
        setViewLocalized(Boolean(loaded.localizedBody));
        void trackPublicContract(token, { eventType: 'link_clicked', scrollPct: 10 });
        void trackPublicContract(token, { eventType: 'viewed', durationSeconds: 2, scrollPct: 15 });
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Unable to load contract.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  // Active reading duration heartbeat
  useEffect(() => {
    if (!contract || loading) return;
    lastBeatAtRef.current = Date.now();
    const timer = window.setInterval(() => {
      const elapsedSec = Math.round((Date.now() - lastBeatAtRef.current) / 1000);
      if (elapsedSec >= 5) {
        lastBeatAtRef.current = Date.now();
        void trackPublicContract(token, {
          eventType: 'scroll_milestone',
          durationSeconds: Math.min(60, elapsedSec),
          scrollPct: maxScrollRef.current,
        });
      }
    }, 10000);

    return () => {
      const rem = Math.round((Date.now() - lastBeatAtRef.current) / 1000);
      if (rem >= 2) {
        void trackPublicContract(token, {
          eventType: 'scroll_milestone',
          durationSeconds: Math.min(60, rem),
          scrollPct: maxScrollRef.current,
        });
      }
      window.clearInterval(timer);
    };
  }, [contract?.id, loading, token]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const total = el.scrollHeight - el.clientHeight;
    const pct = total <= 0 ? 100 : Math.min(100, Math.round((el.scrollTop / total) * 100));
    if (pct > maxScrollRef.current) {
      maxScrollRef.current = pct;
      if (pct >= lastTrackedScrollRef.current + 25 || pct === 100) {
        lastTrackedScrollRef.current = pct;
        void trackPublicContract(token, {
          eventType: 'scroll_milestone',
          scrollPct: pct,
          durationSeconds: 0,
        });
      }
    }
  };

  // HTML5 Canvas drawing handlers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#C9A66B';
    isDrawingRef.current = true;
    setHasDrawn(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDrawingRef.current = false;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const activeTitle = useMemo(() => {
    if (!contract) return '';
    return viewLocalized && contract.localizedTitle ? contract.localizedTitle : contract.title;
  }, [contract, viewLocalized]);

  const activeHtml = useMemo(() => {
    if (!contract) return '';
    const md =
      viewLocalized && contract.localizedBody
        ? contract.localizedBody
        : contract.bodyMarkdown ||
          contract.clauses.map((c) => `## ${c.heading}\n${c.body}`).join('\n\n');
    const raw = marked.parse(md) as string;
    return DOMPurify.sanitize(raw);
  }, [contract, viewLocalized]);

  const handleRequestOtp = async () => {
    if (!contract) return;
    setActionError(null);
    setOtpNotice(null);
    const trimmedEmail = signerEmail.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setActionError('Enter a valid signer email address before requesting a verification code.');
      return;
    }
    setOtpSending(true);
    try {
      const res = await requestPublicContractOtp(token, trimmedEmail);
      setOtpSent(true);
      setOtpNotice(
        `A 6-digit verification code was sent to ${res.maskedEmail} (expires in ${Math.max(1, Math.round(res.expiresInSeconds / 60))} min).`
      );
    } catch (err: any) {
      setActionError(err?.message || 'Unable to send email verification code.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contract) return;
    setActionError(null);

    if (!signerName.trim()) {
      setActionError('Please enter your full legal name.');
      return;
    }

    const trimmedEmail = signerEmail.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setActionError('Please provide your valid work email address.');
      return;
    }

    const normalizedOtp = otpCode.trim();
    if (!/^\d{6}$/.test(normalizedOtp)) {
      setActionError('Enter the 6-digit verification code sent to your email before signing.');
      return;
    }

    let signatureData = '';
    if (sigMode === 'draw') {
      if (!hasDrawn || !canvasRef.current) {
        setActionError('Please draw your signature in the signature pad or switch to typed signature.');
        return;
      }
      signatureData = canvasRef.current.toDataURL('image/png');
    } else {
      const text = (typedSig || signerName).trim();
      if (!text) {
        setActionError('Please type your signature.');
        return;
      }
      signatureData = `typed:${text}`;
    }

    setSubmitting(true);
    try {
      const updated = await signPublicContract(token, {
        signerName: signerName.trim(),
        signerTitle: signerTitle.trim(),
        signerEmail: trimmedEmail,
        otpCode: normalizedOtp,
        signatureData,
      });
      setContract(updated);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to submit signature.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecline = async () => {
    if (!contract) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const updated = await declinePublicContract(token, {
        signerName: signerName.trim() || contract.counterpartyName,
        reason: declineReason.trim() || 'Declined by counterparty',
      });
      setContract(updated);
      setDeclineOpen(false);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to decline contract.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F2EFE8] dark:bg-[#171B1C] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#896A39] dark:border-[#C9A66B] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Loading contract portal...</p>
        </div>
      </div>
    );
  }

  if (error || !contract) {
    return (
      <div className="min-h-screen bg-[#F2EFE8] dark:bg-[#171B1C] flex items-center justify-center p-6 text-[#171B1C] dark:text-[#F2EFE8]">
        <div className="max-w-md text-center space-y-4">
          <XCircle className="w-10 h-10 text-red-500 mx-auto" />
          <h1 className="font-brand text-xl font-bold">Contract Link Unavailable</h1>
          <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0]">
            {error || 'This sharing link is invalid or has been revoked by the sender.'}
          </p>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold"
            >
              Return to Olho AI
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8] flex flex-col">
      {/* Top Bar */}
      <header className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-4">
          {!embeddedPreview && <OlhoLogo size="sm" />}
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{embeddedPreview ? 'Back to Contracts Workspace' : 'Open Olho Studio'}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {contract.localizedBody && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewLocalized(false)}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  !viewLocalized
                    ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold'
                    : 'text-[#5C5447] dark:text-[#B5AEA0]'
                }`}
              >
                Original ({contract.language})
              </button>
              <button
                type="button"
                onClick={() => setViewLocalized(true)}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  viewLocalized
                    ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold'
                    : 'text-[#5C5447] dark:text-[#B5AEA0]'
                }`}
              >
                Localized ({contract.localizedLanguage})
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="text-xs text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-6 pb-14"
      >
        <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 pt-2">
          {/* Document Column */}
          <div className="lg:col-span-8 space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                <span className="font-semibold text-[#896A39] dark:text-[#DDBB82] flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5" />
                  <span>{contract.jurisdictionName} ({contract.jurisdictionCode})</span>
                </span>
                <span>·</span>
                <span>{contract.contractType}</span>
                {contract.contractValue && (
                  <>
                    <span>·</span>
                    <span className="font-mono-tabular font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                      {contract.currency} {contract.contractValue}
                    </span>
                  </>
                )}
              </div>

              <h1 className="font-brand text-2xl md:text-3xl font-bold leading-tight">
                {activeTitle}
              </h1>

              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                Governing Law: {contract.governingLaw}
              </p>
            </div>

            {contract.summary && (
              <div className="space-y-1">
                <p className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Executive Summary</p>
                <p className="text-sm text-[#171B1C]/90 dark:text-[#F2EFE8]/90 leading-relaxed">
                  {contract.summary}
                </p>
              </div>
            )}

            <article
              className="prose prose-sm dark:prose-invert max-w-none leading-relaxed text-[#171B1C] dark:text-[#F2EFE8]"
              dangerouslySetInnerHTML={{ __html: activeHtml }}
            />
          </div>

          {/* Right Execution & Signature Column */}
          <div className="lg:col-span-4 space-y-6 print:hidden">
            <div className="space-y-4 lg:sticky lg:top-6">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0]">Execution Status</span>
                <div className="flex items-center gap-2">
                  {contract.status === 'signed' ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Executed &amp; Signed</span>
                    </span>
                  ) : contract.status === 'declined' ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-red-600 dark:text-red-400">
                      <XCircle className="w-4 h-4" />
                      <span>Declined</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#896A39] dark:text-[#DDBB82]">
                      <Clock className="w-4 h-4" />
                      <span>Awaiting Counterparty Signature</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                <div>Counterparty: <span className="font-medium text-[#171B1C] dark:text-[#F2EFE8]">{contract.counterpartyName || 'Designated Recipient'}</span></div>
                {contract.counterpartyEmail && <div>Email: <span className="font-mono-tabular">{contract.counterpartyEmail}</span></div>}
                <div>Views recorded: <span className="font-mono-tabular font-semibold text-[#171B1C] dark:text-[#F2EFE8]">{contract.totalViews}</span></div>
              </div>

              {contract.status === 'signed' ? (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Digital Execution Certificate</span>
                  </div>
                  <div className="space-y-1 text-xs">
                    <p><span className="text-[#5C5447] dark:text-[#B5AEA0]">Signer:</span> <span className="font-semibold">{contract.signerName}</span></p>
                    {contract.signerTitle && <p><span className="text-[#5C5447] dark:text-[#B5AEA0]">Title:</span> {contract.signerTitle}</p>}
                    {contract.signerEmail && <p><span className="text-[#5C5447] dark:text-[#B5AEA0]">Email:</span> <span className="font-mono-tabular">{contract.signerEmail}</span></p>}
                    <p>
                      <span className="text-[#5C5447] dark:text-[#B5AEA0]">Identity Verification:</span>{' '}
                      <span className={contract.signerVerified ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'text-[#5C5447] dark:text-[#B5AEA0]'}>
                        {contract.signerVerified ? 'Verified via Email OTP' : 'Unverified'}
                      </span>
                    </p>
                    {contract.signerVerifiedAt && (
                      <p><span className="text-[#5C5447] dark:text-[#B5AEA0]">Verified At:</span> <span className="font-mono-tabular">{new Date(contract.signerVerifiedAt).toLocaleString()}</span></p>
                    )}
                    {contract.signedAt && <p><span className="text-[#5C5447] dark:text-[#B5AEA0]">Timestamp:</span> <span className="font-mono-tabular">{new Date(contract.signedAt).toLocaleString()}</span></p>}
                    {contract.signerIp && <p><span className="text-[#5C5447] dark:text-[#B5AEA0]">Recorded IP:</span> <span className="font-mono-tabular">{contract.signerIp}</span></p>}
                  </div>
                  {contract.signatureData?.startsWith('data:image/') ? (
                    <img
                      src={contract.signatureData}
                      alt="Executed counterparty signature"
                      className="max-h-24 object-contain py-2"
                    />
                  ) : contract.signatureData ? (
                    <p className="font-serif italic text-xl text-[#896A39] dark:text-[#DDBB82] py-2">
                      {contract.signatureData.replace(/^typed:/, '')}
                    </p>
                  ) : null}
                </div>
              ) : contract.status === 'declined' ? (
                <div className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  This agreement was declined by the counterparty. Contact the sender for a revised version.
                </div>
              ) : (
                <form onSubmit={handleSign} className="space-y-3 pt-2">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <FileSignature className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                    <span>Sign &amp; Execute Agreement</span>
                  </div>

                  <div className="space-y-2">
                    <input
                      type="text"
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      placeholder="Full legal name *"
                      className="w-full py-2 px-3 rounded-lg text-xs outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82]"
                      required
                    />
                    <input
                      type="text"
                      value={signerTitle}
                      onChange={(e) => setSignerTitle(e.target.value)}
                      placeholder="Title / Role (e.g. Managing Director)"
                      className="w-full py-2 px-3 rounded-lg text-xs outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82]"
                    />
                    <div className="flex gap-2">
                      <input
                        type="email"
                        value={signerEmail}
                        onChange={(e) => {
                          setSignerEmail(e.target.value);
                          setOtpSent(false);
                          setOtpNotice(null);
                        }}
                        readOnly={Boolean(contract.counterpartyEmail)}
                        placeholder="Signer work email *"
                        className="flex-1 py-2 px-3 rounded-lg text-xs outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] read-only:opacity-80"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => void handleRequestOtp()}
                        disabled={otpSending}
                        className="px-3 py-2 rounded-lg bg-[#896A39]/15 dark:bg-[#C9A66B]/15 text-[#896A39] dark:text-[#DDBB82] hover:bg-[#896A39]/25 dark:hover:bg-[#C9A66B]/25 text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
                      >
                        {otpSending ? 'Sending...' : otpSent ? 'Resend Code' : 'Send Code'}
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit email verification code *"
                      className="w-full py-2 px-3 rounded-lg text-xs font-mono-tabular tracking-widest outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82]"
                      required
                    />
                    {otpNotice && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 leading-relaxed">{otpNotice}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => setSigMode('draw')}
                      className={`flex items-center gap-1 font-medium ${
                        sigMode === 'draw' ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold' : 'text-[#5C5447] dark:text-[#B5AEA0]'
                      }`}
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>Draw Signature</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSigMode('type')}
                      className={`flex items-center gap-1 font-medium ${
                        sigMode === 'type' ? 'text-[#896A39] dark:text-[#DDBB82] font-semibold' : 'text-[#5C5447] dark:text-[#B5AEA0]'
                      }`}
                    >
                      <TypeIcon className="w-3.5 h-3.5" />
                      <span>Type Signature</span>
                    </button>
                  </div>

                  {sigMode === 'draw' ? (
                    <div className="space-y-1.5">
                      <canvas
                        ref={canvasRef}
                        width={420}
                        height={130}
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerLeave={handlePointerUp}
                        className="w-full h-28 rounded-xl touch-none cursor-crosshair"
                      />
                      <div className="flex items-center justify-between text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                        <span>Sign inside the pad above</span>
                        <button
                          type="button"
                          onClick={clearCanvas}
                          className="flex items-center gap-1 hover:text-[#171B1C] dark:hover:text-[#F2EFE8]"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Clear</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={typedSig}
                        onChange={(e) => setTypedSig(e.target.value)}
                        placeholder={signerName || 'Type full signature'}
                        className="w-full py-2 px-3 rounded-lg text-sm font-serif italic outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82]"
                      />
                      <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                        Preview: <span className="font-serif italic text-base text-[#896A39] dark:text-[#DDBB82]">{typedSig || signerName || 'Your Signature'}</span>
                      </p>
                    </div>
                  )}

                  {actionError && <p className="text-xs text-red-500">{actionError}</p>}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-xl bg-[#896A39] dark:bg-[#C9A66B] hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    {submitting ? 'Executing Signature...' : 'Adopt & Sign Contract'}
                  </button>

                  {!declineOpen ? (
                    <button
                      type="button"
                      onClick={() => setDeclineOpen(true)}
                      className="w-full py-1.5 text-xs text-[#5C5447] dark:text-[#B5AEA0] hover:text-red-500"
                    >
                      Decline Agreement
                    </button>
                  ) : (
                    <div className="space-y-2 pt-2">
                      <input
                        type="text"
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                        placeholder="Optional reason for declining..."
                        className="w-full py-1.5 px-3 rounded-lg text-xs outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDecline}
                          disabled={submitting}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                        >
                          Confirm Decline
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeclineOpen(false)}
                          className="px-3 py-1.5 text-xs text-[#5C5447] dark:text-[#B5AEA0]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ContractSigningPortal;
