import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Lock, Delete, ShieldCheck, LogOut } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../i18n';
import { getAppLockConfig, verifyAppLockPin, disableAppLock } from '../utils/appLock';

export default function AppLockGate() {
  const { user, logout } = useAuth();
  const { tr } = useLanguage();

  const [config, setConfig] = useState(() => getAppLockConfig());
  const [locked, setLocked] = useState(() => Boolean(getAppLockConfig()?.enabled));
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [shaking, setShaking] = useState(false);
  const hiddenAtRef = useRef(null);

  useEffect(() => {
    const sync = () => {
      const next = getAppLockConfig();
      setConfig(next);
      if (!next?.enabled) {
        setLocked(false);
        setPin('');
        setErrorMsg('');
      }
    };
    window.addEventListener('ourspace-applock-changed', sync);
    return () => window.removeEventListener('ourspace-applock-changed', sync);
  }, []);

  useEffect(() => {
    if (!user || !config?.enabled) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        const hiddenAt = hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (hiddenAt !== null) {
          const elapsed = Date.now() - hiddenAt;
          if (elapsed >= (config.timeoutMs ?? 60000)) {
            setLocked(true);
            setPin('');
            setErrorMsg('');
          }
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [user, config?.enabled, config?.timeoutMs]);

  if (!user || !config?.enabled || !locked) return null;

  const targetLen = config.length || 4;

  const handleDigit = async (digit) => {
    if (pin.length >= targetLen) return;
    const nextPin = pin + digit;
    setPin(nextPin);
    setErrorMsg('');

    if (nextPin.length === targetLen) {
      const ok = await verifyAppLockPin(nextPin);
      if (ok) {
        setLocked(false);
        setPin('');
      } else {
        setShaking(true);
        setErrorMsg(tr('Wrong PIN, try again', 'PIN salah, coba lagi'));
        setTimeout(() => {
          setShaking(false);
          setPin('');
        }, 420);
      }
    }
  };

  const handleBackspace = () => {
    setPin((p) => p.slice(0, -1));
    setErrorMsg('');
  };

  const handleForgotPinLogout = async () => {
    disableAppLock();
    setLocked(false);
    await logout();
  };

  return createPortal(
    <div className="fixed inset-0 z-[200] bg-[#09090b] flex flex-col items-center justify-center p-6 select-none">
      <div className="w-full max-w-xs flex flex-col items-center text-center space-y-6">
        <div
          className="w-16 h-16 rounded-3xl flex items-center justify-center border shadow-xl"
          style={{
            background: 'var(--color-accent-light)',
            borderColor: 'var(--color-accent-border)',
            color: 'var(--color-accent)'
          }}
        >
          <Lock className="w-7 h-7" />
        </div>

        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white">Ours</h2>
          <p className="text-xs text-zinc-400">
            {tr('Enter your PIN to unlock', 'Masukkan PIN untuk membuka aplikasi')}
          </p>
        </div>

        {/* PIN Dots */}
        <div className={`flex items-center gap-3 py-1 transition-transform ${shaking ? 'translate-x-2' : ''}`}>
          {Array.from({ length: targetLen }).map((_, i) => (
            <span
              key={i}
              className={`w-3.5 h-3.5 rounded-full border transition-all ${
                i < pin.length
                  ? 'scale-110 border-transparent'
                  : 'border-white/25 bg-white/[0.04]'
              }`}
              style={i < pin.length ? { background: 'var(--color-accent)' } : undefined}
            />
          ))}
        </div>

        <div className="h-4">
          {errorMsg && <p className="text-xs font-medium text-rose-400">{errorMsg}</p>}
        </div>

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-3 w-full max-w-[260px]">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handleDigit(d)}
              className="h-14 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-xl font-bold text-white border border-white/[0.08] transition-all"
            >
              {d}
            </button>
          ))}
          <div className="h-14 flex items-center justify-center text-zinc-600">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] active:scale-95 text-xl font-bold text-white border border-white/[0.08] transition-all"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="h-14 rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] active:scale-95 text-zinc-300 flex items-center justify-center border border-white/[0.06] transition-all"
            aria-label={tr('Delete digit', 'Hapus angka')}
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleForgotPinLogout}
          className="pt-2 inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{tr('Forgot PIN? Sign out & reset', 'Lupa PIN? Keluar & reset PIN')}</span>
        </button>
      </div>
    </div>,
    document.body
  );
}
