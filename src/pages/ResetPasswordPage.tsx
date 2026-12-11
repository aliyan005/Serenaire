import { useState, type FormEvent } from 'react';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { updateAccountPassword } from '../lib/authClient';

export function ResetPasswordPage() {
  const { navigate } = useApp();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await updateAccountPassword(password);
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update password. Please request a new reset link.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="pt-28 pb-20 container-serenaire max-w-md">
      <div className="surface-card p-6 sm:p-8 shadow-[var(--shadow-tinted)]">
        <div className="flex items-center gap-2 text-xs text-[var(--accent)] font-medium mb-2">
          <KeyRound className="w-4 h-4" aria-hidden="true" />
          <span>Account Recovery</span>
        </div>
        <h1 className="font-display text-3xl font-semibold">Set New Password</h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Choose a strong password for your SERENAIRE account.
        </p>

        {done ? (
          <div className="mt-6 space-y-4">
            <div className="p-4 rounded-[8px] bg-[var(--surface-sage)] text-sm flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
              <span>Your password has been updated. You can now continue to your account.</span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/account')}
              className="btn-serenaire btn-serenaire-primary w-full"
            >
              Go to Account
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New Password (min. 8 characters)"
              className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm New Password"
              className="w-full rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
            />
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="btn-serenaire btn-serenaire-primary w-full"
            >
              {loading ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
