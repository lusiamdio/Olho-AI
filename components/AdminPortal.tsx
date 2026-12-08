import React, { useState, useMemo } from 'react';
import type { LibraryItem, User, LibraryItemType, UserPlan, UserRole } from '../types';
import { LANGUAGES, TONES } from '../constants';
import { SearchIcon, LogoutIcon, TrashIcon, DashboardIcon, LibraryIcon, UsersIcon, EditIcon, CloseIcon, CheckIcon } from './Icons';
import ToneSelector from './ToneSelector';
import { OlhoLogo } from './olho/OlhoLogo';

type AdminView = 'dashboard' | 'library' | 'users';
const ITEMS_PER_PAGE = 10;

interface AdminPortalProps {
    currentLibrary: LibraryItem[];
    users: User[];
    onAddItem: (item: Omit<LibraryItem, 'id'>) => void;
    onUpdateItem: (item: LibraryItem) => void;
    onDeleteItem: (itemId: number) => void;
    onLogout: () => void;
    currentUser: User;
    onUpdateUserRole: (userId: string, newRole: UserRole) => Promise<void>;
}

const StatCard: React.FC<{ title: string; value: string | number; icon: React.ReactNode }> = ({ title, value, icon }) => (
    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl flex items-center gap-4">
        <div className="bg-[#2563EB]/10 dark:bg-[#397BFF]/15 p-3 rounded-xl text-[#2563EB] dark:text-[#4DE4E8]">{icon}</div>
        <div>
            <p className="text-xs text-[#475569] dark:text-[#A7B0C0] font-medium">{title}</p>
            <p className="text-2xl font-bold font-mono-tabular text-[#0B1424] dark:text-[#F5F7FA]">{value}</p>
        </div>
    </div>
);

const Dashboard: React.FC<{ users: User[], library: LibraryItem[] }> = ({ users, library }) => {
    const planDistribution = useMemo(() => {
        return users.reduce((acc, user) => {
            acc[user.plan] = (acc[user.plan] || 0) + 1;
            return acc;
        }, {} as Record<UserPlan, number>);
    }, [users]);

    const recentItems = useMemo(() => [...library].sort((a, b) => b.id - a.id).slice(0, 5), [library]);

    const activityLog = useMemo(() => {
        const actions = [
            'Logged into Studio',
            'Updated profile settings',
            'Generated translation',
            'Upgraded plan',
            'Exported transcript'
        ];
        return users.slice(0, 8).map((user, i) => ({
            id: `act-${i}`,
            user: user.name,
            email: user.email,
            action: actions[i % actions.length],
            time: `${((i * 7 + 3) % 59) + 1}m ago`
        }));
    }, [users]);

    return (
        <div className="space-y-8 animate-fade-in">
            <div>
                <h2 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-4">Application Overview</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    <StatCard title="Total Users" value={users.length} icon={<UsersIcon className="w-6 h-6" />} />
                    <StatCard title="Total Library Items" value={library.length} icon={<LibraryIcon className="w-6 h-6" />} />
                </div>
            </div>

            <div>
                <h2 className="font-brand text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-4">User Plan Distribution</h2>
                <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                    {Object.entries(planDistribution).map(([plan, count]) => (
                        <div key={plan} className="text-center">
                            <p className="text-3xl font-bold font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8]">{count}</p>
                            <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-1">{plan}</p>
                        </div>
                    ))}
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                    <h2 className="font-brand text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-4">Recent Activity</h2>
                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl space-y-4">
                        <h3 className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Newest Library Items</h3>
                        {recentItems.map(item => (
                            <div key={item.id} className="text-sm">
                                <p className="font-semibold text-[#0B1424] dark:text-[#F5F7FA] truncate">"{item.text}"</p>
                                <p className="text-xs text-[#475569] dark:text-[#A7B0C0] font-mono-tabular">{item.type} · {item.source.toUpperCase()} → {item.target.toUpperCase()}</p>
                            </div>
                        ))}
                    </div>
                </div>
                <div>
                    <h2 className="font-brand text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-4">User Monitoring</h2>
                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl space-y-4 max-h-[400px] overflow-y-auto custom-scrollbar">
                        <h3 className="text-sm font-semibold text-[#0B1424] dark:text-[#F5F7FA]">Recent User Actions</h3>
                        {activityLog.length > 0 ? activityLog.map(act => (
                            <div key={act.id} className="flex items-start gap-3">
                                <div className="w-8 h-8 rounded-full bg-[#2563EB]/15 dark:bg-[#397BFF]/20 flex flex-shrink-0 items-center justify-center text-[#2563EB] dark:text-[#4DE4E8] text-xs font-bold uppercase">
                                    {act.user.charAt(0)}
                                </div>
                                <div>
                                    <p className="text-sm text-[#0B1424] dark:text-[#F5F7FA]">
                                        <span className="font-semibold">{act.user}</span> {act.action}
                                    </p>
                                    <p className="text-[11px] text-[#475569] dark:text-[#A7B0C0] font-mono-tabular">{act.time} · {act.email}</p>
                                </div>
                            </div>
                        )) : (
                            <p className="text-sm text-[#475569] dark:text-[#A7B0C0]">No recent activity recorded.</p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

const LibraryManager: React.FC<Omit<AdminPortalProps, 'users' | 'onLogout' | 'currentUser' | 'onUpdateUserRole'>> = ({ currentLibrary, onAddItem, onUpdateItem, onDeleteItem }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [editingItem, setEditingItem] = useState<LibraryItem | null>(null);

    const filteredLibrary = useMemo(() => {
        return currentLibrary.filter(item =>
            item.text.toLowerCase().includes(searchTerm.toLowerCase()) ||
            item.meaning.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [currentLibrary, searchTerm]);

    const totalPages = Math.ceil(filteredLibrary.length / ITEMS_PER_PAGE);
    const paginatedLibrary = useMemo(() => {
        return filteredLibrary.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);
    }, [filteredLibrary, currentPage]);

    const handleSaveItem = (itemData: LibraryItem | Omit<LibraryItem, 'id'>) => {
        if ('id' in itemData) {
            onUpdateItem(itemData);
        } else {
            onAddItem(itemData);
        }
        setEditingItem(null);
    };

    return (
        <div className="animate-fade-in">
            <div className="flex flex-col sm:flex-row justify-between items-center mb-6 gap-4">
                <h2 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Manage Library</h2>
                <button onClick={() => setEditingItem({} as LibraryItem)} className="px-4 py-2 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] text-xs font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors">
                    Add New Item
                </button>
            </div>
            <div className="relative mb-4">
                <SearchIcon className="w-4 h-4 text-[#475569] dark:text-[#A7B0C0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                    type="text"
                    placeholder="Search library..."
                    value={searchTerm}
                    onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                    className="w-full p-2.5 pl-10 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-sm text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                />
            </div>
            <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#475569] dark:text-[#A7B0C0] uppercase">
                            <tr>
                                <th scope="col" className="px-6 py-3">Text</th>
                                <th scope="col" className="px-6 py-3">Type</th>
                                <th scope="col" className="px-6 py-3">Meaning</th>
                                <th scope="col" className="px-6 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {paginatedLibrary.map(item => (
                                <tr key={item.id} className="hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] transition-colors">
                                    <td className="px-6 py-4 font-medium text-[#0B1424] dark:text-[#F5F7FA] max-w-xs truncate">{item.text}</td>
                                    <td className="px-6 py-4 text-[#475569] dark:text-[#A7B0C0]">{item.type}</td>
                                    <td className="px-6 py-4 text-[#475569] dark:text-[#A7B0C0] max-w-xs truncate">{item.meaning}</td>
                                    <td className="px-6 py-4 text-right space-x-2">
                                        <button onClick={() => setEditingItem(item)} className="p-2 text-[#475569] dark:text-[#A7B0C0] hover:text-[#2563EB] dark:hover:text-[#4DE4E8]"><EditIcon className="w-4 h-4" /></button>
                                        <button onClick={() => onDeleteItem(item.id)} className="p-2 text-[#475569] dark:text-[#A7B0C0] hover:text-red-500"><TrashIcon /></button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            {totalPages > 1 && (
                <div className="mt-4 flex items-center justify-between text-xs font-mono-tabular">
                    <button onClick={() => setCurrentPage(p => p - 1)} disabled={currentPage === 1} className="px-4 py-2 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl disabled:opacity-50 text-[#0B1424] dark:text-[#F5F7FA]">Previous</button>
                    <span className="text-[#475569] dark:text-[#A7B0C0]">Page {currentPage} of {totalPages}</span>
                    <button onClick={() => setCurrentPage(p => p + 1)} disabled={currentPage === totalPages} className="px-4 py-2 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl disabled:opacity-50 text-[#0B1424] dark:text-[#F5F7FA]">Next</button>
                </div>
            )}
            {editingItem && (
                <LibraryForm
                    item={editingItem}
                    onSave={handleSaveItem}
                    onClose={() => setEditingItem(null)}
                />
            )}
        </div>
    );
};

const UserManager: React.FC<{ users: User[], onUpdateUserRole: (id: string, role: UserRole) => Promise<void> }> = ({ users, onUpdateUserRole }) => {
    const [searchTerm, setSearchTerm] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [newRole, setNewRole] = useState<UserRole>('user');
    const [isSavingRole, setIsSavingRole] = useState(false);

    const filteredUsers = useMemo(() => {
        return users.filter(user =>
            user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            user.email.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [users, searchTerm]);

    const totalPages = Math.ceil(filteredUsers.length / ITEMS_PER_PAGE);
    const paginatedUsers = useMemo(() => {
        return filteredUsers.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);
    }, [filteredUsers, currentPage]);

    const handleEditClick = (user: User) => {
        setEditingUser(user);
        setNewRole(user.role);
    };

    const handleRoleSave = async () => {
        if (!editingUser) return;
        setIsSavingRole(true);
        await onUpdateUserRole(editingUser.id, newRole);
        setIsSavingRole(false);
        setEditingUser(null);
    };

    return (
        <div className="animate-fade-in">
            <h2 className="font-brand text-2xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-6">User Management</h2>
            <div className="relative mb-4">
                <SearchIcon className="w-4 h-4 text-[#475569] dark:text-[#A7B0C0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                    type="text"
                    placeholder="Search by name or email..."
                    value={searchTerm}
                    onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                    className="w-full p-2.5 pl-10 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-sm text-[#0B1424] dark:text-[#F5F7FA] placeholder:text-[#475569]/60 dark:placeholder:text-[#A7B0C0]/50 focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] outline-none"
                />
            </div>
            <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-slate-900/[0.04] dark:bg-white/[0.04] text-xs text-[#475569] dark:text-[#A7B0C0] uppercase">
                            <tr>
                                <th scope="col" className="px-6 py-3">Name</th>
                                <th scope="col" className="px-6 py-3">Email</th>
                                <th scope="col" className="px-6 py-3">Plan</th>
                                <th scope="col" className="px-6 py-3">Role</th>
                                <th scope="col" className="px-6 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {paginatedUsers.map(user => (
                                <tr key={user.id} className="hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03] transition-colors">
                                    <td className="px-6 py-4 font-medium text-[#0B1424] dark:text-[#F5F7FA]">{user.name}</td>
                                    <td className="px-6 py-4 text-[#475569] dark:text-[#A7B0C0]">{user.email}</td>
                                    <td className="px-6 py-4"><span className="text-[#2563EB] dark:text-[#4DE4E8] text-xs font-semibold">{user.plan}</span></td>
                                    <td className="px-6 py-4 capitalize">
                                        <span className={`text-xs font-semibold ${user.role === 'admin' ? 'text-indigo-600 dark:text-indigo-400' : 'text-[#475569] dark:text-[#A7B0C0]'}`}>
                                            {user.role}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-right">
                                        <button onClick={() => handleEditClick(user)} className="px-3 py-1.5 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-lg transition-colors text-xs flex items-center gap-1.5 ml-auto">
                                            <EditIcon className="w-3.5 h-3.5" /> Edit Role
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            {totalPages > 1 && (
                <div className="mt-4 flex items-center justify-between text-xs font-mono-tabular">
                    <button onClick={() => setCurrentPage(p => p - 1)} disabled={currentPage === 1} className="px-4 py-2 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl disabled:opacity-50 text-[#0B1424] dark:text-[#F5F7FA]">Previous</button>
                    <span className="text-[#475569] dark:text-[#A7B0C0]">Page {currentPage} of {totalPages}</span>
                    <button onClick={() => setCurrentPage(p => p + 1)} disabled={currentPage === totalPages} className="px-4 py-2 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl disabled:opacity-50 text-[#0B1424] dark:text-[#F5F7FA]">Next</button>
                </div>
            )}

            {editingUser && (
                <div className="fixed inset-0 bg-[#080B12]/70 backdrop-blur-md flex items-center justify-center z-50 animate-fade-in" onClick={() => setEditingUser(null)}>
                    <div className="bg-white/95 dark:bg-[#0B1424]/95 backdrop-blur-xl rounded-2xl shadow-2xl w-full max-w-sm m-4 overflow-hidden" onClick={e => e.stopPropagation()}>
                        <div className="p-5 flex justify-between items-center bg-slate-900/[0.03] dark:bg-white/[0.03]">
                            <h3 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA]">Edit User Role</h3>
                            <button onClick={() => setEditingUser(null)}><CloseIcon className="w-5 h-5 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]" /></button>
                        </div>
                        <div className="p-6 space-y-4">
                            <p className="text-sm text-[#475569] dark:text-[#A7B0C0]">Change role for <strong className="text-[#0B1424] dark:text-[#F5F7FA]">{editingUser.name}</strong></p>
                            <div>
                                <label className="block text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider mb-2">Role</label>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => setNewRole('user')}
                                        className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all ${newRole === 'user' ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA]' : 'bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}
                                    >
                                        User
                                    </button>
                                    <button
                                        onClick={() => setNewRole('admin')}
                                        className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all ${newRole === 'admin' ? 'bg-indigo-600 text-white' : 'bg-slate-900/[0.04] dark:bg-white/[0.04] text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}
                                    >
                                        Admin
                                    </button>
                                </div>
                            </div>
                        </div>
                        <div className="p-5 bg-slate-900/[0.03] dark:bg-white/[0.03] flex justify-end gap-3">
                            <button onClick={() => setEditingUser(null)} className="px-4 py-2 bg-slate-900/[0.05] dark:bg-white/[0.05] text-[#0B1424] dark:text-[#F5F7FA] rounded-xl font-semibold text-xs hover:bg-slate-900/[0.1] dark:hover:bg-white/[0.1] transition-colors">Cancel</button>
                            <button onClick={handleRoleSave} disabled={isSavingRole} className="px-4 py-2 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] rounded-xl font-semibold text-xs hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors flex items-center gap-2">
                                {isSavingRole ? <div className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin"></div> : <CheckIcon className="w-3.5 h-3.5" />}
                                Save Changes
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

const LibraryForm: React.FC<{ item: LibraryItem | Omit<LibraryItem, 'id'>, onSave: (data: any) => void, onClose: () => void }> = ({ item, onSave, onClose }) => {
    const ITEM_TYPES: LibraryItemType[] = ['Proverb', 'Idiom', 'Word', 'Phrase', 'Sentence', 'Paragraph'];
    const isEditing = 'id' in item && item.id > 0;
    const [formData, setFormData] = useState<Omit<LibraryItem, 'id'>>({
        type: 'Proverb', text: '', meaning: '', source: 'en', target: 'sw', tone: 'Friendly', audioUrl: undefined,
        ...item
    });

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onSave(isEditing ? { ...formData, id: item.id } : formData);
    };

    return (
        <div className="fixed inset-0 bg-[#080B12]/70 backdrop-blur-md flex items-center justify-center z-50 animate-fade-in" onClick={onClose}>
            <div className="bg-white/95 dark:bg-[#0B1424]/95 backdrop-blur-xl rounded-2xl shadow-2xl w-full max-w-lg m-4 overflow-hidden" onClick={e => e.stopPropagation()}>
                <form onSubmit={handleSubmit}>
                    <div className="p-5 bg-slate-900/[0.03] dark:bg-white/[0.03] flex justify-between items-center">
                        <h3 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA]">{isEditing ? 'Edit Library Item' : 'Add New Library Item'}</h3>
                        <button type="button" onClick={onClose}><CloseIcon className="w-5 h-5 text-[#475569] dark:text-[#A7B0C0]" /></button>
                    </div>
                    <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar">
                        <div>
                            <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Type</label>
                            <select name="type" value={formData.type} onChange={handleChange} className="w-full mt-1 p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none">
                                {ITEM_TYPES.map(t => <option key={t} value={t} className="bg-white dark:bg-[#0B1424] text-[#0B1424] dark:text-[#F5F7FA]">{t}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Text</label>
                            <textarea name="text" value={formData.text} onChange={handleChange} rows={2} className="w-full mt-1 p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none" />
                        </div>
                        <div>
                            <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Meaning</label>
                            <textarea name="meaning" value={formData.meaning} onChange={handleChange} rows={3} className="w-full mt-1 p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none" />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Source Lang</label>
                                <select name="source" value={formData.source} onChange={handleChange} className="w-full mt-1 p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none">
                                    {LANGUAGES.map(l => <option key={l.code} value={l.code} className="bg-white dark:bg-[#0B1424] text-[#0B1424] dark:text-[#F5F7FA]">{l.name}</option>)}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] uppercase tracking-wider block">Target Lang</label>
                                <select name="target" value={formData.target} onChange={handleChange} className="w-full mt-1 p-2.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-xl text-xs text-[#0B1424] dark:text-[#F5F7FA] outline-none">
                                    {LANGUAGES.map(l => <option key={l.code} value={l.code} className="bg-white dark:bg-[#0B1424] text-[#0B1424] dark:text-[#F5F7FA]">{l.name}</option>)}
                                </select>
                            </div>
                        </div>
                        <div>
                            <ToneSelector label="Tone" tones={TONES} value={formData.tone} onChange={(v) => setFormData(p => ({ ...p, tone: v }))} />
                        </div>
                    </div>
                    <div className="p-5 bg-slate-900/[0.03] dark:bg-white/[0.03] flex justify-end gap-3">
                        <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-900/[0.05] dark:bg-white/[0.05] text-[#0B1424] dark:text-[#F5F7FA] rounded-xl text-xs font-semibold">Cancel</button>
                        <button type="submit" className="px-4 py-2 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] rounded-xl text-xs font-semibold">Save Item</button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const AdminPortal: React.FC<AdminPortalProps> = ({ currentLibrary, users, onAddItem, onUpdateItem, onDeleteItem, onLogout, currentUser, onUpdateUserRole }) => {
    const [view, setView] = useState<AdminView>('dashboard');

    const renderView = () => {
        switch (view) {
            case 'library':
                return <LibraryManager currentLibrary={currentLibrary} onAddItem={onAddItem} onUpdateItem={onUpdateItem} onDeleteItem={onDeleteItem} />;
            case 'users':
                return <UserManager users={users} onUpdateUserRole={onUpdateUserRole} />;
            case 'dashboard':
            default:
                return <Dashboard users={users} library={currentLibrary} />;
        }
    };

    const NavLink: React.FC<{ targetView: AdminView; label: string; icon: React.ReactNode }> = ({ targetView, label, icon }) => {
        const isActive = view === targetView;
        return (
            <button
                onClick={() => setView(targetView)}
                className={`flex items-center gap-3 w-full p-3 rounded-xl text-sm font-semibold transition-colors ${isActive ? 'bg-[#2563EB]/10 dark:bg-[#397BFF]/15 text-[#2563EB] dark:text-[#4DE4E8]' : 'text-[#475569] dark:text-[#A7B0C0] hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04] hover:text-[#0B1424] dark:hover:text-[#F5F7FA]'}`}
            >
                {icon}
                {label}
            </button>
        );
    };

    return (
        <div className="min-h-screen bg-[#F6F8FC] dark:bg-[#080B12] text-[#0B1424] dark:text-[#F5F7FA] font-sans flex">
            <aside className="w-64 bg-[#EEF2F9]/90 dark:bg-[#0B1424]/70 p-5 flex-col hidden md:flex">
                <div className="mb-8">
                    <OlhoLogo showWordmark />
                    <p className="text-[11px] font-semibold text-[#475569] dark:text-[#A7B0C0] mt-2">Admin Portal</p>
                </div>
                <nav className="flex-1 space-y-2">
                    <NavLink targetView="dashboard" label="Dashboard" icon={<DashboardIcon className="w-5 h-5" />} />
                    <NavLink targetView="library" label="Library" icon={<LibraryIcon className="w-5 h-5" />} />
                    <NavLink targetView="users" label="Users" icon={<UsersIcon className="w-5 h-5" />} />
                </nav>
                <div className="mt-auto pt-4 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#2563EB] dark:bg-[#397BFF] text-white flex items-center justify-center font-bold text-sm">{currentUser.name.charAt(0)}</div>
                    <div>
                        <p className="font-semibold text-[#0B1424] dark:text-[#F5F7FA] text-sm">{currentUser.name}</p>
                        <button onClick={onLogout} className="text-xs text-[#475569] dark:text-[#A7B0C0] hover:text-red-500 transition-colors">Log Out</button>
                    </div>
                </div>
            </aside>

            <div className="flex-1 flex flex-col h-screen">
                <header className="flex md:hidden items-center justify-between p-4 bg-[#EEF2F9]/90 dark:bg-[#0B1424]/70">
                    <h1 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA]">Admin Portal</h1>
                    <button onClick={onLogout} className="text-[#475569] dark:text-[#A7B0C0] hover:text-red-500"><LogoutIcon /></button>
                </header>
                <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
                    {renderView()}
                </main>
                <nav className="flex md:hidden justify-around p-2 bg-[#EEF2F9]/90 dark:bg-[#0B1424]/70">
                    <button onClick={() => setView('dashboard')} className={`p-2 rounded-xl ${view === 'dashboard' ? 'text-[#2563EB] dark:text-[#4DE4E8]' : 'text-[#475569] dark:text-[#A7B0C0]'}`}><DashboardIcon className="w-6 h-6" /></button>
                    <button onClick={() => setView('library')} className={`p-2 rounded-xl ${view === 'library' ? 'text-[#2563EB] dark:text-[#4DE4E8]' : 'text-[#475569] dark:text-[#A7B0C0]'}`}><LibraryIcon className="w-6 h-6" /></button>
                    <button onClick={() => setView('users')} className={`p-2 rounded-xl ${view === 'users' ? 'text-[#2563EB] dark:text-[#4DE4E8]' : 'text-[#475569] dark:text-[#A7B0C0]'}`}><UsersIcon className="w-6 h-6" /></button>
                </nav>
            </div>
        </div>
    );
};

export default AdminPortal;
