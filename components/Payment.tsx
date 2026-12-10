import React, { useState, useEffect, useRef } from 'react';
import { PayPalIcon, BankIcon, StripeIcon } from './Icons';
import type { BillingConfig, TokenWallet } from '../types';
import {
  fetchBillingConfig,
  createStripeCheckout,
  createPayPalOrder,
  capturePayPalOrder,
} from '../services/tokenClient';

interface PaymentProps {
  selectedPacks: number;
  wallet: TokenWallet | null;
  isDemo: boolean;
  onBack: () => void;
  onPaymentVerified: (tokensAdded: number, updatedWallet: TokenWallet) => void;
  onRequireAuth: () => void;
  onContactSales: () => void;
}

declare global {
  interface Window {
    paypal: any;
  }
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
  onPaymentVerified,
  onRequireAuth,
  onContactSales,
}) => {
  const [packs, setPacks] = useState(Math.max(1, selectedPacks || 1));
  const [paymentMethod, setPaymentMethod] = useState<'stripe' | 'paypal' | 'eft'>('stripe');
  const [billingConfig, setBillingConfig] = useState<BillingConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const paypalContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPacks(Math.max(1, selectedPacks || 1));
  }, [selectedPacks]);

  useEffect(() => {
    let cancelled = false;
    fetchBillingConfig()
      .then((cfg) => {
        if (!cancelled) {
          setBillingConfig(cfg);
          if (!cfg.stripeConfigured && cfg.paypalConfigured) {
            setPaymentMethod('paypal');
          }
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

  // Render real PayPal Orders JS SDK buttons when PayPal credentials are configured on server
  useEffect(() => {
    if (
      paymentMethod !== 'paypal' ||
      isDemo ||
      !billingConfig?.paypalConfigured ||
      !billingConfig?.paypalClientId
    ) {
      return;
    }

    let cancelled = false;
    const scriptId = `paypal-sdk-${billingConfig.paypalClientId.slice(0, 12)}`;

    const renderPayPalButtons = () => {
      if (cancelled || !window.paypal || !paypalContainerRef.current) return;
      paypalContainerRef.current.innerHTML = '';

      window.paypal
        .Buttons({
          style: {
            shape: 'rect',
            color: 'gold',
            layout: 'vertical',
            label: 'pay',
          },
          createOrder: async () => {
            setCheckoutError(null);
            const created = await createPayPalOrder(packs);
            return created.orderId;
          },
          onApprove: async (data: { orderID: string }) => {
            setIsLoading(true);
            setCheckoutError(null);
            try {
              const verified = await capturePayPalOrder(data.orderID);
              onPaymentVerified(verified.tokensAdded, verified.wallet);
            } catch (err: any) {
              setCheckoutError(err?.message || 'PayPal capture verification failed.');
            } finally {
              setIsLoading(false);
            }
          },
          onError: (err: any) => {
            setCheckoutError(err?.message || 'PayPal checkout encountered an error.');
          },
        })
        .render(paypalContainerRef.current);
    };

    if (!document.getElementById(scriptId)) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(
        billingConfig.paypalClientId
      )}&currency=USD&intent=capture`;
      script.async = true;
      script.onload = renderPayPalButtons;
      script.onerror = () => {
        if (!cancelled) {
          setCheckoutError('Unable to load PayPal SDK script.');
        }
      };
      document.body.appendChild(script);
    } else {
      renderPayPalButtons();
    }

    return () => {
      cancelled = true;
    };
  }, [paymentMethod, packs, isDemo, billingConfig, onPaymentVerified]);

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
          $0.89 USD per 100 tokens · Server-verified checkout with immediate account credit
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

        {/* Payment Method */}
        <div>
          <h2 className="font-brand text-base font-bold text-[#171B1C] dark:text-[#F2EFE8] mb-3">
            Verified Payment Method
          </h2>

          <div className="flex flex-wrap gap-1.5 p-1 rounded-xl mb-6">
            <button
              onClick={() => setPaymentMethod('stripe')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                paymentMethod === 'stripe'
                  ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                  : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-white'
              }`}
            >
              <StripeIcon className="w-4 h-4 text-current" />
              Card (Stripe Checkout)
            </button>
            <button
              onClick={() => setPaymentMethod('paypal')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                paymentMethod === 'paypal'
                  ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                  : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-white'
              }`}
            >
              <PayPalIcon className="w-4 h-4" />
              PayPal
            </button>
            <button
              onClick={() => setPaymentMethod('eft')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                paymentMethod === 'eft'
                  ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                  : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-white'
              }`}
            >
              <BankIcon className="w-4 h-4" />
              Invoice / EFT
            </button>
          </div>

          {checkoutError && (
            <div className="mb-4 p-3 rounded-xl text-red-600 dark:text-red-400 text-xs">
              {checkoutError}
            </div>
          )}

          {paymentMethod === 'stripe' && (
            <div className="p-6 rounded-xl text-center space-y-4">
              {billingConfig && !billingConfig.stripeConfigured ? (
                <div className="space-y-2 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  <p className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    Stripe Checkout requires server configuration
                  </p>
                  <p>
                    Configure <code className="px-1.5 py-0.5 rounded">STRIPE_SECRET_KEY</code> in your server environment to accept Visa, Mastercard, and Amex via Stripe Hosted Checkout.
                  </p>
                </div>
              ) : (
                <div className="max-w-sm mx-auto space-y-4">
                  <div className="flex items-center justify-center gap-2 text-sm font-bold text-[#171B1C] dark:text-[#F2EFE8]">
                    <StripeIcon className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                    <span>Stripe Hosted Checkout</span>
                  </div>
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                    Card payment is processed directly by Stripe and verified server-side before crediting {totalTokens.toLocaleString()} tokens.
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
          )}

          {paymentMethod === 'paypal' && (
            <div className="p-5 rounded-2xl text-center space-y-4">
              {billingConfig && !billingConfig.paypalConfigured ? (
                <div className="space-y-3 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  <p className="font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    PayPal Orders API requires server configuration
                  </p>
                  <p>
                    Configure <code className="px-1.5 py-0.5 rounded">PAYPAL_CLIENT_ID</code> and{' '}
                    <code className="px-1.5 py-0.5 rounded">PAYPAL_CLIENT_SECRET</code> on the server to enable verified PayPal captures.
                  </p>
                </div>
              ) : isDemo ? (
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                  Sign in with your account to complete a PayPal checkout.
                </p>
              ) : (
                <>
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                    Every PayPal order is created and captured through Olho AI&apos;s backend before crediting your wallet.
                  </p>
                  <div ref={paypalContainerRef} className="w-full max-w-xs mx-auto min-h-[48px]" />
                  {isLoading && (
                    <div className="flex items-center justify-center gap-2 text-xs text-[#896A39] dark:text-[#DDBB82]">
                      <Spinner /> Verifying PayPal capture...
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {paymentMethod === 'eft' && (
            <div className="p-5 rounded-2xl space-y-3">
              {billingConfig?.eftConfigured && billingConfig.eftDetails ? (
                <>
                  <h3 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    Verified Electronic Funds Transfer (EFT)
                  </h3>
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                    Use your account email address as the transfer reference so billing can verify your settlement.
                  </p>
                  <div className="space-y-1.5 text-xs font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                    <p>
                      <strong className="text-[#171B1C] dark:text-[#F2EFE8] w-32 inline-block">Bank Name:</strong>
                      {billingConfig.eftDetails.bankName}
                    </p>
                    <p>
                      <strong className="text-[#171B1C] dark:text-[#F2EFE8] w-32 inline-block">Account Name:</strong>
                      {billingConfig.eftDetails.accountName}
                    </p>
                    <p>
                      <strong className="text-[#171B1C] dark:text-[#F2EFE8] w-32 inline-block">Account No:</strong>
                      {billingConfig.eftDetails.accountNumber}
                    </p>
                    <p>
                      <strong className="text-[#171B1C] dark:text-[#F2EFE8] w-32 inline-block">Branch Code:</strong>
                      {billingConfig.eftDetails.branchCode}
                    </p>
                  </div>
                </>
              ) : (
                <div className="text-center space-y-3 py-2">
                  <h3 className="text-sm font-semibold text-[#171B1C] dark:text-[#F2EFE8]">
                    Corporate EFT &amp; Enterprise Invoicing
                  </h3>
                  <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] max-w-md mx-auto">
                    Direct EFT bank details are provisioned per approved enterprise invoice. Request an enterprise invoice or pay instantly via Stripe Card / PayPal.
                  </p>
                  <button
                    onClick={onContactSales}
                    className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-xl hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors"
                  >
                    Request Invoice &amp; Bank Details
                  </button>
                </div>
              )}
            </div>
          )}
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
