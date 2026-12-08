import React, { useState, useCallback } from 'react';
import { jsPDF } from 'jspdf';
import { transcribeAudio } from '../services/geminiService';
import { CheckIcon, MicrophoneIcon, WordIcon, PdfIcon } from './Icons';
import type { TranscriptionStyle } from '../types';

const CopyIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-4 h-4">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.75H18.5a1.125 1.125 0 011.125 1.125v9.75M9.75 3.75v13.5H3.375" />
    </svg>
);

const AudioTranscriber: React.FC = () => {
    const [audioFile, setAudioFile] = useState<File | null>(null);
    const [transcript, setTranscript] = useState<string>('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isCopied, setIsCopied] = useState(false);
    const [transcriptionStyle, setTranscriptionStyle] = useState<TranscriptionStyle>('normal');

    const handleFileChange = (file: File | null) => {
        if (file) {
            if (!file.type.startsWith('audio/') && !file.type.includes('video/mp4') && !file.type.includes('video/webm')) {
                setError("Invalid file type. Please upload a valid audio file (e.g., MP3, WAV, M4A).");
                setAudioFile(null);
                return;
            }

            setAudioFile(file);
            setTranscript('');
            setError(null);
        }
    };

    const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
        handleFileChange(event.target.files?.[0] || null);
    };

    const onDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        handleFileChange(event.dataTransfer.files?.[0] || null);
    }, []);

    const onDragOver = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
    };

    const handleTranscribe = async () => {
        if (!audioFile) return;
        setIsLoading(true);
        setError(null);
        setTranscript('');
        try {
            const result = await transcribeAudio(audioFile, transcriptionStyle);
            setTranscript(result);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unknown error occurred during transcription.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleCopy = () => {
        navigator.clipboard.writeText(transcript);
        setIsCopied(true);
        setTimeout(() => setIsCopied(false), 2000);
    };

    const handleExportWord = () => {
        const header = "<html xmlns:o='urn:schemas-microsoft-com:office:office' " +
            "xmlns:w='urn:schemas-microsoft-com:office:word' " +
            "xmlns='http://www.w3.org/TR/REC-html40'>" +
            "<head><meta charset='utf-8'><title>Transcription</title></head><body>";
        const footer = "</body></html>";
        const content = header + transcript.replace(/\n/g, '<br />') + footer;

        const blob = new Blob(['\ufeff', content], {
            type: 'application/msword'
        });

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const fileName = audioFile?.name.replace(/\.[^/.]+$/, "") || 'transcription';
        a.download = `${fileName}.doc`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleExportPDF = () => {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 20;
        const contentWidth = pageWidth - margin * 2;
        const fileName = audioFile?.name.replace(/\.[^/.]+$/, "") || 'transcription';

        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.text("Olho AI Audio Transcription", margin, margin);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        const lines = doc.splitTextToSize(transcript, contentWidth);
        let y = margin + 12;

        lines.forEach((line: string) => {
            if (y > pageHeight - margin) {
                doc.addPage();
                y = margin;
            }
            doc.text(line, margin, y);
            y += 6;
        });

        doc.save(`${fileName}.pdf`);
    };

    const handleReset = () => {
        setAudioFile(null);
        setTranscript('');
        setError(null);
        setIsLoading(false);
    };

    if (!audioFile) {
        return (
            <div className="flex flex-col items-center justify-center h-full text-center animate-fade-in p-4">
                <div className="w-14 h-14 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 rounded-2xl flex items-center justify-center mb-5 text-[#2563EB] dark:text-[#4DE4E8]">
                    <MicrophoneIcon className="w-7 h-7" />
                </div>
                <h1 className="font-brand text-3xl sm:text-4xl font-bold text-[#0B1424] dark:text-[#F5F7FA] tracking-tight">Audio Transcriber</h1>
                <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mt-2 max-w-2xl">
                    Upload an audio recording for accurate multilingual speech-to-text transcription.
                </p>
                <div
                    onDrop={onDrop}
                    onDragOver={onDragOver}
                    className="mt-8 w-full max-w-2xl h-64 rounded-2xl flex flex-col items-center justify-center bg-slate-900/[0.03] dark:bg-white/[0.03] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.05] transition-colors"
                >
                    <p className="text-[#0B1424] dark:text-[#F5F7FA] font-medium text-sm">Drag & drop your audio file here</p>
                    <p className="text-[#475569] dark:text-[#A7B0C0] my-2 text-xs">or</p>
                    <label className="bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold px-5 py-2.5 rounded-xl cursor-pointer hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors text-xs shadow-lg">
                        Click to upload
                        <input type="file" className="hidden" onChange={handleFileSelect} accept="audio/*" />
                    </label>
                    <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-4">Supports .mp3, .wav, .webm, .m4a, and more.</p>
                </div>
                {error && <p className="text-red-500 dark:text-red-400 text-center mt-4 text-xs bg-red-500/10 px-3 py-2 rounded-xl animate-fade-in">{error}</p>}
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full animate-fade-in p-4 sm:p-6 max-w-5xl mx-auto w-full">
            <div className="flex-shrink-0 pb-4 mb-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-[#2563EB]/10 dark:bg-[#397BFF]/15 rounded-xl text-[#2563EB] dark:text-[#4DE4E8]">
                            <MicrophoneIcon className="w-6 h-6" />
                        </div>
                        <div>
                            <h1 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Audio Transcriber</h1>
                            <p className="text-xs text-[#475569] dark:text-[#A7B0C0] truncate max-w-xs sm:max-w-md font-mono-tabular">
                                {audioFile.name}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        {!transcript && (
                            <button onClick={handleTranscribe} disabled={isLoading} className="px-5 py-2.5 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] font-semibold text-xs rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                                {isLoading ? 'Transcribing...' : 'Transcribe Audio'}
                            </button>
                        )}
                        {transcript && (
                            <>
                                <button onClick={handleCopy} className="flex items-center gap-2 px-4 py-2 bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#0B1424] dark:text-[#F5F7FA] font-semibold text-xs rounded-xl hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.08] transition-colors">
                                    {isCopied ? <CheckIcon className="w-4 h-4 text-emerald-500" /> : <CopyIcon />} {isCopied ? 'Copied!' : 'Copy'}
                                </button>
                                <button onClick={handleExportWord} className="flex items-center gap-2 px-4 py-2 bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#0B1424] dark:text-[#F5F7FA] font-semibold text-xs rounded-xl hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.08] transition-colors">
                                    <WordIcon className="w-4 h-4" /> Export Word
                                </button>
                                <button onClick={handleExportPDF} className="flex items-center gap-2 px-4 py-2 bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#0B1424] dark:text-[#F5F7FA] font-semibold text-xs rounded-xl hover:bg-slate-900/[0.08] dark:hover:bg-white/[0.08] transition-colors">
                                    <PdfIcon className="w-4 h-4" /> Export PDF
                                </button>
                            </>
                        )}
                        <button onClick={handleReset} className="px-4 py-2 bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] font-semibold text-xs rounded-xl hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors">Start Over</button>
                    </div>
                </div>

                {!transcript && !isLoading && (
                    <div className="mt-5 max-w-sm">
                        <label className="block text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider mb-2">Transcription Style</label>
                        <div className="flex bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl p-1 gap-1">
                            <button onClick={() => setTranscriptionStyle('normal')} className={`w-1/2 py-2 rounded-lg text-xs font-semibold transition-colors ${transcriptionStyle === 'normal' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA]' : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}>
                                Normal Style
                            </button>
                            <button onClick={() => setTranscriptionStyle('interview')} className={`w-1/2 py-2 rounded-lg text-xs font-semibold transition-colors ${transcriptionStyle === 'interview' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA]' : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}>
                                Interview Style
                            </button>
                        </div>
                    </div>
                )}

                {error && <p className="text-red-500 dark:text-red-400 text-center mt-4 text-xs bg-red-500/10 px-3 py-2 rounded-xl animate-fade-in">{error}</p>}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar">
                {isLoading && (
                    <div className="flex items-center justify-center h-full">
                        <div className="flex flex-col items-center">
                            <div className="w-12 h-12 border-2 border-[#2563EB] dark:border-[#397BFF] border-t-transparent rounded-full animate-spin mb-4"></div>
                            <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA]">Analyzing audio, please wait...</p>
                        </div>
                    </div>
                )}
                {transcript && (
                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl">
                        <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA] whitespace-pre-wrap leading-relaxed">{transcript}</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AudioTranscriber;
