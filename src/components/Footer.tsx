import { useState, type FormEvent } from 'react';
import { Languages, Moon, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { UI_COPY } from '../i18n/translations';
import { apiRequest } from '../lib/api';

export function Footer() {
  const { navigate, theme, toggleTheme, locale, toggleLocale } = useApp();
  const copy = UI_COPY[locale];
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'done' | 'error'>('idle');
  const [errMsg, setErrMsg] = useState('');

  const handleSubscribe = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus('saving');
    setErrMsg('');
    try {
      await apiRequest('/api/newsletter', { method: 'POST', body: { email } });
      setStatus('done');
      setEmail('');
    } catch (err) {
      setStatus('error');
      setErrMsg(err instanceof Error ? err.message : 'Unable to subscribe.');
    }
  };

  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
      <div className="container-serenaire py-14 grid grid-cols-1 md:grid-cols-12 gap-10">
        <div className="md:col-span-4 space-y-3">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="font-display text-2xl font-semibold tracking-tight inline-block"
          >
            {copy.brand}
          </a>
          <p className="text-sm text-[var(--text-secondary)] max-w-sm leading-relaxed">
            {copy.footer.tagline}
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="btn-serenaire btn-serenaire-ghost !py-2 !px-3.5 text-xs"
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
              className="btn-serenaire btn-serenaire-ghost !py-2 !px-3.5 text-xs"
            >
              <Languages className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{locale === 'en' ? 'اردو' : 'English'}</span>
            </button>
          </div>
        </div>

        <div className="md:col-span-4 grid grid-cols-2 gap-6 text-sm">
          <div className="space-y-2.5">
            <p className="font-semibold text-[var(--text-primary)]">Discover</p>
            <ul className="space-y-2 text-[var(--text-secondary)]">
              <li>
                <a href="/explore" onClick={(e) => { e.preventDefault(); navigate('/explore'); }} className="hover:text-[var(--text-primary)]">
                  {copy.nav.explore}
                </a>
              </li>
              <li>
                <a href="/destinations" onClick={(e) => { e.preventDefault(); navigate('/destinations'); }} className="hover:text-[var(--text-primary)]">
                  {copy.nav.destinations}
                </a>
              </li>
              <li>
                <a href="/compare" onClick={(e) => { e.preventDefault(); navigate('/compare'); }} className="hover:text-[var(--text-primary)]">
                  {copy.nav.compare}
                </a>
              </li>
              <li>
                <a href="/about" onClick={(e) => { e.preventDefault(); navigate('/about'); }} className="hover:text-[var(--text-primary)]">
                  {copy.nav.about}
                </a>
              </li>
            </ul>
          </div>
          <div className="space-y-2.5">
            <p className="font-semibold text-[var(--text-primary)]">Portals</p>
            <ul className="space-y-2 text-[var(--text-secondary)]">
              <li>
                <a href="/account" onClick={(e) => { e.preventDefault(); navigate('/account'); }} className="hover:text-[var(--text-primary)]">
                  {copy.nav.account}
                </a>
              </li>
              <li>
                <a href="/owner" onClick={(e) => { e.preventDefault(); navigate('/owner'); }} className="hover:text-[var(--text-primary)]">
                  {copy.nav.owners}
                </a>
              </li>
              <li>
                <a href="/admin" onClick={(e) => { e.preventDefault(); navigate('/admin'); }} className="hover:text-[var(--text-primary)]">
                  {copy.nav.admin} Console
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="md:col-span-4">
          <p className="font-semibold text-sm text-[var(--text-primary)] mb-2">
            {copy.sections.newsletterTitle}
          </p>
          <form onSubmit={handleSubscribe} className="flex flex-col sm:flex-row gap-2.5 mt-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@domain.pk"
              aria-label="Email address for newsletter"
              className="flex-1 min-w-0 rounded-full border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={status === 'saving'}
              className="btn-serenaire btn-serenaire-primary !py-2.5 !px-5"
            >
              {status === 'saving' ? '...' : copy.sections.newsletterBtn}
            </button>
          </form>
          {status === 'done' && (
            <p className="text-xs text-[var(--accent)] mt-2">
              Subscribed to SERENAIRE valley dispatches.
            </p>
          )}
          {status === 'error' && <p className="text-xs text-red-600 mt-2">{errMsg}</p>}
        </div>
      </div>

      <div className="border-t border-[var(--border)]">
        <div className="container-serenaire py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
          <span>{copy.footer.copyright}</span>
          <span className="font-mono-tabular">PKR · EN / UR</span>
        </div>
      </div>
    </footer>
  );
}
