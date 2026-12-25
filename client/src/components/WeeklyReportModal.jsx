import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  FileSpreadsheet,
  Download,
  Copy,
  Check,
  Mail,
  Printer,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Heart,
  CheckCircle2,
  Calendar,
  ShieldCheck
} from 'lucide-react';
import { apiGet, apiPost } from '../hooks/useApi';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';

function buildWhatsappWeeklySummary(r, tr, formatRp) {
  const lines = [
    tr('📊 *OUR SPACE — WEEKLY REPORT*', '📊 *OUR SPACE — LAPORAN MINGGUAN*'),
    tr('📅 Period: {start} to {end}', '📅 Periode: {start} s/d {end}', {
      start: r.period.start,
      end: r.period.end
    }),
    '',
    tr('💰 *Daily Finance (7 Days)*', '💰 *Keuangan Harian (7 Hari)*'),
    tr('• Income: {val}', '• Pemasukan: {val}', { val: formatRp(r.dailyFinance.income) }),
    tr('• Expense: {val} ({sign}{pct}% vs last week)', '• Pengeluaran: {val} ({sign}{pct}% vs minggu lalu)', {
      val: formatRp(r.dailyFinance.expense),
      sign: r.dailyFinance.expenseChangePct >= 0 ? '+' : '',
      pct: r.dailyFinance.expenseChangePct
    }),
    tr('• Net Savings: {val} ({pct}%)', '• Tabungan Bersih: {val} ({pct}%)', {
      val: formatRp(r.dailyFinance.net),
      pct: r.dailyFinance.savingsRatePct
    }),
    '',
    tr('💍 *Engagement & Wedding Fund*', '💍 *Dana Lamaran & Pernikahan*'),
    tr('• Deposits this week: {val}', '• Setoran minggu ini: {val}', {
      val: formatRp(r.weddingFinance.weekDeposits)
    }),
    tr('• Expenses this week: {val}', '• Pengeluaran minggu ini: {val}', {
      val: formatRp(r.weddingFinance.weekExpenses)
    }),
    tr('• Combined Fund: {saved} / {target} ({pct}%)', '• Total Dana Gabungan: {saved} / {target} ({pct}%)', {
      saved: formatRp(r.weddingFinance.combinedFund),
      target: formatRp(r.weddingFinance.totalTarget),
      pct: r.weddingFinance.progressPct
    }),
    '',
    tr('📈 *Investment Vault*', '📈 *Brankas Investasi*'),
    tr('• Total: {val} ({sign}{pct}%)', '• Total: {val} ({sign}{pct}%)', {
      val: formatRp(r.investments.totalValue),
      sign: r.investments.gainPct >= 0 ? '+' : '',
      pct: r.investments.gainPct
    }),
    '',
    tr('✅ *Wedding Progress*', '✅ *Progres Pernikahan*'),
    tr(
      '• Checklist: {done}/{total} ({pct}%) · +{week} done this week',
      '• Daftar Tugas: {done}/{total} ({pct}%) · +{week} selesai minggu ini',
      {
        done: r.progress.tasksDone,
        total: r.progress.tasksTotal,
        pct: r.progress.tasksPct,
        week: r.progress.tasksCompletedThisWeekCount
      }
    ),
    tr('• Planner Items: {ready}/{total} ready', '• Item Planner: {ready}/{total} siap', {
      ready: r.progress.seserahanReady,
      total: r.progress.seserahanTotal
    }),
    tr('• Server Backups: {count} safe snapshots', '• Cadangan Server: {count} cuplikan aman', {
      count: r.backupHealth.totalDiskSnapshots
    }),
    '',
    tr('_Keep going toward your big day!_', '_Semangat menuju hari bahagia!_')
  ];
  return lines.join('\n');
}

export default function WeeklyReportModal({ isOpen, onClose }) {
  const { toast } = useUi();
  const { tr, locale } = useLanguage();
  const [weekOffset, setWeekOffset] = useState(0);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [copied, setCopied] = useState(false);

  const formatRp = (n) => `Rp ${Math.round(Number(n || 0)).toLocaleString(locale)}`;

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    apiGet(`/api/reports/weekly?weekOffset=${weekOffset}`)
      .then((res) => setReport(res.report))
      .catch((err) => toast.error(err.message || tr('Could not load weekly report', 'Gagal memuat laporan mingguan')))
      .finally(() => setLoading(false));
  }, [isOpen, weekOffset]);

  if (!isOpen) return null;

  const triggerDownload = (url, label) => {
    toast.info(tr('Preparing {label}...', 'Menyiapkan {label}...', { label }));
    window.location.href = url;
  };

  const handleCopyWhatsapp = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(buildWhatsappWeeklySummary(report, tr, formatRp));
      setCopied(true);
      toast.success(
        tr(
          'Copied weekly report — ready to paste in WhatsApp!',
          'Laporan mingguan disalin — siap tempel ke WhatsApp!'
        )
      );
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error(tr('Could not copy to clipboard', 'Gagal menyalin ke papan klip'));
    }
  };

  const handleSendEmail = async () => {
    setSendingEmail(true);
    try {
      const res = await apiPost('/api/reports/weekly/send-email', {});
      toast.success(res.message || tr('Weekly report emailed!', 'Laporan mingguan berhasil dikirim via email!'));
    } catch (err) {
      toast.error(err.message || tr('Could not send weekly email', 'Gagal mengirim email laporan mingguan'));
    } finally {
      setSendingEmail(false);
    }
  };

  const handlePrint = () => {
    if (!report) return;
    const w = window.open('', '_blank', 'width=820,height=900');
    if (!w) {
      window.print();
      return;
    }
    const docTitle = tr('Our Space Weekly Report ({start} - {end})', 'Laporan Mingguan Our Space ({start} - {end})', {
      start: report.period.start,
      end: report.period.end
    });
    const heading = tr('Our Space — Weekly Progress & Finance Report', 'Our Space — Laporan Progres & Keuangan Mingguan');
    const subtitle = tr('Period: {start} to {end} · Generated {date}', 'Periode: {start} s/d {end} · Dibuat {date}', {
      start: report.period.start,
      end: report.period.end,
      date: new Date(report.generatedAt).toLocaleString(locale)
    });
    const recentMeetingsHtml =
      report.progress.recentMeetings.length > 0
        ? `<h2>${tr('Meetings & Decisions This Week', 'Rapat & Keputusan Minggu Ini')}</h2><ul>${report.progress.recentMeetings
            .map((m) => `<li><strong>${m.topic}</strong>: ${m.decisions || tr('Notes recorded', 'Catatan tersimpan')}</li>`)
            .join('')}</ul>`
        : '';

    w.document.write(`<!doctype html>
<html>
<head>
  <title>${docTitle}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; padding: 32px; max-width: 760px; margin: 0 auto; }
    h1 { color: #9d174d; margin: 0 0 4px; font-size: 24px; }
    .sub { color: #6b7280; font-size: 13px; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 16px; }
    .card { border: 1px solid #e5e7eb; border-radius: 12px; padding: 14px; }
    .label { font-size: 11px; text-transform: uppercase; color: #6b7280; }
    .val { font-size: 17px; font-weight: 700; margin-top: 4px; }
    h2 { font-size: 15px; margin: 22px 0 10px; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; }
    ul { padding-left: 18px; font-size: 13px; line-height: 1.7; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <h1>${heading}</h1>
  <div class="sub">${subtitle}</div>
  <h2>${tr('Daily Finance (7 Days)', 'Keuangan Harian (7 Hari)')}</h2>
  <div class="grid">
    <div class="card"><div class="label">${tr('Income', 'Pemasukan')}</div><div class="val">${formatRp(report.dailyFinance.income)}</div></div>
    <div class="card"><div class="label">${tr('Expense', 'Pengeluaran')}</div><div class="val">${formatRp(report.dailyFinance.expense)}</div></div>
    <div class="card"><div class="label">${tr('Net Savings ({pct}%)', 'Tabungan Bersih ({pct}%)', { pct: report.dailyFinance.savingsRatePct })}</div><div class="val">${formatRp(report.dailyFinance.net)}</div></div>
  </div>
  <h2>${tr('Engagement & Wedding Fund', 'Dana Lamaran & Pernikahan')}</h2>
  <div class="grid">
    <div class="card"><div class="label">${tr('Combined Fund ({pct}%)', 'Dana Gabungan ({pct}%)', { pct: report.weddingFinance.progressPct })}</div><div class="val">${formatRp(report.weddingFinance.combinedFund)}</div></div>
    <div class="card"><div class="label">${tr('Target Budget', 'Target Anggaran')}</div><div class="val">${formatRp(report.weddingFinance.totalTarget)}</div></div>
    <div class="card"><div class="label">${tr('Remaining Gap', 'Sisa Kekurangan')}</div><div class="val">${formatRp(report.weddingFinance.remainingGap)}</div></div>
  </div>
  <h2>${tr('Investments & Wedding Progress', 'Investasi & Progres Pernikahan')}</h2>
  <ul>
    <li>${tr(
      'Investment Vault: <strong>{total}</strong> ({sign}{pct}%, Wedding allocated: {alloc})',
      'Brankas Investasi: <strong>{total}</strong> ({sign}{pct}%, Alokasi pernikahan: {alloc})',
      {
        total: formatRp(report.investments.totalValue),
        sign: report.investments.gainPct >= 0 ? '+' : '',
        pct: report.investments.gainPct,
        alloc: formatRp(report.investments.weddingAllocated)
      }
    )}</li>
    <li>${tr(
      'Checklist Progress: <strong>{done}/{total}</strong> ({pct}%) — {week} completed this week',
      'Progres Daftar Tugas: <strong>{done}/{total}</strong> ({pct}%) — {week} selesai minggu ini',
      {
        done: report.progress.tasksDone,
        total: report.progress.tasksTotal,
        pct: report.progress.tasksPct,
        week: report.progress.tasksCompletedThisWeekCount
      }
    )}</li>
    <li>${tr(
      'Vendors Paid: <strong>{paid}</strong> of {committed} committed ({count} vendors)',
      'Vendor Terbayar: <strong>{paid}</strong> dari {committed} komitmen ({count} vendor)',
      {
        paid: formatRp(report.progress.vendorsPaid),
        committed: formatRp(report.progress.vendorsCommitted),
        count: report.progress.vendorsCount
      }
    )}</li>
    <li>${tr(
      'Planner Items Ready: <strong>{ready}/{total}</strong> bought or wrapped',
      'Item Planner Siap: <strong>{ready}/{total}</strong> sudah dibeli atau dihias',
      {
        ready: report.progress.seserahanReady,
        total: report.progress.seserahanTotal
      }
    )}</li>
  </ul>
  ${recentMeetingsHtml}
  <script>window.onload = function() { window.print(); }</script>
</body>
</html>`);
    w.document.close();
  };

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-sheet !p-0 flex flex-col max-h-[90dvh] w-full sm:max-w-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-5 py-4 border-b border-white/[0.08] bg-[#141219] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-white truncate">
                {tr('Weekly Progress & Finance Report', 'Laporan Progres & Keuangan Mingguan')}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {report ? `${report.period.start} → ${report.period.end}` : tr('Loading weekly snapshot...', 'Memuat ringkasan mingguan...')}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
              aria-label={tr('Close Weekly Report', 'Tutup Laporan Mingguan')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Week Switcher */}
          <div className="flex items-center justify-between gap-2 bg-white/[0.04] rounded-xl p-1 border border-white/[0.07]">
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w + 1)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
              title={tr('Previous week', 'Minggu sebelumnya')}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-zinc-200">
              {weekOffset === 0
                ? tr('This Week (Last 7 Days)', 'Minggu Ini (7 Hari Terakhir)')
                : weekOffset === 1
                ? tr('Last Week', 'Minggu Lalu')
                : tr('{n} Weeks Ago', '{n} Minggu Lalu', { n: weekOffset })}
            </span>
            <button
              type="button"
              disabled={weekOffset === 0}
              onClick={() => setWeekOffset((w) => Math.max(0, w - 1))}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30"
              title={tr('Next week', 'Minggu berikutnya')}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Report Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {loading || !report ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5">
              <div className="spinner !w-6 !h-6" />
              <p className="text-xs text-zinc-400">
                {tr('Compiling weekly finance & wedding progress...', 'Menyusun laporan keuangan & progres pernikahan...')}
              </p>
            </div>
          ) : (
            <>
              {/* 1. Daily Finance Section */}
              <div className="app-card-elevated p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    {tr('Daily Finance (7 Days)', 'Keuangan Harian (7 Hari)')}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                      report.dailyFinance.expenseChangePct <= 0
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {tr('Expense {sign}{pct}% vs prev week', 'Pengeluaran {sign}{pct}% vs minggu lalu', {
                      sign: report.dailyFinance.expenseChangePct >= 0 ? '+' : '',
                      pct: report.dailyFinance.expenseChangePct
                    })}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between sm:flex-col sm:items-start gap-1">
                    <span className="text-[10px] uppercase text-zinc-500">{tr('Income', 'Pemasukan')}</span>
                    <span className="font-bold text-emerald-400 tabular-nums">{formatRp(report.dailyFinance.income)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between sm:flex-col sm:items-start gap-1">
                    <span className="text-[10px] uppercase text-zinc-500">{tr('Expense', 'Pengeluaran')}</span>
                    <span className="font-bold text-rose-400 tabular-nums">{formatRp(report.dailyFinance.expense)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between sm:flex-col sm:items-start gap-1">
                    <span className="text-[10px] uppercase text-zinc-500">
                      {tr('Saved ({pct}%)', 'Ditabung ({pct}%)', { pct: report.dailyFinance.savingsRatePct })}
                    </span>
                    <span className="font-bold text-white tabular-nums">{formatRp(report.dailyFinance.net)}</span>
                  </div>
                </div>

                {report.dailyFinance.topCategories.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                      {tr('Top Spending This Week', 'Pengeluaran Terbesar Minggu Ini')}
                    </p>
                    {report.dailyFinance.topCategories.slice(0, 3).map((cat) => (
                      <div key={cat.name} className="flex items-center justify-between text-xs gap-2">
                        <span className="text-zinc-300 truncate">{cat.name}</span>
                        <span className="text-zinc-400 tabular-nums shrink-0">
                          <strong className="text-white">{cat.percentage}%</strong> · {formatRp(cat.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. Engagement & Wedding Fund + Investments */}
              <div className="app-card-elevated p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Heart className="w-4 h-4" style={{ color: 'var(--color-accent)' }} />
                    {tr('Engagement & Wedding Fund', 'Dana Lamaran & Pernikahan')}
                  </span>
                  <span className="badge text-[10px] tabular-nums">
                    {tr('{pct}% Funded', '{pct}% Terkumpul', { pct: report.weddingFinance.progressPct })}
                  </span>
                </div>

                <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${report.weddingFinance.progressPct}%`, background: 'var(--color-accent)' }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">{tr('Combined Fund', 'Dana Gabungan')}</span>
                    <span className="font-bold text-white tabular-nums">{formatRp(report.weddingFinance.combinedFund)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">{tr('Target Budget', 'Target Anggaran')}</span>
                    <span className="font-bold text-zinc-200 tabular-nums">{formatRp(report.weddingFinance.totalTarget)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">{tr('Week Deposits', 'Setoran Minggu Ini')}</span>
                    <span className="font-bold text-emerald-400 tabular-nums">+{formatRp(report.weddingFinance.weekDeposits)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">{tr('Investments Vault', 'Brankas Investasi')}</span>
                    <span className="font-bold text-white tabular-nums">{formatRp(report.investments.totalValue)}</span>
                  </div>
                </div>
              </div>

              {/* 3. Wedding Progress & Upcoming Deadlines */}
              <div className="app-card-elevated p-4 space-y-3">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sky-400" />
                  {tr('Weekly Planning Progress', 'Progres Perencanaan Mingguan')}
                </span>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-black/25 p-2.5">
                    <span className="text-[10px] uppercase text-zinc-500 block">{tr('Checklist', 'Daftar Tugas')}</span>
                    <span className="font-bold text-white text-sm tabular-nums">
                      {report.progress.tasksDone}/{report.progress.tasksTotal} ({report.progress.tasksPct}%)
                    </span>
                    <span className="text-[10px] text-emerald-400 block">
                      {tr('+{count} done this week', '+{count} selesai minggu ini', {
                        count: report.progress.tasksCompletedThisWeekCount
                      })}
                    </span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5">
                    <span className="text-[10px] uppercase text-zinc-500 block">
                      {tr('Planner & Vendors', 'Planner & Vendor')}
                    </span>
                    <span className="font-bold text-white text-sm tabular-nums">
                      {tr('{ready}/{total} Items', '{ready}/{total} Item', {
                        ready: report.progress.seserahanReady,
                        total: report.progress.seserahanTotal
                      })}
                    </span>
                    <span className="text-[10px] text-zinc-400 block">
                      {tr('{count} vendors tracked', '{count} vendor tercatat', { count: report.progress.vendorsCount })}
                    </span>
                  </div>
                </div>

                {report.progress.upcomingDeadlines.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {tr('Upcoming Deadlines (Next 14 Days)', 'Tenggat Waktu Mendatang (14 Hari ke Depan)')}
                    </p>
                    {report.progress.upcomingDeadlines.map((t) => (
                      <div key={t.id} className="flex items-center justify-between text-xs gap-2">
                        <span className="text-zinc-200 truncate">{t.title}</span>
                        <span className="text-[11px] text-amber-300 shrink-0 tabular-nums">{t.due_date}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-emerald-400">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {tr(
                      'Fail-safe backups active ({count} snapshots)',
                      'Cadangan otomatis aktif ({count} cuplikan)',
                      { count: report.backupHealth.totalDiskSnapshots }
                    )}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Action Bar Footer */}
        <div
          className="shrink-0 px-4 sm:px-5 pt-3 border-t border-white/[0.08] bg-[#141219] space-y-2"
          style={{ paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom))' }}
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  '/api/reports/export/excel',
                  tr('Live Excel Report (.xlsx)', 'Laporan Excel Langsung (.xlsx)')
                )
              }
              className="btn-primary text-xs py-2.5 px-3"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Export Excel (.xlsx)', 'Ekspor Excel (.xlsx)')}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  '/api/reports/export/template',
                  tr('Blank Excel Template (.xlsx)', 'Templat Excel Kosong (.xlsx)')
                )
              }
              className="btn-secondary text-xs py-2.5 px-3"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Excel Template', 'Templat Excel')}</span>
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleCopyWhatsapp}
              disabled={!report}
              className="btn-secondary text-[11px] py-2 px-2"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
              <span>{copied ? tr('Copied', 'Disalin') : 'WhatsApp'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={!report}
              className="btn-secondary text-[11px] py-2 px-2"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>{tr('Print / PDF', 'Cetak / PDF')}</span>
            </button>
            <button
              type="button"
              onClick={handleSendEmail}
              disabled={sendingEmail || !report}
              className="btn-secondary text-[11px] py-2 px-2"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span>{sendingEmail ? tr('Sending...', 'Mengirim...') : tr('Email Us', 'Kirim Email')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
