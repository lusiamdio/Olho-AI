import React, { useState, useEffect, useRef } from 'react';
import type { User } from '../types';
import { supabase } from '../supabaseClient';
import { SendIcon } from './Icons';
import { OlhoLogo, OlhoMark } from './olho/OlhoLogo';

interface OnboardingAgentProps {
    user: User;
    onComplete: (updatedUser: User) => void;
}

const OnboardingAgent: React.FC<OnboardingAgentProps> = ({ user, onComplete }) => {
    const [messages, setMessages] = useState<{ role: 'ai' | 'user', text: string }[]>([
        { role: 'ai', text: `Jambo, ${user.name}! I'm your Olho AI Cultural Guide. I'm here to help you set up your professional profile so I can provide the most relevant linguistic nuances for your work. To start, what is your primary profession?` }
    ]);
    const [inputValue, setInputValue] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const [step, setStep] = useState(0);
    const [data, setData] = useState({ profession: '', interests: '', goals: '' });
    const messagesEndRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages, isTyping]);

    const handleSend = async () => {
        if (!inputValue.trim() || isTyping) return;

        const userMsg = inputValue.trim();
        setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
        setInputValue('');
        setIsTyping(true);

        setTimeout(async () => {
            let nextAiMsg = "";
            let nextStep = step;
            const nextData = { ...data };

            try {
                if (step === 0) {
                    nextData.profession = userMsg;
                    nextAiMsg = "Excellent! Understanding your professional context helps me adapt formal versus informal tones correctly. Next, what specific African regions, cultures, or languages are you most interested in or working with?";
                    nextStep = 1;
                } else if (step === 1) {
                    nextData.interests = userMsg;
                    nextAiMsg = "Those are rich cultural areas! Finally, what is your main goal with Olho AI? Are you translating scripts, localizing marketing copy, or something else entirely?";
                    nextStep = 2;
                } else if (step === 2) {
                    nextData.goals = userMsg;
                    nextAiMsg = "Fantastic! I've captured everything. Your profile is now optimized for cultural intelligence. Click below to enter Olho Studio!";
                    nextStep = 3;

                    const { error } = await supabase
                        .from('profiles')
                        .update({
                            profession: nextData.profession,
                            interests: nextData.interests,
                            goals: nextData.goals,
                            onboarding_completed: true
                        })
                        .eq('id', user.id);

                    if (error) {
                        console.error("Error updating onboarding:", error.message || error);
                        nextAiMsg = "I've captured your details locally, though I had a small sync issue with our servers. Let's head to Olho Studio anyway!";
                    }
                }

                setMessages(prev => [...prev, { role: 'ai', text: nextAiMsg }]);
                setStep(nextStep);
                setData(nextData);
            } catch (err: any) {
                console.error("Critical onboarding error:", err.message || err);
                setMessages(prev => [...prev, { role: 'ai', text: "Forgive me, I had a small glitch in my neural network. Could you repeat that?" }]);
            } finally {
                setIsTyping(false);
            }
        }, 1500);
    };

    return (
        <div className="fixed inset-0 z-50 bg-[#F2EFE8] dark:bg-[#171B1C] flex flex-col md:flex-row items-stretch overflow-hidden animate-fade-in">
            <div className="hidden md:flex w-1/3 p-12 flex-col justify-center items-center text-center relative overflow-hidden">
                <div className="relative z-10 space-y-8">
                    <div className="w-20 h-20 rounded-3xl flex items-center justify-center mx-auto">
                        <OlhoMark className="w-11 h-11" />
                    </div>
                    <div className="space-y-3">
                        <h1 className="font-brand text-3xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
                            Cultural Intelligence<br />
                            <span className="text-[#896A39] dark:text-[#DDBB82]">Activated.</span>
                        </h1>
                        <p className="text-[#5C5447] dark:text-[#B5AEA0] text-sm leading-relaxed max-w-xs mx-auto">
                            Fine-tune Olho AI to reflect your sector, voice, and target regions.
                        </p>
                    </div>
                    <div className="pt-6 flex justify-center gap-3">
                        {[0, 1, 2].map(i => (
                            <div key={i} className={`h-1.5 w-8 rounded-full transition-all duration-500 ${step >= i ? 'bg-[#896A39] dark:bg-[#DDBB82]' : 'bg-[#5C5447]/20 dark:bg-[#B5AEA0]/20'}`}></div>
                        ))}
                    </div>
                </div>
            </div>

            <div className="flex-1 flex flex-col h-full relative">
                <header className="h-16 flex items-center px-6">
                    <div className="flex items-center gap-3">
                        <OlhoLogo showWordmark size="sm" />
                        <span className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">· Onboarding</span>
                    </div>
                </header>

                <main className="flex-1 overflow-y-auto p-4 sm:p-8 space-y-6 custom-scrollbar pb-32 max-w-3xl w-full mx-auto">
                    {messages.map((m, i) => (
                        <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} animate-slide-in-up`}>
                            <div className={`p-4 rounded-2xl max-w-lg text-sm leading-relaxed ${m.role === 'user' ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-medium rounded-tr-none' : 'text-[#171B1C] dark:text-[#F2EFE8] rounded-tl-none'}`}>
                                {m.text}
                            </div>
                        </div>
                    ))}
                    {isTyping && (
                        <div className="flex justify-start animate-fade-in">
                            <div className="p-4 rounded-2xl rounded-tl-none flex gap-1.5">
                                <div className="w-1.5 h-1.5 bg-[#896A39] dark:bg-[#DDBB82] rounded-full animate-bounce"></div>
                                <div className="w-1.5 h-1.5 bg-[#896A39] dark:bg-[#DDBB82] rounded-full animate-bounce [animation-delay:0.2s]"></div>
                                <div className="w-1.5 h-1.5 bg-[#896A39] dark:bg-[#DDBB82] rounded-full animate-bounce [animation-delay:0.4s]"></div>
                            </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </main>

                <footer className="absolute bottom-0 left-0 right-0 p-4 sm:p-8 bg-gradient-to-t from-[#F2EFE8] via-[#F2EFE8] dark:from-[#171B1C] dark:via-[#171B1C] to-transparent">
                    {step === 3 ? (
                        <div className="max-w-3xl mx-auto">
                            <button
                                onClick={() => onComplete({ ...user, profession: data.profession, interests: data.interests, goals: data.goals, onboarding_completed: true })}
                                className="w-full py-4 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold text-base rounded-2xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-all"
                            >
                                Enter Olho Studio
                            </button>
                        </div>
                    ) : (
                        <div className="relative max-w-3xl mx-auto">
                            <input
                                type="text"
                                value={inputValue}
                                onChange={e => setInputValue(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && handleSend()}
                                placeholder="Share your thoughts here..."
                                className="w-full p-4 pr-14 rounded-2xl focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-sm text-[#171B1C] dark:text-[#F2EFE8] transition-all placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50"
                            />
                            <button
                                onClick={handleSend}
                                disabled={!inputValue.trim() || isTyping}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-2.5 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-40 transition-all"
                            >
                                <SendIcon className="w-5 h-5" />
                            </button>
                        </div>
                    )}
                </footer>
            </div>
        </div>
    );
};

export default OnboardingAgent;