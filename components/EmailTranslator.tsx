import React, { useState } from 'react';
import { localizeEmail } from '../services/geminiService';
import { LANGUAGES, TONES } from '../constants';
import LanguageSelector from './LanguageSelector';
import ToneSelector from './ToneSelector';
import type { EmailLocalizationResult } from '../types';
import { TranslateIcon, CheckIcon, InfoIcon, EmailIcon } from './Icons';

const CopyIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.75H18.5a1.125 1.125 0 011.125 1.125v9.75M9.75 3.75v13.5H3.375" />
    </svg>
);

const EmailTranslator: React.FC = () => {
    const [subject, setSubject] = useState('');
    const [body, setBody] = useState('');
    const [context, setContext] = useState('');
    const [targetLang, setTargetLang] = useState('sw');
    const [tone, setTone] = useState('Business');
    const [isLoading, setIsLoading] = useState(false);
    const [result, setResult] = useState<EmailLocalizationResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [copiedStates, setCopiedStates] = useState<Record<string, boolean>>({});

    const handleLocalize = async () => {
        if (!body.trim()) {
            setError("Email body is required.");
            return;
        }
        setIsLoading(true);
        setError(null);
        try {
            const localized = await localizeEmail(subject, body, targetLang, tone, context);
            setResult(localized);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unknown error occurred.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleCopy = (key: string, text: string) => {
        navigator.clipboard.writeText(text);
        setCopiedStates(prev => ({ ...prev, [key]: true }));
        setTimeout(() => setCopiedStates(prev => ({ ...prev, [key]: false })), 2000);
    };

    const handleReset = () => {
        setSubject('');
        setBody('');
        setContext('');
        setResult(null);
        setError(null);
    };

    return (
        <div className="flex flex-col h-full animate-fade-in p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto overflow-y-auto custom-scrollbar">
            <div className="text-center mb-8">
                <div className="w-14 h-14 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] rounded-2xl flex items-center justify-center mb-4 mx-auto">
                    <EmailIcon className="w-7 h-7" />
                </div>
                <h1 className="font-brand text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-2 tracking-tight">Email Localization</h1>
                <p className="text-sm text-[#475569] dark:text-[#A7B0C0] max-w-2xl mx-auto">
                    Bridge cultural etiquette gaps in your communication. Adapt professional drafts with authentic regional norms.
                </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl space-y-6">
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <LanguageSelector label="Target Language" languages={LANGUAGES} value={targetLang} onChange={setTargetLang} />
                            <ToneSelector label="Communication Tone" tones={TONES} value={tone} onChange={setTone} />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Interaction Context</label>
                            <input
                                type="text"
                                value={context}
                                onChange={e => setContext(e.target.value)}
                                placeholder="e.g. Introducing myself to a senior regional partner"
                                className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none text-sm text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50"
                            />
                        </div>
                    </div>

                    <div className="space-y-4">
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Subject Line (Optional)</label>
                            <input
                                type="text"
                                value={subject}
                                onChange={e => setSubject(e.target.value)}
                                className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none text-sm text-[#0B1424] dark:text-[#F5F7FA]"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Draft Email Body</label>
                            <textarea
                                value={body}
                                onChange={e => setBody(e.target.value)}
                                rows={8}
                                placeholder="Write your email draft here..."
                                className="w-full p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none text-sm text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 resize-none custom-scrollbar"
                            />
                        </div>
                    </div>

                    <div className="flex gap-3">
                        <button
                            onClick={handleLocalize}
                            disabled={isLoading || !body.trim()}
                            className="flex-1 py-3 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold text-sm rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-all disabled:opacity-50 shadow-lg flex items-center justify-center gap-2"
                        >
                            {isLoading ? (
                                <div className="w-4 h-4 border-2 border-[#F5F7FA] border-t-transparent rounded-full animate-spin"></div>
                            ) : (
                                <><TranslateIcon className="w-4 h-4" /> Localize Draft</>
                            )}
                        </button>
                        {result && (
                            <button onClick={handleReset} className="px-5 py-3 bg-slate-900/[0.05] dark:bg-white/[0.05] text-[#475569] dark:text-[#A7B0C0] font-semibold text-sm rounded-xl hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors">
                                Reset
                            </button>
                        )}
                    </div>
                    {error && <p className="text-red-500 dark:text-red-400 text-center text-xs font-medium">{error}</p>}
                </div>

                <div className="space-y-6">
                    {result ? (
                        <div className="animate-fade-in space-y-6">
                            <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl space-y-4">
                                <div className="flex items-center justify-between">
                                    <h2 className="text-xs font-semibold text-[#2563EB] dark:text-[#4DE4E8] uppercase tracking-wider">Localized Draft</h2>
                                    <button onClick={() => handleCopy('localized', `Subject: ${result.subject}\n\n${result.body}`)} className="p-2 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl transition-all">
                                        {copiedStates['localized'] ? <CheckIcon className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8]" /> : <CopyIcon />}
                                    </button>
                                </div>
                                <div className="space-y-3">
                                    <div className="p-3.5 bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl">
                                        <p className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase mb-1">Subject</p>
                                        <p className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA]">{result.subject}</p>
                                    </div>
                                    <div className="p-4 bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl whitespace-pre-wrap text-sm text-[#0B1424] dark:text-[#F5F7FA] leading-relaxed min-h-[150px]">
                                        {result.body}
                                    </div>
                                </div>
                            </div>

                            <div className="bg-[#2563EB]/[0.06] dark:bg-[#397BFF]/[0.08] p-6 rounded-2xl space-y-4">
                                <div className="flex items-center gap-2">
                                    <InfoIcon className="w-5 h-5 text-[#2563EB] dark:text-[#4DE4E8]" />
                                    <h2 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider">Cultural Etiquette Tips</h2>
                                </div>
                                <ul className="space-y-3">
                                    {result.culturalTips.map((tip, i) => (
                                        <li key={i} className="flex gap-3 text-xs text-[#475569] dark:text-[#A7B0C0] leading-relaxed">
                                            <span className="text-[#2563EB] dark:text-[#4DE4E8] font-bold font-mono-tabular">{i + 1}.</span>
                                            <span>{tip}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    ) : (
                        <div className="h-full min-h-[400px] bg-slate-900/[0.02] dark:bg-white/[0.02] rounded-2xl flex flex-col items-center justify-center p-8 text-center text-[#475569] dark:text-[#A7B0C0]">
                            <EmailIcon className="w-10 h-10 mb-4 opacity-40" />
                            <p className="text-sm font-medium max-w-xs">Your localized email will appear here once you specify a target audience and tone.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default EmailTranslator;