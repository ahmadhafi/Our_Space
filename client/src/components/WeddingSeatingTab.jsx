import { useEffect, useState } from 'react';
import { LayoutGrid, Plus, Trash2, Users, Gift } from 'lucide-react';
import { apiGet, apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { useLanguage } from '../i18n';
import { useUi } from './UiProvider';

export default function WeddingSeatingTab({ guests = [], onRefreshGuests }) {
  const { tr } = useLanguage();
  const { toast, confirm } = useUi();

  const [tables, setTables] = useState([]);
  const [form, setForm] = useState({ name: '', zone: 'Main', capacity: 8, notes: '' });
  const [adding, setAdding] = useState(false);

  const loadTables = async () => {
    try {
      const data = await apiGet('/api/wedding/tables');
      setTables(data.tables || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadTables();
  }, []);

  const handleAddTable = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setAdding(true);
    try {
      await apiPost('/api/wedding/tables', {
        name: form.name.trim(),
        zone: form.zone.trim() || 'Main',
        capacity: Math.max(1, parseInt(form.capacity, 10) || 8),
        notes: form.notes.trim()
      });
      setForm({ name: '', zone: 'Main', capacity: 8, notes: '' });
      toast.success(tr('Table created!', 'Meja ditambahkan!'));
      await loadTables();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteTable = async (t) => {
    const ok = await confirm({
      title: tr('Delete Table?', 'Hapus Meja?'),
      message: tr(
        `Remove "${t.name}"? Assigned guests will become unassigned.`,
        `Hapus "${t.name}"? Tamu di meja ini akan menjadi belum diatur.`
      ),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/tables/${t.id}`);
      await loadTables();
      onRefreshGuests?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const assignGuest = async (guestId, patch) => {
    try {
      await apiPut(`/api/wedding/guests/${guestId}`, patch);
      onRefreshGuests?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const activeGuests = guests.filter((g) => g.invitation_status !== 'declined');
  const totalSeats = tables.reduce((s, t) => s + Number(t.capacity || 0), 0);
  const seatedPax = activeGuests.filter((g) => g.table_name).reduce((s, g) => s + Number(g.pax || 1), 0);
  const totalSouvenirs = activeGuests.reduce((s, g) => s + Number(g.souvenir_count || 0), 0);
  const unassignedGuests = activeGuests.filter((g) => !g.table_name);

  return (
    <div className="space-y-4">
      {/* Summary KPIs */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="card p-3 min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">{tr('Seated', 'Terduduk')}</p>
          <p className="text-base font-extrabold text-white tabular-nums mt-0.5">
            {seatedPax}<span className="text-xs font-medium text-zinc-400">/{totalSeats}</span>
          </p>
        </div>
        <div className="card p-3 min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">{tr('Unassigned', 'Belum Diatur')}</p>
          <p className="text-base font-extrabold text-amber-300 tabular-nums mt-0.5">{unassignedGuests.length}</p>
        </div>
        <div className="card p-3 min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold flex items-center gap-1">
            <Gift size={10} className="text-pink-400" />
            {tr('Souvenirs', 'Souvenir')}
          </p>
          <p className="text-base font-extrabold text-pink-300 tabular-nums mt-0.5">{totalSouvenirs}</p>
        </div>
      </div>

      {/* Add Table Form */}
      <form onSubmit={handleAddTable} className="card p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <LayoutGrid size={15} className="text-pink-400" />
          {tr('Add Table', 'Tambah Meja')}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder={tr('e.g. VIP 1', 'cth. VIP 1')}
            className="input-field text-xs"
            required
          />
          <input
            type="text"
            value={form.zone}
            onChange={(e) => setForm((p) => ({ ...p, zone: e.target.value }))}
            placeholder={tr('Zone (e.g. Main)', 'Area (cth. Utama)')}
            className="input-field text-xs"
          />
          <input
            type="number"
            min={1}
            max={50}
            value={form.capacity}
            onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))}
            placeholder={tr('Seats', 'Kursi')}
            className="input-field text-xs tabular-nums"
          />
          <button
            type="submit"
            disabled={adding}
            className="px-3 py-2 rounded-xl bg-pink-500 hover:bg-pink-400 text-zinc-950 text-xs font-bold inline-flex items-center justify-center gap-1"
          >
            <Plus size={14} />
            {tr('Add', 'Tambah')}
          </button>
        </div>
      </form>

      {/* Tables Grid */}
      {tables.length === 0 ? (
        <div className="card p-8 text-center text-xs text-zinc-400">
          {tr('No tables created yet. Add your VIP and family tables above!', 'Belum ada meja. Tambahkan meja VIP dan keluarga di atas!')}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {tables.map((t) => {
            const seated = activeGuests.filter((g) => g.table_name === t.name);
            const used = seated.reduce((s, g) => s + Number(g.pax || 1), 0);
            const cap = Number(t.capacity || 8);
            const pct = Math.min(100, Math.round((used / Math.max(1, cap)) * 100));
            const over = used > cap;
            return (
              <div key={t.id} className="card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-white truncate">{t.name}</h4>
                    <p className="text-[11px] text-zinc-400">{t.zone || 'Main'}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs font-bold tabular-nums ${over ? 'text-rose-400' : 'text-zinc-200'}`}>
                      {used}/{cap}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTable(t)}
                      className="p-1.5 rounded-lg hover:bg-rose-500/15 text-zinc-400 hover:text-rose-400"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${over ? 'bg-rose-500' : pct >= 85 ? 'bg-amber-400' : 'bg-pink-400'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {seated.length === 0 ? (
                  <p className="text-[11px] text-zinc-500">{tr('No guests assigned yet', 'Belum ada tamu di meja ini')}</p>
                ) : (
                  <div className="space-y-1.5">
                    {seated.map((g) => (
                      <div key={g.id} className="flex items-center justify-between gap-2 text-xs bg-white/[0.03] px-2.5 py-1.5 rounded-lg">
                        <span className="text-zinc-200 truncate">{g.name} <span className="text-zinc-500">({g.pax} pax)</span></span>
                        <button
                          type="button"
                          onClick={() => assignGuest(g.id, { table_name: '' })}
                          className="text-[10px] text-zinc-400 hover:text-rose-300 shrink-0"
                        >
                          {tr('Remove', 'Lepas')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Assign & Souvenir Count */}
      <div className="card p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Users size={15} className="text-pink-400" />
          {tr('Assign Tables & Souvenir Quota', 'Atur Meja & Kuota Souvenir')}
        </div>
        {activeGuests.length === 0 ? (
          <p className="text-xs text-zinc-500">{tr('No active guests yet.', 'Belum ada tamu aktif.')}</p>
        ) : (
          <div className="space-y-2">
            {activeGuests.map((g) => (
              <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">{g.name}</p>
                  <p className="text-[10px] text-zinc-400 tabular-nums">{g.pax} pax · {g.invitation_status}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={g.table_name || ''}
                    onChange={(e) => assignGuest(g.id, { table_name: e.target.value })}
                    className="input-field !py-1 !px-2 text-[11px] min-w-[110px]"
                  >
                    <option value="">{tr('Unassigned', 'Belum Diatur')}</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.name}>{t.name}</option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1" title={tr('Souvenir count', 'Jumlah souvenir')}>
                    <Gift size={12} className="text-pink-400" />
                    <input
                      type="number"
                      min={0}
                      max={20}
                      defaultValue={Number(g.souvenir_count || 0)}
                      onBlur={(e) => {
                        const val = Math.max(0, Math.min(20, parseInt(e.target.value, 10) || 0));
                        if (val !== Number(g.souvenir_count || 0)) {
                          assignGuest(g.id, { souvenir_count: val });
                        }
                      }}
                      className="input-field !py-1 !px-1.5 text-[11px] w-12 text-center tabular-nums"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
