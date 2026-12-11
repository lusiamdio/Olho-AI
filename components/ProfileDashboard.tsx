import React, { useState, useEffect, useMemo } from 'react';
import {
  User as UserLucide,
  Briefcase,
  Building2,
  Phone,
  Globe,
  MapPin,
  SlidersHorizontal,
  BookMarked,
  Users,
  ShieldCheck,
  Download,
  Plus,
  Trash2,
  Check,
  Copy,
  Lock,
  ArrowUpRight,
} from 'lucide-react';
import type { User, TokenWallet, UserPreferences, UserGlossaryTerm } from '../types';
import { supabase } from '../supabaseClient';
import { LANGUAGES, LANGUAGE_REGIONS, TONES } from '../constants';
import {
  fetchProfilePreferences,
  saveProfilePreferences,
  addProfileGlossaryTerm,
  deleteProfileGlossaryTerm,
  exportProfileAccountData,
} from '../services/tokenClient';

interface ProfileDashboardProps {
  user: User;
  wallet: TokenWallet | null;
  onUpdateUser: (updatedUser: User) => void;
  onOpenStudioWithPrefs?: (prefs: { sourceLang: string; targetLang: string; tone: string }) => void;
  onOpenBilling?: () => void;
}

type ProfileTab = 'identity' | 'preferences' | 'glossary' | 'team-security';

const POPULAR_LANGUAGE_CODES = ['en', 'sw', 'yo', 'ha', 'zu', 'am', 'ig', 'fr', 'pt', 'ar', 'xh', 'sn', 'rw', 'ln', 'wo', 'ak'];

function downloadBlob(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const ProfileDashboard: React.FC<ProfileDashboardProps> = ({
  user,
  wallet,
  onUpdateUser,
  onOpenStudioWithPrefs,
  onOpenBilling,
}) => {
  const [activeTab, setActiveTab] = useState<ProfileTab>('identity');

  // Identity state
  const [name, setName] = useState(user.name);
  const [profession, setProfession] = useState(user.job_role || user.profession || '');
  const [companyName, setCompanyName] = useState(user.company_name || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [country, setCountry] = useState(user.country || '');
  const [companyAddress, setCompanyAddress] = useState(user.company_address || '');
  const [bio, setBio] = useState(user.bio || '');
  const [interests, setInterests] = useState(user.interests || '');
  const [goals, setGoals] = useState(user.goals || '');
  const [isSavingIdentity, setIsSavingIdentity] = useState(false);
  const [identityStatus, setIdentityStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Localization Preferences state
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [prefsLoading, setPrefsLoading] = useState(true);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);

  // Terminology Glossary state
  const [glossary, setGlossary] = useState<UserGlossaryTerm[]>([]);
  const [glossarySearch, setGlossarySearch] = useState('');
  const [newSourceTerm, setNewSourceTerm] = useState('');
  const [newTargetTerm, setNewTargetTerm] = useState('');
  const [newLockVerbatim, setNewLockVerbatim] = useState(false);
  const [newTermNotes, setNewTermNotes] = useState('');
  const [glossaryError, setGlossaryError] = useState<string | null>(null);
  const [isAddingTerm, setIsAddingTerm] = useState(false);

  // Team & Security state
  const [teamEmails, setTeamEmails] = useState<string[]>(user.team_members || []);
  const [inviteEmail, setInviteEmail] = useState('');
  const [teamStatus, setTeamStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isLinkCopied, setIsLinkCopied] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityStatus, setSecurityStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const isDemo = user.id === 'demo-explorer';

  useEffect(() => {
    setName(user.name);
    setProfession(user.job_role || user.profession || '');
    setCompanyName(user.company_name || '');
    setPhone(user.phone || '');
    setCountry(user.country || '');
    setCompanyAddress(user.company_address || '');
    setBio(user.bio || '');
    setInterests(user.interests || '');
    setGoals(user.goals || '');
    setTeamEmails(user.team_members || []);
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    setPrefsLoading(true);
    fetchProfilePreferences()
      .then((res) => {
        if (!cancelled) {
          setPrefs(res.preferences);
          setGlossary(res.glossary || []);
        }
      })
      .catch(() => {
        // fallback defaults if transient
      })
      .finally(() => {
        if (!cancelled) setPrefsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  const prioritizedLanguages = useMemo(() => {
    const popular = LANGUAGES.filter((l) => POPULAR_LANGUAGE_CODES.includes(l.code));
    const rest = LANGUAGES.filter((l) => !POPULAR_LANGUAGE_CODES.includes(l.code));
    return [...popular, ...rest];
  }, []);

  const regionOptions = useMemo(() => {
    const code = prefs?.defaultTargetLang || 'sw';
    return LANGUAGE_REGIONS[code] || ['General'];
  }, [prefs?.defaultTargetLang]);

  const filteredGlossary = useMemo(() => {
    const q = glossarySearch.trim().toLowerCase();
    if (!q) return glossary;
    return glossary.filter(
      (g) =>
        g.source.toLowerCase().includes(q) ||
        g.target.toLowerCase().includes(q) ||
        g.notes.toLowerCase().includes(q)
    );
  }, [glossary, glossarySearch]);

  // Billing cycle UTC countdown
  const daysUntilReset = useMemo(() => {
    const now = new Date();
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return Math.max(1, Math.ceil((nextMonth.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
  }, []);

  const availableTokens = wallet?.availableTokens ?? user.token_balance ?? 1000;
  const freeRemaining = wallet?.monthlyFreeRemaining ?? 1000;
  const freeAllowance = wallet?.monthlyFreeAllowance ?? 1000;
  const purchasedTokens = wallet?.purchasedTokens ?? user.purchased_tokens ?? 0;
  const totalConsumed = wallet?.totalTokensConsumed ?? 0;
  const totalRequests = wallet?.totalRequests ?? 0;

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingIdentity(true);
    setIdentityStatus(null);
    try {
      if (!isDemo) {
        const { error: metaError } = await supabase.auth.updateUser({
          data: {
            name,
            profession,
            job_role: profession,
            company_name: companyName,
            phone,
            country,
            company_address: companyAddress,
          },
        });
        if (metaError) throw metaError;
        const { error } = await supabase
          .from('profiles')
          .update({ name, profession, bio, interests, goals })
          .eq('id', user.id);
        if (error) throw error;
      }
      onUpdateUser({
        ...user,
        name,
        profession,
        job_role: profession,
        company_name: companyName,
        phone,
        country,
        company_address: companyAddress,
        bio,
        interests,
        goals,
      });
      setIdentityStatus({ type: 'success', text: 'Profile details updated.' });
      setTimeout(() => setIdentityStatus(null), 3000);
    } catch (err: any) {
      setIdentityStatus({ type: 'error', text: err?.message || 'Failed to update profile.' });
    } finally {
      setIsSavingIdentity(false);
    }
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefs) return;
    setIsSavingPrefs(true);
    setPrefsNotice(null);
    try {
      const saved = await saveProfilePreferences(prefs);
      setPrefs(saved);
      setPrefsNotice('Localization defaults saved to your workspace.');
      setTimeout(() => setPrefsNotice(null), 3000);
    } catch (err: any) {
      setPrefsNotice(err?.message || 'Unable to save preferences.');
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const handleAddTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    setGlossaryError(null);
    if (!newSourceTerm.trim() || (!newLockVerbatim && !newTargetTerm.trim())) {
      setGlossaryError('Enter a source term and localized target (or lock verbatim).');
      return;
    }
    setIsAddingTerm(true);
    try {
      const created = await addProfileGlossaryTerm({
        source: newSourceTerm.trim(),
        target: newTargetTerm.trim(),
        lockVerbatim: newLockVerbatim,
        notes: newTermNotes.trim(),
      });
      setGlossary((prev) => [created, ...prev]);
      setNewSourceTerm('');
      setNewTargetTerm('');
      setNewLockVerbatim(false);
      setNewTermNotes('');
    } catch (err: any) {
      setGlossaryError(err?.message || 'Failed to add glossary term.');
    } finally {
      setIsAddingTerm(false);
    }
  };

  const handleDeleteTerm = async (id: string) => {
    setGlossaryError(null);
    try {
      await deleteProfileGlossaryTerm(id);
      setGlossary((prev) => prev.filter((t) => t.id !== id));
    } catch (err: any) {
      setGlossaryError(err?.message || 'Unable to delete glossary term.');
    }
  };

  const handleExportGlossary = () => {
    downloadBlob(
      `olho-glossary-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(glossary, null, 2),
      'application/json'
    );
  };

  const handleExportFullBundle = async () => {
    setIsExporting(true);
    setExportMessage(null);
    try {
      const bundle = await exportProfileAccountData();
      downloadBlob(
        `olho-account-export-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(bundle, null, 2),
        'application/json'
      );
      setExportMessage('Downloaded full account & token activity JSON.');
      setTimeout(() => setExportMessage(null), 3500);
    } catch (err: any) {
      setExportMessage(err?.message || 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleAddTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamStatus(null);
    const trimmed = inviteEmail.trim().toLowerCase();
    if (teamEmails.length >= 10) {
      setTeamStatus({ type: 'error', text: 'Maximum workspace collaborator limit (10) reached.' });
      return;
    }
    if (!trimmed || !trimmed.includes('@')) {
      setTeamStatus({ type: 'error', text: 'Enter a valid email address.' });
      return;
    }
    if (teamEmails.includes(trimmed)) {
      setTeamStatus({ type: 'error', text: 'This collaborator is already listed.' });
      return;
    }
    const nextTeam = [...teamEmails, trimmed];
    try {
      if (!isDemo) {
        const { error } = await supabase.from('profiles').update({ team_members: nextTeam }).eq('id', user.id);
        if (error) throw error;
      }
      setTeamEmails(nextTeam);
      onUpdateUser({ ...user, team_members: nextTeam });
      setInviteEmail('');
      setTeamStatus({ type: 'success', text: `Collaborator ${trimmed} added.` });
      setTimeout(() => setTeamStatus(null), 3000);
    } catch (err: any) {
      setTeamStatus({ type: 'error', text: err?.message || 'Unable to add collaborator.' });
    }
  };

  const handleRemoveTeamMember = async (email: string) => {
    setTeamStatus(null);
    const nextTeam = teamEmails.filter((e) => e !== email);
    try {
      if (!isDemo) {
        const { error } = await supabase.from('profiles').update({ team_members: nextTeam }).eq('id', user.id);
        if (error) throw error;
      }
      setTeamEmails(nextTeam);
      onUpdateUser({ ...user, team_members: nextTeam });
    } catch (err: any) {
      setTeamStatus({ type: 'error', text: err?.message || 'Unable to remove collaborator.' });
    }
  };

  const handleCopyInviteLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/?invite=${encodeURIComponent(user.id)}`);
    setIsLinkCopied(true);
    setTimeout(() => setIsLinkCopied(false), 2000);
  };

  const handleSecurityUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityStatus(null);
    if (isDemo) {
      setSecurityStatus({ type: 'error', text: 'Sign in with a full account to change password credentials.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setSecurityStatus({ type: 'error', text: 'Passwords do not match.' });
      return;
    }
    if (newPassword.length < 6) {
      setSecurityStatus({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }
    setSecurityLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      setSecurityStatus({ type: 'success', text: 'Password updated successfully.' });
    } catch (err: any) {
      setSecurityStatus({ type: 'error', text: err?.message || 'Unable to update password.' });
    } finally {
      setSecurityLoading(false);
    }
  };

  const tabs: { id: ProfileTab; label: string; icon: React.ReactNode }[] = [
    { id: 'identity', label: 'Identity & Telemetry', icon: <UserLucide className="w-3.5 h-3.5" /> },
    { id: 'preferences', label: 'Localization Defaults', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: 'glossary', label: `Terminology Lock (${glossary.length})`, icon: <BookMarked className="w-3.5 h-3.5" /> },
    { id: 'team-security', label: 'Team, Export & Security', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="max-w-5xl mx-auto animate-fade-in py-4 px-4 space-y-6">
      {/* Top Account Strip */}
      <div className="rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#896A39] to-[#7C6236] dark:from-[#C9A66B] dark:to-[#DDBB82] flex items-center justify-center font-brand font-bold text-[#F2EFE8] dark:text-[#171B1C] text-lg shrink-0">
            {user.name?.charAt(0).toUpperCase() || 'U'}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-brand text-xl font-bold text-[#171B1C] dark:text-[#F2EFE8] truncate">
                {user.name || 'Workspace User'}
              </h1>
              <span className="text-xs text-[#5C5447] dark:text-[#B5AEA0]" aria-hidden="true">·</span>
              <span className="text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] whitespace-nowrap">
                {user.plan === 'Free' ? 'Free Forever Plan' : `${user.plan} Plan`}
              </span>
            </div>
            <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] truncate mt-0.5">
              {user.email}
              {profession ? ` · ${profession}` : ''}
              {companyName ? ` · ${companyName}` : ''}
              {country ? ` · ${country}` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-6 pt-4 md:pt-0 md:pl-6 shrink-0">
          <div>
            <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">Available</p>
            <p className="text-base font-bold font-mono-tabular text-[#896A39] dark:text-[#DDBB82]">
              {availableTokens.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">Free Reset</p>
            <p className="text-base font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8]">
              {daysUntilReset}d
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0]">Requests</p>
            <p className="text-base font-bold font-mono-tabular text-[#171B1C] dark:text-[#F2EFE8]">
              {totalRequests.toLocaleString()}
            </p>
          </div>
        </div>
      </div>

      {/* Segmented Workspace Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'text-[#896A39] dark:text-[#DDBB82]'
                  : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {onOpenBilling && (
          <button
            type="button"
            onClick={onOpenBilling}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#896A39] dark:text-[#DDBB82] rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <span>Manage Tokens &amp; Billing</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* TAB 1: IDENTITY & USAGE TELEMETRY */}
      {activeTab === 'identity' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <form
            onSubmit={handleSaveIdentity}
            className="lg:col-span-2 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-4 pb-4">
              <div>
                <h2 className="font-brand text-base font-bold text-[#171B1C] dark:text-[#F2EFE8]">
                  Operator Identity
                </h2>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                  Context shared across Localization Studio briefs and meeting intelligence.
                </p>
              </div>
              <button
                type="submit"
                disabled={isSavingIdentity}
                className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isSavingIdentity ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>

            {identityStatus && (
              <div
                className={`p-3 rounded-lg text-xs ${
                  identityStatus.type === 'success'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {identityStatus.text}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Display Name</label>
                <div className="relative">
                  <UserLucide className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] bg-transparent outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Role / Profession</label>
                <div className="relative">
                  <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]" />
                  <input
                    type="text"
                    value={profession}
                    onChange={(e) => setProfession(e.target.value)}
                    placeholder="e.g. CEO / Head of Localization"
                    className="w-full pl-9 pr-3 py-2 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] bg-transparent placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50 outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Company Name</label>
                <div className="relative">
                  <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]" />
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Company or organization"
                    className="w-full pl-9 pr-3 py-2 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] bg-transparent placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50 outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Phone Number</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+234 800 000 0000"
                    className="w-full pl-9 pr-3 py-2 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] bg-transparent placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50 outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Country of Residence</label>
                <div className="relative">
                  <Globe className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]" />
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g. Nigeria, Kenya, South Africa"
                    className="w-full pl-9 pr-3 py-2 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] bg-transparent placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50 outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Company Address</label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#5C5447] dark:text-[#B5AEA0]" />
                  <input
                    type="text"
                    value={companyAddress}
                    onChange={(e) => setCompanyAddress(e.target.value)}
                    placeholder="Street address, city"
                    className="w-full pl-9 pr-3 py-2 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] bg-transparent placeholder:text-[#5C5447]/60 dark:placeholder:text-[#B5AEA0]/50 outline-none focus:ring-1 focus:ring-[#896A39] dark:focus:ring-[#C9A66B]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Professional Bio</label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                placeholder="Describe your markets, organization, or editorial focus..."
                className="w-full p-3 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Focus Markets &amp; Topics</label>
                <textarea
                  value={interests}
                  onChange={(e) => setInterests(e.target.value)}
                  rows={2}
                  placeholder="e.g. East Africa Fintech, Lusophone Trade"
                  className="w-full p-3 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none resize-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Operational Goals</label>
                <textarea
                  value={goals}
                  onChange={(e) => setGoals(e.target.value)}
                  rows={2}
                  placeholder="e.g. Multiregional campaign compliance & speed"
                  className="w-full p-3 rounded-lg text-xs text-[#171B1C] dark:text-[#F2EFE8] outline-none resize-none"
                />
              </div>
            </div>
          </form>

          {/* Right Column: Account Quota Snapshot */}
          <div className="rounded-xl p-6 space-y-5">
            <h2 className="font-brand text-base font-bold text-[#171B1C] dark:text-[#F2EFE8] pb-4">
              Allowance &amp; Consumption
            </h2>
            <div className="space-y-3 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-[#5C5447] dark:text-[#B5AEA0]">Monthly Free Remaining</span>
                <span className="font-mono-tabular font-semibold">
                  {freeRemaining.toLocaleString()} / {freeAllowance.toLocaleString()}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#171B1C]/10 dark:bg-[#F2EFE8]/10 overflow-hidden">
                <div
                  className="h-full bg-[#896A39] dark:bg-[#C9A66B] transition-all"
                  style={{ width: `${Math.min(100, Math.round((freeRemaining / Math.max(1, freeAllowance)) * 100))}%` }}
                />
              </div>
              <div className="flex justify-between items-center pt-2">
                <span className="text-[#5C5447] dark:text-[#B5AEA0]">Purchased Tokens</span>
                <span className="font-mono-tabular font-semibold">{purchasedTokens.toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[#5C5447] dark:text-[#B5AEA0]">Lifetime Tokens Used</span>
                <span className="font-mono-tabular font-semibold">{totalConsumed.toLocaleString()}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[#5C5447] dark:text-[#B5AEA0]">Meeting Insights Cost</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">0 tokens (Free)</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-[#5C5447] dark:text-[#B5AEA0]">Next UTC Cycle Refresh</span>
                <span className="font-mono-tabular font-semibold">In {daysUntilReset} days</span>
              </div>
            </div>

            <div className="pt-4 space-y-2">
              <button
                type="button"
                onClick={handleExportFullBundle}
                disabled={isExporting}
                className="w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExporting ? 'Preparing Export...' : 'Export Account Snapshot (JSON)'}</span>
              </button>
              {exportMessage && <p className="text-[11px] text-emerald-600 dark:text-emerald-400 text-center">{exportMessage}</p>}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LOCALIZATION DEFAULTS */}
      {activeTab === 'preferences' && (
        <form
          onSubmit={handleSavePrefs}
          className="rounded-xl p-6 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
            <div>
              <h2 className="font-brand text-base font-bold text-[#171B1C] dark:text-[#F2EFE8]">
                Default Localization &amp; Studio Engine Settings
              </h2>
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                Configure your baseline language pair, regional dialect, register, and quality-assurance switches.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {onOpenStudioWithPrefs && prefs && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenStudioWithPrefs({
                      sourceLang: prefs.defaultSourceLang,
                      targetLang: prefs.defaultTargetLang,
                      tone: prefs.defaultTone,
                    })
                  }
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Open Studio with Defaults
                </button>
              )}
              <button
                type="submit"
                disabled={isSavingPrefs || prefsLoading || !prefs}
                className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSavingPrefs ? 'Saving...' : 'Save Preferences'}
              </button>
            </div>
          </div>

          {prefsNotice && (
            <div className="p-3 rounded-lg text-xs text-emerald-700 dark:text-emerald-400">
              {prefsNotice}
            </div>
          )}

          {prefsLoading || !prefs ? (
            <div className="py-10 text-center text-xs text-[#5C5447] dark:text-[#B5AEA0]">Loading preferences...</div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Default Source</label>
                  <select
                    value={prefs.defaultSourceLang}
                    onChange={(e) => setPrefs({ ...prefs, defaultSourceLang: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                  >
                    {prioritizedLanguages.map((lang) => (
                      <option key={`src-${lang.code}`} value={lang.code} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                        {lang.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Default Target</label>
                  <select
                    value={prefs.defaultTargetLang}
                    onChange={(e) =>
                      setPrefs({ ...prefs, defaultTargetLang: e.target.value, defaultRegion: 'General' })
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                  >
                    {prioritizedLanguages.map((lang) => (
                      <option key={`tgt-${lang.code}`} value={lang.code} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                        {lang.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Regional Variant</label>
                  <select
                    value={prefs.defaultRegion}
                    onChange={(e) => setPrefs({ ...prefs, defaultRegion: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                  >
                    {regionOptions.map((reg) => (
                      <option key={reg} value={reg} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#5C5447] dark:text-[#B5AEA0] block">Default Register / Tone</label>
                  <select
                    value={prefs.defaultTone}
                    onChange={(e) => setPrefs({ ...prefs, defaultTone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                  >
                    {TONES.map((t) => (
                      <option key={t.name} value={t.name} className="bg-[#F2EFE8] dark:bg-[#1B1F20]">
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <label className="flex items-start gap-3 p-3.5 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.autoBackTranslation}
                    onChange={(e) => setPrefs({ ...prefs, autoBackTranslation: e.target.checked })}
                    className="mt-0.5 accent-[#896A39] dark:accent-[#C9A66B]"
                  />
                  <div>
                    <p className="text-xs font-semibold">Auto Back-Translation Verification</p>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                      Include literal back-translation audit notes on commercial and legal rollouts.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3.5 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.preservePlaceholders}
                    onChange={(e) => setPrefs({ ...prefs, preservePlaceholders: e.target.checked })}
                    className="mt-0.5 accent-[#896A39] dark:accent-[#C9A66B]"
                  />
                  <div>
                    <p className="text-xs font-semibold">Preserve Code &amp; Variable Placeholders</p>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                      Keep interpolation tokens like {'{{name}}'}, {'{count}'}, and %s untouched in UI localization.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3.5 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.includePhonetics}
                    onChange={(e) => setPrefs({ ...prefs, includePhonetics: e.target.checked })}
                    className="mt-0.5 accent-[#896A39] dark:accent-[#C9A66B]"
                  />
                  <div>
                    <p className="text-xs font-semibold">Phonetic &amp; Pronunciation Guide</p>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                      Generate tonal pronunciation cues alongside translated idioms and voice scripts.
                    </p>
                  </div>
                </label>

                <div className="p-3.5 rounded-lg flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold">Low-Token Warning Threshold</p>
                    <p className="text-[11px] text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                      Highlight balance warnings below this threshold.
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={prefs.lowBalanceAlert}
                    onChange={(e) =>
                      setPrefs({ ...prefs, lowBalanceAlert: Math.min(1000, Math.max(0, Number(e.target.value) || 0)) })
                    }
                    className="w-24 px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular text-right"
                  />
                </div>
              </div>
            </>
          )}
        </form>
      )}

      {/* TAB 3: TERMINOLOGY GLOSSARY LOCK */}
      {activeTab === 'glossary' && (
        <div className="rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
            <div>
              <h2 className="font-brand text-base font-bold text-[#171B1C] dark:text-[#F2EFE8]">
                Workspace Terminology Lock &amp; Brand Glossary
              </h2>
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                Standardize brand marks, regulatory clauses, and technical terms across teams.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={glossarySearch}
                onChange={(e) => setGlossarySearch(e.target.value)}
                placeholder="Filter terms..."
                className="px-3 py-1.5 rounded-lg text-xs outline-none w-44"
              />
              <button
                type="button"
                onClick={handleExportGlossary}
                disabled={glossary.length === 0}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleAddTerm} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-3 space-y-1">
              <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">Source Term</label>
              <input
                type="text"
                value={newSourceTerm}
                onChange={(e) => setNewSourceTerm(e.target.value)}
                placeholder="e.g. Escrow Wallet"
                className="w-full px-3 py-2 rounded-lg text-xs outline-none"
              />
            </div>
            <div className="md:col-span-3 space-y-1">
              <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">Localized Equivalent</label>
              <input
                type="text"
                value={newLockVerbatim ? newSourceTerm : newTargetTerm}
                disabled={newLockVerbatim}
                onChange={(e) => setNewTargetTerm(e.target.value)}
                placeholder={newLockVerbatim ? 'Locked verbatim' : 'e.g. Mkoba wa Dhamana'}
                className="w-full px-3 py-2 rounded-lg text-xs outline-none disabled:opacity-50"
              />
            </div>
            <div className="md:col-span-3 space-y-1">
              <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">Context Note</label>
              <input
                type="text"
                value={newTermNotes}
                onChange={(e) => setNewTermNotes(e.target.value)}
                placeholder="Optional legal or UX note"
                className="w-full px-3 py-2 rounded-lg text-xs outline-none"
              />
            </div>
            <div className="md:col-span-3 flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-[#5C5447] dark:text-[#B5AEA0] cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={newLockVerbatim}
                  onChange={(e) => setNewLockVerbatim(e.target.checked)}
                  className="accent-[#896A39] dark:accent-[#C9A66B]"
                />
                <span>Do-Not-Translate</span>
              </label>
              <button
                type="submit"
                disabled={isAddingTerm}
                className="ml-auto px-3.5 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Rule</span>
              </button>
            </div>
          </form>

          {glossaryError && <p className="text-xs text-red-500">{glossaryError}</p>}

          {filteredGlossary.length === 0 ? (
            <div className="py-10 text-center rounded-xl">
              <p className="text-sm font-medium text-[#171B1C] dark:text-[#F2EFE8]">No glossary terms added yet</p>
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-1">
                Add product names, brand phrases, or regulated terms above to enforce consistent localization.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="text-[#5C5447] dark:text-[#B5AEA0]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Source Term</th>
                    <th className="py-2.5 px-4 font-semibold">Target Rule</th>
                    <th className="py-2.5 px-4 font-semibold">Mode</th>
                    <th className="py-2.5 px-4 font-semibold">Notes</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="">
                  {filteredGlossary.map((term) => (
                    <tr key={term.id} className="">
                      <td className="py-2.5 px-4 font-semibold">{term.source}</td>
                      <td className="py-2.5 px-4 font-mono-tabular">{term.target}</td>
                      <td className="py-2.5 px-4 text-[#5C5447] dark:text-[#B5AEA0]">
                        {term.lockVerbatim ? 'Locked Verbatim' : 'Mapped Translation'}
                      </td>
                      <td className="py-2.5 px-4 text-[#5C5447] dark:text-[#B5AEA0]">{term.notes || '—'}</td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteTerm(term.id)}
                          className="p-1 text-[#5C5447] dark:text-[#B5AEA0] hover:text-red-500 transition-colors"
                          title="Remove term"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TEAM, EXPORT & SECURITY */}
      {activeTab === 'team-security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Team Access */}
          <div className="rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-4">
              <div>
                <h2 className="font-brand text-base font-bold flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                  <span>Workspace Collaborators</span>
                </h2>
                <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-0.5 font-mono-tabular">
                  {teamEmails.length} / 10 active seats
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {isLinkCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{isLinkCopied ? 'Copied' : 'Copy Invite Link'}</span>
              </button>
            </div>

            <form onSubmit={handleAddTeamMember} className="flex gap-2">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="collaborator@company.com"
                disabled={teamEmails.length >= 10}
                className="flex-1 px-3 py-2 rounded-lg text-xs outline-none"
              />
              <button
                type="submit"
                disabled={teamEmails.length >= 10 || !inviteEmail.trim()}
                className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Add Seat
              </button>
            </form>

            {teamStatus && (
              <p className={`text-xs ${teamStatus.type === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                {teamStatus.text}
              </p>
            )}

            {teamEmails.length === 0 ? (
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] py-4 text-center rounded-lg">
                No team collaborators added yet.
              </p>
            ) : (
              <div className="rounded-lg">
                {teamEmails.map((email) => (
                  <div key={email} className="flex items-center justify-between px-3 py-2.5 text-xs">
                    <span className="truncate font-medium">{email}</span>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[#5C5447] dark:text-[#B5AEA0]">Collaborator</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTeamMember(email)}
                        className="text-[#5C5447] dark:text-[#B5AEA0] hover:text-red-500"
                        title="Remove collaborator"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Security & Password */}
          <div className="rounded-xl p-6 space-y-4">
            <div className="pb-4">
              <h2 className="font-brand text-base font-bold flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#896A39] dark:text-[#DDBB82]" />
                <span>Credentials &amp; Account Portability</span>
              </h2>
              <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0] mt-0.5">
                Signed in as {user.email} · {isDemo ? 'Demo Explorer Session' : 'Verified Account'}
              </p>
            </div>

            <form onSubmit={handleSecurityUpdate} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">New Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#5C5447] dark:text-[#B5AEA0]">Confirm Password</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                    required
                  />
                </div>
              </div>
              {securityStatus && (
                <p
                  className={`text-xs ${
                    securityStatus.type === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'
                  }`}
                >
                  {securityStatus.text}
                </p>
              )}
              <button
                type="submit"
                disabled={securityLoading}
                className="px-4 py-2 bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C] text-xs font-semibold rounded-lg hover:bg-[#7C6236] dark:hover:bg-[#DDBB82] disabled:opacity-50"
              >
                {securityLoading ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProfileDashboard;
