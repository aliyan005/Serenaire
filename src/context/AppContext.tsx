import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiRequest } from '../lib/api';
import { getSupabaseBrowserClient } from '../lib/supabase/client';
import type { Locale } from '../i18n/translations';
import type { HotelDto, UserProfile } from '../types/api';

interface AppContextValue {
  path: string;
  searchQuery: string;
  navigate: (to: string) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  locale: Locale;
  toggleLocale: () => void;
  token: string | null;
  user: UserProfile | null;
  setSession: (token: string | null, user: UserProfile | null) => void;
  logout: () => void;
  compareList: HotelDto[];
  toggleCompare: (hotel: HotelDto) => void;
  clearCompare: () => void;
  savedIds: string[];
  toggleSaved: (hotelId: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [fullPath, setFullPath] = useState<string>(
    () => window.location.pathname + window.location.search
  );
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [locale, setLocale] = useState<Locale>('en');
  // Session token kept strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [compareList, setCompareList] = useState<HotelDto[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('lang', locale);
    document.documentElement.setAttribute('dir', locale === 'ur' ? 'rtl' : 'ltr');
  }, [locale]);

  useEffect(() => {
    const onPopState = () => {
      setFullPath(window.location.pathname + window.location.search);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;
    const syncToken = async (accessToken: string | undefined) => {
      if (!accessToken || !active) return;
      try {
        const res = await apiRequest<{ user: UserProfile }>('/api/auth/me', {
          token: accessToken,
        });
        if (active) {
          setToken(accessToken);
          setUser(res.user);
        }
      } catch {
        // Ignore stale Supabase session if backend rejects
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.access_token) {
        void syncToken(data.session.access_token);
      }
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setToken(null);
        setUser(null);
        setSavedIds([]);
      } else if (event === 'PASSWORD_RECOVERY') {
        if (session?.access_token) {
          void syncToken(session.access_token);
        }
        window.history.pushState({}, '', '/reset-password');
        setFullPath('/reset-password');
      } else if (session?.access_token) {
        void syncToken(session.access_token);
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const navigate = (to: string) => {
    if (to === fullPath) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    window.history.pushState({}, '', to);
    setFullPath(to);
    window.scrollTo({ top: 0 });
  };

  const setSession = (nextToken: string | null, nextUser: UserProfile | null) => {
    setToken(nextToken);
    setUser(nextUser);
    if (!nextToken) {
      setSavedIds([]);
    }
  };

  const logout = () => {
    setSession(null, null);
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      void supabase.auth.signOut();
    }
  };

  const toggleCompare = (hotel: HotelDto) => {
    setCompareList((prev) => {
      const exists = prev.some((h) => h.id === hotel.id);
      if (exists) {
        return prev.filter((h) => h.id !== hotel.id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), hotel];
      }
      return [...prev, hotel];
    });
  };

  const clearCompare = () => setCompareList([]);

  const toggleSaved = async (hotelId: string) => {
    if (!token) {
      navigate('/account');
      return;
    }
    const res = await apiRequest<{ savedHotelIds: string[] }>(
      `/api/customer/saved-hotels/${encodeURIComponent(hotelId)}`,
      { method: 'POST', token }
    );
    setSavedIds(res.savedHotelIds);
  };

  const [pathname, search = ''] = fullPath.split('?');

  return (
    <AppContext.Provider
      value={{
        path: pathname || '/',
        searchQuery: search ? `?${search}` : '',
        navigate,
        theme,
        toggleTheme: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')),
        locale,
        toggleLocale: () => setLocale((l) => (l === 'en' ? 'ur' : 'en')),
        token,
        user,
        setSession,
        logout,
        compareList,
        toggleCompare,
        clearCompare,
        savedIds,
        toggleSaved,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
