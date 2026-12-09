import React, { useState } from 'react';
import { ADD_ONS } from '../constants';
import { BoltIcon, CheckIcon, CloseIcon } from './Icons';
import type { TokenWallet } from '../types';

interface UpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  wallet: TokenWallet | null;
  insufficientMessage?: string | null;
  onChoosePacks: (packs: number) => void;
  onContactSales: () => void;
}

const PACK_PRESETS = [
  { packs: 1, tokens: 100, price: '$0.89', label: 'Starter Pack' },
  { packs: 5, tokens: 500, price: '$4.45', label: 'Creator Pack', featured: true },
  { packs: 10, tokens: 1000, price: '$8.90', label: 'Studio Pack' },
  { packs: 25, tokens: 2500, price: '$22.25', label: 'Team Pack' },
];

const UpgradeModal: React.FC<UpgradeModalProps> = ({
  isOpen,
  onClose,
  wallet,
  insufficientMessage,
  onChoosePacks,
  onContactSales,
}) => {
  const [customPacks, setCustomPacks] = useState(5);

  if (!isOpen) return null;

  const available = wallet?.availableTokens ?? 1000;
  const freeRem = wallet?.monthlyFreeRemaining ?? 1000;
  const purchased = wallet?.purchasedTokens ?? 0;

  return (
    <div
      className="fixed inset-0 bg-[#080B12]/70 backdrop-blur-md flex items-center justify-center z-50 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
    >
      <div
        className="bg-[#F6F8FC]/95 dark:bg-[#080B12]/95 backdrop-blur-xl rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto m-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 md:p-8 relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors"
            aria-label="Close modal"
          >
            <CloseIcon className="w-6 h-6" />
          </button>

          <div className="text-center mb-6">
            <h2
              id="upgrade-modal-title"
              className="font-brand text-2xl sm:text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA]"
            >
              Add Olho AI Tokens
            </h2>
            <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mt-2 max-w-xl mx-auto">
              Every account includes <strong className="text-[#0B1424] dark:text-[#F5F7FA]">1,000 free tokens/month</strong> and{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">Meeting Insights free forever</strong>. Top up anytime at{' '}
              <strong className="font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8]">$0.89 per 100 tokens</strong>.
            </p>
          </div>

          {insufficientMessage && (
            <div className="mb-6 p-4 rounded-xl text-amber-800 dark:text-amber-300 text-xs leading-relaxed">
              {insufficientMessage}
            </div>
          )}

          {/* Wallet Strip */}
          <div className="mb-6 p-4 rounded-xl flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl text-[#2563EB] dark:text-[#4DE4E8]">
                <BoltIcon className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#A7B0C0]">
                  Current Balance
                </p>
                <p className="text-lg font-bold font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA]">
                  {available.toLocaleString()} tokens
                </p>
              </div>
            </div>
            <div className="flex items-center gap-6 text-xs text-[#475569] dark:text-[#A7B0C0]">
              <div>
                <span className="block text-[10px] uppercase tracking-wider">Monthly Free Left</span>
                <span className="font-mono-tabular font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                  {freeRem.toLocaleString()} / 1,000
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wider">Purchased Balance</span>
                <span className="font-mono-tabular font-semibold text-[#0B1424] dark:text-[#F5F7FA]">
                  {purchased.toLocaleString()} tokens
                </span>
              </div>
            </div>
          </div>

          {/* Preset Packs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {PACK_PRESETS.map((pack) => (
              <div
                key={pack.packs}
                className={`p-5 rounded-2xl flex flex-col transition-all ${
                  pack.featured
                    ? ''
                    : ''
                }`}
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-[#A7B0C0]">
                  {pack.label}
                </span>
                <p className="text-xl font-bold font-brand text-[#0B1424] dark:text-[#F5F7FA] mt-1">
                  {pack.tokens.toLocaleString()} Tokens
                </p>
                <p className="text-2xl font-bold font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8] my-3">
                  {pack.price}
                </p>
                <ul className="space-y-1.5 text-[11px] text-[#475569] dark:text-[#A7B0C0] mb-4 flex-grow">
                  <li className="flex items-start gap-2">
                    <CheckIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#4DE4E8] flex-shrink-0 mt-0.5" />
                    <span>Never expires</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckIcon className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#4DE4E8] flex-shrink-0 mt-0.5" />
                    <span>$0.89 / 100 tokens</span>
                  </li>
                </ul>
                <button
                  onClick={() => onChoosePacks(pack.packs)}
                  className="w-full py-2.5 bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors"
                >
                  Buy {pack.tokens.toLocaleString()} Tokens
                </button>
              </div>
            ))}
          </div>

          {/* Custom Quantity + Enterprise */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl flex flex-col justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0B1424] dark:text-[#F5F7FA]">Custom Token Amount</h3>
                <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-0.5">
                  Choose any multiple of 100 tokens at $0.89 each.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={customPacks}
                  onChange={(e) => setCustomPacks(Math.min(500, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-24 px-3 py-2 rounded-xl text-xs font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                />
                <span className="text-xs text-[#475569] dark:text-[#A7B0C0] font-mono-tabular flex-1">
                  × 100 = <strong className="text-[#0B1424] dark:text-[#F5F7FA]">{(customPacks * 100).toLocaleString()} tokens</strong>
                </span>
                <button
                  onClick={() => onChoosePacks(customPacks)}
                  className="px-4 py-2 bg-[#2563EB] dark:bg-[#397BFF] text-white text-xs font-semibold rounded-xl hover:bg-[#1D4ED8] transition-colors whitespace-nowrap"
                >
                  Buy ${(customPacks * 0.89).toFixed(2)}
                </button>
              </div>
            </div>

            <div className="p-5 rounded-2xl flex flex-col justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0B1424] dark:text-[#F5F7FA]">
                  Enterprise Volume & Dedicated SLAs
                </h3>
                <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-0.5">
                  Annual token pools, custom glossaries, and consolidated invoicing ({ADD_ONS.length} pack presets available).
                </p>
              </div>
              <button
                onClick={onContactSales}
                className="w-full py-2 text-[#0B1424] dark:text-[#F5F7FA] text-xs font-semibold rounded-xl transition-colors"
              >
                Request Enterprise Quote
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UpgradeModal;
