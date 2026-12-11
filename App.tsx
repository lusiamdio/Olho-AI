
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from './supabaseClient';
import {
    setDemoModeActive,
    fetchWallet,
    verifyStripeSession,
    onWalletChanged,
    onInsufficientTokens,
} from './services/tokenClient';

// --- MAIN APPLICATION IMPORTS --- //
import type { User, SignUpPayload, View, TranslationMode, Conversation, LibraryItem, UserRole, TokenWallet, TokenTransaction } from './types';

// Import all components needed for the app
import { Auth } from './components/Auth';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Footer from './components/Footer';
import Library from './components/Library';
import Pricing from './components/Pricing';
import Payment from './components/Payment';
import PaymentSuccess from './components/PaymentSuccess';
import TermsOfService from './components/TermsOfService';
import PrivacyPolicy from './components/PrivacyPolicy';
import ContactForm from './components/ContactForm';
import MeetingSummarizer from './components/MeetingSummarizer';
import UpgradeModal from './components/UpgradeModal';
import Studio from './components/Studio';
import AdminPortal from './components/AdminPortal';
import LiveConversation from './components/LiveConversation';
import LiveTranslator from './components/LiveTranslator';
import DocumentAnalyzer from './components/DocumentAnalyzer';
import ResearchPipeline from './components/ResearchPipeline';
import AudioTranscriber from './components/AudioTranscriber';
import DemoSection from './components/DemoSection';
import AboutPage from './components/AboutPage';
import UseCasesPage from './components/UseCasesPage';
import TestimonialsPage from './components/TestimonialsPage';
import ConfirmationModal from './components/ConfirmationModal';
import ProfileDashboard from './components/ProfileDashboard';
import OnboardingAgent from './components/OnboardingAgent';
import EmailTranslator from './components/EmailTranslator';
import IntegrationsHub from './components/IntegrationsHub';
import ContractsWorkspace from './components/ContractsWorkspace';
import ContractSigningPortal from './components/ContractSigningPortal';
import EvalReportPortal from './components/EvalReportPortal';
import { LANGUAGES } from './constants';

const DEMO_USER: User = {
    id: 'demo-explorer',
    name: 'Demo Explorer',
    email: 'demo@olho.ai',
    role: 'user',
    plan: 'Free',
    token_balance: 1000,
    purchased_tokens: 0,
    onboarding_completed: true,
};

// --- TRANSLATOR APP --- //
const TranslatorApp: React.FC<{ onShowLanding: () => void; initialView?: View; wasSignup?: boolean; isDemo?: boolean; onExitDemo?: () => void }> = ({ onShowLanding, initialView = 'chat', wasSignup = false, isDemo = false, onExitDemo }) => {
    const [currentUser, setCurrentUser] = useState<User | null>(isDemo ? DEMO_USER : null);
    const [wallet, setWallet] = useState<TokenWallet | null>(null);
    const [transactions, setTransactions] = useState<TokenTransaction[]>([]);
    const [allUsers, setAllUsers] = useState<User[]>([]);
    
    const [conversations, setConversations] = useState<(Omit<Conversation, 'messages'>)[]>([]);
    const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
    const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
    
    const [currentView, setCurrentView] = useState<View>(initialView);
    const [currentMode, setCurrentMode] = useState<TranslationMode>('studio');
    const [studioResetKey, setStudioResetKey] = useState(0);
    const [studioPrefill, setStudioPrefill] = useState<{
        text?: string;
        sourceLang?: string;
        targetLang?: string;
        tone?: string;
        translation?: Conversation['messages'][number]['translation'] | null;
    } | null>(null);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);

    const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
    const [insufficientMessage, setInsufficientMessage] = useState<string | null>(null);
    const [selectedPacks, setSelectedPacks] = useState<number>(5);
    const [lastCreditedTokens, setLastCreditedTokens] = useState<number>(0);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [deletingConversationId, setDeletingConversationId] = useState<number | null>(null);

    const [offlinePacks, setOfflinePacks] = useState<string[]>(() => {
        try {
            const savedPacks = localStorage.getItem('offlinePacks');
            if (!savedPacks) return [];
            const parsed = JSON.parse(savedPacks);
            return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
        } catch {
            return [];
        }
    });
    const [isOffline, setIsOffline] = useState(!navigator.onLine);

    useEffect(() => {
        const handleOnline = () => setIsOffline(false);
        const handleOffline = () => setIsOffline(true);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    const refreshWallet = useCallback(async () => {
        try {
            const data = await fetchWallet(100);
            setWallet(data.wallet);
            setTransactions(data.transactions || []);
            setCurrentUser((prev) =>
                prev
                    ? {
                          ...prev,
                          plan: (data.wallet.plan as User['plan']) || prev.plan,
                          token_balance: data.wallet.availableTokens,
                          purchased_tokens: data.wallet.purchasedTokens,
                      }
                    : prev
            );
        } catch {
            // ignore transient wallet sync failures
        }
    }, []);

    useEffect(() => {
        setDemoModeActive(Boolean(isDemo));
        if (isDemo) {
            setCurrentUser(DEMO_USER);
            refreshWallet();
            return;
        }
        const fetchUserData = async () => {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
                const meta = (session.user.user_metadata || {}) as Record<string, any>;
                const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
                if (data) {
                    const user: User = {
                        ...(data as User),
                        name: (data as User).name || meta.name || session.user.email?.split('@')[0] || 'User',
                        profession: (data as User).profession || meta.job_role || meta.profession,
                        company_name: (data as User).company_name || meta.company_name,
                        job_role: (data as User).job_role || meta.job_role,
                        phone: (data as User).phone || meta.phone,
                        country: (data as User).country || meta.country,
                        company_address: (data as User).company_address || meta.company_address,
                    };
                    setCurrentUser(user);
                    if (wasSignup && !user.onboarding_completed) {
                        setCurrentView('onboarding');
                    }
                } else {
                    setCurrentUser({
                        id: session.user.id,
                        name: meta.name || session.user.email?.split('@')[0] || 'User',
                        email: session.user.email || '',
                        role: 'user',
                        plan: 'Free',
                        profession: meta.job_role || meta.profession,
                        company_name: meta.company_name,
                        job_role: meta.job_role,
                        phone: meta.phone,
                        country: meta.country,
                        company_address: meta.company_address,
                    });
                    if (wasSignup) {
                        setCurrentView('onboarding');
                    }
                }
                refreshWallet();
            }
        };
        fetchUserData();
    }, [wasSignup, isDemo, refreshWallet]);

    // Subscribe to real-time wallet updates & 402 insufficient token events
    useEffect(() => {
        const unsubWallet = onWalletChanged(() => {
            void refreshWallet();
        });
        const unsubInsufficient = onInsufficientTokens((info) => {
            setInsufficientMessage(info.message);
            if (info.wallet) setWallet(info.wallet);
            setIsUpgradeModalOpen(true);
        });
        return () => {
            unsubWallet();
            unsubInsufficient();
        };
    }, [refreshWallet]);

    // Handle Stripe Hosted Checkout return (?payment=stripe&session_id=cs_...)
    useEffect(() => {
        if (isDemo || !currentUser || currentUser.id === 'demo-explorer') return;
        const params = new URLSearchParams(window.location.search);
        const paymentProvider = params.get('payment');
        const stripeSessionId = params.get('session_id');
        if (paymentProvider === 'stripe' && stripeSessionId) {
            window.history.replaceState({}, '', window.location.pathname);
            verifyStripeSession(stripeSessionId)
                .then((res) => {
                    setLastCreditedTokens(res.tokensAdded);
                    setWallet(res.wallet);
                    setCurrentUser((prev) =>
                        prev
                            ? {
                                  ...prev,
                                  plan: (res.wallet.plan as User['plan']) || prev.plan,
                                  token_balance: res.wallet.availableTokens,
                                  purchased_tokens: res.wallet.purchasedTokens,
                              }
                            : prev
                    );
                    setCurrentView('paymentSuccess');
                    void refreshWallet();
                })
                .catch((err) => {
                    setInsufficientMessage(err?.message || 'Unable to verify Stripe payment.');
                    setIsUpgradeModalOpen(true);
                });
        } else if (paymentProvider === 'cancelled') {
            window.history.replaceState({}, '', window.location.pathname);
        }
    }, [isDemo, currentUser, refreshWallet]);

    const fetchLibraryItems = async () => {
        const { data } = await supabase.from('library_items').select('*').order('id', { ascending: false });
        setLibraryItems(data || []);
    };
    
    useEffect(() => {
        if (!currentUser) return;
        fetchLibraryItems();

        if (isDemo) {
            try {
                const raw = localStorage.getItem('olho_demo_briefs');
                const parsed = raw ? JSON.parse(raw) : [];
                if (Array.isArray(parsed)) setConversations(parsed);
            } catch {
                setConversations([]);
            }
            return;
        }

        const fetchConversations = async () => {
            const { data } = await supabase.from('conversations').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: false });
            setConversations(data || []);
        };
        fetchConversations();

        if (currentUser.role === 'admin') {
            const fetchAllUsers = async () => {
                const { data } = await supabase.from('profiles').select('*');
                setAllUsers(data as User[] || []);
            };
            fetchAllUsers();
        }
    }, [currentUser, isDemo]);

    const handleLogout = async () => {
        if (isDemo) {
            setCurrentUser(null);
            onExitDemo?.();
            return;
        }
        await supabase.auth.signOut();
        setCurrentUser(null);
        onShowLanding();
    };

    const handleSetView = (view: View) => {
        setCurrentView(view);
        if (view === 'chat' && currentMode === 'chat') {
             setCurrentMode('studio');
        }
        setIsSidebarOpen(false);
    };

    const handleSetMode = (mode: TranslationMode) => {
        setCurrentView('chat');
        setCurrentMode(mode);
        setIsSidebarOpen(false);
    };

    const handleNewChat = () => {
        setActiveConversation(null);
        setStudioPrefill(null);
        setStudioResetKey((k) => k + 1);
        setCurrentView('chat');
        setCurrentMode('studio');
        setIsSidebarOpen(false);
    };

    const handleSelectConversation = async (id: number) => {
        const selected = conversations.find((c) => c.id === id) as (Omit<Conversation, 'messages'> & { messages?: Conversation['messages'] }) | undefined;
        if (selected) {
            let loadedText = '';
            let loadedTranslation: Conversation['messages'][number]['translation'] | null = null;
            let loadedMessages: Conversation['messages'] = Array.isArray(selected.messages) ? selected.messages : [];

            if (!isDemo && loadedMessages.length === 0) {
                try {
                    const { data: msgRows } = await supabase
                        .from('chat_messages')
                        .select('*')
                        .eq('conversation_id', id)
                        .order('created_at', { ascending: true });
                    if (Array.isArray(msgRows)) {
                        loadedMessages = msgRows as Conversation['messages'];
                    }
                } catch {
                    // ignore transient history read failures
                }
            }

            const firstUserMsg = loadedMessages.find((m) => m.role === 'user');
            const latestAiMsg = [...loadedMessages].reverse().find((m) => m.role === 'ai' && m.translation);
            if (firstUserMsg?.originalText) loadedText = firstUserMsg.originalText;
            if (latestAiMsg?.translation) loadedTranslation = latestAiMsg.translation;

            setActiveConversation({ ...selected, messages: loadedMessages });
            setStudioPrefill({
                text: loadedText,
                sourceLang: resolveLangCode(selected.source_lang, 'en'),
                targetLang: resolveLangCode(selected.target_lang, 'sw'),
                tone: selected.tone || 'Business',
                translation: loadedTranslation,
            });
            setStudioResetKey((k) => k + 1);
        }
        setCurrentView('chat');
        setCurrentMode('studio');
        setIsSidebarOpen(false);
    };

    const handleSaveStudioBrief = async (brief: {
        sourceText: string;
        sourceLang: string;
        targetLang: string;
        tone: string;
        translation: NonNullable<Conversation['messages'][number]['translation']>;
    }) => {
        if (!currentUser) return;
        const rawTitle = brief.sourceText.replace(/\s+/g, ' ').trim();
        const title = rawTitle.length > 52 ? `${rawTitle.slice(0, 49)}...` : rawTitle || 'Localization Brief';
        const now = new Date().toISOString();

        if (isDemo) {
            const localId = Date.now();
            const entry: Conversation = {
                id: localId,
                user_id: currentUser.id,
                title,
                source_lang: brief.sourceLang,
                target_lang: brief.targetLang,
                tone: brief.tone,
                created_at: now,
                messages: [
                    {
                        id: localId + 1,
                        conversation_id: localId,
                        role: 'user',
                        originalText: brief.sourceText,
                        created_at: now,
                    },
                    {
                        id: localId + 2,
                        conversation_id: localId,
                        role: 'ai',
                        originalText: brief.sourceText,
                        translation: brief.translation,
                        created_at: now,
                    },
                ],
            };
            setConversations((prev) => {
                const next = [entry, ...prev].slice(0, 20);
                try {
                    localStorage.setItem('olho_demo_briefs', JSON.stringify(next));
                } catch {
                    // ignore storage quota errors
                }
                return next;
            });
            setActiveConversation(entry);
            return;
        }

        try {
            const { data: created, error: convErr } = await supabase
                .from('conversations')
                .insert({
                    user_id: currentUser.id,
                    title,
                    source_lang: brief.sourceLang,
                    target_lang: brief.targetLang,
                    tone: brief.tone,
                })
                .select()
                .single();
            if (convErr || !created) return;

            await supabase.from('chat_messages').insert([
                {
                    conversation_id: created.id,
                    role: 'user',
                    originalText: brief.sourceText,
                    isOfflineTranslation: isOffline,
                },
                {
                    conversation_id: created.id,
                    role: 'ai',
                    originalText: brief.sourceText,
                    translation: brief.translation,
                    isOfflineTranslation: isOffline,
                },
            ]);

            setConversations((prev) => [created, ...prev]);
            setActiveConversation({ ...created, messages: [] });
        } catch {
            // non-fatal brief history save error
        }
    };

    const handleToggleOfflinePack = (langCode: string) => {
        setOfflinePacks((prev) => {
            const next = prev.includes(langCode)
                ? prev.filter((c) => c !== langCode)
                : [...prev, langCode];
            try {
                localStorage.setItem('offlinePacks', JSON.stringify(next));
            } catch {
                // ignore storage quota errors
            }
            return next;
        });
    };

    const handleAddItem = async (item: Omit<LibraryItem, 'id'>) => {
        await supabase.from('library_items').insert(item);
        fetchLibraryItems();
    };

    const handleUpdateItem = async (item: LibraryItem) => {
        const { id, ...rest } = item;
        await supabase.from('library_items').update(rest).eq('id', id);
        fetchLibraryItems();
    };

    const handleDeleteItem = async (id: number) => {
        await supabase.from('library_items').delete().eq('id', id);
        fetchLibraryItems();
    };

    const handleConfirmDeleteConversation = async () => {
        if (deletingConversationId !== null) {
            const id = deletingConversationId;
            
            // Optimistic UI update
            setConversations((prev) => {
                const next = prev.filter((c) => c.id !== id);
                if (isDemo) {
                    try {
                        localStorage.setItem('olho_demo_briefs', JSON.stringify(next));
                    } catch {
                        // ignore
                    }
                }
                return next;
            });
            
            // If deleting the active chat, reset to new chat
            if (activeConversation?.id === id) {
                handleNewChat();
            }

            if (!isDemo) {
                await supabase.from('conversations').delete().eq('id', id);
            }
            
            // Close modal
            setIsDeleteModalOpen(false);
            setDeletingConversationId(null);
        }
    };

    const handleUpdateUserRole = async (userId: string, newRole: UserRole) => {
        await supabase.from('profiles').update({ role: newRole }).eq('id', userId);
        const { data } = await supabase.from('profiles').select('*');
        setAllUsers(data as User[] || []);
    };

    const resolveLangCode = (input: string | undefined, fallback: string) => {
        if (!input) return fallback;
        const normalized = input.trim().toLowerCase();
        const match =
            LANGUAGES.find((l) => l.code.toLowerCase() === normalized) ||
            LANGUAGES.find((l) => l.name.toLowerCase() === normalized) ||
            LANGUAGES.find((l) => l.name.toLowerCase().includes(normalized));
        return match ? match.code : fallback;
    };

    const renderContent = () => {
        if (currentView === 'onboarding' && currentUser) return <OnboardingAgent user={currentUser} onComplete={(u) => { setCurrentUser(u); setCurrentView('chat'); setCurrentMode('studio'); }} />;
        if (currentView === 'profile' && currentUser) {
            return (
                <ProfileDashboard
                    user={currentUser}
                    wallet={wallet}
                    onUpdateUser={setCurrentUser}
                    onOpenStudioWithPrefs={(prefs) => {
                        setStudioPrefill({
                            sourceLang: prefs.sourceLang,
                            targetLang: prefs.targetLang,
                            tone: prefs.tone,
                        });
                        setStudioResetKey((k) => k + 1);
                        setCurrentView('chat');
                        setCurrentMode('studio');
                    }}
                    onOpenBilling={() => handleSetView('pricing')}
                />
            );
        }
        if (currentView === 'library') {
            return (
                <Library
                    libraryItems={libraryItems}
                    onSelectExample={(item) => {
                        setStudioPrefill({
                            text: item.text,
                            sourceLang: resolveLangCode(item.source, 'en'),
                            targetLang: resolveLangCode(item.target, 'sw'),
                            tone: item.tone || 'Business',
                        });
                        setStudioResetKey((k) => k + 1);
                        setCurrentView('chat');
                        setCurrentMode('studio');
                        setIsSidebarOpen(false);
                    }}
                />
            );
        }
        if (currentView === 'integrations') {
            return (
                <IntegrationsHub
                    isDemo={isDemo}
                    onRequireAuth={() => onExitDemo?.()}
                    onOpenMeetings={() => handleSetMode('meetings')}
                />
            );
        }
        if (currentView === 'pricing') {
            return (
                <Pricing
                    wallet={wallet}
                    transactions={transactions}
                    onChoosePacks={(packs) => {
                        setSelectedPacks(packs);
                        setCurrentView('payment');
                    }}
                    onContactSales={() => setCurrentView('contact')}
                    currentUserPlan={currentUser?.plan || 'Free'}
                />
            );
        }
        if (currentView === 'payment') {
            return (
                <Payment
                    selectedPacks={selectedPacks}
                    wallet={wallet}
                    isDemo={isDemo}
                    onBack={() => setCurrentView('pricing')}
                    onPaymentVerified={(tokensAdded, updatedWallet) => {
                        setLastCreditedTokens(tokensAdded);
                        setWallet(updatedWallet);
                        setCurrentUser((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      plan: (updatedWallet.plan as User['plan']) || prev.plan,
                                      token_balance: updatedWallet.availableTokens,
                                      purchased_tokens: updatedWallet.purchasedTokens,
                                  }
                                : prev
                        );
                        setCurrentView('paymentSuccess');
                        void refreshWallet();
                    }}
                    onRequireAuth={() => {
                        onExitDemo?.();
                    }}
                    onContactSales={() => setCurrentView('contact')}
                />
            );
        }
        if (currentView === 'paymentSuccess') {
            return <PaymentSuccess tokensAdded={lastCreditedTokens} wallet={wallet} onGoToDashboard={handleNewChat} />;
        }
        if (currentView === 'terms') return <TermsOfService />;
        if (currentView === 'privacy') return <PrivacyPolicy />;
        if (currentView === 'contact') return <ContactForm />;
        if (currentView === 'live') return <LiveConversation />;
        if (currentView === 'liveTranslate') return <LiveTranslator />;
        if (currentView === 'docAnalyzer') return <DocumentAnalyzer />;
        if (currentView === 'contracts') return <ContractsWorkspace />;
        if (currentView === 'researchPipeline') return <ResearchPipeline />;
        if (currentView === 'about') return <AboutPage />;
        if (currentView === 'useCases') return <UseCasesPage />;
        if (currentView === 'testimonials') return <TestimonialsPage />;
        
        switch(currentMode) {
            case 'meetings': return <MeetingSummarizer currentUser={currentUser} />;
            case 'email': return <EmailTranslator />;
            case 'transcriber': return <AudioTranscriber />;
            case 'studio':
            default:
                return (
                    <Studio
                        key={studioResetKey}
                        isOffline={isOffline}
                        initialText={studioPrefill?.text}
                        initialSourceLang={studioPrefill?.sourceLang}
                        initialTargetLang={studioPrefill?.targetLang}
                        initialTone={studioPrefill?.tone}
                        initialTranslation={studioPrefill?.translation}
                        onSaveBrief={handleSaveStudioBrief}
                    />
                );
        }
    };
    
    if (!currentUser) return null;

    if (currentUser.role === 'admin') {
        return <AdminPortal 
            currentLibrary={libraryItems} 
            users={allUsers} 
            onAddItem={handleAddItem} 
            onUpdateItem={handleUpdateItem} 
            onDeleteItem={handleDeleteItem} 
            onLogout={handleLogout} 
            currentUser={currentUser} 
            onUpdateUserRole={handleUpdateUserRole}
        />;
    }
    
    // Identify views that manage their own full-height layout and internal scrolling (App-like behavior)
    // vs views that act like traditional web pages (Page-like behavior)
    const fullHeightViews: (View | TranslationMode)[] = [
        'live', 'liveTranslate', 'docAnalyzer', 'contracts', 'researchPipeline', 'chat', 'meetings', 'transcriber', 'onboarding', 'studio', 'email'
    ];
    const isFullHeightView = fullHeightViews.includes(currentView) || fullHeightViews.includes(currentMode);

    return (
      <div className="flex h-screen w-screen bg-[#F2EFE8] dark:bg-[#171B1C] font-sans text-[#171B1C] dark:text-[#F2EFE8] overflow-hidden relative transition-colors duration-300">
          <Sidebar
              conversations={conversations}
              currentConversationId={activeConversation?.id || null}
              currentView={currentView}
              currentMode={currentMode}
              onNewChat={handleNewChat}
              onSelectConversation={handleSelectConversation}
              onDeleteConversation={(id) => { setDeletingConversationId(id); setIsDeleteModalOpen(true); }}
              onShowLibrary={() => handleSetView('library')}
              onShowPricing={() => handleSetView('pricing')}
              onChooseAddon={() => { setInsufficientMessage(null); setIsUpgradeModalOpen(true); }}
              onSetMode={handleSetMode}
              onSetView={handleSetView}
              currentUser={currentUser}
              wallet={wallet}
              isOpen={isSidebarOpen}
              setIsOpen={setIsSidebarOpen}
              onUpgrade={() => { setInsufficientMessage(null); setIsUpgradeModalOpen(true); }}
              isOffline={isOffline}
              offlinePacks={offlinePacks}
              onToggleOfflinePack={handleToggleOfflinePack}
          />
          <div className="flex flex-col flex-1 h-full min-w-0 overflow-hidden relative">
              <Header
                  sourceLangName={activeConversation?.source_lang}
                  targetLangName={activeConversation?.target_lang}
                  isChatActive={false}
                  currentUser={currentUser}
                  wallet={wallet}
                  onUpgradeClick={() => { setInsufficientMessage(null); setIsUpgradeModalOpen(true); }}
                  onProfileClick={() => handleSetView('profile')}
                  tone={activeConversation?.tone}
                  onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
                  isOffline={isOffline}
                  onLogout={handleLogout}
              />
              <main className="flex-1 overflow-hidden relative min-h-0 flex flex-col transition-colors duration-300">
                  <div className={`flex-1 min-h-0 ${isFullHeightView ? 'overflow-hidden' : 'overflow-y-auto custom-scrollbar'}`}>
                    <div className={!isFullHeightView ? "p-4 sm:p-6 lg:p-8 min-h-full" : "h-full"}>
                        {renderContent()}
                    </div>
                  </div>
                  {!isFullHeightView && (
                      <Footer onShowTerms={() => handleSetView('terms')} onShowPrivacy={() => handleSetView('privacy')} onShowLanding={onShowLanding} />
                  )}
              </main>
          </div>
          <UpgradeModal
              isOpen={isUpgradeModalOpen}
              onClose={() => { setIsUpgradeModalOpen(false); setInsufficientMessage(null); }}
              wallet={wallet}
              insufficientMessage={insufficientMessage}
              onChoosePacks={(packs) => {
                  setSelectedPacks(packs);
                  setIsUpgradeModalOpen(false);
                  setInsufficientMessage(null);
                  setCurrentView('payment');
              }}
              onContactSales={() => {
                  setIsUpgradeModalOpen(false);
                  setInsufficientMessage(null);
                  setCurrentView('contact');
              }}
          />
          
          {/* Delete Confirmation Modal */}
          <ConfirmationModal 
              isOpen={isDeleteModalOpen}
              onClose={() => { setIsDeleteModalOpen(false); setDeletingConversationId(null); }}
              onConfirm={handleConfirmDeleteConversation}
              title="Delete Conversation?"
              message="This action cannot be undone. This conversation will be permanently removed from your history."
          />
      </div>
    );
};

import OlhoLandingPage from './components/olho/OlhoLandingPage';

const App: React.FC = () => {
    const [contractToken, setContractToken] = useState<string | null>(() => {
        if (typeof window === 'undefined') return null;
        return new URLSearchParams(window.location.search).get('contract_token');
    });
    const [evalReportToken, setEvalReportToken] = useState<string | null>(() => {
        if (typeof window === 'undefined') return null;
        return new URLSearchParams(window.location.search).get('eval_report_token');
    });
    const [appState, setAppState] = useState<{ show: boolean; initialView?: View; wasSignup?: boolean; authMode?: 'signin' | 'signup' }>({ show: false });
    const [showLandingOverlay, setShowLandingOverlay] = useState(false);
    const [isDemoMode, setIsDemoMode] = useState(false);
    const [session, setSession] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [authError, setAuthError] = useState<string | null>(null);
    const wasJustSignedUpRef = useRef(false);

    useEffect(() => {
        supabase.auth.getSession().then(({ data: { session } }) => {
            setSession(session);
            setLoading(false);
        });

        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
            setSession(session);
        });

        return () => subscription.unsubscribe();
    }, []);

    if (contractToken) {
        return (
            <ContractSigningPortal
                token={contractToken}
                onExit={() => {
                    setContractToken(null);
                    window.history.replaceState({}, '', window.location.pathname);
                }}
            />
        );
    }

    if (evalReportToken) {
        return (
            <EvalReportPortal
                token={evalReportToken}
                onExit={() => {
                    setEvalReportToken(null);
                    window.history.replaceState({}, '', window.location.pathname);
                }}
            />
        );
    }

    const handleLogin = async (email: string, pass: string) => {
        wasJustSignedUpRef.current = false;
        const { error } = await supabase.auth.signInWithPassword({ email, password: pass });
        if (error) setAuthError(error.message);
        return !error;
    };

    const handleSignUp = async (payload: SignUpPayload) => {
        wasJustSignedUpRef.current = true;
        const { data, error } = await supabase.auth.signUp({
            email: payload.email,
            password: payload.password,
            options: {
                data: {
                    name: payload.name,
                    profession: payload.jobRole,
                    company_name: payload.companyName,
                    job_role: payload.jobRole,
                    phone: payload.phone,
                    country: payload.country,
                    company_address: payload.companyAddress,
                },
                emailRedirectTo: window.location.origin,
            },
        });
        if (error) {
            setAuthError(error.message);
            return { success: false };
        }
        if (data.session?.user) {
            const { error: profileError } = await supabase
                .from('profiles')
                .upsert({
                    id: data.session.user.id,
                    name: payload.name,
                    email: payload.email,
                    profession: payload.jobRole,
                    company_name: payload.companyName,
                    job_role: payload.jobRole,
                    phone: payload.phone,
                    country: payload.country,
                    company_address: payload.companyAddress,
                });
            if (profileError) {
                console.warn('Unable to sync user profile on signup:', profileError.message);
            }
        }
        return {
            success: true,
            needsConfirmation: !data.session,
        };
    };

    const handleGoogleLogin = async () => {
        wasJustSignedUpRef.current = false;
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: window.location.origin,
            },
        });
        if (error) setAuthError(error.message);
    };

    const handleResetPassword = async (email: string) => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: window.location.origin,
        });
        if (error) setAuthError(error.message);
        return !error;
    };

    if (loading) {
        return (
            <div className="bg-[#F2EFE8] dark:bg-[#171B1C] h-screen w-screen flex items-center justify-center transition-colors">
                <div className="w-8 h-8 border-2 border-[#896A39] dark:border-[#C9A66B] border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    // PUBLIC VIEWS - Accessible without authentication
    const PUBLIC_INFO_VIEWS: View[] = ['about', 'useCases', 'testimonials', 'contact', 'terms', 'privacy'];

    if (!session && !isDemoMode) {
        if (appState.show && !PUBLIC_INFO_VIEWS.includes(appState.initialView!)) {
            return (
                <Auth
                    onLogin={handleLogin}
                    onSignUp={handleSignUp}
                    onGoogleLogin={handleGoogleLogin}
                    onResetPassword={handleResetPassword}
                    onEnterDemo={() => {
                        setAuthError(null);
                        setIsDemoMode(true);
                        setAppState({ show: true, initialView: 'chat' });
                    }}
                    onBackToSite={() => {
                        setAuthError(null);
                        setAppState({ show: false });
                    }}
                    initialMode={appState.authMode || 'signin'}
                    error={authError}
                    setError={setAuthError}
                />
            );
        }
        return (
            <OlhoLandingPage
                initialView={appState.initialView}
                onStartStudio={(view, authMode = 'signup') => {
                    setAuthError(null);
                    setAppState({ show: true, initialView: view, authMode });
                }}
            />
        );
    }

    if (showLandingOverlay) {
        return (
            <OlhoLandingPage
                initialView="home"
                isAuthenticated={true}
                onStartStudio={(view) => {
                    setShowLandingOverlay(false);
                    if (view) {
                        setAppState((prev) => ({ ...prev, initialView: view }));
                    }
                }}
            />
        );
    }

    return (
        <TranslatorApp
            onShowLanding={() => setShowLandingOverlay(true)}
            initialView={appState.initialView}
            wasSignup={wasJustSignedUpRef.current}
            isDemo={isDemoMode}
            onExitDemo={() => {
                setShowLandingOverlay(false);
                setIsDemoMode(false);
                setAppState({ show: false });
            }}
        />
    );
};

export default App;

