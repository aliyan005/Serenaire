import { useState } from 'react';
import { Languages, Menu, Moon, Sun, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { UI_COPY } from '../i18n/translations';

export function Navbar() {
  const { path, navigate, locale, toggleLocale, theme, toggleTheme, user, compareList } =
    useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const copy = UI_COPY[locale];

  const links = [
    { href: '/explore', label: copy.nav.explore },
    { href: '/destinations', label: copy.nav.destinations },
    {
      href: '/compare',
      label:
        compareList.length > 0
          ? `${copy.nav.compare} (${compareList.length})`
          : copy.nav.compare,
    },
    { href: '/owner', label: copy.nav.owners },
    { href: '/about', label: copy.nav.about },
  ];

  const go = (to: string) => {
    setMobileOpen(false);
    navigate(to);
  };

  return (
    <header className="site-header">
      <div className="container-serenaire h-full flex items-center justify-between gap-3 sm:gap-6">
        {/* Zone 1: Brand Title */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            go('/');
          }}
          className="font-display text-lg sm:text-xl font-semibold tracking-tight whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <svg width="22" height="14" viewBox="0 0 28 18" fill="none" aria-hidden="true">
            <path
              d="M2 16L10.5 3L16 11.5L19.5 6.5L26 16H2Z"
              stroke="var(--accent)"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
          <span>{copy.brand}</span>
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden lg:flex items-center gap-7 text-sm font-medium">
          {links.map((item) => {
            const active =
              path === item.href ||
              (item.href !== '/' && path.startsWith(`${item.href}/`));
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  go(item.href);
                }}
                className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 border-b ${
                  active
                    ? 'text-[var(--text-primary)] border-[var(--accent)]'
                    : 'text-[var(--text-secondary)] border-transparent hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Sign In / Sign Up or Account Action + Mobile Menu Trigger */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {user ? (
            <a
              href="/account"
              onClick={(e) => {
                e.preventDefault();
                go('/account');
              }}
              className="btn-serenaire btn-serenaire-primary !px-3.5 !py-2 text-xs sm:!px-5 sm:!py-2.5 sm:text-sm"
            >
              {copy.nav.account}
            </a>
          ) : (
            <>
              <a
                href="/signin"
                onClick={(e) => {
                  e.preventDefault();
                  go('/signin');
                }}
                className="btn-serenaire btn-serenaire-ghost !px-3 !py-2 text-xs sm:!px-4 sm:!py-2.5 sm:text-sm"
              >
                {copy.nav.signIn}
              </a>
              <a
                href="/signup"
                onClick={(e) => {
                  e.preventDefault();
                  go('/signup');
                }}
                className="btn-serenaire btn-serenaire-primary !px-3.5 !py-2 text-xs sm:!px-4 sm:!py-2.5 sm:text-sm"
              >
                {copy.nav.signUp}
              </a>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="icon-btn lg:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-tinted)] max-h-[calc(100dvh-64px)] overflow-y-auto px-5 py-4 flex flex-col gap-2">
          {links.map((item) => {
            const active =
              path === item.href ||
              (item.href !== '/' && path.startsWith(`${item.href}/`));
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  go(item.href);
                }}
                className={`py-2.5 text-base font-medium border-b border-[var(--border)] flex items-center justify-between ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                }`}
              >
                <span>{item.label}</span>
              </a>
            );
          })}

          <div className="pt-3 flex items-center gap-2.5">
            {!user && (
              <>
                <button
                  type="button"
                  onClick={() => go('/signin')}
                  className="btn-serenaire btn-serenaire-ghost !py-2 !px-3.5 text-xs flex-1"
                >
                  {copy.nav.signIn}
                </button>
                <button
                  type="button"
                  onClick={() => go('/signup')}
                  className="btn-serenaire btn-serenaire-primary !py-2 !px-3.5 text-xs flex-1"
                >
                  {copy.nav.signUp}
                </button>
              </>
            )}
          </div>

          <div className="pt-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="btn-serenaire btn-serenaire-ghost !py-2 !px-3.5 text-xs flex-1"
            >
              {theme === 'light' ? (
                <>
                  <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Dark</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Light</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={toggleLocale}
              className="btn-serenaire btn-serenaire-ghost !py-2 !px-3.5 text-xs flex-1"
            >
              <Languages className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{locale === 'en' ? 'اردو' : 'English'}</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
