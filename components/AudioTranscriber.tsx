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
        const escapedTranscript = transcript
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        const content = header + escapedTranscript.replace(/\n/g, '<br />') + footer;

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
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-5 text-[#896A39] dark:text-[#DDBB82]">
                    <MicrophoneIcon className="w-7 h-7" />
                </div>
                <h1 className="font-brand text-3xl sm:text-4xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">Audio Transcriber</h1>
                <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] mt-2 max-w-2xl">
                    Upload an audio recording for accurate multilingual speech-to-text transcription.
                </p>
                <div
                    onDrop={onDrop}
                    onDragOver={onDragOver}
                    className="mt-8 w-full max-w-2xl h-64 rounded-2xl flex flex-col items-center justify-center transition-colors"
                >
                    <p className="text-[#171B1C] dark:text-[#F2EFE8] font-medium text-sm">Drag & drop your audio file here</p>
                    <p className="text-[#5C5447] dark:text-[#B5AEA0] my-2 text-xs">or</p>
                    <label className="bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold px-5 py-2.5 rounded-xl cursor-pointer hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors text-xs">
                        Click to upload
                        <input type="file" className="hidden" onChange={handleFileSelect} accept="audio/*" />
                    </label>
                    <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-4">Supports .mp3, .wav, .webm, .m4a, and more.</p>
                </div>
                {error && <p className="text-red-500 dark:text-red-400 text-center mt-4 text-xs px-3 py-2 rounded-xl animate-fade-in">{error}</p>}
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full animate-fade-in p-4 sm:p-6 max-w-5xl mx-auto w-full">
            <div className="flex-shrink-0 pb-4 mb-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl text-[#896A39] dark:text-[#DDBB82]">
                            <MicrophoneIcon className="w-6 h-6" />
                        </div>
                        <div>
                            <h1 className="font-brand text-2xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">Audio Transcriber</h1>
                            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] truncate max-w-xs sm:max-w-md font-mono-tabular">
                                {audioFile.name}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        {!transcript && (
                            <button onClick={handleTranscribe} disabled={isLoading} className="px-5 py-2.5 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold text-xs rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                                {isLoading ? 'Transcribing...' : 'Transcribe Audio'}
                            </button>
                        )}
                        {transcript && (
                            <>
                                <button onClick={handleCopy} className="flex items-center gap-2 px-4 py-2 text-[#171B1C] dark:text-[#F2EFE8] font-semibold text-xs rounded-xl transition-colors">
                                    {isCopied ? <CheckIcon className="w-4 h-4 text-emerald-500" /> : <CopyIcon />} {isCopied ? 'Copied!' : 'Copy'}
                                </button>
                                <button onClick={handleExportWord} className="flex items-center gap-2 px-4 py-2 text-[#171B1C] dark:text-[#F2EFE8] font-semibold text-xs rounded-xl transition-colors">
                                    <WordIcon className="w-4 h-4" /> Export Word
                                </button>
                                <button onClick={handleExportPDF} className="flex items-center gap-2 px-4 py-2 text-[#171B1C] dark:text-[#F2EFE8] font-semibold text-xs rounded-xl transition-colors">
                                    <PdfIcon className="w-4 h-4" /> Export PDF
                                </button>
                            </>
                        )}
                        <button onClick={handleReset} className="px-4 py-2 text-[#5C5447] dark:text-[#B5AEA0] font-semibold text-xs rounded-xl hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">Start Over</button>
                    </div>
                </div>

                {!transcript && !isLoading && (
                    <div className="mt-5 max-w-sm">
                        <label className="block text-[11px] font-semibold text-[#5C5447] dark:text-[#B5AEA0] uppercase tracking-wider mb-2">Transcription Style</label>
                        <div className="flex rounded-xl p-1 gap-1">
                            <button onClick={() => setTranscriptionStyle('normal')} className={`w-1/2 py-2 rounded-lg text-xs font-semibold transition-colors ${transcriptionStyle === 'normal' ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]' : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'}`}>
                                Normal Style
                            </button>
                            <button onClick={() => setTranscriptionStyle('interview')} className={`w-1/2 py-2 rounded-lg text-xs font-semibold transition-colors ${transcriptionStyle === 'interview' ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]' : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'}`}>
                                Interview Style
                            </button>
                        </div>
                    </div>
                )}

                {error && <p className="text-red-500 dark:text-red-400 text-center mt-4 text-xs px-3 py-2 rounded-xl animate-fade-in">{error}</p>}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar">
                {isLoading && (
                    <div className="flex items-center justify-center h-full">
                        <div className="flex flex-col items-center">
                            <div className="w-12 h-12 border-2 border-[#896A39] dark:border-[#C9A66B] border-t-transparent rounded-full animate-spin mb-4"></div>
                            <p className="text-sm text-[#171B1C] dark:text-[#F2EFE8]">Analyzing audio, please wait...</p>
                        </div>
                    </div>
                )}
                {transcript && (
                    <div className="p-6 rounded-2xl">
                        <p className="text-sm text-[#171B1C] dark:text-[#F2EFE8] whitespace-pre-wrap leading-relaxed">{transcript}</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AudioTranscriber;
