import React from 'react';
import type { TokenWallet } from '../types';

interface PaymentSuccessProps {
  tokensAdded: number;
  wallet: TokenWallet | null;
  onGoToDashboard: () => void;
}

const PaymentSuccess: React.FC<PaymentSuccessProps> = ({ tokensAdded, wallet, onGoToDashboard }) => {
  return (
    <div className="max-w-2xl mx-auto py-16 text-center animate-fade-in flex flex-col items-center px-4">
      <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-6">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-8 w-8 text-emerald-600 dark:text-emerald-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      </div>
      <h1 className="font-brand text-3xl sm:text-4xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-3">
        Payment Verified
      </h1>
      <p className="text-base text-[#475569] dark:text-[#A7B0C0] max-w-md">
        {tokensAdded > 0
          ? `${tokensAdded.toLocaleString()} tokens have been verified and added to your account.`
          : 'Your token purchase has been verified and synced to your account.'}
      </p>

      {wallet && (
        <div className="mt-6 px-6 py-4 rounded-2xl flex items-center gap-6">
          <div className="text-left">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#A7B0C0]">
              Available Balance
            </p>
            <p className="text-2xl font-bold font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8]">
              {wallet.availableTokens.toLocaleString()} tokens
            </p>
          </div>
          <div className="h-8 w-px" />
          <div className="text-left text-xs text-[#475569] dark:text-[#A7B0C0] space-y-0.5">
            <p>
              Monthly Free: <strong className="font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA]">{wallet.monthlyFreeRemaining.toLocaleString()}</strong>
            </p>
            <p>
              Purchased: <strong className="font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA]">{wallet.purchasedTokens.toLocaleString()}</strong>
            </p>
          </div>
        </div>
      )}

      <button
        onClick={onGoToDashboard}
        className="mt-8 px-6 py-3 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] text-sm font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors"
      >
        Open Olho Studio
      </button>
    </div>
  );
};

export default PaymentSuccess;
