
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { supabase } from './supabaseClient';
import {
    fetchWallet,
    verifyStripeSession,
    onWalletChanged,
    onInsufficientTokens,
    authSignIn,
    authSignUp,
    authResetPassword,
    fetchAdminUsers,
    updateAdminUserRole,
} from './services/tokenClient';
import {
    parseRoute,
    pathForViewAndMode,
    pathForAuthMode,
    sanitizeInternalNextPath,
    type ParsedRoute,
} from './utils/router';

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
import OlhoLandingPage from './components/olho/OlhoLandingPage';
import { LANGUAGES } from './constants';

const POST_AUTH_NEXT_KEY = 'olho_post_auth_next';

// --- TRANSLATOR APP --- //
const TranslatorApp: React.FC<{
    route: ParsedRoute;
    onNavigate: (to: string, options?: { replace?: boolean }) => void;
    onShowLanding: () => void;
    wasSignup?: boolean;
    onSignedOut: () => void;
}> = ({ route, onNavigate, onShowLanding, wasSignup = false, onSignedOut }) => {
    const [currentUser, setCurrentUser] = useState<User | null>(null);
    const [wallet, setWallet] = useState<TokenWallet | null>(null);
    const [transactions, setTransactions] = useState<TokenTransaction[]>([]);
    const [allUsers, setAllUsers] = useState<User[]>([]);
    
    const [conversations, setConversations] = useState<(Omit<Conversation, 'messages'>)[]>([]);
    const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
    const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
    
    const [currentView, setCurrentView] = useState<View>(
        route.kind === 'app' || route.kind === 'landing' ? route.view : 'chat'
    );
    const [currentMode, setCurrentMode] = useState<TranslationMode>(
        route.kind === 'app' ? route.mode : 'studio'
    );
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

    // Sync internal view/mode whenever browser URL changes (including Back/Forward buttons)
    useEffect(() => {
        if (route.kind === 'app') {
            setCurrentView(route.view);
            setCurrentMode(route.mode);
        } else if (route.kind === 'landing') {
            setCurrentView(route.view);
        }
    }, [route]);

    useEffect(() => {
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
                    if (user.role === 'admin') {
                        if (window.location.pathname !== '/admin') {
                            onNavigate('/admin', { replace: true });
                        }
                    } else if (wasSignup && !user.onboarding_completed) {
                        onNavigate('/onboarding', { replace: true });
                    } else if (route.kind === 'app' && route.admin) {
                        onNavigate('/studio', { replace: true });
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
                        onNavigate('/onboarding', { replace: true });
                    }
                }
                refreshWallet();
            }
        };
        fetchUserData();
    }, [wasSignup, refreshWallet, onNavigate, route]);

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
        if (!currentUser) return;
        const params = new URLSearchParams(window.location.search);
        const paymentProvider = params.get('payment');
        const stripeSessionId = params.get('session_id');
        if (paymentProvider === 'stripe' && stripeSessionId) {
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
                    onNavigate('/payment-success', { replace: true });
                    void refreshWallet();
                })
                .catch((err) => {
                    setInsufficientMessage(err?.message || 'Unable to verify Stripe payment.');
                    setIsUpgradeModalOpen(true);
                    onNavigate('/pricing', { replace: true });
                });
        } else if (paymentProvider === 'cancelled') {
            onNavigate('/pricing', { replace: true });
        }
    }, [currentUser, refreshWallet, onNavigate]);

    const fetchLibraryItems = async () => {
        const { data } = await supabase.from('library_items').select('*').order('id', { ascending: false });
        setLibraryItems(data || []);
    };
    
    useEffect(() => {
        if (!currentUser) return;
        fetchLibraryItems();

        const fetchConversations = async () => {
            const { data } = await supabase.from('conversations').select('*').eq('user_id', currentUser.id).order('created_at', { ascending: false });
            setConversations(data || []);
        };
        fetchConversations();

        if (currentUser.role === 'admin') {
            fetchAdminUsers()
                .then((users) => setAllUsers(users as User[]))
                .catch(() => setAllUsers([]));
        }
    }, [currentUser]);

    const handleLogout = async () => {
        await supabase.auth.signOut();
        setCurrentUser(null);
        onSignedOut();
    };

    const handleSetView = (view: View) => {
        const nextMode = view === 'chat' && currentMode === 'chat' ? 'studio' : currentMode;
        setCurrentView(view);
        if (view === 'chat' && currentMode === 'chat') {
             setCurrentMode('studio');
        }
        onNavigate(pathForViewAndMode(view, view === 'chat' ? nextMode : 'studio'));
        setIsSidebarOpen(false);
    };

    const handleSetMode = (mode: TranslationMode) => {
        setCurrentView('chat');
        setCurrentMode(mode);
        onNavigate(pathForViewAndMode('chat', mode));
        setIsSidebarOpen(false);
    };

    const handleNewChat = () => {
        setActiveConversation(null);
        setStudioPrefill(null);
        setStudioResetKey((k) => k + 1);
        setCurrentView('chat');
        setCurrentMode('studio');
        onNavigate('/studio');
        setIsSidebarOpen(false);
    };

    const handleSelectConversation = async (id: number) => {
        const selected = conversations.find((c) => c.id === id) as (Omit<Conversation, 'messages'> & { messages?: Conversation['messages'] }) | undefined;
        if (selected) {
            let loadedText = '';
            let loadedTranslation: Conversation['messages'][number]['translation'] | null = null;
            let loadedMessages: Conversation['messages'] = Array.isArray(selected.messages) ? selected.messages : [];

            if (loadedMessages.length === 0) {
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
        onNavigate('/studio');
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
            setConversations((prev) => prev.filter((c) => c.id !== id));

            // If deleting the active chat, reset to new chat
            if (activeConversation?.id === id) {
                handleNewChat();
            }

            await supabase.from('conversations').delete().eq('id', id);

            // Close modal
            setIsDeleteModalOpen(false);
            setDeletingConversationId(null);
        }
    };

    const handleUpdateUserRole = async (userId: string, newRole: UserRole) => {
        const updatedUsers = await updateAdminUserRole(userId, newRole);
        setAllUsers(updatedUsers as User[]);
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
        if (currentView === 'onboarding' && currentUser) return <OnboardingAgent user={currentUser} onComplete={(u) => { setCurrentUser(u); handleSetView('chat'); }} />;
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
                        handleSetMode('studio');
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
                        handleSetMode('studio');
                    }}
                />
            );
        }
        if (currentView === 'integrations') {
            return (
                <IntegrationsHub
                    isDemo={false}
                    onRequireAuth={handleLogout}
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
                        handleSetView('payment');
                    }}
                    onContactSales={() => handleSetView('contact')}
                    currentUserPlan={currentUser?.plan || 'Free'}
                />
            );
        }
        if (currentView === 'payment') {
            return (
                <Payment
                    selectedPacks={selectedPacks}
                    wallet={wallet}
                    isDemo={false}
                    onBack={() => handleSetView('pricing')}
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
                        onNavigate('/payment-success', { replace: true });
                        void refreshWallet();
                    }}
                    onRequireAuth={handleLogout}
                    onContactSales={() => handleSetView('contact')}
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
                  handleSetView('payment');
              }}
              onContactSales={() => {
                  setIsUpgradeModalOpen(false);
                  setInsufficientMessage(null);
                  handleSetView('contact');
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

const App: React.FC = () => {
    const [routeLocation, setRouteLocation] = useState<string>(() => {
        if (typeof window === 'undefined') return '/';
        return `${window.location.pathname}${window.location.search}`;
    });
    const [session, setSession] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [authError, setAuthError] = useState<string | null>(null);
    const wasJustSignedUpRef = useRef(false);

    const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
        if (typeof window === 'undefined') return;
        const target = to.startsWith('/') ? to : `/${to}`;
        const current = `${window.location.pathname}${window.location.search}`;
        if (current !== target) {
            if (options?.replace) {
                window.history.replaceState({}, '', target);
            } else {
                window.history.pushState({}, '', target);
            }
            setRouteLocation(target);
        }
    }, []);

    useEffect(() => {
        const handlePopState = () => {
            setRouteLocation(`${window.location.pathname}${window.location.search}`);
            setAuthError(null);
        };
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, []);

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

    const { pathname, search, contractToken, evalReportToken } = useMemo(() => {
        const qIndex = routeLocation.indexOf('?');
        const p = qIndex === -1 ? routeLocation : routeLocation.slice(0, qIndex);
        const s = qIndex === -1 ? '' : routeLocation.slice(qIndex);
        const params = new URLSearchParams(s);
        return {
            pathname: p || '/',
            search: s,
            contractToken: params.get('contract_token'),
            evalReportToken: params.get('eval_report_token'),
        };
    }, [routeLocation]);

    const route = useMemo(() => parseRoute(pathname, search), [pathname, search]);

    // Sync browser document title for readable Back/Forward history
    useEffect(() => {
        if (contractToken) {
            document.title = 'Contract Signing Portal — Olho AI';
        } else if (evalReportToken) {
            document.title = 'Authenticity Evaluation Report — Olho AI';
        } else if (route.kind !== 'unknown') {
            document.title = route.title;
        }
    }, [route, contractToken, evalReportToken]);

    // Enforce route redirects, cross-browser auth gate, and post-auth deep-link restoration
    useEffect(() => {
        if (loading || contractToken || evalReportToken) return;

        if (!session) {
            if (route.kind === 'app') {
                navigate(pathForAuthMode('signin', routeLocation), { replace: true });
            } else if (route.kind === 'unknown') {
                navigate('/', { replace: true });
            }
            return;
        }

        if (route.kind === 'auth') {
            let storedNext: string | null = null;
            try {
                storedNext = sanitizeInternalNextPath(sessionStorage.getItem(POST_AUTH_NEXT_KEY));
                sessionStorage.removeItem(POST_AUTH_NEXT_KEY);
            } catch {
                storedNext = null;
            }
            const nextTarget = storedNext || route.next || '/studio';
            navigate(nextTarget, { replace: true });
            return;
        }

        if (route.kind === 'unknown') {
            navigate('/studio', { replace: true });
        }
    }, [loading, session, route, routeLocation, contractToken, evalReportToken, navigate]);

    if (contractToken) {
        return (
            <ContractSigningPortal
                token={contractToken}
                onExit={() => navigate('/', { replace: true })}
            />
        );
    }

    if (evalReportToken) {
        return (
            <EvalReportPortal
                token={evalReportToken}
                onExit={() => navigate('/', { replace: true })}
            />
        );
    }

    const handleLogin = async (email: string, pass: string) => {
        wasJustSignedUpRef.current = false;
        try {
            const data = await authSignIn(email, pass);
            const { error } = await supabase.auth.setSession({
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token,
            });
            if (error) {
                setAuthError(error.message);
                return false;
            }
            return true;
        } catch (err: any) {
            setAuthError(err?.message || 'Unable to sign in.');
            return false;
        }
    };

    const handleSignUp = async (payload: SignUpPayload) => {
        wasJustSignedUpRef.current = true;
        try {
            const data = await authSignUp({
                email: payload.email,
                password: payload.password,
                name: payload.name,
                companyName: payload.companyName,
                jobRole: payload.jobRole,
                phone: payload.phone,
                country: payload.country,
                companyAddress: payload.companyAddress,
            });
            if (data.session?.access_token && data.session?.refresh_token) {
                const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
                    access_token: data.session.access_token,
                    refresh_token: data.session.refresh_token,
                });
                const uid = sessionData?.user?.id || data.user?.id;
                if (!sessionErr && uid) {
                    const { error: profileError } = await supabase
                        .from('profiles')
                        .upsert({
                            id: uid,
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
            }
            return {
                success: true,
                needsConfirmation: Boolean(data.needsConfirmation),
            };
        } catch (err: any) {
            setAuthError(err?.message || 'Unable to create account.');
            return { success: false };
        }
    };

    const handleGoogleLogin = async () => {
        wasJustSignedUpRef.current = false;
        try {
            if (route.kind === 'auth' && route.next) {
                sessionStorage.setItem(POST_AUTH_NEXT_KEY, route.next);
            }
        } catch {
            // ignore storage access issues
        }
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: window.location.origin,
            },
        });
        if (error) setAuthError(error.message);
    };

    const handleResetPassword = async (email: string) => {
        try {
            await authResetPassword(email);
            return true;
        } catch (err: any) {
            setAuthError(err?.message || 'Unable to send password reset email.');
            return false;
        }
    };

    if (loading) {
        return (
            <div className="bg-[#F2EFE8] dark:bg-[#171B1C] h-screen w-screen flex items-center justify-center transition-colors">
                <div className="w-8 h-8 border-2 border-[#896A39] dark:border-[#C9A66B] border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    if (!session) {
        if (route.kind === 'auth' || route.kind === 'app') {
            const authMode = route.kind === 'auth' ? route.authMode : 'signin';
            const nextParam = route.kind === 'auth' ? route.next : routeLocation;
            return (
                <Auth
                    onLogin={handleLogin}
                    onSignUp={handleSignUp}
                    onGoogleLogin={handleGoogleLogin}
                    onResetPassword={handleResetPassword}
                    onBackToSite={() => {
                        setAuthError(null);
                        navigate('/');
                    }}
                    onModeChange={(mode) => navigate(pathForAuthMode(mode, nextParam))}
                    initialMode={authMode}
                    error={authError}
                    setError={setAuthError}
                />
            );
        }

        const landingView = route.kind === 'landing' ? route.view : 'home';
        return (
            <OlhoLandingPage
                currentView={landingView}
                onNavigateView={(view) => navigate(pathForViewAndMode(view))}
                onStartStudio={(view?: View, authMode: 'signin' | 'signup' = 'signup') => {
                    setAuthError(null);
                    const nextTarget = view ? pathForViewAndMode(view, 'studio') : '/studio';
                    navigate(pathForAuthMode(authMode, nextTarget));
                }}
            />
        );
    }

    const SHOWCASE_LANDING_VIEWS: View[] = ['home', 'about', 'useCases', 'testimonials'];
    if (route.kind === 'landing' && SHOWCASE_LANDING_VIEWS.includes(route.view)) {
        return (
            <OlhoLandingPage
                currentView={route.view}
                isAuthenticated={true}
                onNavigateView={(view) => navigate(pathForViewAndMode(view))}
                onStartStudio={(view) => {
                    const target = view ? pathForViewAndMode(view, 'studio') : '/studio';
                    navigate(target);
                }}
            />
        );
    }

    return (
        <TranslatorApp
            route={route}
            onNavigate={navigate}
            onShowLanding={() => navigate('/')}
            wasSignup={wasJustSignedUpRef.current}
            onSignedOut={() => navigate('/signin', { replace: true })}
        />
    );
};

export default App;

