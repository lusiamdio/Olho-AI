import type { TranslationMode, View } from '../types';

export type AuthRouteMode = 'signin' | 'signup' | 'forgot';

export type ParsedRoute =
  | { kind: 'landing'; view: View; path: string; title: string }
  | { kind: 'auth'; authMode: AuthRouteMode; path: string; next: string | null; title: string }
  | { kind: 'app'; view: View; mode: TranslationMode; admin?: boolean; path: string; title: string }
  | { kind: 'unknown'; path: string };

export const PUBLIC_LANDING_VIEWS = new Set<View>([
  'home',
  'about',
  'useCases',
  'testimonials',
  'contact',
  'terms',
  'privacy',
]);

export function sanitizeInternalNextPath(rawNext: string | null | undefined): string | null {
  const val = String(rawNext || '').trim();
  if (!val || !val.startsWith('/') || val.startsWith('//')) return null;
  if (/[\r\n]/.test(val)) return null;
  return val;
}

export function normalizePathname(rawPathname: string): string {
  const cleaned = String(rawPathname || '/').trim();
  if (!cleaned || cleaned === '/') return '/';
  const withoutTrailing = cleaned.replace(/\/+$/, '');
  return withoutTrailing.startsWith('/') ? withoutTrailing : `/${withoutTrailing}`;
}

export function parseRoute(rawPathname: string, rawSearch = ''): ParsedRoute {
  const pathname = normalizePathname(rawPathname).toLowerCase();
  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch);
  const next = sanitizeInternalNextPath(params.get('next'));

  switch (pathname) {
    case '/':
      return { kind: 'landing', view: 'home', path: '/', title: 'Olho AI | Cultural Intelligence Infrastructure for Africa' };
    case '/about':
      return { kind: 'landing', view: 'about', path: '/about', title: 'About Olho AI' };
    case '/use-cases':
    case '/usecases':
      return { kind: 'landing', view: 'useCases', path: '/use-cases', title: 'Sector Use Cases — Olho AI' };
    case '/insights':
    case '/testimonials':
      return { kind: 'landing', view: 'testimonials', path: '/insights', title: 'Insights & Testimonials — Olho AI' };
    case '/contact':
      return { kind: 'landing', view: 'contact', path: '/contact', title: 'Contact — Olho AI' };
    case '/terms':
      return { kind: 'landing', view: 'terms', path: '/terms', title: 'Terms of Service — Olho AI' };
    case '/privacy':
      return { kind: 'landing', view: 'privacy', path: '/privacy', title: 'Privacy Policy — Olho AI' };

    case '/signin':
    case '/login':
      return { kind: 'auth', authMode: 'signin', path: '/signin', next, title: 'Sign In — Olho AI' };
    case '/signup':
    case '/register':
      return { kind: 'auth', authMode: 'signup', path: '/signup', next, title: 'Create Account — Olho AI' };
    case '/forgot-password':
      return { kind: 'auth', authMode: 'forgot', path: '/forgot-password', next, title: 'Reset Password — Olho AI' };

    case '/studio':
    case '/app':
    case '/dashboard':
      return { kind: 'app', view: 'chat', mode: 'studio', path: '/studio', title: 'Localization Studio — Olho AI' };
    case '/live':
      return { kind: 'app', view: 'live', mode: 'studio', path: '/live', title: 'Live Conversation — Olho AI' };
    case '/live-translate':
      return { kind: 'app', view: 'liveTranslate', mode: 'studio', path: '/live-translate', title: 'Live Translation — Olho AI' };
    case '/transcriber':
      return { kind: 'app', view: 'chat', mode: 'transcriber', path: '/transcriber', title: 'Audio Transcriber — Olho AI' };
    case '/documents':
    case '/doc-analyzer':
      return { kind: 'app', view: 'docAnalyzer', mode: 'studio', path: '/documents', title: 'Document Analyzer — Olho AI' };
    case '/research':
    case '/research-pipeline':
      return { kind: 'app', view: 'researchPipeline', mode: 'studio', path: '/research', title: 'Research Pipeline — Olho AI' };
    case '/contracts':
      return { kind: 'app', view: 'contracts', mode: 'studio', path: '/contracts', title: 'Contracts — Olho AI' };
    case '/email':
      return { kind: 'app', view: 'chat', mode: 'email', path: '/email', title: 'Email Localization — Olho AI' };
    case '/meetings':
      return { kind: 'app', view: 'chat', mode: 'meetings', path: '/meetings', title: 'Meeting Insights — Olho AI' };
    case '/library':
      return { kind: 'app', view: 'library', mode: 'studio', path: '/library', title: 'Cultural Library — Olho AI' };
    case '/integrations':
      return { kind: 'app', view: 'integrations', mode: 'studio', path: '/integrations', title: 'Integrations Hub — Olho AI' };
    case '/profile':
      return { kind: 'app', view: 'profile', mode: 'studio', path: '/profile', title: 'My Profile — Olho AI' };
    case '/pricing':
      return { kind: 'app', view: 'pricing', mode: 'studio', path: '/pricing', title: 'Tokens & Billing — Olho AI' };
    case '/payment':
      return { kind: 'app', view: 'payment', mode: 'studio', path: '/payment', title: 'Checkout — Olho AI' };
    case '/payment-success':
      return { kind: 'app', view: 'paymentSuccess', mode: 'studio', path: '/payment-success', title: 'Payment Confirmed — Olho AI' };
    case '/onboarding':
      return { kind: 'app', view: 'onboarding', mode: 'studio', path: '/onboarding', title: 'Workspace Onboarding — Olho AI' };
    case '/admin':
      return { kind: 'app', view: 'chat', mode: 'studio', admin: true, path: '/admin', title: 'Admin Portal — Olho AI' };

    default:
      return { kind: 'unknown', path: pathname };
  }
}

export function pathForViewAndMode(view: View, mode: TranslationMode = 'studio'): string {
  switch (view) {
    case 'home':
      return '/';
    case 'about':
      return '/about';
    case 'useCases':
      return '/use-cases';
    case 'testimonials':
      return '/insights';
    case 'contact':
      return '/contact';
    case 'terms':
      return '/terms';
    case 'privacy':
      return '/privacy';
    case 'live':
      return '/live';
    case 'liveTranslate':
      return '/live-translate';
    case 'docAnalyzer':
      return '/documents';
    case 'researchPipeline':
      return '/research';
    case 'contracts':
      return '/contracts';
    case 'library':
      return '/library';
    case 'integrations':
      return '/integrations';
    case 'profile':
      return '/profile';
    case 'pricing':
      return '/pricing';
    case 'payment':
      return '/payment';
    case 'paymentSuccess':
      return '/payment-success';
    case 'onboarding':
      return '/onboarding';
    case 'chat':
    default:
      if (mode === 'meetings') return '/meetings';
      if (mode === 'email') return '/email';
      if (mode === 'transcriber') return '/transcriber';
      return '/studio';
  }
}

export function pathForAuthMode(authMode: AuthRouteMode, next?: string | null): string {
  const base =
    authMode === 'signup'
      ? '/signup'
      : authMode === 'forgot'
        ? '/forgot-password'
        : '/signin';
  const safeNext = sanitizeInternalNextPath(next);
  return safeNext ? `${base}?next=${encodeURIComponent(safeNext)}` : base;
}
