import { useState } from 'react';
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
        setError('Cannot reach the server. Please verify your internet connection, or check if your domain/host is currently active.');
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
      setForgotMsg(res.message || 'Kode verifikasi telah dikirim ke email Anda.');
      setMode('verify');
    } catch (err) {
      setError(err.message || 'Gagal mengirim kode verifikasi.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e) => {
    e.preventDefault();
    if (!resetCode.trim() || !newPassword || loading) return;

    if (newPassword.length < 6) {
      setError('Password baru minimal 6 karakter.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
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
      setForgotMsg(res.message || 'Password berhasil diubah! Silakan login.');
      setUsername(identifier.trim());
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setConfirmPassword('');
      setMode('login');
    } catch (err) {
      setError(err.message || 'Gagal mereset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{
      background: 'linear-gradient(135deg, #fce7f3 0%, #f5f0ff 50%, #f0fdf8 100%)'
    }}>
      {/* Decorative blobs */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full opacity-30 animate-pulse-soft" style={{
          background: 'radial-gradient(circle, #f9a8d4 0%, transparent 70%)'
        }} />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full opacity-30 animate-pulse-soft" style={{
          background: 'radial-gradient(circle, #c084fc 0%, transparent 70%)',
          animationDelay: '1s'
        }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full opacity-10" style={{
          background: 'radial-gradient(circle, #818cf8 0%, transparent 70%)'
        }} />
      </div>

      <div className="w-full max-w-md relative z-10">
        {/* Logo */}
        <div className="text-center mb-8 animate-slide-up">
          <img 
            src="/app-icon.jpg" 
            alt="Ours Logo" 
            className="w-20 h-20 rounded-2xl mx-auto mb-4 object-cover shadow-lg"
          />
          <h1 className="text-3xl font-bold bg-gradient-to-r from-pink-400 via-purple-400 to-indigo-400 bg-clip-text text-transparent">
            Ours
          </h1>
          <p className="text-gray-500 mt-1 text-sm">A private space for two ✨</p>
        </div>

        {/* Card */}
        <div className="glass-card p-6 sm:p-8 animate-slide-up text-white shadow-2xl" style={{ animationDelay: '0.1s' }}>
          {mode === 'login' && (
            <>
              <h2 className="text-xl font-semibold text-center mb-6 text-white">Welcome Back</h2>

              {forgotMsg && (
                <div className="mb-4 p-3 rounded-xl bg-green-50 border border-green-200 text-green-700 text-sm animate-fade-in">
                  ✅ {forgotMsg}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-username" className="text-sm font-medium text-gray-600 mb-1.5 block">Username or Email</label>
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
                    <label htmlFor="login-password" className="text-sm font-medium text-gray-600">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setForgotMsg('');
                        setIdentifier(username);
                        setMode('forgot');
                      }}
                      className="text-xs font-medium text-purple-600 hover:text-purple-800 hover:underline"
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
                  <div className="p-3 rounded-xl bg-red-50 border border-red-100 text-red-600 text-sm animate-fade-in">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!username.trim() || !password || loading}
                  className="btn-primary w-full py-3 text-base disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg, #f9a8d4, #c084fc)' }}
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="spinner !w-5 !h-5 !border-white/30 !border-t-white" />
                      Logging in...
                    </span>
                  ) : 'Log In'}
                </button>
              </form>
            </>
          )}

          {mode === 'forgot' && (
            <>
              <h2 className="text-xl font-semibold text-center mb-2">Forgot Password</h2>
              <p className="text-xs text-gray-500 text-center mb-6">
                Masukkan username atau email akun Anda. Kode verifikasi 6 digit akan dikirimkan ke email yang terdaftar.
              </p>

              <form onSubmit={handleRequestResetCode} className="space-y-4">
                <div>
                  <label htmlFor="forgot-identifier" className="text-sm font-medium text-gray-600 mb-1.5 block">
                    Username atau Email
                  </label>
                  <input
                    id="forgot-identifier"
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Contoh: hafi atau email@domain.com"
                    className="input-field"
                    autoFocus
                    required
                  />
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-100 text-red-600 text-sm animate-fade-in">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!identifier.trim() || loading}
                  className="btn-primary w-full py-3 text-base disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg, #f9a8d4, #c084fc)' }}
                >
                  {loading ? 'Mengirim Kode...' : 'Kirim Kode ke Email'}
                </button>

                <div className="flex items-center justify-between pt-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setForgotMsg('');
                      setMode('login');
                    }}
                    className="text-gray-500 hover:text-gray-800 font-medium"
                  >
                    ← Kembali ke Login
                  </button>
                  {identifier.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setMode('verify');
                      }}
                      className="text-purple-600 hover:underline font-medium"
                    >
                      Sudah punya kode?
                    </button>
                  )}
                </div>
              </form>
            </>
          )}

          {mode === 'verify' && (
            <>
              <h2 className="text-xl font-semibold text-center mb-2">Reset Password</h2>
              {forgotMsg ? (
                <div className="mb-4 p-3 rounded-xl bg-green-50 border border-green-200 text-green-700 text-xs text-center animate-fade-in">
                  📧 {forgotMsg}
                </div>
              ) : (
                <p className="text-xs text-gray-500 text-center mb-4">
                  Masukkan kode 6 digit yang dikirim ke email Anda beserta password baru.
                </p>
              )}

              <form onSubmit={handleResetPasswordSubmit} className="space-y-3.5">
                <div>
                  <label className="text-xs font-medium text-gray-600 mb-1 block">Kode Verifikasi (6 Digit)</label>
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
                  <label className="text-xs font-medium text-gray-600 mb-1 block">Password Baru</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="input-field"
                    minLength={6}
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-600 mb-1 block">Konfirmasi Password Baru</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi password baru"
                    className="input-field"
                    minLength={6}
                    required
                  />
                </div>

                {error && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-100 text-red-600 text-sm animate-fade-in">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={resetCode.length !== 6 || !newPassword || !confirmPassword || loading}
                  className="btn-primary w-full py-3 text-base disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg, #f9a8d4, #c084fc)' }}
                >
                  {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
                </button>

                <div className="flex items-center justify-between pt-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('forgot');
                    }}
                    className="text-gray-500 hover:text-gray-800 font-medium"
                  >
                    ← Kirim ulang kode
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setForgotMsg('');
                      setMode('login');
                    }}
                    className="text-gray-500 hover:text-gray-800 font-medium"
                  >
                    Ke halaman Login
                  </button>
                </div>
              </form>
            </>
          )}
        </div>

        <p className="text-center text-xs text-gray-400 mt-6 animate-fade-in" style={{ animationDelay: '0.3s' }}>
          This is a private space. Only invited accounts can log in.
        </p>
      </div>
    </div>
  );
}
