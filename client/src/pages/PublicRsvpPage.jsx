import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Heart, Calendar, Clock, MapPin, CheckCircle2, XCircle, Users, Globe } from 'lucide-react';

export default function PublicRsvpPage() {
  const { token } = useParams();
  const [lang, setLang] = useState('id');
  const tr = (en, id) => (lang === 'id' ? id : en);
  const locale = lang === 'id' ? 'id-ID' : 'en-US';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('general');
  const [eventInfo, setEventInfo] = useState(null);
  const [guestInfo, setGuestInfo] = useState(null);

  const [name, setName] = useState('');
  const [side, setSide] = useState('mutual');
  const [status, setStatus] = useState('confirmed');
  const [pax, setPax] = useState(1);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitMessage, setSubmitMessage] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetch(`/api/public/rsvp/${encodeURIComponent(token || '')}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Invitation not found');
        return data;
      })
      .then((data) => {
        if (!active) return;
        setMode(data.mode || 'general');
        setEventInfo(data.event || null);
        if (data.guest) {
          setGuestInfo(data.guest);
          setName(data.guest.name || '');
          setSide(data.guest.side || 'mutual');
          setPax(Number(data.guest.pax || 1));
          setNote(data.guest.rsvp_note || '');
          if (data.guest.invitation_status === 'declined') setStatus('declined');
          else setStatus('confirmed');
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const formatDate = (iso) => {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(new Date(`${iso}T00:00:00`));
    } catch {
      return iso;
    }
  };

  const getCountdownDays = (iso) => {
    if (!iso) return null;
    const target = new Date(`${iso}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.ceil((target.getTime() - today.getTime()) / 86400000);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (mode === 'general' && !name.trim()) {
      setError(tr('Please enter your name.', 'Mohon isi nama lengkap Anda.'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/public/rsvp/${encodeURIComponent(token || '')}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          pax: status === 'declined' ? 1 : Number(pax) || 1,
          note: note.trim(),
          ...(mode === 'general' ? { name: name.trim(), side } : {})
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not submit RSVP');
      setSubmitted(true);
      setSubmitMessage(
        status === 'confirmed'
          ? tr('Thank you! Your attendance is confirmed.', 'Terima kasih! Kehadiran Anda sudah dikonfirmasi.')
          : tr('Thank you for letting us know. We appreciate your wishes!', 'Terima kasih atas konfirmasinya. Doa restu Anda sangat berarti!')
      );
      if (data.guest) setGuestInfo(data.guest);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const daysLeft = getCountdownDays(eventInfo?.wedding_date);

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 px-4 py-10 flex flex-col items-center justify-center relative overflow-hidden">
      {/* Subtle romantic glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full bg-pink-500/10 blur-3xl" />

      <div className="w-full max-w-md relative z-10 space-y-4">
        {/* Language Toggle */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setLang((l) => (l === 'id' ? 'en' : 'id'))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-zinc-300 transition-colors"
          >
            <Globe size={12} />
            {lang === 'id' ? 'Bahasa: ID' : 'Language: EN'}
          </button>
        </div>

        <div className="rounded-3xl border border-pink-400/20 bg-zinc-900/80 backdrop-blur-xl shadow-2xl p-6 sm:p-8 space-y-6">
          {loading ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-8 h-8 border-2 border-pink-400/30 border-t-pink-400 rounded-full animate-spin mx-auto" />
              <p className="text-xs text-zinc-400">{tr('Opening invitation…', 'Membuka undangan…')}</p>
            </div>
          ) : !eventInfo ? (
            <div className="py-10 text-center space-y-3">
              <XCircle size={36} className="mx-auto text-rose-400" />
              <h1 className="text-lg font-bold text-white">
                {tr('Invitation Unavailable', 'Undangan Tidak Tersedia')}
              </h1>
              <p className="text-sm text-zinc-400 leading-relaxed">
                {error || tr('This RSVP link is invalid or currently closed.', 'Tautan RSVP ini tidak valid atau sedang ditutup.')}
              </p>
            </div>
          ) : (
            <>
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-pink-500/15 border border-pink-400/25 text-pink-300 flex items-center justify-center mx-auto">
                  <Heart size={22} fill="currentColor" />
                </div>
                <p className="text-[11px] uppercase tracking-[0.22em] text-pink-300/80 font-semibold">
                  {tr('Wedding Invitation · RSVP', 'Undangan Pernikahan · RSVP')}
                </p>
                <h1 className="text-2xl font-extrabold tracking-tight text-white">
                  {eventInfo.title}
                </h1>
                {guestInfo && mode === 'guest' && (
                  <p className="text-sm text-zinc-300">
                    {tr('Dear', 'Kepada Yth.')}{' '}
                    <span className="font-bold text-pink-300">{guestInfo.name}</span>
                  </p>
                )}
                {eventInfo.message && (
                  <p className="text-xs text-zinc-400 leading-relaxed pt-1 whitespace-pre-line">
                    {eventInfo.message}
                  </p>
                )}
              </div>

              {(eventInfo.wedding_date || eventInfo.event_time || eventInfo.venue) && (
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-2.5 text-xs">
                  {eventInfo.wedding_date && (
                    <div className="flex items-center gap-2.5 text-zinc-200">
                      <Calendar size={14} className="text-pink-400 shrink-0" />
                      <span>{formatDate(eventInfo.wedding_date)}</span>
                      {daysLeft !== null && daysLeft >= 0 && (
                        <span className="ml-auto px-2 py-0.5 rounded-full bg-pink-500/15 text-pink-300 text-[10px] font-bold tabular-nums">
                          {daysLeft === 0 ? tr('Today!', 'Hari Ini!') : `H-${daysLeft}`}
                        </span>
                      )}
                    </div>
                  )}
                  {eventInfo.event_time && (
                    <div className="flex items-center gap-2.5 text-zinc-300">
                      <Clock size={14} className="text-pink-400 shrink-0" />
                      <span>{eventInfo.event_time}</span>
                    </div>
                  )}
                  {eventInfo.venue && (
                    <div className="flex items-start gap-2.5 text-zinc-300">
                      <MapPin size={14} className="text-pink-400 shrink-0 mt-0.5" />
                      <span>{eventInfo.venue}</span>
                    </div>
                  )}
                </div>
              )}

              {submitted ? (
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 p-5 text-center space-y-2.5">
                  <CheckCircle2 size={32} className="mx-auto text-emerald-400" />
                  <h2 className="text-base font-bold text-white">
                    {tr('RSVP Received', 'Konfirmasi Diterima')}
                  </h2>
                  <p className="text-xs text-zinc-300 leading-relaxed">{submitMessage}</p>
                  <button
                    type="button"
                    onClick={() => setSubmitted(false)}
                    className="mt-2 inline-flex px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white transition-colors"
                  >
                    {tr('Update Response', 'Ubah Konfirmasi')}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {error && (
                    <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200">
                      {error}
                    </div>
                  )}

                  {mode === 'general' && (
                    <>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-zinc-300">
                          {tr('Your Full Name', 'Nama Lengkap Anda')}
                        </label>
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder={tr('e.g. Budi Santoso & Family', 'cth. Budi Santoso & Keluarga')}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-pink-400"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-zinc-300">
                          {tr('Guest Group / Side', 'Pihak / Relasi')}
                        </label>
                        <select
                          value={side}
                          onChange={(e) => setSide(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white focus:outline-none focus:border-pink-400"
                        >
                          <option value="mutual">{tr('Mutual Friend', 'Teman Bersama')}</option>
                          <option value="bride">{tr("Bride's Guest", 'Tamu Mempelai Wanita')}</option>
                          <option value="groom">{tr("Groom's Guest", 'Tamu Mempelai Pria')}</option>
                          <option value="family">{tr('Family', 'Keluarga')}</option>
                          <option value="work">{tr('Colleague / Work', 'Rekan Kerja')}</option>
                        </select>
                      </div>
                    </>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      {tr('Will you attend?', 'Apakah Anda dapat hadir?')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setStatus('confirmed')}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                          status === 'confirmed'
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:bg-white/[0.06]'
                        }`}
                      >
                        <CheckCircle2 size={14} />
                        {tr('Attending', 'Hadir')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatus('declined')}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                          status === 'declined'
                            ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                            : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:bg-white/[0.06]'
                        }`}
                      >
                        <XCircle size={14} />
                        {tr('Cannot Attend', 'Berhalangan')}
                      </button>
                    </div>
                  </div>

                  {status === 'confirmed' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                        <Users size={12} className="text-pink-400" />
                        {tr('Number of Guests (Pax)', 'Jumlah Tamu (Pax)')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={pax}
                        onChange={(e) => setPax(Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 1)))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-pink-400"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      {tr('Wishes / Message (Optional)', 'Doa & Ucapan (Opsional)')}
                    </label>
                    <textarea
                      rows={3}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={300}
                      placeholder={tr('Write your wishes or dietary notes…', 'Tulis doa restu atau catatan kehadiran…')}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-pink-400 resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-pink-500 hover:bg-pink-400 disabled:opacity-50 text-zinc-950 font-bold text-sm transition-colors shadow-lg shadow-pink-500/20"
                  >
                    {submitting ? tr('Sending…', 'Mengirim…') : tr('Confirm RSVP', 'Kirim Konfirmasi RSVP')}
                  </button>
                </form>
              )}
            </>
          )}
        </div>

        <p className="text-center text-[11px] text-zinc-500">
          {tr('Powered by Ours · Private Couple Space', 'Didukung oleh Ours · Ruang Privat Pasangan')}
        </p>
      </div>
    </div>
  );
}
