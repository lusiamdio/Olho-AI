import React, { useState } from 'react';
import type { User } from '../types';
import { supabase } from '../supabaseClient';
import { CheckIcon, UserIcon, BusinessIcon, LockIcon, UsersIcon, TrashIcon } from './Icons';

const CopyIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.75H18.5a1.125 1.125 0 011.125 1.125v9.75M9.75 3.75v13.5H3.375" />
    </svg>
);

interface ProfileDashboardProps {
    user: User;
    onUpdateUser: (updatedUser: User) => void;
}

const ProfileDashboard: React.FC<ProfileDashboardProps> = ({ user, onUpdateUser }) => {
    const [name, setName] = useState(user.name);
    const [profession, setProfession] = useState(user.profession || '');
    const [bio, setBio] = useState(user.bio || '');
    const [interests, setInterests] = useState(user.interests || '');
    const [goals, setGoals] = useState(user.goals || '');
    const [isSaving, setIsSaving] = useState(false);
    const [saveStatus, setSaveStatus] = useState<'idle' | 'success' | 'error'>('idle');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const [isUpdatingSecurity, setIsUpdatingSecurity] = useState(false);
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [securityLoading, setSecurityLoading] = useState(false);
    const [securityError, setSecurityError] = useState<string | null>(null);
    const [securitySuccess, setSecuritySuccess] = useState(false);

    const [teamEmails, setTeamEmails] = useState<string[]>(user.team_members || []);
    const [inviteEmail, setInviteEmail] = useState('');
    const [teamError, setTeamError] = useState<string | null>(null);
    const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
    const [isLinkCopied, setIsLinkCopied] = useState(false);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        setSaveStatus('idle');
        setErrorMessage(null);

        try {
            const { error } = await supabase
                .from('profiles')
                .update({
                    name,
                    profession,
                    bio,
                    interests,
                    goals
                })
                .eq('id', user.id);

            if (error) {
                setSaveStatus('error');
                setErrorMessage(error.message);
            } else {
                onUpdateUser({ ...user, name, profession, bio, interests, goals });
                setSaveStatus('success');
                setTimeout(() => setSaveStatus('idle'), 3000);
            }
        } catch (err: any) {
            setSaveStatus('error');
            setErrorMessage(err.message);
        } finally {
            setIsSaving(false);
        }
    };

    const handleSecurityUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        setSecurityError(null);
        setSecuritySuccess(false);

        if (newPassword !== confirmPassword) {
            setSecurityError("Passwords do not match.");
            return;
        }

        if (newPassword.length < 6) {
            setSecurityError("Password must be at least 6 characters.");
            return;
        }

        setSecurityLoading(true);

        try {
            const { error } = await supabase.auth.updateUser({ password: newPassword });
            if (error) {
                setSecurityError(error.message);
            } else {
                setSecuritySuccess(true);
                setNewPassword('');
                setConfirmPassword('');
                setTimeout(() => {
                    setIsUpdatingSecurity(false);
                    setSecuritySuccess(false);
                }, 3000);
            }
        } catch (err: any) {
            setSecurityError(err.message || "An unexpected error occurred.");
        } finally {
            setSecurityLoading(false);
        }
    };

    const handleAddTeamMember = async (e: React.FormEvent) => {
        e.preventDefault();
        setTeamError(null);
        setInviteSuccess(null);

        if (teamEmails.length >= 10) {
            setTeamError("Maximum team size of 10 reached.");
            return;
        }
        if (!inviteEmail.trim() || !inviteEmail.includes('@')) {
            setTeamError("Invalid email address.");
            return;
        }
        if (teamEmails.includes(inviteEmail.trim())) {
            setTeamError("User already in team.");
            return;
        }

        const newTeam = [...teamEmails, inviteEmail.trim()];

        try {
            const { error } = await supabase
                .from('profiles')
                .update({ team_members: newTeam })
                .eq('id', user.id);

            if (error) throw error;

            setTeamEmails(newTeam);
            onUpdateUser({ ...user, team_members: newTeam });
            setInviteSuccess(`Invitation sent to ${inviteEmail.trim()}`);
            setInviteEmail('');
            setTimeout(() => setInviteSuccess(null), 3000);
        } catch (err: any) {
            setTeamError(err.message || "Failed to add member.");
        }
    };

    const handleRemoveTeamMember = async (email: string) => {
        const newTeam = teamEmails.filter(e => e !== email);
        try {
            const { error } = await supabase
                .from('profiles')
                .update({ team_members: newTeam })
                .eq('id', user.id);

            if (error) throw error;

            setTeamEmails(newTeam);
            onUpdateUser({ ...user, team_members: newTeam });
        } catch (err: any) {
            console.error("Failed to remove member:", err);
        }
    };

    const handleCopyLink = () => {
        const link = `https://olho.ai/join/team/${user.id}`;
        navigator.clipboard.writeText(link);
        setIsLinkCopied(true);
        setTimeout(() => setIsLinkCopied(false), 2000);
    };

    return (
        <div className="max-w-4xl mx-auto animate-fade-in py-4 px-4">
            <div className="flex flex-col md:flex-row gap-5">
                <div className="w-full md:w-[240px] space-y-4">
                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-5 rounded-2xl text-center">
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#2563EB] to-[#0891B2] dark:from-[#397BFF] dark:to-[#4DE4E8] flex items-center justify-center font-bold text-white text-xl shadow-lg mx-auto mb-3">
                            {user.name?.charAt(0).toUpperCase() || 'U'}
                        </div>
                        <h2 className="font-brand text-base font-bold text-[#0B1424] dark:text-[#F5F7FA] leading-tight">{user.name || 'User'}</h2>
                        <p className="text-[#475569] dark:text-[#A7B0C0] text-xs mb-2 truncate">{user.email}</p>
                        <span className="inline-block text-[11px] font-semibold text-[#2563EB] dark:text-[#4DE4E8] uppercase tracking-wider">
                            {user.plan} Plan
                        </span>
                    </div>

                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-5 rounded-2xl space-y-3">
                        <h3 className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider">Statistics</h3>
                        <div className="flex justify-between items-center text-xs">
                            <span className="text-[#475569] dark:text-[#A7B0C0]">Translations</span>
                            <span className="text-[#0B1424] dark:text-[#F5F7FA] font-semibold font-mono-tabular">1,248</span>
                        </div>
                        <div className="flex justify-between items-center text-xs">
                            <span className="text-[#475569] dark:text-[#A7B0C0]">Active Assets</span>
                            <span className="text-[#0B1424] dark:text-[#F5F7FA] font-semibold font-mono-tabular">14</span>
                        </div>
                    </div>
                </div>

                <div className="flex-1 space-y-4">
                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl">
                        <div className="flex items-center justify-between mb-5">
                            <h2 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA]">Profile Settings</h2>
                            <div className="flex items-center gap-3">
                                {saveStatus === 'success' && <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold animate-fade-in">Saved</span>}
                                <button
                                    onClick={handleSave}
                                    disabled={isSaving}
                                    className="px-4 py-2 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] text-xs font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-all flex items-center gap-1.5 disabled:opacity-50"
                                >
                                    {isSaving ? <div className="w-3.5 h-3.5 border-2 border-[#F5F7FA] border-t-transparent rounded-full animate-spin"></div> : <CheckIcon className="w-3.5 h-3.5" />}
                                    Save
                                </button>
                            </div>
                        </div>

                        {errorMessage && <div className="mb-4 p-2.5 bg-red-500/10 rounded-xl text-red-500 dark:text-red-400 text-xs">{errorMessage}</div>}

                        <form className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Display Name</label>
                                    <div className="relative">
                                        <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#475569] dark:text-[#A7B0C0]" />
                                        <input type="text" value={name} onChange={e => setName(e.target.value)} className="w-full pl-9 p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none" />
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Profession</label>
                                    <div className="relative">
                                        <BusinessIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#475569] dark:text-[#A7B0C0]" />
                                        <input type="text" value={profession} onChange={e => setProfession(e.target.value)} placeholder="e.g. Scriptwriter" className="w-full pl-9 p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none" />
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Professional Bio</label>
                                <textarea value={bio} onChange={e => setBio(e.target.value)} rows={2} className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none resize-none" />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Areas of Interest</label>
                                    <textarea value={interests} onChange={e => setInterests(e.target.value)} rows={2} className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none resize-none" />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Platform Goals</label>
                                    <textarea value={goals} onChange={e => setGoals(e.target.value)} rows={2} className="w-full p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none resize-none" />
                                </div>
                            </div>
                        </form>
                    </div>

                    {user.plan === 'Training' && (
                        <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-4">
                                <div>
                                    <h2 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA] flex items-center gap-2">
                                        <UsersIcon className="w-5 h-5 text-[#2563EB] dark:text-[#4DE4E8]" />
                                        Team Management
                                    </h2>
                                    <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-0.5 font-mono-tabular">Manage your training team ({teamEmails.length}/10 users)</p>
                                </div>

                                <form onSubmit={handleAddTeamMember} className="flex gap-2 w-full sm:w-auto">
                                    <input
                                        type="email"
                                        value={inviteEmail}
                                        onChange={e => setInviteEmail(e.target.value)}
                                        placeholder="Add member email"
                                        className="flex-1 sm:w-48 p-2 px-3 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                                        disabled={teamEmails.length >= 10}
                                    />
                                    <button
                                        type="submit"
                                        disabled={teamEmails.length >= 10 || !inviteEmail.trim()}
                                        className="px-4 py-2 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] text-xs font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                                    >
                                        Invite
                                    </button>
                                </form>
                            </div>

                            <div className="mb-4 p-3.5 bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl">
                                <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider mb-1.5 block">Share Invite Link</label>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        readOnly
                                        value={`https://olho.ai/join/team/${user.id}`}
                                        className="w-full p-2 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-lg text-xs text-[#475569] dark:text-[#A7B0C0] select-all focus:outline-none font-mono"
                                    />
                                    <button
                                        onClick={handleCopyLink}
                                        className="p-2 px-3 bg-slate-900/[0.05] dark:bg-white/[0.05] text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] rounded-lg transition-colors"
                                        title="Copy Link"
                                    >
                                        {isLinkCopied ? <CheckIcon className="w-4 h-4 text-emerald-500" /> : <CopyIcon />}
                                    </button>
                                </div>
                            </div>

                            {teamError && <div className="mb-3 p-2 bg-red-500/10 rounded-xl text-red-500 dark:text-red-400 text-xs text-center">{teamError}</div>}
                            {inviteSuccess && <div className="mb-3 p-2 bg-emerald-500/10 rounded-xl text-emerald-600 dark:text-emerald-400 text-xs text-center">{inviteSuccess}</div>}

                            <div className="space-y-2">
                                {teamEmails.length > 0 ? (
                                    teamEmails.map((email, index) => (
                                        <div key={index} className="flex items-center justify-between p-2.5 bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-xl transition-colors">
                                            <div className="flex items-center gap-3">
                                                <div className="w-7 h-7 rounded-full bg-[#2563EB]/15 dark:bg-[#397BFF]/20 flex items-center justify-center text-xs font-bold text-[#2563EB] dark:text-[#4DE4E8]">
                                                    {email.charAt(0).toUpperCase()}
                                                </div>
                                                <span className="text-xs text-[#0B1424] dark:text-[#F5F7FA]">{email}</span>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">Active</span>
                                                <button
                                                    onClick={() => handleRemoveTeamMember(email)}
                                                    className="p-1.5 text-[#475569] dark:text-[#A7B0C0] hover:text-red-500 rounded-lg transition-colors"
                                                    title="Remove User"
                                                >
                                                    <TrashIcon className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div className="text-center py-6 text-[#475569] dark:text-[#A7B0C0] text-xs bg-slate-900/[0.02] dark:bg-white/[0.02] rounded-xl flex flex-col items-center gap-2">
                                        <UsersIcon className="w-6 h-6 opacity-30" />
                                        <p>No team members added yet.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-3">
                            <div>
                                <p className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] flex items-center gap-2">
                                    <LockIcon className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8]" /> Security
                                </p>
                                <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-0.5">Password management</p>
                            </div>
                            <button
                                onClick={() => setIsUpdatingSecurity(!isUpdatingSecurity)}
                                className="px-3.5 py-1.5 bg-slate-900/[0.05] dark:bg-white/[0.05] text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] rounded-xl hover:bg-slate-900/[0.1] dark:hover:bg-white/[0.1] transition-all"
                            >
                                {isUpdatingSecurity ? 'Cancel' : 'Update'}
                            </button>
                        </div>

                        {isUpdatingSecurity && (
                            <form onSubmit={handleSecurityUpdate} className="space-y-3 pt-3 animate-fade-in">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">New Password</label>
                                        <input
                                            type="password"
                                            value={newPassword}
                                            onChange={e => setNewPassword(e.target.value)}
                                            placeholder="Min 6 characters"
                                            className="w-full p-2 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Confirm Password</label>
                                        <input
                                            type="password"
                                            value={confirmPassword}
                                            onChange={e => setConfirmPassword(e.target.value)}
                                            placeholder="Repeat password"
                                            className="w-full p-2 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                                            required
                                        />
                                    </div>
                                </div>
                                {securityError && <p className="text-red-500 text-xs font-medium">{securityError}</p>}
                                {securitySuccess && <p className="text-emerald-600 dark:text-emerald-400 text-xs font-medium">Password updated successfully.</p>}
                                <button
                                    type="submit"
                                    disabled={securityLoading}
                                    className="px-4 py-2 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] text-xs font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-all flex items-center justify-center gap-2 disabled:opacity-50 w-full sm:w-auto"
                                >
                                    {securityLoading ? <div className="w-3.5 h-3.5 border-2 border-[#F5F7FA] border-t-transparent rounded-full animate-spin"></div> : 'Update Password'}
                                </button>
                            </form>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ProfileDashboard;
