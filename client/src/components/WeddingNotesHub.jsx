import { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Search,
  Pin,
  Copy,
  Check,
  Sparkles,
  Calendar,
  MapPin,
  Users,
  Store,
  Paperclip,
  ListChecks,
  Pencil,
  Trash2,
  X,
  FileText,
  Upload
} from 'lucide-react';
import { apiPost, apiPut, apiPatch, apiDelete } from '../hooks/useApi';
import { getMediaUrl } from '../utils/media';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';

const CATEGORIES = ['Family', 'Vendor', 'Finance', 'Ceremony', 'Living', 'Future', 'General'];

function buildWhatsappMom(note, tr) {
  const lines = [];
  const header =
    note.note_type === 'meeting'
      ? tr('📋 *MEETING MINUTES (MoM)*', '📋 *HASIL RAPAT (NOTULEN)*')
      : tr('📝 *WEDDING NOTES*', '📝 *CATATAN PERNIKAHAN*');
  lines.push(header);
  lines.push(`*${note.topic}*`);
  if (note.meeting_date) lines.push(tr('📅 Date: {val}', '📅 Tanggal: {val}', { val: note.meeting_date }));
  if (note.location) lines.push(tr('📍 Location: {val}', '📍 Lokasi: {val}', { val: note.location }));
  if (note.attendees) lines.push(tr('👥 Attendees: {val}', '👥 Peserta: {val}', { val: note.attendees }));
  if (note.vendor_name) lines.push(tr('🏪 Vendor: {val}', '🏪 Vendor: {val}', { val: note.vendor_name }));

  if (note.decisions && note.decisions.trim()) {
    lines.push('');
    lines.push(tr('✅ *Final Decisions:*', '✅ *Keputusan Rapat:*'));
    note.decisions.split(/\r?\n/).filter((l) => l.trim()).forEach((l) => {
      lines.push(`• ${l.replace(/^[-•*]\s*/, '').trim()}`);
    });
  }

  const actions = Array.isArray(note.action_items) ? note.action_items : [];
  if (actions.length > 0) {
    lines.push('');
    lines.push(tr('📌 *Action Items (Follow-Up):*', '📌 *Tindak Lanjut:*'));
    actions.forEach((a) => {
      const check = a.done ? '[✓]' : '[ ]';
      const who = a.assigned_to && a.assigned_to !== 'together' ? ` (${a.assigned_to})` : '';
      const due = a.due_date ? tr(' · due {date}', ' · tenggat {date}', { date: a.due_date }) : '';
      lines.push(`${check} ${a.text}${who}${due}`);
    });
  }

  if (note.content && note.content.trim()) {
    lines.push('');
    lines.push(tr('🗒️ *Discussion Notes:*', '🗒️ *Catatan Diskusi:*'));
    lines.push(note.content.trim());
  }

  lines.push('');
  lines.push(tr('_Recorded in Our Space_', '_Dicatat di Our Space_'));
  return lines.join('\n');
}

const emptyForm = () => ({
  id: null,
  note_type: 'meeting',
  event_phase: 'lamaran',
  category: 'Family',
  topic: '',
  meeting_date: new Date().toISOString().split('T')[0],
  location: '',
  attendees: 'Hafi, Lila',
  vendor_id: '',
  content: '',
  decisions: '',
  action_items: [],
  attachments: [],
  is_pinned: false
});

export default function WeddingNotesHub({ notes = [], vendors = [], users = [], onRefresh, onCelebrate }) {
  const { toast, confirm, openLightbox } = useUi();
  const { tr } = useLanguage();

  const noteTypes = [
    { id: 'meeting', label: tr('Meeting (MoM)', 'Rapat (Notulen)') },
    { id: 'agreement', label: tr('Agreement', 'Kesepakatan') },
    { id: 'idea', label: tr('Idea / Draft', 'Ide / Draf') }
  ];

  const phases = [
    { id: 'lamaran', label: tr('Engagement', 'Lamaran') },
    { id: 'wedding', label: tr('Wedding', 'Pernikahan') },
    { id: 'general', label: tr('General', 'Umum') }
  ];

  const categoryLabels = {
    Family: tr('Family', 'Keluarga'),
    Vendor: tr('Vendor', 'Vendor'),
    Finance: tr('Finance', 'Keuangan'),
    Ceremony: tr('Ceremony', 'Prosesi'),
    Living: tr('Living', 'Tempat Tinggal'),
    Future: tr('Future', 'Masa Depan'),
    General: tr('General', 'Umum')
  };

  const phaseLabels = {
    lamaran: tr('Engagement', 'Lamaran'),
    wedding: tr('Wedding', 'Pernikahan'),
    general: tr('General', 'Umum')
  };

  const typeBadges = {
    meeting: { label: tr('Meeting MoM', 'Notulen Rapat'), cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
    agreement: { label: tr('Agreement', 'Kesepakatan'), cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    idea: { label: tr('Idea', 'Ide'), cls: 'bg-purple-500/15 text-purple-300 border-purple-500/30' }
  };

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'meeting' | 'agreement' | 'idea'
  const [phaseFilter, setPhaseFilter] = useState('all'); // 'all' | 'lamaran' | 'wedding'
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [uploadingNoteId, setUploadingNoteId] = useState(null);
  const [syncingActionKey, setSyncingActionKey] = useState(null);
  const [syncingAllNoteId, setSyncingAllNoteId] = useState(null);
  const [addingCalNoteId, setAddingCalNoteId] = useState(null);

  // AI Meeting Summarizer state inside modal
  const [showAiBox, setShowAiBox] = useState(false);
  const [rawAiText, setRawAiText] = useState('');
  const [summarizing, setSummarizing] = useState(false);

  // Action item draft input inside modal
  const [newActionText, setNewActionText] = useState('');
  const [newActionAssignee, setNewActionAssignee] = useState('together');
  const [newActionDue, setNewActionDue] = useState('');

  const cardFileInputRef = useRef(null);
  const activeUploadNoteRef = useRef(null);

  const filteredNotes = notes.filter((n) => {
    if (typeFilter !== 'all' && (n.note_type || 'agreement') !== typeFilter) return false;
    if (phaseFilter !== 'all' && (n.event_phase || 'wedding') !== phaseFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = [
        n.topic,
        n.content,
        n.decisions,
        n.attendees,
        n.location,
        n.vendor_name,
        ...(Array.isArray(n.action_items) ? n.action_items.map((a) => a.text) : [])
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const openCreateModal = (defaultType = 'meeting') => {
    setForm({ ...emptyForm(), note_type: defaultType });
    setShowAiBox(false);
    setRawAiText('');
    setNewActionText('');
    setNewActionAssignee('together');
    setNewActionDue('');
    setModalOpen(true);
  };

  const openEditModal = (note) => {
    setForm({
      id: note.id,
      note_type: note.note_type || 'agreement',
      event_phase: note.event_phase || 'wedding',
      category: note.category || 'General',
      topic: note.topic || '',
      meeting_date: note.meeting_date || '',
      location: note.location || '',
      attendees: note.attendees || '',
      vendor_id: note.vendor_id ? String(note.vendor_id) : '',
      content: note.content || '',
      decisions: note.decisions || '',
      action_items: Array.isArray(note.action_items) ? note.action_items : [],
      attachments: Array.isArray(note.attachments) ? note.attachments : [],
      is_pinned: Boolean(note.is_pinned)
    });
    setShowAiBox(false);
    setRawAiText('');
    setNewActionText('');
    setNewActionAssignee('together');
    setNewActionDue('');
    setModalOpen(true);
  };

  const handleSummarizeWithAi = async () => {
    if (!rawAiText.trim() || summarizing) return;
    setSummarizing(true);
    try {
      const res = await apiPost('/api/wedding/notes/summarize', { rawText: rawAiText.trim() });
      setForm((prev) => ({
        ...prev,
        note_type: 'meeting',
        topic: prev.topic.trim() ? prev.topic : (res.topic || prev.topic),
        content: res.summary || prev.content,
        decisions: res.decisions || prev.decisions,
        action_items: [
          ...prev.action_items,
          ...(Array.isArray(res.action_items) ? res.action_items : [])
        ]
      }));
      setShowAiBox(false);
      setRawAiText('');
      toast.success(
        res.aiPowered
          ? tr(
              'AI extracted Summary, Decisions & Action Items!',
              'AI berhasil merangkum Ringkasan, Keputusan & Tindak Lanjut!'
            )
          : tr(
              'Extracted key points & action items!',
              'Poin penting & tindak lanjut berhasil diekstrak!'
            )
      );
    } catch (err) {
      toast.error(err.message || tr('Could not summarize notes', 'Gagal merangkum catatan'));
    } finally {
      setSummarizing(false);
    }
  };

  const addDraftActionItem = () => {
    if (!newActionText.trim()) return;
    setForm((prev) => ({
      ...prev,
      action_items: [
        ...prev.action_items,
        {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          text: newActionText.trim(),
          assigned_to: newActionAssignee || 'together',
          due_date: newActionDue || null,
          done: false,
          synced_task_id: null
        }
      ]
    }));
    setNewActionText('');
    setNewActionDue('');
  };

  const removeDraftActionItem = (id) => {
    setForm((prev) => ({
      ...prev,
      action_items: prev.action_items.filter((a) => a.id !== id)
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.topic.trim() || saving) return;
    setSaving(true);
    try {
      const payload = {
        topic: form.topic.trim(),
        note_type: form.note_type,
        event_phase: form.event_phase,
        category: form.category,
        meeting_date: form.meeting_date || null,
        location: form.location.trim(),
        attendees: form.attendees.trim(),
        vendor_id: form.vendor_id ? Number(form.vendor_id) : null,
        content: form.content,
        decisions: form.decisions,
        action_items: form.action_items,
        attachments: form.attachments,
        is_pinned: form.is_pinned
      };

      if (form.id) {
        await apiPut(`/api/wedding/notes/${form.id}`, payload);
        toast.success(tr('Saved changes', 'Perubahan disimpan'));
      } else {
        await apiPost('/api/wedding/notes', payload);
        toast.success(
          form.note_type === 'meeting'
            ? tr('Meeting Minutes saved!', 'Notulen rapat disimpan!')
            : tr('Note saved!', 'Catatan disimpan!')
        );
        if (onCelebrate) onCelebrate();
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      toast.error(err.message || tr('Failed to save', 'Gagal menyimpan'));
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (note) => {
    try {
      await apiPatch(`/api/wedding/notes/${note.id}/pin`, {});
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCopyWhatsApp = async (note) => {
    try {
      await navigator.clipboard.writeText(buildWhatsappMom(note, tr));
      setCopiedId(note.id);
      toast.success(
        tr(
          'Copied formatted MoM — ready to paste in WhatsApp!',
          'Notulen rapi disalin — siap tempel ke WhatsApp!'
        )
      );
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      toast.error(tr('Could not copy to clipboard', 'Gagal menyalin ke papan klip'));
    }
  };

  const handleToggleActionDone = async (note, actionId) => {
    const updated = (note.action_items || []).map((a) =>
      a.id === actionId ? { ...a, done: !a.done } : a
    );
    try {
      await apiPut(`/api/wedding/notes/${note.id}`, { action_items: updated });
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSyncActionToChecklist = async (note, action) => {
    const key = `${note.id}-${action.id}`;
    setSyncingActionKey(key);
    try {
      await apiPost(`/api/wedding/notes/${note.id}/sync-action`, { action_id: action.id });
      toast.success(tr('Added to Wedding Checklist!', 'Ditambahkan ke Daftar Tugas Pernikahan!'));
      if (onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message || tr('Could not sync to checklist', 'Gagal menyinkronkan ke daftar tugas'));
    } finally {
      setSyncingActionKey(null);
    }
  };

  const handleSyncAllActions = async (note) => {
    setSyncingAllNoteId(note.id);
    try {
      const res = await apiPost(`/api/wedding/notes/${note.id}/sync-all-actions`, {});
      if (res.syncedCount > 0) {
        toast.success(
          tr(
            'Synced {count} action items to Checklist!',
            '{count} tindak lanjut disinkronkan ke Daftar Tugas!',
            { count: res.syncedCount }
          )
        );
        if (onCelebrate) onCelebrate();
        await onRefresh();
      } else {
        toast.info(tr('All action items are already in Checklist', 'Semua tindak lanjut sudah ada di Daftar Tugas'));
      }
    } catch (err) {
      toast.error(err.message || tr('Could not sync actions', 'Gagal menyinkronkan tugas'));
    } finally {
      setSyncingAllNoteId(null);
    }
  };

  const handleAddToCalendar = async (note) => {
    setAddingCalNoteId(note.id);
    try {
      await apiPost(`/api/wedding/notes/${note.id}/to-calendar`, {});
      toast.success(tr('Added to Shared Calendar!', 'Ditambahkan ke Kalender Bersama!'));
      if (onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message || tr('Could not add to calendar', 'Gagal menambahkan ke kalender'));
    } finally {
      setAddingCalNoteId(null);
    }
  };

  const triggerCardUpload = (noteId) => {
    activeUploadNoteRef.current = noteId;
    cardFileInputRef.current?.click();
  };

  const handleCardFileSelected = async (e) => {
    const file = e.target.files?.[0];
    const noteId = activeUploadNoteRef.current;
    if (e.target) e.target.value = '';
    if (!file || !noteId) return;

    setUploadingNoteId(noteId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiPost(`/api/wedding/notes/${noteId}/attachments`, fd);
      toast.success(tr('Attached "{name}"', '"{name}" dilampirkan', { name: file.name }));
      await onRefresh();
    } catch (err) {
      toast.error(err.message || tr('Upload failed', 'Gagal mengunggah'));
    } finally {
      setUploadingNoteId(null);
    }
  };

  const handleDeleteAttachment = async (noteId, url) => {
    try {
      await apiDelete(`/api/wedding/notes/${noteId}/attachments?url=${encodeURIComponent(url)}`);
      toast.success(tr('Attachment removed', 'Lampiran dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteNote = async (note) => {
    const ok = await confirm({
      title: tr('Delete "{topic}"?', 'Hapus "{topic}"?', { topic: note.topic }),
      message: tr(
        'This note/meeting and its attachments will be permanently removed.',
        'Catatan/rapat ini beserta lampirannya akan dihapus permanen.'
      ),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/notes/${note.id}`);
      toast.success(tr('Deleted', 'Dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    try {
      await apiPost('/api/wedding/notes/seed-defaults', {});
      toast.success(tr('Loaded 5 starter pre-marriage topics!', '5 topik awal pra-nikah berhasil dimuat!'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSeeding(false);
    }
  };

  const meetingCount = notes.filter((n) => n.note_type === 'meeting').length;

  return (
    <div className="space-y-4">
      {/* Hidden file input for attaching photos/PDFs to any meeting or note */}
      <input
        ref={cardFileInputRef}
        type="file"
        accept="image/*,.pdf"
        className="hidden"
        onChange={handleCardFileSelected}
      />

      {/* Top Header + Quick Actions */}
      <div className="app-card p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white">{tr('Notes & Meeting Hub', 'Pusat Catatan & Rapat')}</h3>
            <p className="text-[11px] text-zinc-400">
              {tr(
                '{meetings} {meetingWord} (MoM) · {total} total saved securely',
                '{meetings} notulen rapat · {total} total tersimpan aman',
                {
                  meetings: meetingCount,
                  meetingWord: meetingCount === 1 ? 'meeting' : 'meetings',
                  total: notes.length
                }
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openCreateModal('meeting')}
              className="btn-primary text-xs py-2 px-3.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('New Meeting / Note', 'Rapat / Catatan Baru')}</span>
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('Search meetings, decisions, vendors, attendees...', 'Cari rapat, keputusan, vendor, peserta...')}
            className="input-field pl-10 text-xs sm:text-sm py-2.5"
          />
        </div>

        {/* Type & Phase Filter Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
            {[
              { id: 'all', label: tr('All', 'Semua') },
              { id: 'meeting', label: tr('Meetings (MoM)', 'Rapat (Notulen)') },
              { id: 'agreement', label: tr('Agreements', 'Kesepakatan') },
              { id: 'idea', label: tr('Ideas', 'Ide') }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`chip text-[11px] ${typeFilter === t.id ? 'chip-active' : ''}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {[
              { id: 'all', label: tr('All Phases', 'Semua Tahap') },
              { id: 'lamaran', label: tr('Engagement', 'Lamaran') },
              { id: 'wedding', label: tr('Wedding', 'Pernikahan') }
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPhaseFilter(p.id)}
                className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${
                  phaseFilter === p.id
                    ? 'bg-white/15 text-white border-white/25 font-semibold'
                    : 'bg-white/[0.03] text-zinc-400 border-white/[0.07] hover:text-zinc-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filteredNotes.length === 0 ? (
        <div className="app-card p-8 text-center space-y-3">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: 'var(--color-accent-light)', color: 'var(--color-accent)' }}
          >
            <FileText className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="font-bold text-base text-white">
              {notes.length === 0
                ? tr('Your Wedding Workspace Starts Here', 'Ruang Kerja Pernikahan Kalian Dimulai di Sini')
                : tr('No matching meetings or notes', 'Tidak ada rapat atau catatan yang cocok')}
            </h3>
            <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
              {tr(
                'Record family & vendor Meeting Minutes (MoM), lock in final decisions, attach venue photos or pricelists, and turn follow-ups into Checklist tasks in 1 tap.',
                'Catat notulen rapat keluarga & vendor, kunci keputusan final, lampirkan foto lokasi atau daftar harga, dan ubah tindak lanjut jadi Daftar Tugas dalam 1 ketukan.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button type="button" onClick={() => openCreateModal('meeting')} className="btn-primary text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('Record First Meeting', 'Catat Rapat Pertama')}</span>
            </button>
            {notes.length === 0 && (
              <button
                type="button"
                onClick={handleSeedDefaults}
                disabled={seeding}
                className="btn-secondary text-xs"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{seeding ? tr('Loading...', 'Memuat...') : tr('Load 5 Couple Topics', 'Muat 5 Topik Pasangan')}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Notes & Meeting Cards List */
        <div className="space-y-3.5">
          {filteredNotes.map((note) => {
            const typeInfo = typeBadges[note.note_type || 'agreement'] || typeBadges.agreement;
            const decisionLines = (note.decisions || '')
              .split(/\r?\n/)
              .map((l) => l.replace(/^[-•*]\s*/, '').trim())
              .filter(Boolean);
            const actions = Array.isArray(note.action_items) ? note.action_items : [];
            const attachments = Array.isArray(note.attachments) ? note.attachments : [];

            return (
              <div
                key={note.id}
                className={`app-card p-4 sm:p-5 space-y-3.5 transition-all ${
                  note.is_pinned ? 'border-[var(--color-accent-border)]' : ''
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {note.is_pinned && (
                        <span className="badge text-[10px] inline-flex items-center gap-1">
                          <Pin className="w-2.5 h-2.5" />
                          {tr('Pinned', 'Disematkan')}
                        </span>
                      )}
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${typeInfo.cls}`}>
                        {typeInfo.label}
                      </span>
                      {note.event_phase && note.event_phase !== 'general' && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
                          {phaseLabels[note.event_phase] || note.event_phase}
                        </span>
                      )}
                      {note.vendor_name && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25 inline-flex items-center gap-1">
                          <Store className="w-2.5 h-2.5" />
                          {note.vendor_name}
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-sm sm:text-base text-white leading-snug break-words">
                      {note.topic}
                    </h4>
                  </div>

                  {/* Card Toolbar */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={addingCalNoteId === note.id}
                      onClick={() => handleAddToCalendar(note)}
                      className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/10 text-zinc-300 hover:text-white transition-colors disabled:opacity-50"
                      title={tr('Send to Shared Calendar', 'Kirim ke Kalender Bersama')}
                      aria-label={tr('Send to Shared Calendar', 'Kirim ke Kalender Bersama')}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyWhatsApp(note)}
                      className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/10 text-zinc-300 hover:text-white transition-colors"
                      title={tr('Copy formatted MoM for WhatsApp', 'Salin notulen rapi untuk WhatsApp')}
                      aria-label={tr('Copy MoM', 'Salin Notulen')}
                    >
                      {copiedId === note.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePin(note)}
                      className={`p-2 rounded-xl transition-colors ${
                        note.is_pinned
                          ? 'bg-white/10 text-white'
                          : 'bg-white/[0.04] hover:bg-white/10 text-zinc-400 hover:text-white'
                      }`}
                      title={note.is_pinned ? tr('Unpin', 'Lepas sematan') : tr('Pin to top', 'Sematkan di atas')}
                      aria-label={tr('Toggle pin', 'Ubah sematan')}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(note)}
                      className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
                      title={tr('Edit', 'Ubah')}
                      aria-label={tr('Edit note', 'Ubah catatan')}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(note)}
                      className="p-2 rounded-xl bg-white/[0.04] hover:bg-rose-500/15 text-zinc-400 hover:text-rose-400 transition-colors"
                      title={tr('Delete', 'Hapus')}
                      aria-label={tr('Delete note', 'Hapus catatan')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Meeting Metadata Row */}
                {(note.meeting_date || note.location || note.attendees) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-zinc-400 pt-1 border-t border-white/[0.06]">
                    {note.meeting_date && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-zinc-500" />
                        {note.meeting_date}
                      </span>
                    )}
                    {note.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-zinc-500" />
                        {note.location}
                      </span>
                    )}
                    {note.attendees && (
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-zinc-500" />
                        {note.attendees}
                      </span>
                    )}
                  </div>
                )}

                {/* Final Decisions Box */}
                {decisionLines.length > 0 && (
                  <div
                    className="p-3.5 rounded-2xl border space-y-1.5"
                    style={{
                      background: 'var(--color-accent-light)',
                      borderColor: 'var(--color-accent-border)'
                    }}
                  >
                    <p
                      className="text-[10px] uppercase tracking-wider font-bold"
                      style={{ color: 'var(--color-accent)' }}
                    >
                      {tr('Final Decisions', 'Keputusan Rapat')}
                    </p>
                    <ul className="space-y-1 text-xs text-zinc-100">
                      {decisionLines.map((line, i) => (
                        <li key={i} className="flex items-start gap-2 leading-relaxed">
                          <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" style={{ color: 'var(--color-accent)' }} />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Discussion Notes */}
                {note.content && (
                  <p className="text-xs sm:text-[13px] text-zinc-300 whitespace-pre-wrap leading-relaxed">
                    {note.content}
                  </p>
                )}

                {/* Action Items with 1-Tap Sync to Checklist */}
                {actions.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 flex items-center gap-1.5">
                        <ListChecks className="w-3.5 h-3.5" />
                        {tr('Action Items ({done}/{total})', 'Tindak Lanjut ({done}/{total})', {
                          done: actions.filter((a) => a.done).length,
                          total: actions.length
                        })}
                      </p>
                      {actions.some((a) => !a.synced_task_id && !a.done) && (
                        <button
                          type="button"
                          disabled={syncingAllNoteId === note.id}
                          onClick={() => handleSyncAllActions(note)}
                          className="text-[10px] font-semibold px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-zinc-200 border border-white/[0.08] transition-colors disabled:opacity-50"
                        >
                          {syncingAllNoteId === note.id
                            ? tr('Syncing…', 'Menyinkronkan…')
                            : tr('Sync All Tasks', 'Sync Semua Tugas')}
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {actions.map((act) => {
                        const syncKey = `${note.id}-${act.id}`;
                        return (
                          <div
                            key={act.id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.06]"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleActionDone(note, act.id)}
                              className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                            >
                              <span
                                className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                  act.done
                                    ? 'bg-emerald-500 border-emerald-500 text-[#0b0a0e]'
                                    : 'border-zinc-600'
                                }`}
                              >
                                {act.done && <Check className="w-3 h-3" />}
                              </span>
                              <div className="min-w-0">
                                <p className={`text-xs truncate ${act.done ? 'line-through text-zinc-500' : 'text-zinc-200'}`}>
                                  {act.text}
                                </p>
                                {(act.assigned_to !== 'together' || act.due_date) && (
                                  <p className="text-[10px] text-zinc-500">
                                    {act.assigned_to !== 'together' ? act.assigned_to : tr('Together', 'Berdua')}
                                    {act.due_date ? tr(' · Due {date}', ' · Tenggat {date}', { date: act.due_date }) : ''}
                                  </p>
                                )}
                              </div>
                            </button>

                            {act.synced_task_id ? (
                              <span className="text-[10px] px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-medium shrink-0">
                                {tr('✓ In Checklist', '✓ Di Daftar Tugas')}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={syncingActionKey === syncKey}
                                onClick={() => handleSyncActionToChecklist(note, act)}
                                className="text-[10px] px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 border border-white/[0.08] font-medium shrink-0 transition-colors"
                              >
                                {syncingActionKey === syncKey
                                  ? tr('Adding...', 'Menambahkan...')
                                  : tr('+ Checklist', '+ Daftar Tugas')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Attachments Gallery + Quick Upload */}
                <div className="pt-2 border-t border-white/[0.06] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 flex items-center gap-1">
                      <Paperclip className="w-3 h-3" />
                      {tr('Attachments ({count})', 'Lampiran ({count})', { count: attachments.length })}
                    </span>
                    <button
                      type="button"
                      disabled={uploadingNoteId === note.id}
                      onClick={() => triggerCardUpload(note.id)}
                      className="text-[11px] text-zinc-300 hover:text-white inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/10 transition-colors"
                    >
                      <Upload className="w-3 h-3" />
                      <span>
                        {uploadingNoteId === note.id
                          ? tr('Uploading...', 'Mengunggah...')
                          : tr('Attach Photo / PDF', 'Lampirkan Foto / PDF')}
                      </span>
                    </button>
                  </div>

                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {attachments.map((att) => {
                        const isImg = (att.mime || '').startsWith('image/') || /\.(png|jpe?g|webp|gif|heic)$/i.test(att.url);
                        const fullUrl = getMediaUrl(att.url);
                        return (
                          <div
                            key={att.url}
                            className="relative group rounded-xl overflow-hidden border border-white/[0.1] bg-white/[0.03]"
                          >
                            {isImg ? (
                              <button
                                type="button"
                                onClick={() => openLightbox([{ url: fullUrl, type: 'image' }], 0)}
                                className="block w-16 h-16"
                              >
                                <img src={fullUrl} alt={att.name} className="w-full h-full object-cover" />
                              </button>
                            ) : (
                              <a
                                href={fullUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1.5 px-3 py-2 text-[11px] text-zinc-200 hover:text-white max-w-[160px]"
                              >
                                <FileText className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                                <span className="truncate">{att.name}</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteAttachment(note.id, att.url)}
                              className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/75 text-zinc-300 hover:text-rose-400 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                              aria-label={tr('Remove attachment', 'Hapus lampiran')}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Meeting & Note Modal (Portaled above nav bar!) */}
      {modalOpen &&
        createPortal(
          <div className="modal-overlay" onClick={() => setModalOpen(false)}>
            <div
              className="modal-sheet !p-0 flex flex-col max-h-[90dvh] w-full sm:max-w-lg overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="shrink-0 px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#141219]">
                <h3 className="font-bold text-sm sm:text-base text-white">
                  {form.id
                    ? tr('Edit Meeting / Note', 'Ubah Rapat / Catatan')
                    : tr('New Meeting Minutes (MoM) or Note', 'Notulen Rapat atau Catatan Baru')}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
                  aria-label={tr('Close modal', 'Tutup jendela')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <form id="wedding-note-form" onSubmit={handleSave} className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                {/* AI Meeting Summarizer Collapsible */}
                <div
                  className="rounded-2xl border p-3.5 space-y-2.5"
                  style={{
                    background: 'linear-gradient(135deg, var(--color-accent-light), rgba(255,255,255,0.02))',
                    borderColor: 'var(--color-accent-border)'
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--color-accent)' }} />
                      <span className="text-xs font-semibold text-white">
                        {tr('AI Meeting Summarizer', 'Perangkum Rapat AI')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAiBox((v) => !v)}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white shrink-0"
                    >
                      {showAiBox ? tr('Hide', 'Sembunyikan') : tr('Paste Raw Notes', 'Tempel Catatan Mentah')}
                    </button>
                  </div>

                  {showAiBox && (
                    <div className="space-y-2 pt-1">
                      <textarea
                        value={rawAiText}
                        onChange={(e) => setRawAiText(e.target.value)}
                        rows={4}
                        placeholder={tr(
                          'Paste messy WhatsApp chat or rough meeting notes here... Gemini will auto-extract Title, Summary, Final Decisions & Action Items!',
                          'Tempel obrolan WhatsApp atau catatan rapat mentah di sini... Gemini akan otomatis merangkum Judul, Ringkasan, Keputusan Rapat & Tindak Lanjut!'
                        )}
                        className="input-field text-xs resize-none"
                      />
                      <button
                        type="button"
                        onClick={handleSummarizeWithAi}
                        disabled={!rawAiText.trim() || summarizing}
                        className="btn-primary w-full text-xs py-2"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {summarizing
                            ? tr('Summarizing with Gemini...', 'Merangkum dengan Gemini...')
                            : tr('Auto-Fill Summary & Decisions', 'Isi Otomatis Ringkasan & Keputusan')}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Type Selector */}
                <div className="grid grid-cols-3 gap-1.5 bg-white/[0.04] p-1 rounded-xl border border-white/[0.07]">
                  {noteTypes.map((t) => {
                    const active = form.note_type === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setForm({ ...form, note_type: t.id })}
                        className={`py-2 px-2 rounded-lg text-[11px] font-medium transition-all ${
                          active ? 'text-[#0b0a0e] font-semibold' : 'text-zinc-400 hover:text-white'
                        }`}
                        style={active ? { background: 'var(--color-accent)' } : undefined}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {/* Topic */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400">
                    {tr('Title / Topic *', 'Judul / Topik *')}
                  </label>
                  <input
                    type="text"
                    value={form.topic}
                    onChange={(e) => setForm({ ...form, topic: e.target.value })}
                    placeholder={
                      form.note_type === 'meeting'
                        ? tr('e.g. Family Meeting — Engagement Date & Budget', 'cth. Pertemuan 2 Keluarga — Bahas Tanggal Lamaran')
                        : tr('e.g. Event Concept & Song Playlist', 'cth. Konsep Acara & Daftar Lagu')
                    }
                    className="input-field text-sm"
                    required
                  />
                </div>

                {/* Phase + Category + Vendor */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-zinc-400">{tr('Phase', 'Tahap')}</label>
                    <select
                      value={form.event_phase}
                      onChange={(e) => setForm({ ...form, event_phase: e.target.value })}
                      className="input-field text-xs"
                    >
                      {phases.map((p) => (
                        <option key={p.id} value={p.id}>{p.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-zinc-400">{tr('Category', 'Kategori')}</label>
                    <select
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      className="input-field text-xs"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>{categoryLabels[c] || c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1 col-span-2 sm:col-span-1">
                    <label className="text-[11px] font-medium text-zinc-400">
                      {tr('Linked Vendor', 'Vendor Terkait')}
                    </label>
                    <select
                      value={form.vendor_id}
                      onChange={(e) => setForm({ ...form, vendor_id: e.target.value })}
                      className="input-field text-xs"
                    >
                      <option value="">{tr('None', 'Tidak ada')}</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Meeting Details (Date, Location, Attendees) */}
                {form.note_type === 'meeting' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-zinc-400">
                        {tr('Meeting Date', 'Tanggal Rapat')}
                      </label>
                      <input
                        type="date"
                        value={form.meeting_date}
                        onChange={(e) => setForm({ ...form, meeting_date: e.target.value })}
                        className="input-field text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-zinc-400">
                        {tr('Location / Zoom Link', 'Lokasi / Tautan Rapat')}
                      </label>
                      <input
                        type="text"
                        value={form.location}
                        onChange={(e) => setForm({ ...form, location: e.target.value })}
                        placeholder={tr('e.g. Family Home / Cafe / Google Meet', 'cth. Rumah Lila / Kafe / Google Meet')}
                        className="input-field text-xs"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[11px] font-medium text-zinc-400">{tr('Attendees', 'Peserta')}</label>
                      <input
                        type="text"
                        value={form.attendees}
                        onChange={(e) => setForm({ ...form, attendees: e.target.value })}
                        placeholder={tr(
                          'e.g. Hafi, Lila, Both Parents, Wedding Organizer',
                          'cth. Hafi, Lila, Orang Tua Hafi, Orang Tua Lila, WO'
                        )}
                        className="input-field text-xs"
                      />
                    </div>
                  </div>
                )}

                {/* Final Decisions */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400">
                    {tr('Final Decisions (one per line)', 'Keputusan Rapat (satu per baris)')}
                  </label>
                  <textarea
                    value={form.decisions}
                    onChange={(e) => setForm({ ...form, decisions: e.target.value })}
                    rows={3}
                    placeholder={tr(
                      'e.g.\nEngagement date set for June 15, 2027\nMaximum catering budget IDR 25 million',
                      'cth.\nLamaran disepakati tanggal 15 Juni 2027\nAnggaran katering maksimal Rp 25 juta'
                    )}
                    className="input-field text-xs resize-none"
                  />
                </div>

                {/* Discussion Notes */}
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400">
                    {tr('Discussion Notes / Details', 'Catatan Diskusi / Detail')}
                  </label>
                  <textarea
                    value={form.content}
                    onChange={(e) => setForm({ ...form, content: e.target.value })}
                    rows={4}
                    placeholder={tr(
                      'Write full meeting discussion, vendor quotes, or thoughts...',
                      'Tulis detail diskusi rapat, penawaran vendor, atau ide...'
                    )}
                    className="input-field text-xs resize-none"
                  />
                </div>

                {/* Action Items Builder */}
                <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                  <label className="text-[11px] font-semibold text-zinc-300 block">
                    {tr(
                      'Action Items (can be 1-tap synced to Wedding Checklist)',
                      'Tindak Lanjut (bisa disinkronkan 1 ketuk ke Daftar Tugas)'
                    )}
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={newActionText}
                      onChange={(e) => setNewActionText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addDraftActionItem();
                        }
                      }}
                      placeholder={tr(
                        'e.g. Contact decor vendor for price list',
                        'cth. Hubungi vendor dekor untuk minta daftar harga'
                      )}
                      className="input-field text-xs flex-1"
                    />
                    <div className="flex gap-1.5">
                      <select
                        value={newActionAssignee}
                        onChange={(e) => setNewActionAssignee(e.target.value)}
                        className="input-field text-xs w-28"
                      >
                        <option value="together">{tr('Together', 'Berdua')}</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.display_name || u.username}>
                            {u.display_name || u.username}
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        value={newActionDue}
                        onChange={(e) => setNewActionDue(e.target.value)}
                        className="input-field text-xs w-32"
                      />
                      <button
                        type="button"
                        onClick={addDraftActionItem}
                        className="btn-secondary text-xs px-3 shrink-0"
                      >
                        {tr('Add', 'Tambah')}
                      </button>
                    </div>
                  </div>

                  {form.action_items.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {form.action_items.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs"
                        >
                          <span className="truncate text-zinc-200">
                            {a.text}
                            <span className="text-zinc-500">
                              {' '}· {a.assigned_to === 'together' ? tr('Together', 'Berdua') : a.assigned_to}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => removeDraftActionItem(a.id)}
                            className="text-zinc-500 hover:text-rose-400 shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </form>

              {/* Sticky Footer */}
              <div
                className="shrink-0 px-5 pt-3 border-t border-white/[0.08] bg-[#141219] flex items-center gap-2"
                style={{ paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom))' }}
              >
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary flex-1 text-xs"
                >
                  {tr('Cancel', 'Batal')}
                </button>
                <button
                  type="submit"
                  form="wedding-note-form"
                  disabled={saving}
                  className="btn-primary flex-1 text-xs"
                >
                  {saving
                    ? tr('Saving...', 'Menyimpan...')
                    : form.id
                    ? tr('Save Changes', 'Simpan Perubahan')
                    : tr('Save Meeting / Note', 'Simpan Rapat / Catatan')}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
