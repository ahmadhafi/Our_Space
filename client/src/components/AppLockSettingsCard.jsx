import { useState } from 'react';
import { Lock, ShieldCheck, Check, Trash2 } from 'lucide-react';
import { useLanguage } from '../i18n';
import { useUi } from './UiProvider';
import {
  getAppLockConfig,
  enableAppLock,
  updateAppLockTimeout,
  disableAppLock
} from '../utils/appLock';

export default function AppLockSettingsCard() {
  const { tr } = useLanguage();
  const { toast, confirm } = useUi();

  const [cfg, setCfg] = useState(() => getAppLockConfig());
  const [setupOpen, setSetupOpen] = useState(false);
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [timeoutMs, setTimeoutMs] = useState(() => cfg?.timeoutMs ?? 60000);
  const [saving, setSaving] = useState(false);

  const handleSavePin = async (e) => {
    e.preventDefault();
    const clean1 = pin1.replace(/\D/g, '');
    const clean2 = pin2.replace(/\D/g, '');
    if (clean1.length < 4 || clean1.length > 6) {
      toast.error(tr('PIN must be 4 to 6 digits', 'PIN harus 4 sampai 6 angka'));
      return;
    }
    if (clean1 !== clean2) {
      toast.error(tr('PIN confirmation does not match', 'Konfirmasi PIN tidak cocok'));
      return;
    }
    setSaving(true);
    try {
      const next = await enableAppLock(clean1, timeoutMs);
      setCfg(next);
      setSetupOpen(false);
      setPin1('');
      setPin2('');
      toast.success(tr('App Lock PIN enabled on this device!', 'Kunci PIN aktif di perangkat ini!'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleChangeTimeout = (ms) => {
    setTimeoutMs(ms);
    if (cfg?.enabled) {
      updateAppLockTimeout(ms);
      setCfg(getAppLockConfig());
      toast.success(tr('Auto-lock timer updated', 'Waktu kunci otomatis diperbarui'));
    }
  };

  const handleDisable = async () => {
    const ok = await confirm({
      title: tr('Disable App Lock PIN?', 'Matikan Kunci PIN Aplikasi?'),
      message: tr(
        'Anyone with access to this phone will be able to open Ours without entering a PIN.',
        'Siapa pun yang memegang HP ini bisa langsung membuka Ours tanpa memasukkan PIN.'
      ),
      confirmText: tr('Disable PIN', 'Matikan PIN'),
      danger: true
    });
    if (!ok) return;
    disableAppLock();
    setCfg(null);
    setSetupOpen(false);
    toast.info(tr('App Lock PIN disabled', 'Kunci PIN dimatikan'));
  };

  const enabled = Boolean(cfg?.enabled);

  return (
    <div className="bg-[#181818] rounded-3xl p-5 border border-white/10 space-y-3.5 text-white shadow-lg">
      <div className="flex items-center justify-between pb-2 border-b border-white/5 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" style={{ color: 'var(--color-accent)' }} />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-sm text-white truncate">
              {tr('App Lock PIN (This Device)', 'Kunci PIN Aplikasi (Perangkat Ini)')}
            </h3>
            <p className="text-[11px] text-gray-400 truncate">
              {tr(
                'Extra privacy lock on this phone only (4–6 digits)',
                'Privasi ekstra khusus di HP ini saja (4–6 angka)'
              )}
            </p>
          </div>
        </div>
        <span
          className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium shrink-0 ${
            enabled
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
              : 'bg-white/10 text-gray-400'
          }`}
        >
          {enabled ? tr('Active', 'Aktif') : tr('Off', 'Nonaktif')}
        </span>
      </div>

      {enabled && !setupOpen && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-zinc-400">{tr('Auto-lock after leaving app', 'Kunci otomatis saat pindah aplikasi')}</span>
            <div className="flex items-center gap-1">
              {[
                { ms: 0, label: tr('Now', 'Langsung') },
                { ms: 60000, label: tr('1m', '1 mnt') },
                { ms: 300000, label: tr('5m', '5 mnt') }
              ].map((opt) => (
                <button
                  key={opt.ms}
                  type="button"
                  onClick={() => handleChangeTimeout(opt.ms)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    (cfg?.timeoutMs ?? 60000) === opt.ms
                      ? 'bg-white/15 text-white'
                      : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setPin1('');
                setPin2('');
                setSetupOpen(true);
              }}
              className="btn-secondary flex-1 text-xs py-2"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{tr('Change PIN', 'Ubah PIN')}</span>
            </button>
            <button
              type="button"
              onClick={handleDisable}
              className="btn-secondary text-xs py-2 px-3 text-rose-400 border-rose-500/30 hover:bg-rose-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{tr('Turn Off', 'Matikan')}</span>
            </button>
          </div>
        </div>
      )}

      {!enabled && !setupOpen && (
        <button
          type="button"
          onClick={() => {
            setPin1('');
            setPin2('');
            setSetupOpen(true);
          }}
          className="btn-secondary w-full text-xs py-2.5"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>{tr('Set Up 4–6 Digit PIN', 'Atur PIN 4–6 Angka')}</span>
        </button>
      )}

      {setupOpen && (
        <form onSubmit={handleSavePin} className="space-y-3 pt-1 animate-fade-in">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">
                {tr('New PIN (4–6 digits)', 'PIN Baru (4–6 angka)')}
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                required
                value={pin1}
                onChange={(e) => setPin1(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••"
                className="input-field text-sm tracking-[0.35em] text-center"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">
                {tr('Confirm PIN', 'Konfirmasi PIN')}
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                required
                value={pin2}
                onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••"
                className="input-field text-sm tracking-[0.35em] text-center"
              />
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSetupOpen(false)}
              className="btn-secondary flex-1 text-xs py-2"
            >
              {tr('Cancel', 'Batal')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary flex-1 text-xs py-2 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? tr('Saving…', 'Menyimpan…') : tr('Save PIN', 'Simpan PIN')}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
