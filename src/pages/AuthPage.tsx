import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { supabaseConfigurationError } from '../lib/supabase';

interface AuthPageProps {
  onSkip: () => void;
}

export function AuthPage({ onSkip }: AuthPageProps) {
  const { signIn, signUp, isOnline } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      setLoading(false);
      return;
    }

    const result = mode === 'signin'
      ? await signIn(email, password)
      : await signUp(email, password);

    if (result.error) {
      setError(result.error);
    } else if (mode === 'signup') {
      setSuccess('Account created! Check your email to confirm, then sign in.');
      setMode('signin');
    }

    setLoading(false);
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-header">
          <h1 className="auth-header__title">
            Health<span className="auth-header__accent">Sync</span>
          </h1>
          <p className="text-muted">
            {mode === 'signin' ? 'Sign in to sync your health data' : 'Create your account'}
          </p>
        </div>

        <div className="glass-card">
          {!isOnline && (
            <div className="auth-warning" role={supabaseConfigurationError ? 'alert' : undefined}>
              {supabaseConfigurationError ?? <>Supabase is not configured. Add your project URL and anon key to <code>.env</code> to enable cloud sync.</>}
            </div>
          )}

          <form onSubmit={handleSubmit} className="form-group">
            <div>
              <label htmlFor="email" className="form-label">Email</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="glass-input"
                placeholder="you@example.com"
                required
                autoComplete="email"
              />
            </div>

            <div>
              <label htmlFor="password" className="form-label">Password</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="glass-input"
                placeholder="••••••••"
                required
                minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              />
            </div>

            {error && (
              <div className="auth-error">{error}</div>
            )}

            {success && (
              <div className="auth-success">{success}</div>
            )}

            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !isOnline}
            >
              {loading ? 'Loading...' : mode === 'signin' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div className="auth-toggle">
            {mode === 'signin' ? (
              <p>
                Don't have an account?{' '}
                <button
                  onClick={() => { setMode('signup'); setError(''); setSuccess(''); }}
                  className="auth-toggle__link"
                >
                  Sign up
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{' '}
                <button
                  onClick={() => { setMode('signin'); setError(''); setSuccess(''); }}
                  className="auth-toggle__link"
                >
                  Sign in
                </button>
              </p>
            )}
          </div>
        </div>

        <div className="auth-skip">
          <button
            onClick={onSkip}
            className="auth-skip__btn"
          >
            Continue without account (local only)
          </button>
        </div>
      </div>
    </div>
  );
}
