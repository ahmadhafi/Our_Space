import { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  FolderCheck,
  Plus,
  Upload,
  Sparkles,
  FileText,
  Image as ImageIcon,
  CheckCircle2,
  Clock,
  Circle,
  Pencil,
  Trash2,
  X,
  ExternalLink
} from 'lucide-react';
import { apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { getMediaUrl } from '../utils/media';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';

const emptyForm = () => ({
  id: null,
  title: '',
  category: 'kua',
  event_phase: 'wedding',
  status: 'needed',
  owner: 'together',
  vendor_id: '',
  due_date: '',
  notes: '',
  file: null,
  existingFile: null
});

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function WeddingDocumentsTab({ documentsData, vendors = [], onRefresh, onCelebrate }) {
  const { tr } = useLanguage();
  const { toast, confirm, openLightbox } = useUi();

  const docs = documentsData?.documents || [];
  const summary = documentsData?.summary || { total: 0, ready: 0, inProgress: 0, needed: 0, progressPct: 0 };

  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [uploadingId, setUploadingId] = useState(null);
  const quickFileInputRef = useRef(null);
  const quickUploadDocIdRef = useRef(null);

  const catLabels = {
    kua: tr('KUA & Civil', 'KUA & Sipil'),
    vendor_contract: tr('Vendor Contract', 'Kontrak Vendor'),
    payment_proof: tr('Payment Proof', 'Bukti Bayar'),
    family_doc: tr('Family Doc', 'Berkas Keluarga'),
    other: tr('Other', 'Lainnya')
  };

  const statusMeta = {
    needed: {
      label: tr('Needed', 'Belum'),
      cls: 'bg-white/[0.06] text-zinc-300 border-white/10',
      Icon: Circle,
      next: 'in_progress'
    },
    in_progress: {
      label: tr('In Progress', 'Proses'),
      cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
      Icon: Clock,
      next: 'ready'
    },
    ready: {
      label: tr('Ready', 'Siap'),
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
      Icon: CheckCircle2,
      next: 'needed'
    }
  };

  const filtered = docs.filter((d) => catFilter === 'all' || d.category === catFilter);

  const openAdd = () => {
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (doc) => {
    setForm({
      id: doc.id,
      title: doc.title || '',
      category: doc.category || 'kua',
      event_phase: doc.event_phase || 'wedding',
      status: doc.status || 'needed',
      owner: doc.owner || 'together',
      vendor_id: doc.vendor_id ? String(doc.vendor_id) : '',
      due_date: doc.due_date || '',
      notes: doc.notes || '',
      file: null,
      existingFile: doc.file_path ? { path: doc.file_path, name: doc.file_name, mime: doc.file_mime } : null
    });
    setModalOpen(true);
  };

  const handleSeedKua = async () => {
    setSeeding(true);
    try {
      const res = await apiPost('/api/wedding/documents/seed-kua', {});
      toast.success(
        res.count > 0
          ? tr(`Added ${res.count} KUA & contract checklist items!`, `Berhasil menambahkan ${res.count} checklist berkas KUA & kontrak!`)
          : tr('KUA checklist already exists', 'Checklist KUA sudah ada')
      );
      await onRefresh?.();
    } catch (err) {
      toast.error(err.message || tr('Could not seed KUA list', 'Gagal mengisi daftar KUA'));
    } finally {
      setSeeding(false);
    }
  };

  const handleCycleStatus = async (doc) => {
    const next = statusMeta[doc.status]?.next || 'ready';
    try {
      await apiPut(`/api/wedding/documents/${doc.id}`, { status: next });
      if (next === 'ready' && onCelebrate) onCelebrate();
      await onRefresh?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleQuickUploadPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const docId = quickUploadDocIdRef.current;
    if (!file || !docId) return;
    setUploadingId(docId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiPut(`/api/wedding/documents/${docId}`, fd);
      toast.success(tr('File uploaded & marked Ready!', 'Berkas terunggah & ditandai Siap!'));
      if (onCelebrate) onCelebrate();
      await onRefresh?.();
    } catch (err) {
      toast.error(err.message || tr('Upload failed', 'Gagal mengunggah berkas'));
    } finally {
      setUploadingId(null);
      quickUploadDocIdRef.current = null;
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || saving) return;
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title.trim());
      fd.append('category', form.category);
      fd.append('event_phase', form.event_phase);
      fd.append('status', form.status);
      fd.append('owner', form.owner || 'together');
      if (form.vendor_id) fd.append('vendor_id', form.vendor_id);
      if (form.due_date) fd.append('due_date', form.due_date);
      fd.append('notes', form.notes.trim());
      if (form.file) fd.append('file', form.file);

      if (form.id) {
        await apiPut(`/api/wedding/documents/${form.id}`, fd);
        toast.success(tr('Document updated', 'Berkas diperbarui'));
      } else {
        await apiPost('/api/wedding/documents', fd);
        toast.success(tr('Document saved to vault!', 'Berkas disimpan ke brankas!'));
        if (form.file && onCelebrate) onCelebrate();
      }
      setModalOpen(false);
      await onRefresh?.();
    } catch (err) {
      toast.error(err.message || tr('Could not save document', 'Gagal menyimpan berkas'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (doc) => {
    const ok = await confirm({
      title: tr('Move document to Trash?', 'Pindahkan berkas ke Sampah?'),
      message: tr(
        `"${doc.title}" can be recovered from Trash for 7 days.`,
        `"${doc.title}" bisa dipulihkan dari Sampah selama 7 hari.`
      ),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/documents/${doc.id}`);
      toast.success(tr('Moved to Trash (7 days)', 'Dipindahkan ke Sampah (7 hari)'));
      await onRefresh?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openFilePreview = (doc) => {
    if (!doc.file_path) return;
    const url = getMediaUrl(doc.file_path);
    const isImage = (doc.file_mime || '').startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|heic)$/i.test(doc.file_path);
    if (isImage) {
      openLightbox([{ url, caption: doc.title }], 0);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Vault Header & Progress */}
      <div className="app-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <FolderCheck className="w-4 h-4" style={{ color: 'var(--color-accent)' }} />
              {tr('KUA & Contract Vault', 'Brankas Berkas & KUA')}
            </h3>
            <p className="text-[11px] text-zinc-400">
              {tr(
                `${summary.ready}/${summary.total} ready · Store KUA docs, PDF contracts & DP receipts`,
                `${summary.ready}/${summary.total} siap · Simpan berkas KUA, kontrak PDF & bukti DP`
              )}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {docs.length < 5 && (
              <button
                type="button"
                onClick={handleSeedKua}
                disabled={seeding}
                className="btn-secondary text-[11px] py-1.5 px-2.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {seeding ? tr('Adding…', 'Mengisi…') : tr('KUA Checklist', 'Isi Checklist KUA')}
              </button>
            )}
            <button
              type="button"
              onClick={openAdd}
              className="btn-primary text-[11px] py-1.5 px-3"
            >
              <Plus className="w-3.5 h-3.5" />
              {tr('Add Doc', 'Tambah')}
            </button>
          </div>
        </div>

        <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${summary.progressPct}%`, background: 'var(--color-accent)' }}
          />
        </div>

        {/* Category Filter Chips */}
        <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
          {[
            { id: 'all', label: tr('All', 'Semua') },
            { id: 'kua', label: tr('KUA', 'KUA') },
            { id: 'vendor_contract', label: tr('Contracts', 'Kontrak') },
            { id: 'payment_proof', label: tr('Receipts', 'Bukti Bayar') },
            { id: 'family_doc', label: tr('Family', 'Keluarga') }
          ].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCatFilter(c.id)}
              className={`chip text-[11px] py-1 px-2.5 ${catFilter === c.id ? 'chip-active' : ''}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Hidden quick upload input */}
      <input
        ref={quickFileInputRef}
        type="file"
        accept="image/*,.pdf"
        className="hidden"
        onChange={handleQuickUploadPick}
      />

      {/* Document List */}
      {filtered.length === 0 ? (
        <div className="app-card p-8 text-center space-y-3">
          <FolderCheck className="w-8 h-8 text-zinc-600 mx-auto" />
          <p className="text-xs text-zinc-400">
            {tr(
              'No documents in this category yet. Use KUA Checklist to start in 1 tap!',
              'Belum ada berkas di kategori ini. Klik Isi Checklist KUA untuk langsung mulai!'
            )}
          </p>
          {docs.length === 0 && (
            <button
              type="button"
              onClick={handleSeedKua}
              disabled={seeding}
              className="btn-primary text-xs py-2 px-4"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {tr('Load 10 Indonesian KUA & Contract Items', 'Isi 10 Berkas Wajib KUA & Kontrak')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((doc) => {
            const st = statusMeta[doc.status] || statusMeta.needed;
            const StIcon = st.Icon;
            const isImg = doc.file_path && ((doc.file_mime || '').startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|heic)$/i.test(doc.file_path));

            return (
              <div key={doc.id} className="app-card p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleCycleStatus(doc)}
                    className={`mt-0.5 px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 shrink-0 transition-all active:scale-95 ${st.cls}`}
                    title={tr('Tap to cycle status', 'Ketuk untuk ubah status')}
                  >
                    <StIcon className="w-3 h-3" />
                    {st.label}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className={`text-xs font-bold leading-snug ${doc.status === 'ready' ? 'text-zinc-200' : 'text-white'}`}>
                      {doc.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px] text-zinc-400">
                      <span className="px-1.5 py-0.5 rounded bg-white/[0.05]">{catLabels[doc.category] || doc.category}</span>
                      {doc.vendor_name && <span className="text-pink-300">· {doc.vendor_name}</span>}
                      {doc.due_date && <span className="tabular-nums">· {doc.due_date}</span>}
                    </div>
                    {doc.notes && (
                      <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">{doc.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(doc)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
                      aria-label={tr('Edit', 'Ubah')}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10"
                      aria-label={tr('Delete', 'Hapus')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Attached File Strip or Quick Upload */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  {doc.file_path ? (
                    <button
                      type="button"
                      onClick={() => openFilePreview(doc)}
                      className="flex items-center gap-2 text-left min-w-0 flex-1 text-[11px] text-emerald-300 hover:underline"
                    >
                      {isImg ? <ImageIcon className="w-3.5 h-3.5 shrink-0" /> : <FileText className="w-3.5 h-3.5 shrink-0" />}
                      <span className="truncate font-semibold">{doc.file_name || tr('View file', 'Lihat berkas')}</span>
                      {doc.file_size > 0 && <span className="text-zinc-500 shrink-0 tabular-nums">({formatSize(doc.file_size)})</span>}
                      <ExternalLink className="w-3 h-3 shrink-0 opacity-70" />
                    </button>
                  ) : (
                    <span className="text-[10px] text-zinc-500">{tr('No file attached yet', 'Belum ada file diunggah')}</span>
                  )}

                  <button
                    type="button"
                    disabled={uploadingId === doc.id}
                    onClick={() => {
                      quickUploadDocIdRef.current = doc.id;
                      quickFileInputRef.current?.click();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-semibold text-zinc-200 inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                  >
                    <Upload className="w-3 h-3" />
                    {uploadingId === doc.id
                      ? tr('Uploading…', 'Mengunggah…')
                      : doc.file_path
                      ? tr('Replace', 'Ganti')
                      : tr('Upload PDF/Photo', 'Unggah PDF/Foto')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Document Modal */}
      {modalOpen && createPortal(
        <div
          className="modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="modal-sheet space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {form.id ? tr('Edit Document', 'Ubah Berkas') : tr('Add Document / Contract', 'Tambah Berkas / Kontrak')}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3">
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder={tr('Document name (e.g. N1-N4 Letter, Venue Contract)', 'Nama berkas (cth. Surat N1-N4, Kontrak Gedung)')}
                className="input-field text-xs"
                required
              />

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="input-field text-xs"
                >
                  {Object.entries(catLabels).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
                <select
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  className="input-field text-xs"
                >
                  <option value="needed">{tr('Needed', 'Belum')}</option>
                  <option value="in_progress">{tr('In Progress', 'Proses')}</option>
                  <option value="ready">{tr('Ready', 'Siap')}</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
                  className="input-field text-xs"
                />
                <select
                  value={form.vendor_id}
                  onChange={(e) => setForm((f) => ({ ...f, vendor_id: e.target.value }))}
                  className="input-field text-xs"
                >
                  <option value="">{tr('Link vendor (optional)', 'Hubungkan vendor (opsional)')}</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400 block">
                  {tr('Attach scan / PDF (optional, max 10MB)', 'Lampirkan scan / PDF (opsional, maks 10MB)')}
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setForm((f) => ({ ...f, file: e.target.files?.[0] || null }))}
                  className="input-field text-xs py-2"
                />
                {form.existingFile && !form.file && (
                  <p className="text-[10px] text-emerald-300 truncate">
                    ✓ {form.existingFile.name}
                  </p>
                )}
              </div>

              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder={tr('Notes (office location, reminder, etc.)', 'Catatan (lokasi KUA, kelengkapan, dll.)')}
                className="input-field text-xs resize-none"
              />

              <button type="submit" disabled={saving} className="btn-primary w-full text-xs py-2.5">
                {saving ? tr('Saving…', 'Menyimpan…') : tr('Save Document', 'Simpan Berkas')}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
