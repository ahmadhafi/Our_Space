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

const formatRp = (n) => `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;

function buildWhatsappWeeklySummary(r) {
  const lines = [
    `📊 *OUR SPACE — WEEKLY REPORT*`,
    `📅 Periode: ${r.period.start} s/d ${r.period.end}`,
    '',
    `💰 *Keuangan Harian (7 Hari)*`,
    `• Masuk: ${formatRp(r.dailyFinance.income)}`,
    `• Keluar: ${formatRp(r.dailyFinance.expense)} (${r.dailyFinance.expenseChangePct >= 0 ? '+' : ''}${r.dailyFinance.expenseChangePct}% vs minggu lalu)`,
    `• Tabungan Bersih: ${formatRp(r.dailyFinance.net)} (${r.dailyFinance.savingsRatePct}%)`,
    '',
    `💍 *Dana Lamaran & Wedding*`,
    `• Setoran minggu ini: ${formatRp(r.weddingFinance.weekDeposits)}`,
    `• Pengeluaran minggu ini: ${formatRp(r.weddingFinance.weekExpenses)}`,
    `• Total Dana Gabungan: ${formatRp(r.weddingFinance.combinedFund)} / ${formatRp(r.weddingFinance.totalTarget)} (${r.weddingFinance.progressPct}%)`,
    '',
    `📈 *Investment Vault*`,
    `• Total: ${formatRp(r.investments.totalValue)} (${r.investments.gainPct >= 0 ? '+' : ''}${r.investments.gainPct}%)`,
    '',
    `✅ *Progres Wedding*`,
    `• Checklist: ${r.progress.tasksDone}/${r.progress.tasksTotal} (${r.progress.tasksPct}%) · +${r.progress.tasksCompletedThisWeekCount} selesai minggu ini`,
    `• Planner Items: ${r.progress.seserahanReady}/${r.progress.seserahanTotal} siap`,
    `• Backup Server: ${r.backupHealth.totalDiskSnapshots} snapshot aman`,
    '',
    `_Semangat menuju hari bahagia!_`
  ];
  return lines.join('\n');
}

export default function WeeklyReportModal({ isOpen, onClose }) {
  const { toast } = useUi();
  const [weekOffset, setWeekOffset] = useState(0);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [copied, setCopied] = useState(false);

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
      .catch((err) => toast.error(err.message || 'Could not load weekly report'))
      .finally(() => setLoading(false));
  }, [isOpen, weekOffset]);

  if (!isOpen) return null;

  const triggerDownload = (url, label) => {
    toast.info(`Preparing ${label}...`);
    window.location.href = url;
  };

  const handleCopyWhatsapp = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(buildWhatsappWeeklySummary(report));
      setCopied(true);
      toast.success('Copied weekly report — ready to paste in WhatsApp!');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  const handleSendEmail = async () => {
    setSendingEmail(true);
    try {
      const res = await apiPost('/api/reports/weekly/send-email', {});
      toast.success(res.message || 'Weekly report emailed!');
    } catch (err) {
      toast.error(err.message || 'Could not send weekly email');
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
    w.document.write(`<!doctype html>
<html>
<head>
  <title>Our Space Weekly Report (${report.period.start} - ${report.period.end})</title>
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
  <h1>Our Space — Weekly Progress & Finance Report</h1>
  <div class="sub">Period: ${report.period.start} to ${report.period.end} · Generated ${new Date(report.generatedAt).toLocaleString()}</div>
  <h2>Daily Finance (7 Days)</h2>
  <div class="grid">
    <div class="card"><div class="label">Income</div><div class="val">${formatRp(report.dailyFinance.income)}</div></div>
    <div class="card"><div class="label">Expense</div><div class="val">${formatRp(report.dailyFinance.expense)}</div></div>
    <div class="card"><div class="label">Net Savings (${report.dailyFinance.savingsRatePct}%)</div><div class="val">${formatRp(report.dailyFinance.net)}</div></div>
  </div>
  <h2>Lamaran & Wedding Fund</h2>
  <div class="grid">
    <div class="card"><div class="label">Combined Fund (${report.weddingFinance.progressPct}%)</div><div class="val">${formatRp(report.weddingFinance.combinedFund)}</div></div>
    <div class="card"><div class="label">Target Budget</div><div class="val">${formatRp(report.weddingFinance.totalTarget)}</div></div>
    <div class="card"><div class="label">Remaining Gap</div><div class="val">${formatRp(report.weddingFinance.remainingGap)}</div></div>
  </div>
  <h2>Investments & Wedding Progress</h2>
  <ul>
    <li>Investment Vault: <strong>${formatRp(report.investments.totalValue)}</strong> (${report.investments.gainPct >= 0 ? '+' : ''}${report.investments.gainPct}%, Wedding allocated: ${formatRp(report.investments.weddingAllocated)})</li>
    <li>Checklist Progress: <strong>${report.progress.tasksDone}/${report.progress.tasksTotal}</strong> (${report.progress.tasksPct}%) — ${report.progress.tasksCompletedThisWeekCount} completed this week</li>
    <li>Vendors Paid: <strong>${formatRp(report.progress.vendorsPaid)}</strong> of ${formatRp(report.progress.vendorsCommitted)} committed (${report.progress.vendorsCount} vendors)</li>
    <li>Planner Items Ready: <strong>${report.progress.seserahanReady}/${report.progress.seserahanTotal}</strong> bought or wrapped</li>
  </ul>
  ${report.progress.recentMeetings.length > 0 ? `<h2>Meetings & Decisions This Week</h2><ul>${report.progress.recentMeetings.map((m) => `<li><strong>${m.topic}</strong>: ${m.decisions || 'Notes recorded'}</li>`).join('')}</ul>` : ''}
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
                Weekly Progress & Finance Report
              </h3>
              <p className="text-[11px] text-zinc-400">
                {report ? `${report.period.start} → ${report.period.end}` : 'Loading weekly snapshot...'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
              aria-label="Close Weekly Report"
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
              title="Previous week"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-zinc-200">
              {weekOffset === 0 ? 'This Week (Last 7 Days)' : weekOffset === 1 ? 'Last Week' : `${weekOffset} Weeks Ago`}
            </span>
            <button
              type="button"
              disabled={weekOffset === 0}
              onClick={() => setWeekOffset((w) => Math.max(0, w - 1))}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30"
              title="Next week"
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
              <p className="text-xs text-zinc-400">Compiling weekly finance & wedding progress...</p>
            </div>
          ) : (
            <>
              {/* 1. Daily Finance Section */}
              <div className="app-card-elevated p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    Daily Finance (7 Days)
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                      report.dailyFinance.expenseChangePct <= 0
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    Expense {report.dailyFinance.expenseChangePct >= 0 ? '+' : ''}
                    {report.dailyFinance.expenseChangePct}% vs prev week
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between sm:flex-col sm:items-start gap-1">
                    <span className="text-[10px] uppercase text-zinc-500">Income</span>
                    <span className="font-bold text-emerald-400 tabular-nums">{formatRp(report.dailyFinance.income)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between sm:flex-col sm:items-start gap-1">
                    <span className="text-[10px] uppercase text-zinc-500">Expense</span>
                    <span className="font-bold text-rose-400 tabular-nums">{formatRp(report.dailyFinance.expense)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between sm:flex-col sm:items-start gap-1">
                    <span className="text-[10px] uppercase text-zinc-500">Saved ({report.dailyFinance.savingsRatePct}%)</span>
                    <span className="font-bold text-white tabular-nums">{formatRp(report.dailyFinance.net)}</span>
                  </div>
                </div>

                {report.dailyFinance.topCategories.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500">Top Spending This Week</p>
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

              {/* 2. Lamaran & Wedding Fund + Investments */}
              <div className="app-card-elevated p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Heart className="w-4 h-4" style={{ color: 'var(--color-accent)' }} />
                    Lamaran & Wedding Fund
                  </span>
                  <span className="badge text-[10px] tabular-nums">{report.weddingFinance.progressPct}% Funded</span>
                </div>

                <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${report.weddingFinance.progressPct}%`, background: 'var(--color-accent)' }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Combined Fund</span>
                    <span className="font-bold text-white tabular-nums">{formatRp(report.weddingFinance.combinedFund)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Target Budget</span>
                    <span className="font-bold text-zinc-200 tabular-nums">{formatRp(report.weddingFinance.totalTarget)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Week Deposits</span>
                    <span className="font-bold text-emerald-400 tabular-nums">+{formatRp(report.weddingFinance.weekDeposits)}</span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Investments Vault</span>
                    <span className="font-bold text-white tabular-nums">{formatRp(report.investments.totalValue)}</span>
                  </div>
                </div>
              </div>

              {/* 3. Wedding Progress & Upcoming Deadlines */}
              <div className="app-card-elevated p-4 space-y-3">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-sky-400" />
                  Weekly Planning Progress
                </span>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-black/25 p-2.5">
                    <span className="text-[10px] uppercase text-zinc-500 block">Checklist</span>
                    <span className="font-bold text-white text-sm tabular-nums">
                      {report.progress.tasksDone}/{report.progress.tasksTotal} ({report.progress.tasksPct}%)
                    </span>
                    <span className="text-[10px] text-emerald-400 block">
                      +{report.progress.tasksCompletedThisWeekCount} done this week
                    </span>
                  </div>
                  <div className="rounded-xl bg-black/25 p-2.5">
                    <span className="text-[10px] uppercase text-zinc-500 block">Planner & Vendors</span>
                    <span className="font-bold text-white text-sm tabular-nums">
                      {report.progress.seserahanReady}/{report.progress.seserahanTotal} Items
                    </span>
                    <span className="text-[10px] text-zinc-400 block">
                      {report.progress.vendorsCount} vendors tracked
                    </span>
                  </div>
                </div>

                {report.progress.upcomingDeadlines.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                    <p className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Upcoming Deadlines (Next 14 Days)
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
                    Fail-safe backups active ({report.backupHealth.totalDiskSnapshots} snapshots)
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
              onClick={() => triggerDownload('/api/reports/export/excel', 'Live Excel Report (.xlsx)')}
              className="btn-primary text-xs py-2.5 px-3"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
              <span>Export Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => triggerDownload('/api/reports/export/template', 'Blank Excel Template (.xlsx)')}
              className="btn-secondary text-xs py-2.5 px-3"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Excel Template</span>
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
              <span>{copied ? 'Copied' : 'WhatsApp'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={!report}
              className="btn-secondary text-[11px] py-2 px-2"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>Print / PDF</span>
            </button>
            <button
              type="button"
              onClick={handleSendEmail}
              disabled={sendingEmail || !report}
              className="btn-secondary text-[11px] py-2 px-2"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span>{sendingEmail ? 'Sending...' : 'Email Us'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
