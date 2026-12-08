import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { translateBook } from '../services/geminiService';
import { LANGUAGES } from '../constants';
import LanguageSelector from './LanguageSelector';
import type { BookGenre, BookTranslationStyle, BookDialect, BookAnnotation, TranslationMetrics } from '../types';
import { BookIcon, InfoIcon, DownloadIcon, CloseIcon } from './Icons';

const BrainIcon = ({ className }: { className?: string }) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={className}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 001.5-.189m-1.5.189a6.01 6.01 0 01-1.5-.189m3.75 7.478a12.06 12.06 0 01-4.5 0m3.75 2.383a14.406 14.406 0 01-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 10-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
    </svg>
);

interface SourceReaderProps {
    text: string;
    annotations: BookAnnotation[];
    scrollMode: 'paginated' | 'continuous';
}

const SourceReader: React.FC<SourceReaderProps> = ({ text, annotations, scrollMode }) => {
    const [currentPage, setCurrentPage] = useState(1);
    const charsPerPage = 2000;
    const pageCount = Math.ceil(text.length / charsPerPage);

    const renderHighlightedText = useMemo(() => {
        const content = scrollMode === 'paginated'
            ? text.slice((currentPage - 1) * charsPerPage, currentPage * charsPerPage)
            : text;

        if (!content) return null;

        let parts: { text: string; annotation?: BookAnnotation }[] = [{ text: content }];
        const sortedAnnotations = [...annotations].sort((a, b) => b.originalPhrase.length - a.originalPhrase.length);

        sortedAnnotations.forEach(ann => {
            const newParts: typeof parts = [];
            parts.forEach(part => {
                if (part.annotation) {
                    newParts.push(part);
                } else {
                    const regex = new RegExp(`(${ann.originalPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
                    const split = part.text.split(regex);
                    split.forEach(s => {
                        if (s.toLowerCase() === ann.originalPhrase.toLowerCase()) {
                            newParts.push({ text: s, annotation: ann });
                        } else if (s) {
                            newParts.push({ text: s });
                        }
                    });
                }
            });
            parts = newParts;
        });

        return (
            <div className="whitespace-pre-wrap leading-relaxed font-serif text-sm text-[#0B1424]/90 dark:text-[#F5F7FA]/90">
                {parts.map((part, i) => {
                    if (part.annotation) {
                        let colorClass = "";
                        switch (part.annotation.type) {
                            case 'idiom': colorClass = "bg-blue-600/15 text-blue-700 dark:bg-blue-500/25 dark:text-blue-200"; break;
                            case 'cultural': colorClass = "bg-cyan-600/15 text-cyan-700 dark:bg-cyan-500/25 dark:text-cyan-200"; break;
                            case 'proverb': colorClass = "bg-indigo-600/15 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200"; break;
                            case 'entity': colorClass = "bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-200"; break;
                            default: colorClass = "bg-slate-500/20";
                        }
                        return (
                            <span
                                key={i}
                                className={`relative group cursor-help rounded-sm px-1 mx-0.5 ${colorClass}`}
                            >
                                {part.text}
                                <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-52 p-2.5 bg-white/95 dark:bg-[#0B1424]/95 backdrop-blur-xl rounded-xl shadow-2xl text-xs text-[#0B1424] dark:text-[#F5F7FA] z-50 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                                    <strong className="block uppercase text-[10px] mb-1 text-[#2563EB] dark:text-[#4DE4E8] tracking-widest">{part.annotation.type}</strong>
                                    {part.annotation.explanation}
                                </span>
                            </span>
                        );
                    }
                    return <span key={i}>{part.text}</span>;
                })}
            </div>
        );
    }, [text, annotations, scrollMode, currentPage]);

    return (
        <div className="flex flex-col h-full min-h-0">
            <div className="flex-1 overflow-y-auto custom-scrollbar p-6">
                {renderHighlightedText}
            </div>
            {scrollMode === 'paginated' && pageCount > 1 && (
                <div className="flex justify-between items-center px-4 py-2 bg-slate-900/[0.03] dark:bg-white/[0.03] text-xs font-mono-tabular">
                    <button disabled={currentPage === 1} onClick={() => setCurrentPage(p => p - 1)} className="text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] disabled:opacity-30 px-2 py-1">Prev</button>
                    <span className="text-[#475569] dark:text-[#A7B0C0]">Page {currentPage} / {pageCount}</span>
                    <button disabled={currentPage === pageCount} onClick={() => setCurrentPage(p => p + 1)} className="text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] disabled:opacity-30 px-2 py-1">Next</button>
                </div>
            )}
        </div>
    );
};

interface CulturalIntegrityPanelProps {
    isOpen: boolean;
    onClose: () => void;
    sliders: {
        style: number;
        dialect: number;
        tone: number;
    };
    onSliderChange: (key: 'style' | 'dialect' | 'tone', value: number) => void;
    metrics: TranslationMetrics | null;
}

const CulturalIntegrityPanel: React.FC<CulturalIntegrityPanelProps> = ({ isOpen, onClose, sliders, onSliderChange, metrics }) => {
    if (!isOpen) return null;

    const renderScore = (label: string, score: number, color: string) => (
        <div className="flex flex-col items-center gap-1">
            <div className="relative w-10 h-10 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90">
                    <circle cx="20" cy="20" r="16" className="text-slate-900/10 dark:text-white/10 stroke-current" strokeWidth="3" fill="none" />
                    <circle
                        cx="20" cy="20" r="16"
                        className={`stroke-current ${color} transition-all duration-1000 ease-out`}
                        strokeWidth="3"
                        fill="none"
                        strokeDasharray={100}
                        strokeDashoffset={100 - (100 * score) / 100}
                    />
                </svg>
                <span className="absolute text-[10px] font-bold font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA]">{score}</span>
            </div>
            <span className="text-[10px] text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider text-center leading-tight">{label}</span>
        </div>
    );

    const renderSlider = (label: string, leftLabel: string, rightLabel: string, value: number, onChange: (val: number) => void) => (
        <div className="space-y-2">
            <div className="flex justify-between items-end">
                <span className="text-[10px] font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider">{label}</span>
                <span className="text-[10px] font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8] font-bold">{value}%</span>
            </div>
            <input
                type="range"
                min="0"
                max="100"
                value={value}
                onChange={(e) => onChange(parseInt(e.target.value))}
                className="w-full h-1 bg-slate-900/15 dark:bg-white/15 rounded-lg appearance-none cursor-pointer accent-[#2563EB] dark:accent-[#397BFF]"
            />
            <div className="flex justify-between text-[10px] text-[#475569] dark:text-[#A7B0C0]">
                <span>{leftLabel}</span>
                <span>{rightLabel}</span>
            </div>
        </div>
    );

    return (
        <div className="absolute top-16 right-4 w-68 bg-white/95 dark:bg-[#0B1424]/95 backdrop-blur-xl rounded-2xl shadow-2xl z-50 animate-fade-in flex flex-col overflow-hidden">
            <div className="p-3.5 flex justify-between items-center bg-slate-900/[0.03] dark:bg-white/[0.03]">
                <div className="flex items-center gap-2">
                    <BrainIcon className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8]" />
                    <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Cultural Integrity</h3>
                </div>
                <button onClick={onClose} className="text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors"><CloseIcon className="w-4 h-4" /></button>
            </div>

            <div className="p-3.5 grid grid-cols-2 gap-3">
                {renderScore("Cultural", metrics?.culturalAccuracy || 0, "text-emerald-500 dark:text-emerald-400")}
                {renderScore("Idioms", metrics?.idiomPreservation || 0, "text-[#2563EB] dark:text-[#397BFF]")}
                {renderScore("Readability", metrics?.readability || 0, "text-[#0891B2] dark:text-[#4DE4E8]")}
                {renderScore("Depth", metrics?.localizationDepth || 0, "text-indigo-500 dark:text-indigo-400")}
            </div>

            <div className="p-4 space-y-5 bg-slate-900/[0.02] dark:bg-white/[0.02]">
                {renderSlider("Translation Style", "Literal", "Adaptive", sliders.style, (v) => onSliderChange('style', v))}
                {renderSlider("Dialect Preference", "Modern", "Traditional", sliders.dialect, (v) => onSliderChange('dialect', v))}
                {renderSlider("Tone & Voice", "Academic", "Storytelling", sliders.tone, (v) => onSliderChange('tone', v))}
                <p className="text-[11px] text-[#475569] dark:text-[#A7B0C0] text-center">
                    Refines parameters for upcoming chunks.
                </p>
            </div>
        </div>
    );
};

const BookTranslator: React.FC = () => {
    const [sourceText, setSourceText] = useState('');
    const [translatedText, setTranslatedText] = useState('');
    const [culturalNotes, setCulturalNotes] = useState('');
    const [annotations, setAnnotations] = useState<BookAnnotation[]>([]);

    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [progress, setProgress] = useState(0);
    const [fileName, setFileName] = useState('');
    const [scrollMode, setScrollMode] = useState<'paginated' | 'continuous'>('continuous');

    const [sourceLang, setSourceLang] = useState<string>('en');
    const [targetLang, setTargetLang] = useState<string>('sw');
    const [genre, setGenre] = useState<BookGenre>('Literary Fiction');
    const [culturalContext, setCulturalContext] = useState('');

    const [showIntegrityPanel, setShowIntegrityPanel] = useState(false);
    const [metrics, setMetrics] = useState<TranslationMetrics | null>(null);
    const [sliders, setSliders] = useState({
        style: 50,
        dialect: 50,
        tone: 50
    });

    useEffect(() => {
        if (isLoading) {
            setTranslatedText('');
            setCulturalNotes('');
            setAnnotations([]);
            setMetrics(null);
        }
    }, [isLoading]);

    const handleSliderChange = (key: 'style' | 'dialect' | 'tone', value: number) => {
        setSliders(prev => ({ ...prev, [key]: value }));
    };

    const getSliderDescription = (val: number, type: 'style' | 'dialect' | 'tone'): string => {
        if (type === 'style') {
            if (val < 30) return 'Strictly Literal';
            if (val < 70) return 'Balanced / Adaptive';
            return 'Highly Culturally Localized';
        }
        if (type === 'dialect') {
            if (val < 30) return 'Modern / Urban Standard';
            if (val < 70) return 'Regional / Mixed';
            return 'Deep Traditional / Indigenous';
        }
        if (val < 30) return 'Academic / Formal';
        if (val < 70) return 'Neutral / Narrative';
        return 'Storytelling / Poetic / Oral Tradition';
    };

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            setFileName(file.name);
            const reader = new FileReader();
            reader.onload = (e) => {
                const text = e.target?.result as string;
                setSourceText(text);
                setTranslatedText('');
                setCulturalNotes('');
                setAnnotations([]);
                setMetrics(null);
                setError(null);
                setProgress(0);
            };
            reader.readAsText(file);
        }
    };

    const handleProgressUpdate = (newProgress: number, translatedChunk: string, notesChunk: string, newAnnotations: BookAnnotation[], newMetrics: TranslationMetrics) => {
        setProgress(newProgress);
        setTranslatedText(prev => prev + translatedChunk);
        setCulturalNotes(prev => prev + notesChunk);
        setAnnotations(prev => [...prev, ...newAnnotations]);
        if (newMetrics.culturalAccuracy > 0) {
            setMetrics(newMetrics);
        }
    };

    const handleTranslate = async () => {
        if (!sourceText) return;
        setIsLoading(true);
        setError(null);
        setShowIntegrityPanel(true);

        const styleDesc = getSliderDescription(sliders.style, 'style');
        const dialectDesc = getSliderDescription(sliders.dialect, 'dialect');
        const toneDesc = getSliderDescription(sliders.tone, 'tone');

        try {
            await translateBook(
                sourceText,
                sourceLang,
                targetLang,
                toneDesc,
                {
                    genre,
                    style: styleDesc as BookTranslationStyle,
                    dialect: dialectDesc as BookDialect,
                    culturalContext
                },
                handleProgressUpdate
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unknown error occurred.');
        } finally {
            setIsLoading(false);
            setProgress(100);
        }
    };

    const handleDownload = () => {
        const content = `
TITLE: ${fileName || 'Translated Book'}
TARGET CONTEXT: ${culturalContext || 'General'}
METRICS: Accuracy ${metrics?.culturalAccuracy}% | Idioms ${metrics?.idiomPreservation}%
---------------------------------------------------

${translatedText}

---------------------------------------------------
CULTURAL INTELLIGENCE NOTES:
${culturalNotes}
        `;
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `translated_${fileName || 'book'}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleReset = () => {
        setSourceText('');
        setTranslatedText('');
        setCulturalNotes('');
        setAnnotations([]);
        setMetrics(null);
        setFileName('');
        setError(null);
        setIsLoading(false);
        setProgress(0);
    };

    const onDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        const file = event.dataTransfer.files?.[0];
        if (file) {
            setFileName(file.name);
            const reader = new FileReader();
            reader.onload = (e) => {
                const text = e.target?.result as string;
                setSourceText(text);
                setTranslatedText('');
                setCulturalNotes('');
                setAnnotations([]);
                setMetrics(null);
                setError(null);
            };
            reader.readAsText(file);
        }
    }, []);

    const onDragOver = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
    };

    if (!sourceText) {
        return (
            <div className="flex flex-col items-center justify-center h-full text-center animate-fade-in px-4">
                <div className="w-14 h-14 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 rounded-2xl flex items-center justify-center mb-5 text-[#2563EB] dark:text-[#4DE4E8]">
                    <BookIcon className="w-7 h-7" />
                </div>
                <h1 className="font-brand text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight">Literary Studio</h1>
                <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mt-2 max-w-xl mx-auto">
                    Long-form manuscript localization with deep cultural intelligence.
                </p>

                <div
                    onDrop={onDrop}
                    onDragOver={onDragOver}
                    className="mt-8 w-full max-w-xl h-52 rounded-2xl flex flex-col items-center justify-center bg-slate-900/[0.03] dark:bg-white/[0.03] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.05] transition-all group cursor-pointer"
                >
                    <p className="text-[#0B1424] dark:text-[#F5F7FA] font-medium text-sm group-hover:scale-105 transition-transform">Drag & drop your manuscript here</p>
                    <p className="text-[#475569] dark:text-[#A7B0C0] my-2 text-xs">or</p>
                    <label className="bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold px-6 py-2.5 rounded-xl cursor-pointer hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors shadow-lg text-xs">
                        Upload File
                        <input type="file" className="hidden" onChange={handleFileChange} accept=".txt,.md,.docx,.pdf" />
                    </label>
                    <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-3 opacity-75">Supports .txt, .md</p>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full animate-fade-in relative w-full">
            <div className="flex-shrink-0 p-4 z-10">
                <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3">
                        <div className="bg-[#2563EB]/10 dark:bg-[#397BFF]/15 p-2 rounded-xl text-[#2563EB] dark:text-[#4DE4E8]"><BookIcon className="w-5 h-5" /></div>
                        <div>
                            <h1 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA] leading-none">Literary Studio</h1>
                            <p className="text-xs text-[#475569] dark:text-[#A7B0C0] truncate max-w-xs mt-1 font-mono-tabular">{fileName}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 w-full xl:w-auto overflow-x-auto no-scrollbar">
                        <button
                            onClick={() => setShowIntegrityPanel(!showIntegrityPanel)}
                            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${showIntegrityPanel ? 'bg-[#2563EB]/15 dark:bg-[#397BFF]/20 text-[#2563EB] dark:text-[#4DE4E8]' : 'bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}
                        >
                            <BrainIcon className="w-4 h-4" />
                            <span>Integrity</span>
                        </button>
                        <button onClick={handleTranslate} disabled={isLoading} className="flex-1 xl:flex-none px-4 py-2 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] disabled:opacity-50 disabled:cursor-not-allowed transition-all text-xs whitespace-nowrap">
                            {isLoading ? 'Translating...' : 'Translate Manuscript'}
                        </button>
                        <button onClick={handleDownload} disabled={!translatedText} className="p-2 bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#0B1424] dark:text-[#F5F7FA] rounded-xl hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.08] disabled:opacity-40 transition-colors" title="Download">
                            <DownloadIcon className="w-4 h-4" />
                        </button>
                        <button onClick={handleReset} className="px-3.5 py-2 bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] font-semibold rounded-xl hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors text-xs">New</button>
                    </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3 bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-2xl">
                    <LanguageSelector label="Source" languages={LANGUAGES} value={sourceLang} onChange={setSourceLang} />
                    <LanguageSelector label="Target" languages={LANGUAGES} value={targetLang} onChange={setTargetLang} />

                    <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Genre</label>
                        <select value={genre} onChange={e => setGenre(e.target.value as BookGenre)} className="w-full p-2 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none">
                            {['Literary Fiction', 'Academic', 'Business', 'Religious', 'Children', 'Poetry', 'Non-Fiction'].map(g => <option key={g} value={g} className="bg-white dark:bg-[#0B1424] text-[#0B1424] dark:text-[#F5F7FA]">{g}</option>)}
                        </select>
                    </div>

                    <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Target Context</label>
                        <input
                            type="text"
                            value={culturalContext}
                            onChange={e => setCulturalContext(e.target.value)}
                            placeholder="e.g. Modern Urban Youth"
                            className="w-full p-2 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50"
                        />
                    </div>
                </div>

                {(isLoading || progress > 0) && (
                    <div className="mt-3 relative h-1 bg-slate-900/10 dark:bg-white/10 rounded-full overflow-hidden">
                        <div className="absolute top-0 left-0 h-full bg-[#2563EB] dark:bg-[#4DE4E8] transition-all duration-300 ease-out" style={{ width: `${progress}%` }}></div>
                    </div>
                )}
                {error && <div className="mt-2 p-2 bg-red-500/10 rounded-xl text-red-500 dark:text-red-400 text-xs text-center">{error}</div>}
            </div>

            <CulturalIntegrityPanel
                isOpen={showIntegrityPanel}
                onClose={() => setShowIntegrityPanel(false)}
                sliders={sliders}
                onSliderChange={handleSliderChange}
                metrics={metrics}
            />

            <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden gap-4 px-4 pb-4">
                <div className="flex-1 flex flex-col rounded-2xl bg-slate-900/[0.025] dark:bg-white/[0.025] min-h-0 lg:min-w-[300px] overflow-hidden">
                    <div className="px-4 py-2.5 flex justify-between items-center flex-shrink-0 bg-slate-900/[0.025] dark:bg-white/[0.025]">
                        <span className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider">Source Reader</span>
                        <div className="flex items-center gap-3">
                            <div className="hidden sm:flex items-center gap-2 text-[11px] text-[#475569] dark:text-[#A7B0C0]">
                                <span className="text-blue-600 dark:text-blue-400 font-medium">Idiom</span>
                                <span>·</span>
                                <span className="text-cyan-600 dark:text-cyan-400 font-medium">Culture</span>
                                <span>·</span>
                                <span className="text-indigo-600 dark:text-indigo-400 font-medium">Proverb</span>
                            </div>
                            <button
                                onClick={() => setScrollMode(prev => prev === 'paginated' ? 'continuous' : 'paginated')}
                                className="text-[11px] font-semibold px-2.5 py-1 bg-slate-900/[0.05] dark:bg-white/[0.05] text-[#0B1424] dark:text-[#F5F7FA] rounded-lg hover:bg-slate-900/[0.1] dark:hover:bg-white/[0.1] transition-colors capitalize"
                            >
                                {scrollMode}
                            </button>
                        </div>
                    </div>
                    <div className="flex-1 overflow-hidden">
                        <SourceReader text={sourceText} annotations={annotations} scrollMode={scrollMode} />
                    </div>
                </div>

                <div className="flex-1 flex flex-col min-h-0 lg:min-w-[300px] rounded-2xl bg-slate-900/[0.035] dark:bg-white/[0.035] overflow-hidden">
                    <div className="px-4 py-2.5 flex justify-between items-center flex-shrink-0 bg-slate-900/[0.03] dark:bg-white/[0.03]">
                        <span className="text-[11px] font-semibold text-[#2563EB] dark:text-[#4DE4E8] uppercase tracking-wider">Translation Output</span>
                        <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">{isLoading ? 'Syncing...' : 'Ready'}</span>
                    </div>
                    <div className="flex-1 flex flex-col overflow-hidden">
                        <textarea
                            value={translatedText}
                            onChange={(e) => setTranslatedText(e.target.value)}
                            placeholder="Translation will generate here..."
                            className="flex-1 w-full p-6 bg-transparent resize-none focus:outline-none text-sm leading-relaxed text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/50 dark:placeholder:text-[#A7B0C0]/50 font-serif overflow-y-auto custom-scrollbar"
                        />
                        {culturalNotes && (
                            <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] max-h-[30%] flex flex-col flex-shrink-0">
                                <div className="py-2 px-4 text-[11px] font-semibold text-[#2563EB] dark:text-[#4DE4E8] uppercase tracking-wider flex items-center gap-2">
                                    <InfoIcon className="w-3.5 h-3.5" /> Cultural Notes
                                </div>
                                <div className="flex-1 overflow-y-auto px-4 pb-3 custom-scrollbar">
                                    <div className="prose prose-sm max-w-none text-xs text-[#475569] dark:text-[#A7B0C0] leading-normal whitespace-pre-wrap font-mono">
                                        {culturalNotes}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default BookTranslator;
