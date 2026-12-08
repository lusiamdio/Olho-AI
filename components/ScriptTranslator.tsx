import React, { useState, useCallback } from 'react';
import {
    translateScript, generateSynopsis, analyzeCharacters, generateCulturalReport, analyzeAudienceReception,
    analyzeSceneBreakdown, generateCastingSide, generateDubbingGuide, generateStoryboardPrompts
} from '../services/geminiService';
import { LANGUAGES, TONES } from '../constants';
import LanguageSelector from './LanguageSelector';
import ToneSelector from './ToneSelector';
import type {
    Synopsis, CharacterProfile, CulturalReport, AudienceReception, AiAnalysisTool,
    SceneBreakdown, CastingSide, DubbingLine, StoryboardPanel
} from '../types';
import {
    SynopsisIcon, CultureIcon, CheckIcon, ScriptIcon,
    ThinkingIcon, DownloadIcon, CloseIcon, ClapperboardIcon, MegaphoneIcon,
    FilmStripIcon, UsersIcon
} from './Icons';

const CopyIcon = ({ className }: { className?: string }) => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={className || "w-4 h-4"}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.75H18.5a1.125 1.125 0 011.125 1.125v9.75M9.75 3.75v13.5H3.375" />
    </svg>
);

const ScriptTranslator: React.FC = () => {
    const [sourceText, setSourceText] = useState('');
    const [translatedText, setTranslatedText] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isAnalyzing, setIsAnalyzing] = useState<AiAnalysisTool | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sourceLang, setSourceLang] = useState<string>('en');
    const [targetLang, setTargetLang] = useState<string>('sw');
    const [tone, setTone] = useState<string>('Formal');
    const [fileName, setFileName] = useState('');
    const [isDragging, setIsDragging] = useState(false);

    const [synopsis, setSynopsis] = useState<Synopsis | null>(null);
    const [characterProfiles, setCharacterProfiles] = useState<CharacterProfile[] | null>(null);
    const [culturalReport, setCulturalReport] = useState<CulturalReport | null>(null);
    const [audienceReception, setAudienceReception] = useState<AudienceReception | null>(null);
    const [sceneBreakdown, setSceneBreakdown] = useState<SceneBreakdown[] | null>(null);
    const [castingSides, setCastingSides] = useState<CastingSide[] | null>(null);
    const [dubbingGuide, setDubbingGuide] = useState<DubbingLine[] | null>(null);
    const [storyboardPrompts, setStoryboardPrompts] = useState<StoryboardPanel[] | null>(null);

    const [copiedStates, setCopiedStates] = useState<Record<string, boolean>>({});

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            loadFile(file);
        }
    };

    const loadFile = (file: File) => {
        setFileName(file.name);
        const reader = new FileReader();
        reader.onload = (e) => {
            const text = e.target?.result as string;
            setSourceText(text);
            resetTranslationAndAnalysis();
        };
        reader.readAsText(file);
    };

    const resetTranslationAndAnalysis = useCallback(() => {
        setTranslatedText('');
        setError(null);
        setSynopsis(null);
        setCharacterProfiles(null);
        setCulturalReport(null);
        setAudienceReception(null);
        setSceneBreakdown(null);
        setCastingSides(null);
        setDubbingGuide(null);
        setStoryboardPrompts(null);
    }, []);

    const handleTranslate = async () => {
        if (!sourceText) return;
        setIsLoading(true);
        resetTranslationAndAnalysis();
        try {
            const result = await translateScript(sourceText, sourceLang, targetLang, tone);
            setTranslatedText(result);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unknown error occurred.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleRunAnalysis = async (tool: AiAnalysisTool) => {
        if (!translatedText && tool !== 'scene_breakdown' && tool !== 'casting_sheet' && tool !== 'storyboard') {
            if (!sourceText) return;
        } else if (!translatedText && ['dubbing_script', 'cultural', 'audience'].includes(tool)) {
            setError("Please translate the script first for localization tools, or ensure source text is loaded.");
            return;
        }

        setIsAnalyzing(tool);
        setError(null);

        switch (tool) {
            case 'synopsis': setSynopsis(null); break;
            case 'characters': setCharacterProfiles(null); break;
            case 'cultural': setCulturalReport(null); break;
            case 'audience': setAudienceReception(null); break;
            case 'scene_breakdown': setSceneBreakdown(null); break;
            case 'casting_sheet': setCastingSides(null); break;
            case 'dubbing_script': setDubbingGuide(null); break;
            case 'storyboard': setStoryboardPrompts(null); break;
        }

        try {
            const textToAnalyze = ['dubbing_script', 'cultural', 'audience'].includes(tool) ? translatedText : sourceText;

            switch (tool) {
                case 'synopsis':
                    setSynopsis(await generateSynopsis(textToAnalyze, targetLang));
                    break;
                case 'characters':
                    setCharacterProfiles(await analyzeCharacters(textToAnalyze, targetLang));
                    break;
                case 'cultural':
                    setCulturalReport(await generateCulturalReport(sourceText, translatedText, sourceLang, targetLang));
                    break;
                case 'audience':
                    setAudienceReception(await analyzeAudienceReception(textToAnalyze, targetLang));
                    break;
                case 'scene_breakdown':
                    setSceneBreakdown(await analyzeSceneBreakdown(sourceText));
                    break;
                case 'casting_sheet':
                    setCastingSides(await generateCastingSide(sourceText));
                    break;
                case 'dubbing_script':
                    setDubbingGuide(await generateDubbingGuide(translatedText, targetLang));
                    break;
                case 'storyboard':
                    setStoryboardPrompts(await generateStoryboardPrompts(sourceText));
                    break;
            }
        } catch (err) {
            setError(`Failed to generate ${tool} analysis. ${err instanceof Error ? err.message : ''}`);
        } finally {
            setIsAnalyzing(null);
        }
    };

    const handleCopy = (key: string, text: string) => {
        navigator.clipboard.writeText(text);
        setCopiedStates(prev => ({ ...prev, [key]: true }));
        setTimeout(() => {
            setCopiedStates(prev => ({ ...prev, [key]: false }));
        }, 2000);
    };

    const handleDownload = () => {
        const blob = new Blob([translatedText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `translated_${fileName || 'script'}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleReset = () => {
        setSourceText('');
        setTranslatedText('');
        setFileName('');
        setError(null);
        setIsLoading(false);
        resetTranslationAndAnalysis();
    };

    const onDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        if (!isDragging) setIsDragging(true);
    }, [isDragging]);

    const onDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        setIsDragging(false);
    }, []);

    const onDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setIsDragging(false);
        const file = event.dataTransfer.files?.[0];
        if (file) {
            loadFile(file);
        }
    }, [loadFile]);

    if (!sourceText) {
        return (
            <div className="flex flex-col items-center justify-center h-full text-center animate-fade-in p-8" onDrop={onDrop} onDragOver={onDragOver} onDragLeave={onDragLeave}>
                <div className="w-16 h-16 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 rounded-2xl flex items-center justify-center mb-6 text-[#2563EB] dark:text-[#4DE4E8]">
                    <ScriptIcon className="w-8 h-8" />
                </div>
                <h1 className="font-brand text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-3 tracking-tight">Script Toolkit</h1>
                <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mb-8 max-w-lg leading-relaxed mx-auto">
                    Generate <span className="text-[#2563EB] dark:text-[#4DE4E8] font-medium">casting sides</span>, <span className="text-[#2563EB] dark:text-[#4DE4E8] font-medium">dubbing scripts</span>, and <span className="text-[#2563EB] dark:text-[#4DE4E8] font-medium">cultural reports</span>.
                </p>
                <div
                    className={`w-full max-w-2xl h-56 rounded-2xl flex flex-col items-center justify-center transition-all cursor-pointer group mx-auto ${isDragging ? 'bg-[#2563EB]/10 dark:bg-[#397BFF]/15 scale-[1.02]' : 'bg-slate-900/[0.03] dark:bg-white/[0.03] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.05]'}`}
                >
                    {isDragging ? (
                        <div className="pointer-events-none flex flex-col items-center">
                            <CheckIcon className="w-10 h-10 text-[#2563EB] dark:text-[#4DE4E8] mb-2" />
                            <p className="text-[#2563EB] dark:text-[#4DE4E8] font-semibold text-base">Drop script file here</p>
                        </div>
                    ) : (
                        <>
                            <p className="text-[#0B1424] dark:text-[#F5F7FA] font-medium text-sm">Drag & drop your script file</p>
                            <span className="text-xs text-[#475569] dark:text-[#A7B0C0] my-2.5">or</span>
                            <label className="bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold px-6 py-2.5 rounded-xl cursor-pointer hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-all shadow-lg text-xs">
                                Browse Files
                                <input type="file" className="hidden" onChange={handleFileChange} accept=".txt,.fountain,.fdx,.pdf" />
                            </label>
                            <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-4 opacity-75 font-mono">Supports .txt, .fountain, .fdx, .pdf</p>
                        </>
                    )}
                </div>
            </div>
        );
    }

    const PRODUCTION_TOOLS = [
        { id: 'scene_breakdown', name: 'Scene Breakdown', icon: <ClapperboardIcon className="w-5 h-5" /> },
        { id: 'casting_sheet', name: 'Casting Sheet', icon: <UsersIcon className="w-5 h-5" /> },
        { id: 'dubbing_script', name: 'Dubbing Guide', icon: <MegaphoneIcon className="w-5 h-5" /> },
        { id: 'cultural', name: 'Cultural Report', icon: <CultureIcon className="w-5 h-5" /> },
        { id: 'storyboard', name: 'Visual Prompts', icon: <FilmStripIcon className="w-5 h-5" /> },
        { id: 'synopsis', name: 'Logline & Synopsis', icon: <SynopsisIcon className="w-5 h-5" /> },
    ];

    return (
        <div
            className="flex flex-col h-full animate-fade-in overflow-hidden relative w-full"
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
        >
            {isDragging && (
                <div className="absolute inset-0 z-50 bg-[#F6F8FC]/90 dark:bg-[#080B12]/90 backdrop-blur-md flex items-center justify-center p-8 animate-fade-in">
                    <div className="rounded-3xl w-full h-full flex flex-col items-center justify-center bg-[#2563EB]/10 dark:bg-[#397BFF]/15">
                        <ScriptIcon className="w-16 h-16 text-[#2563EB] dark:text-[#4DE4E8] mb-4" />
                        <h2 className="font-brand text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Drop to Replace Script</h2>
                        <p className="text-[#475569] dark:text-[#A7B0C0] mt-2 text-sm">Release to load new file</p>
                    </div>
                </div>
            )}

            <div className="flex-1 w-full max-w-[1920px] mx-auto flex flex-col min-h-0">
                <div className="flex-shrink-0 p-4 z-10">
                    <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="w-9 h-9 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 rounded-xl flex items-center justify-center text-[#2563EB] dark:text-[#4DE4E8]">
                                <ScriptIcon className="w-4 h-4" />
                            </div>
                            <div>
                                <h1 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA] leading-tight">Script Editor</h1>
                                <p className="text-xs text-[#475569] dark:text-[#A7B0C0] font-mono mt-0.5">{fileName}</p>
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full xl:w-auto">
                            <div className="flex-1 xl:flex-none grid grid-cols-2 md:grid-cols-3 gap-2">
                                <LanguageSelector label="Source" languages={LANGUAGES} value={sourceLang} onChange={setSourceLang} />
                                <LanguageSelector label="Target" languages={LANGUAGES} value={targetLang} onChange={setTargetLang} />
                                <div className="hidden md:block">
                                    <ToneSelector label="Tone" tones={TONES} value={tone} onChange={setTone} />
                                </div>
                            </div>
                            <button onClick={handleTranslate} disabled={isLoading || !!isAnalyzing} className="px-5 py-2.5 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold text-xs rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors shadow-lg disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap">
                                {isLoading ? 'Translating...' : 'Translate Script'}
                            </button>
                        </div>
                    </div>
                </div>

                <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4 px-4 pb-4 overflow-hidden">
                    <div className="xl:col-span-8 flex flex-col min-h-0">
                        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0">
                            <div className="flex flex-col h-full rounded-2xl bg-slate-900/[0.025] dark:bg-white/[0.025] overflow-hidden">
                                <div className="flex-shrink-0 px-4 py-2.5 bg-slate-900/[0.03] dark:bg-white/[0.03] flex justify-between items-center">
                                    <span className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider">Source</span>
                                    <button onClick={handleReset} className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] hover:text-red-500 transition-colors">Clear</button>
                                </div>
                                <textarea
                                    readOnly
                                    value={sourceText}
                                    className="flex-1 w-full p-4 bg-transparent resize-none font-mono text-xs text-[#0B1424]/90 dark:text-[#F5F7FA]/90 focus:outline-none custom-scrollbar leading-relaxed"
                                />
                            </div>

                            <div className="flex flex-col h-full rounded-2xl bg-slate-900/[0.035] dark:bg-white/[0.035] overflow-hidden relative">
                                <div className="flex-shrink-0 px-4 py-2.5 bg-slate-900/[0.03] dark:bg-white/[0.03] flex justify-between items-center">
                                    <span className="text-[11px] font-semibold text-[#2563EB] dark:text-[#4DE4E8] uppercase tracking-wider">Translation</span>
                                    <button onClick={handleDownload} disabled={!translatedText} className="text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] disabled:opacity-30 transition-colors" title="Download Script">
                                        <DownloadIcon className="w-4 h-4" />
                                    </button>
                                </div>
                                <textarea
                                    readOnly
                                    value={translatedText}
                                    placeholder="Translation will generate here..."
                                    className="flex-1 w-full p-4 bg-transparent resize-none font-mono text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:outline-none custom-scrollbar placeholder:text-[#475569]/40 dark:placeholder:text-[#A7B0C0]/40 leading-relaxed"
                                />
                                {isLoading && (
                                    <div className="absolute inset-0 bg-[#F6F8FC]/85 dark:bg-[#080B12]/85 backdrop-blur-sm flex items-center justify-center z-10">
                                        <div className="flex flex-col items-center gap-3">
                                            <div className="flex items-center space-x-1.5">
                                                <span className="h-2 w-2 bg-[#2563EB] dark:bg-[#4DE4E8] rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                                                <span className="h-2 w-2 bg-[#2563EB] dark:bg-[#4DE4E8] rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                                                <span className="h-2 w-2 bg-[#2563EB] dark:bg-[#4DE4E8] rounded-full animate-bounce"></span>
                                            </div>
                                            <span className="text-xs font-semibold text-[#2563EB] dark:text-[#4DE4E8]">Running Translation Engine...</span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="xl:col-span-4 flex flex-col min-h-0 rounded-2xl bg-slate-900/[0.025] dark:bg-white/[0.025] overflow-hidden z-20">
                        <div className="flex-shrink-0 px-4 py-3 bg-slate-900/[0.03] dark:bg-white/[0.03]">
                            <h2 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider flex items-center gap-2">
                                <ThinkingIcon className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8]" />
                                Production Toolkit
                            </h2>
                        </div>

                        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar flex flex-col gap-4">
                            <div className="grid grid-cols-2 gap-2.5 flex-shrink-0">
                                {PRODUCTION_TOOLS.map(tool => (
                                    <button
                                        key={tool.id}
                                        onClick={() => handleRunAnalysis(tool.id as AiAnalysisTool)}
                                        disabled={!!isAnalyzing}
                                        className={`flex flex-col items-center justify-center p-3 h-20 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all group text-center gap-2 ${isAnalyzing === tool.id ? 'bg-[#2563EB]/15 dark:bg-[#397BFF]/20 text-[#2563EB] dark:text-[#4DE4E8]' : 'bg-slate-900/[0.03] dark:bg-white/[0.03] hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.06]'}`}
                                    >
                                        <div className={`${isAnalyzing === tool.id ? 'text-[#2563EB] dark:text-[#4DE4E8] animate-pulse' : 'text-[#475569] dark:text-[#A7B0C0] group-hover:text-[#2563EB] dark:group-hover:text-[#4DE4E8]'}`}>
                                            {tool.icon}
                                        </div>
                                        <span className="text-[11px] font-semibold text-[#0B1424] dark:text-[#F5F7FA] leading-tight block">{tool.name}</span>
                                    </button>
                                ))}
                            </div>

                            <div className="space-y-4">
                                {synopsis && (
                                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl p-4 space-y-2 animate-fade-in">
                                        <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider">Logline & Synopsis</h3>
                                        <p className="text-xs font-semibold text-[#2563EB] dark:text-[#4DE4E8]">{synopsis.logline}</p>
                                        <p className="text-xs text-[#475569] dark:text-[#A7B0C0] leading-relaxed">{synopsis.synopsis}</p>
                                    </div>
                                )}

                                {characterProfiles && (
                                    <div className="space-y-2 animate-fade-in">
                                        <h3 className="text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider">Characters</h3>
                                        {characterProfiles.map((char, idx) => (
                                            <div key={idx} className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl p-3">
                                                <p className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">{char.name}</p>
                                                <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1">{char.description}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {audienceReception && (
                                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl p-4 space-y-2 animate-fade-in">
                                        <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider">Audience Reception</h3>
                                        <p className="text-xs text-[#475569] dark:text-[#A7B0C0] leading-relaxed">{audienceReception.summary}</p>
                                    </div>
                                )}

                                {sceneBreakdown && (
                                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl overflow-hidden animate-fade-in">
                                        <div className="p-3 flex justify-between items-center bg-slate-900/[0.03] dark:bg-white/[0.03]">
                                            <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider">Scene Breakdown</h3>
                                            <button onClick={() => handleCopy('breakdown', JSON.stringify(sceneBreakdown, null, 2))} className="p-1 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] rounded transition-colors">
                                                {copiedStates['breakdown'] ? <CheckIcon className="w-3.5 h-3.5 text-emerald-500" /> : <CopyIcon className="w-3.5 h-3.5" />}
                                            </button>
                                        </div>
                                        <div className="max-h-[300px] overflow-y-auto">
                                            <table className="w-full text-[11px] text-left">
                                                <thead className="bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] uppercase font-semibold sticky top-0">
                                                    <tr>
                                                        <th className="p-2 w-8">#</th>
                                                        <th className="p-2">Slugline</th>
                                                        <th className="p-2">Cast</th>
                                                        <th className="p-2 text-right">Dur.</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {sceneBreakdown.map((scene, i) => (
                                                        <tr key={i} className="hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] transition-colors">
                                                            <td className="p-2 text-[#475569] dark:text-[#A7B0C0] font-mono-tabular">{scene.sceneNumber}</td>
                                                            <td className="p-2 font-semibold text-[#0B1424] dark:text-[#F5F7FA]">{scene.slugline} <span className="text-[#475569] dark:text-[#A7B0C0] font-normal block text-[10px]">{scene.location} · {scene.time}</span></td>
                                                            <td className="p-2 text-[#475569] dark:text-[#A7B0C0]">{scene.characters.join(', ')}</td>
                                                            <td className="p-2 text-right font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8]">{scene.estimatedDuration}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {castingSides && (
                                    <div className="space-y-3 animate-fade-in">
                                        <h3 className="text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider">Casting Sides</h3>
                                        {castingSides.map((side, i) => (
                                            <div key={i} className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl p-3.5">
                                                <div className="flex justify-between items-start mb-1.5">
                                                    <div>
                                                        <h4 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">{side.role}</h4>
                                                        <p className="text-[11px] text-[#475569] dark:text-[#A7B0C0]">{side.ageRange} · {side.gender} · {side.ethnicity}</p>
                                                    </div>
                                                    <button onClick={() => handleCopy(`cast-${i}`, side.bio)} className="text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]"><CopyIcon className="w-3.5 h-3.5" /></button>
                                                </div>
                                                <p className="text-xs text-[#0B1424]/85 dark:text-[#F5F7FA]/85 mb-2 leading-relaxed">{side.bio}</p>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {side.requirements.map((req, j) => (
                                                        <span key={j} className="px-2 py-0.5 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8] text-[10px] rounded-md font-semibold">{req}</span>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {dubbingGuide && (
                                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl overflow-hidden animate-fade-in">
                                        <div className="p-3 flex justify-between items-center bg-slate-900/[0.03] dark:bg-white/[0.03]">
                                            <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider">Dubbing Script</h3>
                                            <button onClick={() => handleCopy('dubbing', JSON.stringify(dubbingGuide, null, 2))} className="p-1 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] rounded transition-colors"><CopyIcon className="w-3.5 h-3.5" /></button>
                                        </div>
                                        <div className="max-h-[300px] overflow-y-auto p-2.5 space-y-2">
                                            {dubbingGuide.map((line, i) => (
                                                <div key={i} className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-2.5 rounded-xl flex gap-3">
                                                    <div className="text-[10px] font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8] pt-0.5">{line.timecode}</div>
                                                    <div className="flex-1">
                                                        <p className="text-[11px] text-[#475569] dark:text-[#A7B0C0] italic mb-0.5">"{line.original}"</p>
                                                        <p className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA]">{line.translated}</p>
                                                        <div className="mt-1 flex items-center gap-1 text-[10px] text-[#0891B2] dark:text-[#4DE4E8] font-mono">
                                                            <MegaphoneIcon className="w-3 h-3" />
                                                            {line.lipSyncNote}
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {storyboardPrompts && (
                                    <div className="space-y-3 animate-fade-in">
                                        <h3 className="text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider">Visual Prompts</h3>
                                        {storyboardPrompts.map((panel, i) => (
                                            <div key={i} className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl p-3">
                                                <div className="flex justify-between mb-1.5">
                                                    <span className="text-[10px] font-semibold bg-[#2563EB]/10 dark:bg-[#397BFF]/15 px-2 py-0.5 rounded-md text-[#2563EB] dark:text-[#4DE4E8]">Scene {panel.sceneNumber}</span>
                                                    <span className="text-[10px] text-[#475569] dark:text-[#A7B0C0] font-mono">{panel.cameraAngle}</span>
                                                </div>
                                                <div className="bg-slate-900/[0.05] dark:bg-black/30 p-2 rounded-lg font-mono text-[10px] text-emerald-700 dark:text-emerald-400 mb-1.5 select-all">
                                                    /imagine prompt: {panel.visualPrompt} --ar 16:9
                                                </div>
                                                <p className="text-[11px] text-[#475569] dark:text-[#A7B0C0] italic">{panel.description}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {culturalReport && (
                                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl p-3.5 animate-fade-in">
                                        <h3 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] uppercase tracking-wider mb-2">Cultural Adaptation Report</h3>
                                        <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mb-3 leading-relaxed">{culturalReport.summary}</p>
                                        <div className="space-y-2">
                                            {culturalReport.adaptations.slice(0, 3).map((item, index) => (
                                                <div key={index} className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-2.5 rounded-xl">
                                                    <div className="flex justify-between mb-0.5 gap-2">
                                                        <span className="text-[11px] text-[#475569] dark:text-[#A7B0C0] line-through truncate max-w-[45%]">"{item.original}"</span>
                                                        <span className="text-[11px] text-[#2563EB] dark:text-[#4DE4E8] font-semibold truncate max-w-[45%]">"{item.adapted}"</span>
                                                    </div>
                                                    <p className="text-[11px] text-[#0B1424]/85 dark:text-[#F5F7FA]/85">{item.reason}</p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {error && (
                    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-red-600 text-white px-4 py-2 rounded-xl shadow-2xl text-xs font-semibold flex items-center gap-2 z-50">
                        <CloseIcon className="w-3.5 h-3.5" />
                        {error}
                    </div>
                )}
            </div>
        </div>
    );
};

export default ScriptTranslator;
