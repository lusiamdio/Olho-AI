import React, { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Sun,
  Moon,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  Building2,
  Briefcase,
  Phone,
  Globe,
  MapPin,
} from 'lucide-react';
import { UserIcon, EmailIcon, PasswordIcon, GoogleIcon } from './Icons';
import OlhoLogo, { OlhoMark } from './olho/OlhoLogo';
import { useTheme } from '../contexts/ThemeContext';
import { AFRICAN_JURISDICTIONS } from '../constants/africanJurisdictions';
import type { SignUpPayload } from '../types';

export const C_LEVEL_ROLES = [
  'CEO — Chief Executive Officer',
  'COO — Chief Operating Officer',
  'CFO — Chief Financial Officer',
  'CTO — Chief Technology Officer',
  'CMO — Chief Marketing Officer',
  'CLO — Chief Legal Officer / General Counsel',
  'CPO — Chief Product Officer',
  'Founder / Managing Director',
];

export const MID_LEVEL_ROLES = [
  'VP / Director of Operations',
  'Head of Localization & Language',
  'Legal & Compliance Manager',
  'Product Manager',
  'Operations Manager',
  'Regional Marketing Lead',
  'Engineering / Solutions Lead',
  'Team Lead / Project Manager',
];

const AFRICAN_COUNTRIES = [...AFRICAN_JURISDICTIONS]
  .map((j) => j.name)
  .sort((a, b) => a.localeCompare(b));

const GLOBAL_COUNTRIES = [
  'United Kingdom',
  'United States',
  'France',
  'Portugal',
  'Germany',
  'United Arab Emirates',
  'Singapore',
  'Brazil',
  'Canada',
  'Netherlands',
  'Switzerland',
  'India',
  'China',
  'Other',
];

const Spinner = () => (
  <svg
    className="animate-spin h-4 w-4 text-current"
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
);

interface TestimonialItem {
  quote: string;
  author: string;
  role: string;
  organization: string;
  region: string;
  outcome: string;
}

const TESTIMONIALS: TestimonialItem[] = [
  {
    quote:
      'Direct Portuguese templates felt distant to our Angolan customers. With Olho AI calibrating tone and Luanda context, our onboarding completion rose significantly across mobile banking.',
    author: 'Mateus Carvalho',
    role: 'Head of Regional Product',
    organization: 'KwanzaPay Africa',
    region: 'Luanda · Lusophone Africa',
    outcome: '+38% onboarding completion in 90 days',
  },
  {
    quote:
      'Scaling across Lagos, Kano, and Accra meant switching seamlessly between Nigerian Pidgin, Yoruba, Hausa, and formal English without sounding robotic. Olho AI gave our growth team native fluency.',
    author: 'Amara Okafor',
    role: 'VP of Market Expansion',
    organization: 'Veridian Commerce',
    region: 'Lagos · West Africa',
    outcome: '4.2x faster campaign localization',
  },
  {
    quote:
      'In Kenya, everyday customer trust lives where standard Swahili meets urban cadence. Olho AI captures cultural subtext and respect cues that generic translation tools flatten.',
    author: 'David Kamau',
    role: 'Director of Customer Experience',
    organization: 'Safiri Mobility',
    region: 'Nairobi · East Africa',
    outcome: '54-country dialect readiness',
  },
  {
    quote:
      'Localizing series dialogue across Kinshasa and Douala used to dilute humor and proverb structure. Olho AI preserves dramatic intent across Lingala and French workflows.',
    author: 'Chantal Mbala',
    role: 'Executive Localization Producer',
    organization: 'Atelier Lumière Studios',
    region: 'Kinshasa · Central Africa',
    outcome: 'Unified localization & studio pipeline',
  },
];

export type AuthPanelMode = 'signin' | 'signup' | 'forgot';

export interface SignUpResult {
  success: boolean;
  needsConfirmation?: boolean;
}

interface AuthProps {
  onLogin: (email: string, pass: string) => Promise<boolean>;
  onSignUp: (payload: SignUpPayload) => Promise<SignUpResult>;
  onGoogleLogin: () => Promise<void>;
  onResetPassword?: (email: string) => Promise<boolean>;
  onEnterDemo?: () => void;
  onBackToSite?: () => void;
  initialMode?: 'signin' | 'signup';
  error: string | null;
  setError: (error: string | null) => void;
}

export const Auth: React.FC<AuthProps> = ({
  onLogin,
  onSignUp,
  onGoogleLogin,
  onResetPassword,
  onEnterDemo,
  onBackToSite,
  initialMode = 'signin',
  error,
  setError,
}) => {
  const reduceMotion = useReducedMotion();
  const [authView, setAuthView] = useState<AuthPanelMode>(initialMode);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [testimonialIdx, setTestimonialIdx] = useState(0);

  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [jobRole, setJobRole] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isAdminLogin, setIsAdminLogin] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    setAuthView(initialMode);
    setStatusMessage(null);
  }, [initialMode]);

  useEffect(() => {
    setIsAdminLogin(
      authView === 'signin' &&
        (email.toLowerCase().trim() === 'admin@olho.ai' ||
          email.toLowerCase().trim() === 'admin@afritranslate.ai')
    );
  }, [email, authView]);

  const switchView = (nextView: AuthPanelMode) => {
    setAuthView(nextView);
    setError(null);
    setStatusMessage(null);
    setShowPassword(false);
    if (nextView !== 'forgot') {
      setPassword('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setIsLoading(true);

    try {
      if (authView === 'forgot') {
        if (!email.trim()) {
          setError('Please enter your email address.');
          setIsLoading(false);
          return;
        }
        if (onResetPassword) {
          const ok = await onResetPassword(email.trim());
          if (ok) {
            setStatusMessage('Check your email for the password reset link.');
          }
        }
        setIsLoading(false);
        return;
      }

      if (authView === 'signin') {
        if (!email.trim() || !password) {
          setError('Email and password are required.');
          setIsLoading(false);
          return;
        }
        const success = await onLogin(email.trim(), password);
        if (!success) {
          setIsLoading(false);
        }
        return;
      }

      if (
        !name.trim() ||
        !companyName.trim() ||
        !jobRole.trim() ||
        !phone.trim() ||
        !country.trim() ||
        !companyAddress.trim() ||
        !email.trim() ||
        !password
      ) {
        setError('Please complete all required organization and account fields.');
        setIsLoading(false);
        return;
      }

      const phoneDigits = phone.replace(/\D/g, '');
      if (phoneDigits.length < 6) {
        setError('Please enter a valid phone number.');
        setIsLoading(false);
        return;
      }

      const result = await onSignUp({
        name: name.trim(),
        email: email.trim(),
        password,
        companyName: companyName.trim(),
        jobRole: jobRole.trim(),
        phone: phone.trim(),
        country: country.trim(),
        companyAddress: companyAddress.trim(),
      });
      if (!result.success) {
        setIsLoading(false);
      } else if (result.needsConfirmation) {
        setIsLoading(false);
        setStatusMessage(
          'Check your email for the confirmation link to activate your account.'
        );
        setPassword('');
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please try again.');
      setIsLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setError(null);
    setStatusMessage(null);
    setIsLoading(true);
    try {
      await onGoogleLogin();
    } catch (err: any) {
      console.error('Google Auth Error:', err);
      setError(err?.message || 'Unable to initiate Google authentication.');
      setIsLoading(false);
    }
  };

  const activeTestimonial = TESTIMONIALS[testimonialIdx];
  const showAdminUI = authView === 'signin' && isAdminLogin;

  // Swap positions dynamically:
  // Sign Up -> Testimonials Left (lg:order-1), Authentication Right (lg:order-2)
  // Sign In / Forgot -> Authentication Left (lg:order-1), Testimonials Right (lg:order-2)
  const isSignInLayout = authView === 'signin' || authView === 'forgot';

  const titleText =
    authView === 'forgot'
      ? 'Reset your password'
      : authView === 'signin'
      ? showAdminUI
        ? 'Administrator Sign In'
        : 'Sign in to your account'
      : 'Create your account';

  const subtitleText =
    authView === 'forgot'
      ? 'Enter your email address and we will send recovery instructions.'
      : authView === 'signin'
      ? 'Sign in with your Supabase workspace credentials.'
      : 'Sign up to start using Olho AI across 54 African markets.';

  return (
    <div className="min-h-screen w-full bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8] flex flex-col justify-between p-5 sm:p-8 lg:p-10 transition-colors duration-300">
      {/* Top Minimal Header — no borderlines, no backgrounds */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4">
        {onBackToSite ? (
          <button
            type="button"
            onClick={onBackToSite}
            className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A66B] rounded-md"
            aria-label="Return to Olho AI"
          >
            <OlhoLogo size="md" />
          </button>
        ) : (
          <OlhoLogo size="md" />
        )}

        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C5447] dark:text-[#C9A66B] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors whitespace-nowrap"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-[#DDBB82]" />
            ) : (
              <Moon className="w-4 h-4 text-[#896A39]" />
            )}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          {onBackToSite && (
            <button
              type="button"
              onClick={onBackToSite}
              className="text-xs font-semibold text-[#5C5447] dark:text-[#C9A66B] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors whitespace-nowrap"
            >
              Back to site
            </button>
          )}
        </div>
      </div>

      {/* Borderless & Background-Free Split Panel — Testimonials & Authentication swap positions dynamically */}
      <div className="max-w-6xl w-full mx-auto my-auto py-8 animate-fade-in">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-stretch">
          {/* TESTIMONIALS SECTION */}
          <motion.section
            key="testimonials-panel"
            layout={!reduceMotion}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            aria-label="Customer testimonials"
            className={`lg:col-span-6 order-2 ${
              isSignInLayout ? 'lg:order-2' : 'lg:order-1'
            } py-4 sm:py-6 flex flex-col justify-between`}
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-semibold tracking-wider text-[#896A39] dark:text-[#C9A66B]">
                  Trusted Across 54 Markets
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setTestimonialIdx(
                        (prev) => (prev - 1 + TESTIMONIALS.length) % TESTIMONIALS.length
                      )
                    }
                    aria-label="Previous testimonial"
                    className="p-1.5 text-[#5C5447] dark:text-[#C9A66B] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTestimonialIdx((prev) => (prev + 1) % TESTIMONIALS.length)
                    }
                    aria-label="Next testimonial"
                    className="p-1.5 text-[#5C5447] dark:text-[#C9A66B] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <blockquote className="space-y-5 pt-2">
                <p className="text-xl sm:text-2xl font-medium text-[#171B1C] dark:text-[#F2EFE8] leading-relaxed">
                  &ldquo;{activeTestimonial.quote}&rdquo;
                </p>

                <footer className="space-y-1.5 pt-2">
                  <div className="text-sm font-bold text-[#171B1C] dark:text-[#DDBB82]">
                    {activeTestimonial.author}
                  </div>
                  <div className="text-xs text-[#5C5447] dark:text-[#B5AEA0] flex flex-wrap items-center gap-1.5">
                    <span>{activeTestimonial.role}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#171B1C] dark:text-[#F2EFE8]">
                      {activeTestimonial.organization}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeTestimonial.region}</span>
                  </div>
                </footer>
              </blockquote>
            </div>

            {/* Bottom Outcome & Reach Metrics — whitespace separated, zero borderlines */}
            <div className="mt-10 pt-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">
                    Measured Impact
                  </p>
                  <p className="text-sm font-bold tabular-nums text-[#896A39] dark:text-[#DDBB82] mt-0.5">
                    {activeTestimonial.outcome}
                  </p>
                </div>

                <div className="flex items-center gap-2" role="tablist" aria-label="Select testimonial">
                  {TESTIMONIALS.map((item, idx) => (
                    <button
                      key={item.author}
                      type="button"
                      role="tab"
                      aria-selected={idx === testimonialIdx}
                      aria-label={`Testimonial by ${item.author}`}
                      onClick={() => setTestimonialIdx(idx)}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === testimonialIdx
                          ? 'w-6 bg-[#896A39] dark:bg-[#DDBB82]'
                          : 'w-2 bg-[#5C5447]/30 dark:bg-[#B5AEA0]/30 hover:bg-[#5C5447]/60 dark:hover:bg-[#B5AEA0]/60'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 text-left">
                <div>
                  <p className="text-lg font-bold tabular-nums text-[#171B1C] dark:text-[#F2EFE8]">
                    54
                  </p>
                  <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                    African Countries
                  </p>
                </div>
                <div>
                  <p className="text-lg font-bold tabular-nums text-[#171B1C] dark:text-[#F2EFE8]">
                    2,000+
                  </p>
                  <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                    Dialects & Nuances
                  </p>
                </div>
                <div>
                  <p className="text-lg font-bold tabular-nums text-[#171B1C] dark:text-[#F2EFE8]">
                    5 Hubs
                  </p>
                  <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">
                    Regional Coverage
                  </p>
                </div>
              </div>
            </div>
          </motion.section>

          {/* AUTHENTICATION SECTION (BORDERLESS, BACKGROUND-FREE SUPABASE SIGN IN & SIGN UP PANEL) */}
          <motion.section
            key="authentication-panel"
            layout={!reduceMotion}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            aria-label="Authentication"
            className={`lg:col-span-6 order-1 ${
              isSignInLayout ? 'lg:order-1' : 'lg:order-2'
            } flex items-center justify-center`}
          >
            <div
              className={`w-full ${
                authView === 'signup' ? 'max-w-xl' : 'max-w-md'
              } py-4 sm:py-6 flex flex-col justify-center`}
            >
              {/* Panel Header */}
              <div className="text-center space-y-2 mb-6">
                <div className="flex justify-center mb-2">
                  <OlhoMark className="w-9 h-9" />
                </div>
                <h1 className="text-2xl sm:text-3xl font-brand font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
                  {titleText}
                </h1>
                <p className="text-xs sm:text-sm text-[#5C5447] dark:text-[#B5AEA0]">
                  {subtitleText}
                </p>
              </div>

              {/* Unified Sign In / Sign Up Tab Switcher — borderless */}
              {authView !== 'forgot' && (
                <div
                  className="grid grid-cols-2 gap-2 mb-6"
                  role="tablist"
                  aria-label="Authentication mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authView === 'signin'}
                    onClick={() => switchView('signin')}
                    className={`py-2.5 text-xs font-semibold rounded-lg transition-all ${
                      authView === 'signin'
                        ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                        : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authView === 'signup'}
                    onClick={() => switchView('signup')}
                    className={`py-2.5 text-xs font-semibold rounded-lg transition-all ${
                      authView === 'signup'
                        ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                        : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                    }`}
                  >
                    Sign Up
                  </button>
                </div>
              )}

              {/* Google OAuth Button — borderless */}
              {authView !== 'forgot' && (
                <>
                  <button
                    type="button"
                    onClick={handleGoogleAuth}
                    disabled={isLoading}
                    className="w-full py-2.5 px-4 rounded-xl font-semibold transition-colors flex items-center justify-center gap-2.5 disabled:opacity-50 text-[#171B1C] dark:text-[#F2EFE8] text-xs sm:text-sm"
                  >
                    <GoogleIcon className="w-4 h-4" />
                    <span>
                      {authView === 'signin' ? 'Sign in with Google' : 'Sign up with Google'}
                    </span>
                  </button>

                  <div className="my-5 text-center text-[11px] uppercase tracking-widest text-[#5C5447] dark:text-[#B5AEA0]/75">
                    or
                  </div>
                </>
              )}

              {/* Auth Form — borderless inputs */}
              <form ref={formRef} onSubmit={handleSubmit} className="space-y-4">
                {authView === 'signup' ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-name"
                          className="block text-xs font-medium text-[#5C5447] dark:text-[#C9A66B]"
                        >
                          Full name
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]">
                            <UserIcon className="w-4 h-4" />
                          </span>
                          <input
                            id="auth-name"
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            autoComplete="name"
                            className="w-full pl-10 pr-4 py-3 rounded-xl bg-transparent focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-[#171B1C] dark:text-[#F2EFE8] placeholder-[#5C5447]/60 dark:placeholder-[#B5AEA0]/50 text-sm transition-colors"
                            placeholder="Your full name"
                            required
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-phone"
                          className="block text-xs font-medium text-[#5C5447] dark:text-[#C9A66B]"
                        >
                          Phone number
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]">
                            <Phone className="w-4 h-4" />
                          </span>
                          <input
                            id="auth-phone"
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            autoComplete="tel"
                            className="w-full pl-10 pr-4 py-3 rounded-xl bg-transparent focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-[#171B1C] dark:text-[#F2EFE8] placeholder-[#5C5447]/60 dark:placeholder-[#B5AEA0]/50 text-sm transition-colors"
                            placeholder="+234 800 000 0000"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-company"
                          className="block text-xs font-medium text-[#5C5447] dark:text-[#C9A66B]"
                        >
                          Company name
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]">
                            <Building2 className="w-4 h-4" />
                          </span>
                          <input
                            id="auth-company"
                            type="text"
                            value={companyName}
                            onChange={(e) => setCompanyName(e.target.value)}
                            autoComplete="organization"
                            className="w-full pl-10 pr-4 py-3 rounded-xl bg-transparent focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-[#171B1C] dark:text-[#F2EFE8] placeholder-[#5C5447]/60 dark:placeholder-[#B5AEA0]/50 text-sm transition-colors"
                            placeholder="Company or organization"
                            required
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-role"
                          className="block text-xs font-medium text-[#5C5447] dark:text-[#C9A66B]"
                        >
                          Role
                        </label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]">
                            <Briefcase className="w-4 h-4" />
                          </span>
                          <select
                            id="auth-role"
                            value={jobRole}
                            onChange={(e) => setJobRole(e.target.value)}
                            className={`w-full appearance-none pl-10 pr-9 py-3 rounded-xl bg-transparent focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-sm transition-colors ${
                              jobRole
                                ? 'text-[#171B1C] dark:text-[#F2EFE8]'
                                : 'text-[#5C5447]/60 dark:text-[#B5AEA0]/50'
                            }`}
                            required
                          >
                            <option
                              value=""
                              disabled
                              className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#5C5447]"
                            >
                              Select your role
                            </option>
                            <optgroup
                              label="C-Level Roles"
                              className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#DDBB82] font-semibold"
                            >
                              {C_LEVEL_ROLES.map((roleOpt) => (
                                <option
                                  key={roleOpt}
                                  value={roleOpt}
                                  className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8]"
                                >
                                  {roleOpt}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup
                              label="Mid-Level Roles"
                              className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#DDBB82] font-semibold"
                            >
                              {MID_LEVEL_ROLES.map((roleOpt) => (
                                <option
                                  key={roleOpt}
                                  value={roleOpt}
                                  className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8]"
                                >
                                  {roleOpt}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C5447] dark:text-[#B5AEA0]" />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-country"
                          className="block text-xs font-medium text-[#5C5447] dark:text-[#C9A66B]"
                        >
                          Country of residence
                        </label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]">
                            <Globe className="w-4 h-4" />
                          </span>
                          <select
                            id="auth-country"
                            value={country}
                            onChange={(e) => setCountry(e.target.value)}
                            autoComplete="country-name"
                            className={`w-full appearance-none pl-10 pr-9 py-3 rounded-xl bg-transparent focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-sm transition-colors ${
                              country
                                ? 'text-[#171B1C] dark:text-[#F2EFE8]'
                                : 'text-[#5C5447]/60 dark:text-[#B5AEA0]/50'
                            }`}
                            required
                          >
                            <option
                              value=""
                              disabled
                              className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#5C5447]"
                            >
                              Select country
                            </option>
                            <optgroup
                              label="Africa (54 Countries)"
                              className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#DDBB82] font-semibold"
                            >
                              {AFRICAN_COUNTRIES.map((c) => (
                                <option
                                  key={c}
                                  value={c}
                                  className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8]"
                                >
                                  {c}
                                </option>
                              ))}
                            </optgroup>
                            <optgroup
                              label="Global"
                              className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#DDBB82] font-semibold"
                            >
                              {GLOBAL_COUNTRIES.map((c) => (
                                <option
                                  key={c}
                                  value={c}
                                  className="bg-[#F2EFE8] dark:bg-[#171B1C] text-[#171B1C] dark:text-[#F2EFE8]"
                                >
                                  {c}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C5447] dark:text-[#B5AEA0]" />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-email"
                          className="block text-xs font-medium text-[#5C5447] dark:text-[#C9A66B]"
                        >
                          Email address
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]">
                            <EmailIcon className="w-4 h-4" />
                          </span>
                          <input
                            id="auth-email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            autoComplete="email"
                            className="w-full pl-10 pr-4 py-3 rounded-xl bg-transparent focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-[#171B1C] dark:text-[#F2EFE8] placeholder-[#5C5447]/60 dark:placeholder-[#B5AEA0]/50 text-sm transition-colors"
                            placeholder="name@company.com"
                            required
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="auth-company-address"
                        className="block text-xs font-medium text-[#5C5447] dark:text-[#C9A66B]"
                      >
                        Company address
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]">
                          <MapPin className="w-4 h-4" />
                        </span>
                        <input
                          id="auth-company-address"
                          type="text"
                          value={companyAddress}
                          onChange={(e) => setCompanyAddress(e.target.value)}
                          autoComplete="street-address"
                          className="w-full pl-10 pr-4 py-3 rounded-xl bg-transparent focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-[#171B1C] dark:text-[#F2EFE8] placeholder-[#5C5447]/60 dark:placeholder-[#B5AEA0]/50 text-sm transition-colors"
                          placeholder="Street address, city, and office location"
                          required
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-[#5C5447] dark:text-[#C9A66B]"
                    >
                      Email address
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]">
                        <EmailIcon className="w-4 h-4" />
                      </span>
                      <input
                        id="auth-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        className="w-full pl-10 pr-4 py-3 rounded-xl bg-transparent focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-[#171B1C] dark:text-[#F2EFE8] placeholder-[#5C5447]/60 dark:placeholder-[#B5AEA0]/50 text-sm transition-colors"
                        placeholder="Your email address"
                        required
                      />
                    </div>
                  </div>
                )}

                {authView !== 'forgot' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-medium text-[#5C5447] dark:text-[#C9A66B]"
                      >
                        {authView === 'signup' ? 'Create a Password' : 'Your Password'}
                      </label>
                      {authView === 'signin' && (
                        <button
                          type="button"
                          onClick={() => switchView('forgot')}
                          className="text-[11px] font-medium text-[#896A39] dark:text-[#DDBB82] hover:underline"
                        >
                          Forgot your password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0]">
                        <PasswordIcon className="w-4 h-4" />
                      </span>
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete={
                          authView === 'signin' ? 'current-password' : 'new-password'
                        }
                        className="w-full pl-10 pr-10 py-3 rounded-xl bg-transparent focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#DDBB82] outline-none text-[#171B1C] dark:text-[#F2EFE8] placeholder-[#5C5447]/60 dark:placeholder-[#B5AEA0]/50 text-sm transition-colors"
                        placeholder="Your password"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 text-red-600 dark:text-red-400 text-xs font-medium py-2 px-1 animate-fade-in"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {statusMessage && (
                  <div
                    role="status"
                    className="flex items-start gap-2 text-emerald-700 dark:text-[#DDBB82] text-xs font-medium py-2 px-1 animate-fade-in"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{statusMessage}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3.5 rounded-xl font-semibold transition-all flex items-center justify-center gap-2 text-sm text-[#F2EFE8] dark:text-[#171B1C] bg-[#896A39] hover:bg-[#7C6236] dark:bg-gradient-to-r dark:from-[#C9A66B] dark:to-[#DDBB82] dark:hover:brightness-105 disabled:opacity-60"
                >
                  {isLoading ? (
                    <Spinner />
                  ) : authView === 'forgot' ? (
                    'Send reset password instructions'
                  ) : authView === 'signin' ? (
                    showAdminUI ? (
                      'Access Admin Portal'
                    ) : (
                      'Sign in'
                    )
                  ) : (
                    'Sign up'
                  )}
                </button>
              </form>

              {/* Bottom Supabase Mode Links + Demo Workspace Link — zero borderlines */}
              <div className="mt-6 pt-2 text-center space-y-3 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
                {authView === 'signin' && (
                  <p>
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchView('signup')}
                      className="font-semibold text-[#896A39] dark:text-[#DDBB82] hover:underline"
                    >
                      Sign up
                    </button>
                  </p>
                )}
                {authView === 'signup' && (
                  <p>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchView('signin')}
                      className="font-semibold text-[#896A39] dark:text-[#DDBB82] hover:underline"
                    >
                      Sign in
                    </button>
                  </p>
                )}
                {authView === 'forgot' && (
                  <p>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchView('signin')}
                      className="font-semibold text-[#896A39] dark:text-[#DDBB82] hover:underline"
                    >
                      Sign in
                    </button>
                  </p>
                )}

                {onEnterDemo && (
                  <div>
                    <button
                      type="button"
                      onClick={onEnterDemo}
                      className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] hover:underline transition-colors"
                    >
                      <span>Access Platform Demo</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.section>
        </div>
      </div>

      {/* Bottom Caption */}
      <div className="text-center text-xs text-[#5C5447] dark:text-[#B5AEA0]/75">
        Understand Africa. Connect with people. Scale without boundaries.
      </div>
    </div>
  );
};
