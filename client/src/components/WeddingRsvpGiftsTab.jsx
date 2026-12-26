import { useEffect, useState } from 'react';
import { Link2, Copy, RefreshCw, Gift, ArrowRightCircle, CheckCircle2, ExternalLink, Save } from 'lucide-react';
import { apiGet, apiPut, apiPost } from '../hooks/useApi';
import { useLanguage } from '../i18n';
import { useUi } from './UiProvider';

export default function WeddingRsvpGiftsTab({ guests = [], onRefresh }) {
  const { tr } = useLanguage();
  const { toast, confirm } = useUi();

  const [rsvp, setRsvp] = useState({
    rsvp_enabled: false,
    rsvp_token: null,
    rsvp_venue: '',
    rsvp_event_time: '',
    rsvp_message: ''
  });
  const [saving, setSaving] = useState(false);
  const [syncingId, setSyncingId] = useState(null);
  const [editingGiftId, setEditingGiftId] = useState(null);
  const [giftForm, setGiftForm] = useState({ gift_type: 'cash', gift_amount: '', gift_note: '' });

  useEffect(() => {
    apiGet('/api/wedding/rsvp-settings')
      .then((d) => {
        if (d.rsvp) setRsvp(d.rsvp);
      })
      .catch(() => {});
  }, []);

  const generalUrl = rsvp.rsvp_token ? `${window.location.origin}/rsvp/${rsvp.rsvp_token}` : '';

  const saveRsvpSettings = async (patch = {}) => {
    setSaving(true);
    try {
      const payload = { ...rsvp, ...patch };
      const data = await apiPut('/api/wedding/rsvp-settings', payload);
      setRsvp(data.rsvp);
      toast.success(tr('RSVP settings saved!', 'Pengaturan RSVP disimpan!'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = async () => {
    const ok = await confirm({
      title: tr('Regenerate RSVP Link?', 'Buat Ulang Tautan RSVP?'),
      message: tr(
        'The previous general RSVP link will stop working immediately.',
        'Tautan RSVP umum sebelumnya akan langsung tidak berlaku.'
      ),
      confirmText: tr('Regenerate', 'Buat Ulang'),
      danger: true
    });
    if (!ok) return;
    await saveRsvpSettings({ regenerate: true, rsvp_enabled: true });
  };

  const copyLink = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(tr('Link copied!', 'Tautan disalin!'));
    } catch {
      toast.error(tr('Could not copy link', 'Gagal menyalin tautan'));
    }
  };

  const openGiftEditor = (g) => {
    setEditingGiftId(g.id);
    setGiftForm({
      gift_type: g.gift_type && g.gift_type !== 'none' ? g.gift_type : 'cash',
      gift_amount: Number(g.gift_amount || 0) > 0 ? String(g.gift_amount) : '',
      gift_note: g.gift_note || ''
    });
  };

  const saveGift = async (guestId) => {
    try {
      await apiPut(`/api/wedding/guests/${guestId}`, {
        gift_type: giftForm.gift_type,
        gift_amount: parseInt(giftForm.gift_amount || '0', 10) || 0,
        gift_note: giftForm.gift_note
      });
      setEditingGiftId(null);
      toast.success(tr('Gift recorded!', 'Angpao/hadiah tersimpan!'));
      onRefresh?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const syncGiftToLedger = async (guestId) => {
    setSyncingId(guestId);
    try {
      await apiPost(`/api/wedding/guests/${guestId}/sync-gift`, {});
      toast.success(tr('Synced to Wedding Ledger as income!', 'Berhasil masuk ke Buku Kas Pernikahan!'));
      onRefresh?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSyncingId(null);
    }
  };

  const totalGiftAmount = guests.reduce((s, g) => s + Number(g.gift_amount || 0), 0);
  const cashCount = guests.filter((g) => g.gift_type === 'cash' || g.gift_type === 'transfer').length;
  const itemCount = guests.filter((g) => g.gift_type === 'item').length;
  const unsyncedCount = guests.filter((g) => Number(g.gift_amount || 0) > 0 && !g.gift_synced_tx_id).length;

  return (
    <div className="space-y-4">
      {/* General Digital RSVP Link Card */}
      <div className="card p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-pink-500/15 text-pink-400 flex items-center justify-center shrink-0">
              <Link2 size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                {tr('Shareable Digital RSVP', 'Tautan RSVP Digital')}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {tr('General event link + per-guest links inside Guest List', 'Tautan umum + tautan khusus tiap tamu di Daftar Tamu')}
              </p>
            </div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={Boolean(rsvp.rsvp_enabled)}
              onChange={(e) => saveRsvpSettings({ rsvp_enabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-700 rounded-full peer peer-checked:bg-pink-500 transition-colors after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
          </label>
        </div>

        {generalUrl && rsvp.rsvp_enabled && (
          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-black/30 border border-pink-400/20">
            <code className="text-[11px] text-pink-200 truncate flex-1 min-w-0">{generalUrl}</code>
            <button
              type="button"
              onClick={() => copyLink(generalUrl)}
              className="px-2.5 py-1.5 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 text-pink-200 text-[11px] font-semibold flex items-center gap-1"
            >
              <Copy size={12} />
              {tr('Copy', 'Salin')}
            </button>
            <a
              href={generalUrl}
              target="_blank"
              rel="noreferrer"
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300"
              title={tr('Preview RSVP page', 'Pratinjau halaman RSVP')}
            >
              <ExternalLink size={13} />
            </a>
            <button
              type="button"
              onClick={handleRegenerate}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300"
              title={tr('Regenerate link', 'Buat ulang tautan')}
            >
              <RefreshCw size={13} />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] text-zinc-400 font-medium">{tr('Venue / Location', 'Lokasi / Venue')}</label>
            <input
              type="text"
              value={rsvp.rsvp_venue}
              onChange={(e) => setRsvp((p) => ({ ...p, rsvp_venue: e.target.value }))}
              placeholder={tr('e.g. Grand Ballroom Jakarta', 'cth. Gedung Serbaguna Jakarta')}
              className="input-field mt-1 w-full text-xs"
            />
          </div>
          <div>
            <label className="text-[11px] text-zinc-400 font-medium">{tr('Event Time', 'Waktu Acara')}</label>
            <input
              type="text"
              value={rsvp.rsvp_event_time}
              onChange={(e) => setRsvp((p) => ({ ...p, rsvp_event_time: e.target.value }))}
              placeholder={tr('e.g. 08:00 – 14:00 WIB', 'cth. 08:00 – 14:00 WIB')}
              className="input-field mt-1 w-full text-xs"
            />
          </div>
        </div>
        <div>
          <label className="text-[11px] text-zinc-400 font-medium">{tr('Welcome Message', 'Pesan Pembuka')}</label>
          <textarea
            rows={2}
            value={rsvp.rsvp_message}
            onChange={(e) => setRsvp((p) => ({ ...p, rsvp_message: e.target.value }))}
            placeholder={tr('Share a warm note for your invited guests…', 'Tulis sapaan hangat untuk tamu undangan…')}
            className="input-field mt-1 w-full text-xs resize-none"
          />
        </div>
        <button
          type="button"
          onClick={() => saveRsvpSettings()}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-pink-500 hover:bg-pink-400 disabled:opacity-50 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
        >
          <Save size={13} />
          {saving ? tr('Saving…', 'Menyimpan…') : tr('Save RSVP Details', 'Simpan Info RSVP')}
        </button>
      </div>

      {/* Angpao & Wedding Gift Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className="card p-3.5 min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">{tr('Total Angpao', 'Total Angpao')}</p>
          <p className="text-base sm:text-lg font-extrabold text-emerald-400 tabular-nums whitespace-nowrap truncate mt-1">
            Rp {totalGiftAmount.toLocaleString('id-ID')}
          </p>
        </div>
        <div className="card p-3.5 min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">{tr('Gifts Logged', 'Tamu Beri Hadiah')}</p>
          <p className="text-base sm:text-lg font-extrabold text-white tabular-nums mt-1">
            {cashCount + itemCount} <span className="text-xs font-medium text-zinc-400">({itemCount} {tr('item', 'kado')})</span>
          </p>
        </div>
        <div className="card p-3.5 col-span-2 sm:col-span-1 min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">{tr('Not Yet Synced', 'Belum Disinkron')}</p>
          <p className="text-base sm:text-lg font-extrabold text-amber-300 tabular-nums mt-1">{unsyncedCount}</p>
        </div>
      </div>

      {/* Per-Guest Gift & Angpao List */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Gift size={16} className="text-pink-400" />
          <h4 className="text-sm font-bold text-white">{tr('Angpao & Gift Tracker', 'Catatan Angpao & Kado')}</h4>
        </div>

        {guests.length === 0 ? (
          <p className="text-xs text-zinc-500">{tr('Add guests in the Guest List sub-tab first.', 'Tambahkan tamu di sub-tab Daftar Tamu terlebih dahulu.')}</p>
        ) : (
          <div className="space-y-2">
            {guests.map((g) => {
              const amount = Number(g.gift_amount || 0);
              const isEditing = editingGiftId === g.id;
              return (
                <div key={g.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{g.name}</p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {g.gift_type && g.gift_type !== 'none'
                          ? `${g.gift_type === 'cash' ? tr('Cash / Angpao', 'Tunai / Angpao') : g.gift_type === 'transfer' ? 'Transfer' : tr('Physical Gift', 'Kado Fisik')}${amount > 0 ? ` · Rp ${amount.toLocaleString('id-ID')}` : ''}${g.gift_note ? ` · ${g.gift_note}` : ''}`
                          : tr('No gift recorded yet', 'Belum ada angpao / kado')}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {amount > 0 && (
                        g.gift_synced_tx_id ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                            <CheckCircle2 size={11} />
                            {tr('Synced', 'Tersinkron')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => syncGiftToLedger(g.id)}
                            disabled={syncingId === g.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[10px] font-semibold"
                          >
                            <ArrowRightCircle size={11} />
                            {tr('Sync Ledger', 'Masuk Kas')}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingGiftId(null) : openGiftEditor(g))}
                        className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200 text-[10px] font-semibold"
                      >
                        {isEditing ? tr('Cancel', 'Batal') : tr('Record Gift', 'Catat')}
                      </button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-white/5">
                      <select
                        value={giftForm.gift_type}
                        onChange={(e) => setGiftForm((p) => ({ ...p, gift_type: e.target.value }))}
                        className="input-field text-xs"
                      >
                        <option value="cash">{tr('Cash / Angpao', 'Tunai / Angpao')}</option>
                        <option value="transfer">Transfer</option>
                        <option value="item">{tr('Physical Gift', 'Kado Fisik')}</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        value={giftForm.gift_amount}
                        onChange={(e) => setGiftForm((p) => ({ ...p, gift_amount: e.target.value }))}
                        placeholder={tr('Amount (Rp)', 'Nominal (Rp)')}
                        className="input-field text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={giftForm.gift_note}
                        onChange={(e) => setGiftForm((p) => ({ ...p, gift_note: e.target.value }))}
                        placeholder={tr('Note / gift item', 'Catatan / jenis kado')}
                        className="input-field text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => saveGift(g.id)}
                        className="px-3 py-2 rounded-xl bg-pink-500 hover:bg-pink-400 text-zinc-950 text-xs font-bold"
                      >
                        {tr('Save', 'Simpan')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
