import React from 'react';

interface PaymentSuccessProps {
    planName: string | null;
    onGoToDashboard: () => void;
}

const PaymentSuccess: React.FC<PaymentSuccessProps> = ({ planName, onGoToDashboard }) => {
    return (
        <div className="max-w-2xl mx-auto py-16 text-center animate-fade-in flex flex-col items-center px-4">
            <div className="w-16 h-16 bg-emerald-500/15 rounded-full flex items-center justify-center mb-6">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
            </div>
            <h1 className="font-brand text-3xl sm:text-4xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-4">Payment Successful</h1>
            <p className="text-base text-[#475569] dark:text-[#A7B0C0] max-w-md">
                {planName
                    ? `Welcome to the ${planName} tier. Your expanded Olho AI capabilities are now active.`
                    : "Your purchase is complete and your Olho AI features are now active."}
            </p>
            <button
                onClick={onGoToDashboard}
                className="mt-8 px-6 py-3 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] text-sm font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors shadow-lg"
            >
                Open Olho Studio
            </button>
        </div>
    );
};

export default PaymentSuccess;
