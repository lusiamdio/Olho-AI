import React, { useState, useEffect } from 'react';
import { StripeIcon } from './Icons';
import type { BillingConfig, TokenWallet } from '../types';
import { fetchBillingConfig, createStripeCheckout } from '../services/tokenClient';

interface PaymentProps {
  selectedPacks: number;
  wallet: TokenWallet | null;
  isDemo: boolean;
  onBack: () => void;
  onRequireAuth: () => void;
}

const Spinner = () => (
  <svg className="animate-spin h-4 w-4 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
);

const Payment: React.FC<PaymentProps> = ({
  selectedPacks,
  wallet,
  isDemo,
  onBack,
  onRequireAuth,
}) => {
  const [packs, setPacks] = useState(Math.max(1, selectedPacks || 1));
  const [billingConfig, setBillingConfig] = useState<BillingConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    setPacks(Math.max(1, selectedPacks || 1));
  }, [selectedPacks]);

  useEffect(() => {
    let cancelled = false;
    fetchBillingConfig()
      .then((cfg) => {
        if (!cancelled) {
          setBillingConfig(cfg);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setConfigError(err?.message || 'Unable to load server payment configuration.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const tokensPerPack = billingConfig?.tokensPerPack ?? 100;
  const pricePerPackCents = billingConfig?.packPriceUsdCents ?? 89;
  const totalTokens = packs * tokensPerPack;
  const totalUsd = ((packs * pricePerPackCents) / 100).toFixed(2);

  const handleStripeCheckout = async () => {
    setCheckoutError(null);
    setIsLoading(true);
    try {
      const session = await createStripeCheckout(packs);
      window.location.assign(session.url);
    } catch (err: any) {
      setCheckoutError(err?.message || 'Failed to launch Stripe Checkout.');
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 sm:px-0">
      <div className="text-center mb-8">
        <h1 className="font-brand text-3xl sm:text-4xl font-bold text-[#171B1C] dark:text-[#F2EFE8]">
          Purchase Olho AI Tokens
        </h1>
        <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] mt-2">
          $0.89 USD per 100 tokens · Server-verified Stripe checkout with immediate account credit
        </p>
      </div>

      {isDemo && (
        <div className="mb-6 p-5 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-amber-800 dark:text-amber-300">
            <strong>Sign in required for token purchases:</strong> Demo Explorer sessions cannot attach real-money purchases. Create or sign in to an account to buy tokens.
          </div>
          <button
            onClick={onRequireAuth}
            className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors whitespace-nowrap"
          >
            Sign In / Register
          </button>
        </div>
      )}

      {configError && (
        <div className="mb-6 p-4 rounded-xl text-red-600 dark:text-red-400 text-xs">
          {configError}
        </div>
      )}

      <div className="p-6 sm:p-8 rounded-2xl space-y-6">
        {/* Order Configuration */}
        <div>
          <h2 className="font-brand text-base font-bold text-[#171B1C] dark:text-[#F2EFE8] mb-3">
            Order Summary
          </h2>
          <div className="p-4 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                  {totalTokens.toLocaleString()} Non-Expiring Tokens
                </p>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  Current balance: <span className="font-mono-tabular">{(wallet?.availableTokens ?? 1000).toLocaleString()}</span> tokens
                </p>
              </div>
              <p className="text-2xl font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8]">
                ${totalUsd} <span className="text-xs font-normal text-[#5C5447] dark:text-[#B5AEA0]">USD</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              {[1, 5, 10, 25].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPacks(preset)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold font-mono-tabular transition-colors ${
                    packs === preset
                      ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                      : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-white'
                  }`}
                >
                  {(preset * 100).toLocaleString()} (${(preset * 0.89).toFixed(2)})
                </button>
              ))}
              <div className="ml-auto flex items-center gap-2">
                <span className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">Packs:</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={packs}
                  onChange={(e) => setPacks(Math.min(500, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-20 px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Stripe Checkout */}
        <div>
          <h2 className="font-brand text-base font-bold text-[#171B1C] dark:text-[#F2EFE8] mb-3">
            Verified Payment Method
          </h2>

          {checkoutError && (
            <div className="mb-4 p-3 rounded-xl text-red-600 dark:text-red-400 text-xs">
              {checkoutError}
            </div>
          )}

          <div className="p-6 rounded-xl text-center space-y-4">
            {billingConfig && !billingConfig.stripeConfigured ? (
              <div className="space-y-2 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                <p className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                  Stripe Checkout requires server configuration
                </p>
                <p>
                  Configure <code className="px-1.5 py-0.5 rounded">STRIPE_SECRET_KEY</code> in your server environment to accept payments via Stripe Hosted Checkout.
                </p>
              </div>
            ) : (
              <div className="max-w-sm mx-auto space-y-4">
                <div className="flex items-center justify-center gap-2 text-sm font-bold text-[#171B1C] dark:text-[#F2EFE8]">
                  <StripeIcon className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                  <span>Stripe Hosted Checkout</span>
                </div>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  Payment is processed directly by Stripe and verified server-side before crediting {totalTokens.toLocaleString()} tokens.
                </p>
                <button
                  onClick={handleStripeCheckout}
                  disabled={isLoading || isDemo || !billingConfig?.stripeConfigured}
                  className="w-full py-2.5 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors disabled:opacity-50 flex items-center justify-center gap-2 text-xs"
                >
                  {isLoading ? <Spinner /> : `Continue to Stripe ($${totalUsd} USD)`}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="text-center mt-6">
        <button
          onClick={onBack}
          className="text-sm text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] hover:underline"
        >
          &larr; Back to Tokens &amp; Billing
        </button>
      </div>
    </div>
  );
};

export default Payment;
