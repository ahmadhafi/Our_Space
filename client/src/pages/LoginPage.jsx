import { useState } from 'react';
import { FloatingHearts } from '../components/LoveAnimations';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { apiPost } from '../hooks/useApi';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Forgot Password / Reset Password state
  const [mode, setMode] = useState('login'); // 'login' | 'forgot' | 'verify'
  const [identifier, setIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [forgotMsg, setForgotMsg] = useState('');

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password || loading) return;

    setLoading(true);
    setError('');

    try {
      await login(username.trim(), password);
      navigate('/');
    } catch (err) {
      const msg = err.message || '';
      if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('Load failed')) {
        setError('Cannot reach the server. Please verify your internet connection.');
      } else {
        setError(msg || 'Login failed');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRequestResetCode = async (e) => {
    e.preventDefault();
    if (!identifier.trim() || loading) return;

    setLoading(true);
    setError('');
    setForgotMsg('');

    try {
      const res = await apiPost('/api/auth/forgot-password', { identifier: identifier.trim() });
      setForgotMsg(res.message || 'Verification code sent to your email.');
      setMode('verify');
    } catch (err) {
      setError(err.message || 'Failed to send verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    if (!resetCode.trim() || !newPassword || loading) return;

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Password confirmation does not match.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await apiPost('/api/auth/reset-password', {
        identifier: identifier.trim(),
        code: resetCode.trim(),
        newPassword
      });
      setForgotMsg(res.message || 'Password updated! Please log in.');
      setUsername(identifier.trim());
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setConfirmPassword('');
      setMode('login');
    } catch (err) {
      setError(err.message || 'Failed to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#09090b] relative overflow-hidden">
      {/* Subtle warm editorial ambient glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div
          className="absolute -top-32 -left-24 w-96 h-96 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #f472b6 0%, transparent 70%)' }}
        />
        <div
          className="absolute -bottom-32 -right-24 w-96 h-96 rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #a78bfa 0%, transparent 70%)' }}
        />
      </div>

      <FloatingHearts count={6} />
      <div className="w-full max-w-md relative z-10">
        {/* Brand */}
        <div className="text-center mb-8 animate-slide-up">
          <img
            src="/app-icon.jpg"
            alt="Our Space"
            className="w-16 h-16 rounded-2xl mx-auto mb-4 object-cover border border-white/10 shadow-2xl"
          />
          <h1 className="text-3xl font-bold tracking-tight text-zinc-100">
            Our Space
          </h1>
          <p className="text-zinc-400 mt-1 text-sm">A private space for two</p>
        </div>

        {/* Card */}
        <div className="app-card p-6 sm:p-8 animate-slide-up" style={{ animationDelay: '0.08s' }}>
          {mode === 'login' && (
            <>
              <h2 className="text-lg font-semibold text-center mb-6 text-zinc-100">Welcome Back</h2>

              {forgotMsg && (
                <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs animate-fade-in">
                  ✅ {forgotMsg}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-username" className="text-xs font-medium text-zinc-400 mb-1.5 block">
                    Username or Email
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username or email"
                    className="input-field"
                    autoComplete="username"
                    autoFocus
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="text-xs font-medium text-zinc-400">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setForgotMsg('');
                        setIdentifier(username);
                        setMode('forgot');
                      }}
                      className="text-xs font-medium hover:underline"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    id="login-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="input-field"
                    autoComplete="current-password"
                    required
                  />
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs animate-fade-in">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!username.trim() || !password || loading}
                  className="btn-primary w-full py-3 text-sm disabled:opacity-50"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="spinner !w-4 !h-4 !border-[#09090b]/30 !border-t-[#09090b]" />
                      Logging in...
                    </span>
                  ) : 'Log In'}
                </button>
              </form>
            </>
          )}

          {mode === 'forgot' && (
            <>
              <h2 className="text-lg font-semibold text-center mb-1.5 text-zinc-100">Forgot Password</h2>
              <p className="text-xs text-zinc-400 text-center mb-6">
                Enter your username or email. A 6-digit verification code will be sent to your registered email.
              </p>

              <form onSubmit={handleRequestResetCode} className="space-y-4">
                <div>
                  <label htmlFor="forgot-identifier" className="text-xs font-medium text-zinc-400 mb-1.5 block">
                    Username or Email
                  </label>
                  <input
                    id="forgot-identifier"
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g. hafi or email@domain.com"
                    className="input-field"
                    autoFocus
                    required
                  />
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs animate-fade-in">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!identifier.trim() || loading}
                  className="btn-primary w-full py-3 text-sm disabled:opacity-50"
                >
                  {loading ? 'Sending Code...' : 'Send Code to Email'}
                </button>

                <div className="flex items-center justify-between pt-2 text-xs">
                  <button
                    type="button"
                    onClick={() => { setError(''); setForgotMsg(''); setMode('login'); }}
                    className="text-zinc-400 hover:text-zinc-200 font-medium"
                  >
                    ← Back to Login
                  </button>
                  {identifier.trim() && (
                    <button
                      type="button"
                      onClick={() => { setError(''); setMode('verify'); }}
                      className="font-medium hover:underline"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      Already have a code?
                    </button>
                  )}
                </div>
              </form>
            </>
          )}

          {mode === 'verify' && (
            <>
              <h2 className="text-lg font-semibold text-center mb-2 text-zinc-100">Reset Password</h2>
              {forgotMsg ? (
                <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs text-center animate-fade-in">
                  📧 {forgotMsg}
                </div>
              ) : (
                <p className="text-xs text-zinc-400 text-center mb-4">
                  Enter the 6-digit code sent to your email along with your new password.
                </p>
              )}

              <form onSubmit={handleResetPasswordSubmit} className="space-y-3.5">
                <div>
                  <label className="text-xs font-medium text-zinc-400 mb-1 block">Verification Code (6 Digits)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="input-field text-center font-mono text-lg tracking-widest"
                    autoFocus
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-400 mb-1 block">New Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="input-field"
                    minLength={6}
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-zinc-400 mb-1 block">Confirm New Password</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="input-field"
                    minLength={6}
                    required
                  />
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs animate-fade-in">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={resetCode.length !== 6 || !newPassword || !confirmPassword || loading}
                  className="btn-primary w-full py-3 text-sm disabled:opacity-50"
                >
                  {loading ? 'Saving...' : 'Save New Password'}
                </button>

                <div className="flex items-center justify-between pt-2 text-xs">
                  <button
                    type="button"
                    onClick={() => { setError(''); setMode('forgot'); }}
                    className="text-zinc-400 hover:text-zinc-200 font-medium"
                  >
                    ← Resend code
                  </button>
                  <button
                    type="button"
                    onClick={() => { setError(''); setForgotMsg(''); setMode('login'); }}
                    className="text-zinc-400 hover:text-zinc-200 font-medium"
                  >
                    Back to Login
                  </button>
                </div>
              </form>
            </>
          )}
        </div>

        <p className="text-center text-xs text-zinc-600 mt-6 animate-fade-in" style={{ animationDelay: '0.2s' }}>
          This is a private space. Only invited accounts can log in.
        </p>
      </div>
    </div>
  );
}
