import { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Heart, Settings, Sparkles, BarChart3, Bell, Columns2, List,
  Star, CheckCircle2, ThumbsUp, ThumbsDown, AlertTriangle,
  CalendarDays, MessageCircle, Link2, Users, Gift, LayoutGrid,
  FolderCheck, Share2, Copy, ExternalLink, RefreshCw, ArrowRight,
  Flame, CreditCard, CheckSquare, Search
} from 'lucide-react';
import useSWR from 'swr';
import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from '../hooks/useApi';
import { useUi } from '../components/UiProvider';
import { useLanguage } from '../i18n';
import { FloatingHearts, HeartBurst } from '../components/LoveAnimations';
import { buildWaUrl } from '../utils/whatsapp';

const WeddingFinanceTab = lazy(() => import('../components/WeddingFinanceTab'));
const SeserahanPlanner = lazy(() => import('../components/SeserahanPlanner'));
const WeddingMoodboardTab = lazy(() => import('../components/WeddingMoodboardTab'));
const WeddingRundownTab = lazy(() => import('../components/WeddingRundownTab'));
const WeddingDocumentsTab = lazy(() => import('../components/WeddingDocumentsTab'));
const WeddingNotesHub = lazy(() => import('../components/WeddingNotesHub'));
const WeeklyReportModal = lazy(() => import('../components/WeeklyReportModal'));
const AiCoachChatModal = lazy(() => import('../components/AiCoachChatModal'));
const WeddingCalendarTab = lazy(() => import('../components/WeddingCalendarTab'));
const WeddingRsvpGiftsTab = lazy(() => import('../components/WeddingRsvpGiftsTab'));
const WeddingSeatingTab = lazy(() => import('../components/WeddingSeatingTab'));

const TAB_FALLBACK = (
  <div className="py-12 flex justify-center">
    <div className="spinner !w-6 !h-6" />
  </div>
);

const formatRp = (amount) => `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;

const STAGE_KEYS = ['lamaran', '12-6m', '6-3m', '3-1m', 'final-month'];
function getStageLabel(stage, tr) {
  const map = {
    'lamaran': tr('Engagement', 'Lamaran'),
    '12-6m': tr('12–6 Months', '12–6 Bulan'),
    '6-3m': tr('6–3 Months', '6–3 Bulan'),
    '3-1m': tr('3–1 Month', '3–1 Bulan'),
    'final-month': tr('Final Month', 'Bulan Terakhir')
  };
  return map[stage] || stage;
}

const TASK_CATEGORIES = ['Admin/KUA', 'Vendor', 'Family', 'Seserahan', 'Attire', 'Invitation', 'Other'];
function getTaskCategoryLabel(cat, tr) {
  const map = {
    'Admin/KUA': tr('Legal / Admin', 'Admin / KUA'),
    'Vendor': tr('Vendor', 'Vendor'),
    'Family': tr('Family', 'Keluarga'),
    'Seserahan': tr('Gifts & Planner', 'Seserahan'),
    'Attire': tr('Attire', 'Busana'),
    'Invitation': tr('Invitation', 'Undangan'),
    'Other': tr('Other', 'Lainnya')
  };
  return map[cat] || cat;
}

const VENDOR_CATEGORIES = ['Venue', 'Catering', 'MUA', 'Photo/Video', 'Decoration', 'Attire', 'Mahar/Seserahan', 'Ring', 'Entertainment', 'Other'];
function getVendorCategoryLabel(cat, tr) {
  const map = {
    'Venue': tr('Venue', 'Lokasi / Gedung'),
    'Catering': tr('Catering', 'Katering'),
    'MUA': tr('Makeup Artist', 'MUA / Riasan'),
    'Photo/Video': tr('Photo / Video', 'Foto / Video'),
    'Decoration': tr('Decoration', 'Dekorasi'),
    'Attire': tr('Attire', 'Busana'),
    'Mahar/Seserahan': tr('Dowry / Gifts', 'Mahar / Seserahan'),
    'Ring': tr('Rings', 'Cincin'),
    'Entertainment': tr('Entertainment', 'Hiburan'),
    'Other': tr('Other', 'Lainnya')
  };
  return map[cat] || cat;
}

const VENDOR_STATUS_KEYS = ['shortlist', 'booked', 'dp_paid', 'paid_off', 'cancelled'];
function getVendorStatusMeta(status, tr) {
  const map = {
    shortlist: { label: tr('Shortlist', 'Daftar Pilihan'), cls: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30' },
    booked: { label: tr('Booked', 'Dipesan'), cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
    dp_paid: { label: tr('Deposit Paid', 'DP Terbayar'), cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
    paid_off: { label: tr('Paid Off', 'Lunas'), cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    cancelled: { label: tr('Cancelled', 'Dibatalkan'), cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' }
  };
  return map[status] || map.shortlist;
}

const SIDE_KEYS = ['groom', 'bride', 'mutual', 'family', 'work'];
function getSideLabel(side, tr) {
  const map = {
    groom: 'Hafi',
    bride: 'Lila',
    mutual: tr('Mutual', 'Bersama'),
    family: tr('Family', 'Keluarga'),
    work: tr('Work', 'Rekan Kerja')
  };
  return map[side] || side;
}

function getInviteStatusMeta(status, tr) {
  const map = {
    planned: { label: tr('Planned', 'Direncanakan'), cls: 'bg-zinc-500/20 text-zinc-300' },
    invited: { label: tr('Invited', 'Diundang'), cls: 'bg-sky-500/15 text-sky-300' },
    confirmed: { label: tr('Confirmed', 'Hadir'), cls: 'bg-emerald-500/15 text-emerald-300' },
    declined: { label: tr('Declined', 'Berhalangan'), cls: 'bg-rose-500/15 text-rose-300' }
  };
  return map[status] || map.planned;
}

export default function WeddingPage() {
  const { t, tr } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  // 5 calm main tabs (fit 1 phone screen without horizontal scroll)
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'dana' | 'prep' | 'guests' | 'calendar'
  const [danaSub, setDanaSub] = useState('budget'); // 'budget' | 'seserahan'
  const [prepSub, setPrepSub] = useState('checklist'); // 'checklist' | 'vendors' | 'docs' | 'rundown' | 'moodboard'
  const [calSub, setCalSub] = useState('calendar'); // 'calendar' | 'notes'
  const [showSettings, setShowSettings] = useState(false);
  const [showAiCoach, setShowAiCoach] = useState(false);
  const [showWeeklyReport, setShowWeeklyReport] = useState(false);
  const [showBurst, setShowBurst] = useState(false);

  // Sync ?tab=...&sub=... from Global Search or deep links
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const subParam = searchParams.get('sub');
    if (!tabParam) return;
    if (['overview', 'dana', 'prep', 'guests', 'calendar'].includes(tabParam)) {
      setActiveTab(tabParam);
      if (tabParam === 'dana' && ['budget', 'seserahan'].includes(subParam)) {
        setDanaSub(subParam);
      } else if (tabParam === 'prep' && ['checklist', 'vendors', 'docs', 'rundown', 'moodboard'].includes(subParam)) {
        setPrepSub(subParam);
      } else if (tabParam === 'calendar' && ['calendar', 'notes'].includes(subParam)) {
        setCalSub(subParam);
      }
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Seamless routing helper for any shortcut button (keeps all legacy tab IDs working)
  const switchTo = (tabId, subId) => {
    if (subId && ['dana', 'prep', 'calendar'].includes(tabId)) {
      if (tabId === 'dana') setDanaSub(subId);
      if (tabId === 'prep') setPrepSub(subId);
      if (tabId === 'calendar') setCalSub(subId);
      return setActiveTab(tabId);
    }
    if (tabId === 'overview') return setActiveTab('overview');
    if (tabId === 'budget' || tabId === 'seserahan') {
      setDanaSub(tabId);
      return setActiveTab('dana');
    }
    if (['checklist', 'vendors', 'docs', 'rundown', 'moodboard'].includes(tabId)) {
      setPrepSub(tabId);
      return setActiveTab('prep');
    }
    if (tabId === 'guests') return setActiveTab('guests');
    if (tabId === 'calendar' || tabId === 'notes') {
      setCalSub(tabId);
      return setActiveTab('calendar');
    }
    setActiveTab(tabId);
  };

  const triggerBurst = () => {
    setShowBurst(true);
    setTimeout(() => setShowBurst(false), 1000);
  };

  const { data: overview, mutate: mutateOverview, isLoading: overviewLoading } = useSWR('/api/wedding/overview', apiGet);
  const { data: financeData, mutate: mutateFinance } = useSWR('/api/wedding/finance', apiGet);
  const { data: budgetData, mutate: mutateBudgetItems } = useSWR('/api/wedding/budget-items', apiGet);
  const { data: seserahanData, mutate: mutateSeserahan } = useSWR('/api/wedding/seserahan', apiGet);
  const { data: tasksData, mutate: mutateTasks } = useSWR('/api/wedding/tasks', apiGet);
  const { data: vendorsData, mutate: mutateVendors } = useSWR('/api/wedding/vendors', apiGet);
  const { data: docsData, mutate: mutateDocs } = useSWR('/api/wedding/documents', apiGet);
  const { data: rundownData, mutate: mutateRundown } = useSWR('/api/wedding/rundown', apiGet);
  const { data: moodboardData, mutate: mutateMoodboard } = useSWR('/api/wedding/moodboard', apiGet);
  const { data: guestsData, mutate: mutateGuests } = useSWR('/api/wedding/guests', apiGet);
  const { data: notesData, mutate: mutateNotes } = useSWR('/api/wedding/notes', apiGet);
  const { data: coupleEventsData, mutate: mutateCoupleEvents } = useSWR('/api/wedding/couple-events', apiGet);

  const refreshAll = async () => {
    await Promise.all([
      mutateOverview(),
      mutateFinance(),
      mutateBudgetItems(),
      mutateSeserahan(),
      mutateTasks(),
      mutateVendors(),
      mutateDocs(),
      mutateRundown(),
      mutateMoodboard(),
      mutateGuests(),
      mutateNotes(),
      mutateCoupleEvents()
    ]);
  };

  if (overviewLoading && !overview) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <div className="spinner !w-8 !h-8 mb-3" />
        <p className="text-xs text-zinc-500">{t('wedding.loading')}</p>
      </div>
    );
  }

  return (
    <div className="animate-fade-in px-3 sm:px-4 pb-6 space-y-3.5">
      <HeartBurst active={showBurst} />

      {/* Minimal 1-Row Header */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-1.5 truncate">
            <span className="truncate">{overview?.settings?.title || tr('Our Wedding', 'Pernikahan Kami')}</span>
            <Heart className="w-4 h-4 animate-heartbeat shrink-0" style={{ color: 'var(--color-accent)' }} fill="currentColor" />
          </h1>
          <p className="text-[11px] text-zinc-500 truncate">{t('wedding.subtitle')}</p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowAiCoach(true)}
            className="btn-primary text-[11px] py-2 px-2.5"
            title={t('wedding.aiCoach')}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI</span>
          </button>
          <button
            type="button"
            onClick={() => setShowWeeklyReport(true)}
            className="btn-secondary text-xs p-2"
            title={t('wedding.reportExcel')}
            aria-label={t('wedding.reportExcel')}
          >
            <BarChart3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="btn-secondary text-xs p-2"
            title={t('wedding.settings')}
            aria-label={t('wedding.settings')}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Clean 5-Tab Bar (fits 100% on mobile screen, zero horizontal scroll) */}
      <div className="grid grid-cols-5 bg-[#141219] p-1 rounded-2xl border border-white/[0.08] gap-1">
        {[
          { id: 'overview', label: tr('Home', 'Ringkas') },
          { id: 'dana', label: tr('Budget', 'Dana') },
          { id: 'prep', label: tr('Plan', 'Rencana') },
          { id: 'guests', label: tr('Guests', 'Tamu') },
          { id: 'calendar', label: tr('Calendar', 'Kalender') }
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-2 px-1 rounded-xl text-[11px] sm:text-xs font-medium transition-all truncate text-center ${
                active ? 'text-[#0b0a0e] font-bold shadow-sm' : 'text-zinc-400 hover:text-zinc-100'
              }`}
              style={active ? { background: 'var(--color-accent)' } : undefined}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'overview' && (
        <OverviewTab
          overview={overview}
          onOpenSettings={() => setShowSettings(true)}
          onSwitchTab={switchTo}
        />
      )}

      {activeTab === 'dana' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 bg-white/[0.04] p-1 rounded-xl border border-white/[0.06] gap-1">
            {[
              { id: 'budget', label: tr('Cashflow & Budget', 'Anggaran') },
              { id: 'seserahan', label: t('wedding.tabSeserahan') }
            ].map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setDanaSub(sub.id)}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                  danaSub === sub.id ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {danaSub === 'budget' ? (
            <Suspense fallback={TAB_FALLBACK}>
              <WeddingFinanceTab
                financeData={financeData}
                budgetData={budgetData}
                seserahanData={seserahanData}
                savings={overview?.savings}
                onRefresh={refreshAll}
                onCelebrate={triggerBurst}
                onOpenSeserahan={() => setDanaSub('seserahan')}
              />
            </Suspense>
          ) : (
            <Suspense fallback={TAB_FALLBACK}>
              <SeserahanPlanner
                seserahanData={seserahanData}
                onRefresh={refreshAll}
                onCelebrate={triggerBurst}
              />
            </Suspense>
          )}
        </div>
      )}

      {activeTab === 'prep' && (
        <div className="space-y-3">
          <div className="grid grid-cols-5 bg-white/[0.04] p-1 rounded-xl border border-white/[0.06] gap-1">
            {[
              { id: 'checklist', label: tr('Tasks', 'Tugas') },
              { id: 'vendors', label: tr('Vendors', 'Vendor') },
              { id: 'docs', label: tr('Docs', 'Berkas') },
              { id: 'rundown', label: tr('Rundown', 'Rundown') },
              { id: 'moodboard', label: tr('Mood', 'Mood') }
            ].map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setPrepSub(sub.id)}
                className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-all truncate ${
                  prepSub === sub.id ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {prepSub === 'checklist' && (
            <ChecklistTab
              tasks={tasksData?.tasks || []}
              users={overview?.users || []}
              onRefresh={refreshAll}
              onCelebrate={triggerBurst}
            />
          )}

          {prepSub === 'vendors' && (
            <VendorsTab
              vendors={vendorsData?.vendors || []}
              targetBudget={overview?.savings?.target || 0}
              onRefresh={refreshAll}
              onCelebrate={triggerBurst}
            />
          )}

          {prepSub === 'docs' && (
            <Suspense fallback={TAB_FALLBACK}>
              <WeddingDocumentsTab
                documentsData={docsData}
                vendors={vendorsData?.vendors || []}
                onRefresh={refreshAll}
                onCelebrate={triggerBurst}
              />
            </Suspense>
          )}

          {prepSub === 'rundown' && (
            <Suspense fallback={TAB_FALLBACK}>
              <WeddingRundownTab
                items={rundownData?.items || []}
                weddingTitle={overview?.settings?.title || tr('Our Wedding', 'Pernikahan Kami')}
                onRefresh={refreshAll}
              />
            </Suspense>
          )}

          {prepSub === 'moodboard' && (
            <Suspense fallback={TAB_FALLBACK}>
              <WeddingMoodboardTab
                items={moodboardData?.items || []}
                onRefresh={refreshAll}
              />
            </Suspense>
          )}
        </div>
      )}

      {activeTab === 'guests' && (
        <GuestsTab
          guests={guestsData?.guests || []}
          cateringCostPerPax={overview?.guestsSummary?.cateringCostPerPax || 0}
          onOpenSettings={() => setShowSettings(true)}
          onRefresh={refreshAll}
        />
      )}

      {activeTab === 'calendar' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 bg-white/[0.04] p-1 rounded-xl border border-white/[0.06] gap-1">
            {[
              { id: 'calendar', label: tr('Calendar & Journal', 'Kalender & Buku Kita') },
              { id: 'notes', label: tr('Meetings & Notes', 'Rapat & Catatan') }
            ].map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setCalSub(sub.id)}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all truncate ${
                  calSub === sub.id ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {calSub === 'calendar' ? (
            <Suspense fallback={TAB_FALLBACK}>
              <WeddingCalendarTab
                overview={overview}
                tasks={tasksData?.tasks || []}
                vendors={vendorsData?.vendors || []}
                notes={notesData?.notes || []}
                coupleEvents={coupleEventsData?.events || []}
                onRefresh={refreshAll}
              />
            </Suspense>
          ) : (
            <Suspense fallback={TAB_FALLBACK}>
              <WeddingNotesHub
                notes={notesData?.notes || []}
                vendors={vendorsData?.vendors || []}
                users={overview?.users || []}
                onRefresh={refreshAll}
                onCelebrate={triggerBurst}
              />
            </Suspense>
          )}
        </div>
      )}

      {showSettings && (
        <SettingsModal
          settings={overview?.settings}
          goals={overview?.availableGoals || []}
          onClose={() => setShowSettings(false)}
          onSaved={async () => {
            setShowSettings(false);
            await refreshAll();
          }}
        />
      )}

      {showAiCoach && (
        <Suspense fallback={TAB_FALLBACK}>
          <AiCoachChatModal isOpen={showAiCoach} onClose={() => setShowAiCoach(false)} />
        </Suspense>
      )}
      {showWeeklyReport && (
        <Suspense fallback={TAB_FALLBACK}>
          <WeeklyReportModal isOpen={showWeeklyReport} onClose={() => setShowWeeklyReport(false)} />
        </Suspense>
      )}
    </div>
  );
}

/* ─────────────────────────── OVERVIEW TAB ─────────────────────────── */
function OverviewTab({ overview, onOpenSettings, onSwitchTab }) {
  const { locale, t, tr } = useLanguage();
  const [showAllFocus, setShowAllFocus] = useState(false);
  if (!overview) return null;
  const {
    countdown,
    savings,
    tasksSummary,
    vendorsSummary,
    guestsSummary,
    documentsSummary,
    focusThisWeek = [],
    readinessPct,
    upcomingDeadlines,
    linkedGoal
  } = overview;
  const visibleFocus = showAllFocus ? focusThisWeek : focusThisWeek.slice(0, 3);

  const formattedDate = countdown?.weddingDate
    ? new Date(`${countdown.weddingDate}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
    : null;
  const formattedLamaranDate = countdown?.engagementDate
    ? new Date(`${countdown.engagementDate}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  const paceBadge = {
    completed: { text: tr('Target Reached', 'Target Tercapai'), cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    on_track: { text: tr('On Track', 'Sesuai Rencana'), cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    tight: { text: tr('Pick Up Pace', 'Perlu Dipercepat'), cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
    overdue: { text: tr('Date Passed', 'Tanggal Terlewat'), cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
    no_date: { text: tr('Set Wedding Date', 'Atur Tanggal Nikah'), cls: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30' },
    no_target: { text: tr('Set Target Budget', 'Atur Target Anggaran'), cls: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30' }
  }[savings.paceStatus] || { text: tr('Planning', 'Perencanaan'), cls: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30' };

  return (
    <div className="space-y-4">
      {/* Dual Milestone Hero Countdown Card (Engagement -> Wedding) */}
      <div
        className="rounded-3xl p-5 sm:p-6 border relative overflow-hidden space-y-4"
        style={{
          background: 'linear-gradient(145deg, var(--color-accent-light), #141219 58%)',
          borderColor: 'var(--color-accent-border)'
        }}
      >
        <FloatingHearts count={6} />
        <div className="relative z-10 flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <span className="badge text-[11px]">
              {formattedDate
                ? tr('Wedding: {date}', 'Pernikahan: {date}', { date: formattedDate })
                : tr('Start from Engagement → Wedding', 'Mulai dari Lamaran → Pernikahan')}
            </span>
            {countdown?.daysRemaining !== null && countdown?.daysRemaining !== undefined ? (
              <div className="pt-1">
                <div className="text-4xl sm:text-5xl font-extrabold tracking-tight text-zinc-50 leading-none">
                  {countdown.daysRemaining > 0 ? countdown.daysRemaining : countdown.daysRemaining === 0 ? tr('TODAY', 'HARI INI') : '✓'}
                </div>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1.5">
                  {countdown.daysRemaining > 0
                    ? t('wedding.daysToWedding', { months: countdown.monthsRemaining })
                    : countdown.daysRemaining === 0
                    ? t('wedding.happyDay')
                    : t('wedding.marriedBegun')}
                </p>
              </div>
            ) : (
              <div className="pt-2">
                <p className="text-lg font-bold text-zinc-100">{t('wedding.setDates')}</p>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="btn-primary text-xs py-2 px-4 mt-3"
                >
                  {t('wedding.configurePlan')}
                </button>
              </div>
            )}
          </div>

          {/* Readiness Ring */}
          <div className="flex flex-col items-center shrink-0">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center p-1.5"
              style={{
                background: `conic-gradient(var(--color-accent) ${readinessPct * 3.6}deg, rgba(255,255,255,0.08) 0deg)`
              }}
            >
              <div className="w-full h-full rounded-full bg-[#141219] flex flex-col items-center justify-center">
                <span className="text-lg font-bold text-zinc-100 leading-none">{readinessPct}%</span>
                <span className="text-[9px] text-zinc-500 mt-0.5 uppercase tracking-wider">{t('wedding.ready')}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Step 1 Engagement Countdown Strip */}
        <div className="relative z-10 pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{ background: 'var(--color-accent)' }} />
            <span className="text-zinc-300 font-semibold">{t('wedding.step1Lamaran')}</span>
            {formattedLamaranDate ? (
              <span className="text-zinc-100 font-bold">
                {countdown.lamaranDaysRemaining > 0
                  ? tr('{days} days ({date})', '{days} hari ({date})', { days: countdown.lamaranDaysRemaining, date: formattedLamaranDate })
                  : countdown.lamaranDaysRemaining === 0
                  ? tr('Today!', 'Hari ini!')
                  : tr('Done ({date})', 'Selesai ({date})', { date: formattedLamaranDate })}
              </span>
            ) : (
              <button type="button" onClick={onOpenSettings} className="underline text-zinc-400 hover:text-white">
                {t('wedding.setLamaranDate')}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onSwitchTab('budget')}
            className="text-xs font-semibold hover:underline"
            style={{ color: 'var(--color-accent)' }}
          >
            {t('wedding.openBudget')}
          </button>
        </div>
      </div>

      {/* Compact "Focus This Week" Priority Card */}
      <div className="app-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Flame className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-zinc-100 truncate">
              {tr('Focus This Week', 'Fokus Minggu Ini')}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onSwitchTab('prep', 'docs')}
            className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 transition-colors shrink-0"
            title={tr('Open KUA & Contract Documents', 'Buka Berkas KUA & Kontrak')}
          >
            <FolderCheck className="w-3 h-3 text-amber-300" />
            <span>
              {tr('Docs', 'Berkas')} {documentsSummary?.ready || 0}/{documentsSummary?.total || 0}
            </span>
          </button>
        </div>

        {visibleFocus.length === 0 ? (
          <div className="flex items-center justify-between gap-3 py-2 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
            <span className="text-emerald-200">
              {tr('All clear for this week — take a breath together!', 'Aman minggu ini — waktunya santai berdua!')}
            </span>
            <button
              type="button"
              onClick={() => onSwitchTab('prep', 'docs')}
              className="text-[11px] font-semibold text-emerald-300 hover:underline shrink-0"
            >
              {tr('Check Docs →', 'Cek Berkas →')}
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            {visibleFocus.map((item) => {
              const Icon =
                item.kind === 'vendor'
                  ? CreditCard
                  : item.kind === 'document'
                  ? FolderCheck
                  : item.kind === 'calendar'
                  ? CalendarDays
                  : CheckSquare;
              const iconCls = item.overdue
                ? 'text-rose-400 bg-rose-500/15'
                : item.kind === 'vendor'
                ? 'text-amber-300 bg-amber-500/15'
                : item.kind === 'document'
                ? 'text-sky-300 bg-sky-500/15'
                : 'text-emerald-300 bg-emerald-500/15';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSwitchTab(item.targetTab, item.targetSub)}
                  className="w-full text-left flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] transition-colors group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconCls}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-100 truncate">{item.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {item.overdue ? tr('Overdue · ', 'Terlambat · ') : ''}
                        {item.due_date}
                        {item.subtitle ? ` · ${item.subtitle}` : ''}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-200 shrink-0" />
                </button>
              );
            })}

            {focusThisWeek.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllFocus((v) => !v)}
                className="w-full py-1.5 text-[11px] font-semibold text-zinc-400 hover:text-zinc-200 text-center"
              >
                {showAllFocus
                  ? tr('Show less', 'Tampilkan lebih sedikit')
                  : tr('Show all {count} priorities', 'Lihat semua {count} prioritas', { count: focusThisWeek.length })}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Wedding Fund & Savings Pace */}
      <div className="app-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
          <div>
            <h3 className="text-sm font-bold text-zinc-100">{t('wedding.combinedFund')}</h3>
            <p className="text-[11px] text-zinc-500">
              {savings.investmentSaved > 0 || savings.ledgerIncome > 0
                ? tr(
                    'Wedding Deposits {deposits} + Investments {investments}{goalPart}',
                    'Setoran Pernikahan {deposits} + Investasi {investments}{goalPart}',
                    {
                      deposits: formatRp(savings.ledgerIncome || 0),
                      investments: formatRp(savings.investmentSaved || 0),
                      goalPart: linkedGoal
                        ? tr(' + Goal {amt}', ' + Target {amt}', { amt: formatRp(savings.goalSaved || 0) })
                        : ''
                    }
                  )
                : linkedGoal
                ? tr('Linked to Finance goal: "{title}"', 'Terhubung ke target Keuangan: "{title}"', { title: linkedGoal.title })
                : tr('Add wedding deposits in Budget tab or mark investment pockets for Wedding', 'Tambahkan setoran di tab Anggaran atau tandai kantong investasi untuk Pernikahan')}
            </p>
          </div>
          <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold border ${paceBadge.cls}`}>
            {paceBadge.text}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 text-xs">
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider shrink-0">{t('wedding.saved')}</span>
            <span className="text-sm sm:text-base font-bold text-emerald-400 tabular-nums whitespace-nowrap">{formatRp(savings.saved)}</span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider shrink-0">{t('wedding.target')}</span>
            <span className="text-sm sm:text-base font-bold text-zinc-100 tabular-nums whitespace-nowrap">{formatRp(savings.target)}</span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider shrink-0">{t('common.remaining')}</span>
            <span className="text-sm sm:text-base font-bold text-zinc-300 tabular-nums whitespace-nowrap">{formatRp(savings.remaining)}</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-zinc-400">{t('wedding.fundingProgress')}</span>
            <span className="font-semibold text-zinc-100 tabular-nums">{savings.progressPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${savings.progressPct}%`, background: 'var(--color-accent)' }}
            />
          </div>
        </div>

        {savings.monthlyRequired > 0 && (
          <div className="rounded-xl p-3.5 bg-white/[0.03] border border-white/[0.07] space-y-2.5 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-zinc-400">{t('wedding.monthlyNeeded')}</span>
              <span className="text-sm font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--color-accent)' }}>
                {formatRp(savings.monthlyRequired)} {tr('/ mo', '/ bln')}
              </span>
            </div>
            {savings.perPersonMonthly?.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-3 pt-2 border-t border-white/[0.06]">
                {savings.perPersonMonthly.map(p => (
                  <div key={p.id} className="flex items-center justify-between gap-2 text-xs min-w-0">
                    <span className="text-zinc-400 truncate">{p.display_name} ({p.ratio_percent}%)</span>
                    <span className="font-semibold text-zinc-200 tabular-nums whitespace-nowrap shrink-0">{formatRp(p.monthly_amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <Link to="/finance" className="text-xs font-semibold hover:underline" style={{ color: 'var(--color-accent)' }}>
            {t('wedding.openFinanceGoals')}
          </Link>
        </div>
      </div>

      {/* Snapshot Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onSwitchTab('seserahan')}
          className="app-card p-4 text-left hover:border-white/20 transition-all active:scale-[0.99]"
        >
          <span className="text-[11px] text-zinc-500 uppercase tracking-wider font-medium">{t('wedding.tabSeserahan')}</span>
          <p className="text-2xl font-bold text-zinc-100 mt-1 tabular-nums">
            {overview.seserahanSummary?.boughtOrWrapped || 0}/{overview.seserahanSummary?.totalItems || 0}
          </p>
          <p className="text-xs text-zinc-400 mt-0.5 truncate tabular-nums">
            {t('common.planned')} {formatRp(overview.seserahanSummary?.totalEstimated || 0)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSwitchTab('checklist')}
          className="app-card p-4 text-left hover:border-white/20 transition-all active:scale-[0.99]"
        >
          <span className="text-[11px] text-zinc-500 uppercase tracking-wider font-medium">{t('wedding.tabChecklist')}</span>
          <p className="text-2xl font-bold text-zinc-100 mt-1 tabular-nums">
            {tasksSummary.completed}/{tasksSummary.total}
          </p>
          <p className="text-xs text-zinc-400 mt-0.5">{tasksSummary.progressPct}%</p>
        </button>

        <button
          type="button"
          onClick={() => onSwitchTab('vendors')}
          className="app-card p-4 text-left hover:border-white/20 transition-all active:scale-[0.99]"
        >
          <span className="text-[11px] text-zinc-500 uppercase tracking-wider font-medium">{t('wedding.vendorsPaid')}</span>
          <p className="text-lg font-bold text-zinc-100 mt-1.5 truncate tabular-nums">{formatRp(vendorsSummary.paid)}</p>
          <p className="text-xs text-zinc-400 mt-0.5 truncate tabular-nums">
            / {formatRp(vendorsSummary.committed)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSwitchTab('guests')}
          className="app-card p-4 text-left hover:border-white/20 transition-all active:scale-[0.99]"
        >
          <span className="text-[11px] text-zinc-500 uppercase tracking-wider font-medium">{t('wedding.guestsPax')}</span>
          <p className="text-2xl font-bold text-zinc-100 mt-1 tabular-nums">{guestsSummary.totalPax}</p>
          <p className="text-xs text-zinc-400 mt-0.5 truncate tabular-nums">
            {guestsSummary.estimatedCateringCost > 0
              ? `${tr('Est.', 'Est.')} ${formatRp(guestsSummary.estimatedCateringCost)}`
              : tr('{count} confirmed', '{count} hadir', { count: guestsSummary.confirmedPax })}
          </p>
        </button>
      </div>

      {/* Upcoming Deadlines */}
      <div className="app-card p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
          <h3 className="text-sm font-bold text-zinc-100">{t('wedding.upcomingDeadlines')}</h3>
          <span className="text-[11px] text-zinc-500">
            {tr('{count} items', '{count} tenggat', { count: upcomingDeadlines.length })}
          </span>
        </div>

        {upcomingDeadlines.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">
            {t('wedding.noDeadlines')}
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {upcomingDeadlines.map(item => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-base shrink-0">{item.type === 'vendor' ? '💳' : '✅'}</span>
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-100 truncate">{item.title}</p>
                    <p className="text-[11px] text-zinc-500 truncate">{item.meta}</p>
                  </div>
                </div>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-white/[0.05] text-zinc-300 shrink-0">
                  {item.due_date}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────── CHECKLIST TAB ─────────────────────────── */
function ChecklistTab({ tasks, users, onRefresh, onCelebrate }) {
  const { toast, confirm } = useUi();
  const { t, tr } = useLanguage();
  const [stageFilter, setStageFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [form, setForm] = useState({
    title: '', stage: '6-3m', category: 'Vendor', assigned_to: 'together', due_date: '', notes: ''
  });

  const filtered = tasks.filter(task => stageFilter === 'all' || task.stage === stageFilter);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await apiPost('/api/wedding/tasks/seed-defaults', {});
      toast.success(tr('Loaded 15 starter wedding tasks!', '15 tugas awal pernikahan berhasil dimuat!'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSeeding(false);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    try {
      await apiPost('/api/wedding/tasks', form);
      setForm({ title: '', stage: '6-3m', category: 'Vendor', assigned_to: 'together', due_date: '', notes: '' });
      setShowAdd(false);
      toast.success(tr('Task added', 'Tugas ditambahkan'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingTask?.title?.trim()) return;
    try {
      await apiPut(`/api/wedding/tasks/${editingTask.id}`, {
        title: editingTask.title.trim(),
        stage: editingTask.stage,
        category: editingTask.category,
        assigned_to: editingTask.assigned_to,
        due_date: editingTask.due_date || null,
        notes: editingTask.notes || null
      });
      setEditingTask(null);
      toast.success(tr('Task updated', 'Tugas diperbarui'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggle = async (id) => {
    try {
      const res = await apiPatch(`/api/wedding/tasks/${id}/toggle`);
      if (res?.task?.is_completed && onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: tr('Delete this checklist task?', 'Hapus tugas ini?'),
      message: tr('This task will be removed from your wedding checklist.', 'Tugas ini akan dihapus dari daftar tugas pernikahan.'),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/tasks/${id}`);
      toast.success(tr('Task deleted', 'Tugas dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const hasLamaranTasks = tasks.some(task => task.stage === 'lamaran');

  const handleSeedLamaran = async () => {
    setSeeding(true);
    try {
      await apiPost('/api/wedding/tasks/seed-lamaran', {});
      toast.success(tr('Loaded 8 starter engagement tasks!', '8 tugas awal lamaran berhasil dimuat!'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
          {['all', ...STAGE_KEYS].map(st => (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={`chip ${stageFilter === st ? 'chip-active' : ''}`}
            >
              {st === 'all' ? t('checklist.allStages') : getStageLabel(st, tr)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!hasLamaranTasks && (
            <button
              type="button"
              onClick={handleSeedLamaran}
              disabled={seeding}
              className="btn-secondary text-xs py-2 px-3"
            >
              {tr('+ 8 Engagement Tasks', '+ 8 Tugas Lamaran')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAdd(!showAdd)}
            className="btn-primary text-xs py-2 px-3.5"
          >
            {showAdd ? t('common.close') : t('checklist.addTask')}
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="app-card p-4 space-y-3 animate-fade-in">
          <input
            type="text"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder={tr('Task title (e.g. Book Venue / Complete Paperwork)', 'Judul tugas (cth. Pesan Gedung / Urus Berkas KUA)')}
            className="input-field text-sm"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} className="input-field text-xs">
              {STAGE_KEYS.map(k => <option key={k} value={k}>{getStageLabel(k, tr)}</option>)}
            </select>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input-field text-xs">
              {TASK_CATEGORIES.map(c => <option key={c} value={c}>{getTaskCategoryLabel(c, tr)}</option>)}
            </select>
            <select value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })} className="input-field text-xs">
              <option value="together">{tr('Together', 'Berdua')}</option>
              {users.map(u => <option key={u.id} value={u.username}>{u.display_name || u.username}</option>)}
            </select>
            <input
              type="date"
              value={form.due_date}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              className="input-field text-xs"
            />
          </div>
          <button type="submit" className="btn-primary w-full text-xs">{t('common.save')}</button>
        </form>
      )}

      {tasks.length === 0 ? (
        <div className="app-card p-8 text-center space-y-3">
          <div className="text-3xl">📋</div>
          <h3 className="font-bold text-zinc-100">{tr('Your wedding checklist is empty', 'Daftar tugas pernikahan masih kosong')}</h3>
          <p className="text-xs text-zinc-400 max-w-sm mx-auto">
            {tr(
              'Start quickly with a practical wedding checklist template (Legal, Dowry, Gifts, Vendors, Invitations) or add your own tasks.',
              'Mulai cepat dengan templat daftar tugas pernikahan praktis (KUA, Mahar, Seserahan, Vendor, Undangan) atau tambahkan tugas sendiri.'
            )}
          </p>
          <button type="button" onClick={handleSeed} disabled={seeding} className="btn-primary text-xs">
            {seeding ? t('common.loading') : tr('✨ Load Starter Checklist (15 Tasks)', '✨ Muat Daftar Tugas Awal (15 Tugas)')}
          </button>
        </div>
      ) : (
        <div className="app-card divide-y divide-white/[0.06]">
          {filtered.map(task => (
            <div key={task.id} className="p-3.5 sm:p-4 flex items-start gap-3 hover:bg-white/[0.02] transition-colors">
              <button
                type="button"
                onClick={() => handleToggle(task.id)}
                className="mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-all border active:scale-90"
                style={task.is_completed
                  ? { background: 'var(--color-accent)', borderColor: 'var(--color-accent)', color: '#09090b' }
                  : { borderColor: 'rgba(255,255,255,0.2)', background: 'transparent' }
                }
                aria-label={tr('Toggle task', 'Tandai tugas selesai')}
              >
                {task.is_completed && <span className="text-xs font-black">✓</span>}
              </button>

              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium ${task.is_completed ? 'line-through text-zinc-500' : 'text-zinc-100'}`}>
                  {task.title}
                </p>
                {task.notes && (
                  <p className="text-xs text-zinc-400 mt-0.5">{task.notes}</p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px]">
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.05] text-zinc-400">{getStageLabel(task.stage, tr)}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.05] text-zinc-400">{getTaskCategoryLabel(task.category, tr)}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.05] text-zinc-300 capitalize">
                    {task.assigned_to === 'together' ? tr('Together', 'Berdua') : task.assigned_to}
                  </span>
                  {task.due_date && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300">
                      {tr('Due {date}', 'Jatuh tempo {date}', { date: task.due_date })}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingTask({ ...task, due_date: task.due_date || '', notes: task.notes || '' })}
                  className="p-2 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-white/10 transition-colors text-xs"
                  aria-label={tr('Edit task', 'Ubah tugas')}
                  title={t('common.edit')}
                >
                  ✎
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(task.id)}
                  className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors text-xs"
                  aria-label={tr('Delete task', 'Hapus tugas')}
                  title={t('common.delete')}
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <p className="p-6 text-center text-xs text-zinc-500">
              {tr('No tasks in this stage yet.', 'Belum ada tugas di tahap ini.')}
            </p>
          )}
        </div>
      )}

      {/* Edit Task Modal */}
      {editingTask && createPortal(
        <div className="modal-overlay" onClick={() => setEditingTask(null)}>
          <div className="modal-sheet space-y-3.5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
              <h3 className="font-bold text-sm text-zinc-100">{tr('Edit Task', 'Ubah Tugas')}</h3>
              <button type="button" onClick={() => setEditingTask(null)} className="text-zinc-400 hover:text-white text-xs">✕</button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3">
              <input
                type="text"
                value={editingTask.title}
                onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
                className="input-field text-sm"
                required
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select value={editingTask.stage} onChange={(e) => setEditingTask({ ...editingTask, stage: e.target.value })} className="input-field text-xs">
                  {STAGE_KEYS.map(k => <option key={k} value={k}>{getStageLabel(k, tr)}</option>)}
                </select>
                <select value={editingTask.category} onChange={(e) => setEditingTask({ ...editingTask, category: e.target.value })} className="input-field text-xs">
                  {TASK_CATEGORIES.map(c => <option key={c} value={c}>{getTaskCategoryLabel(c, tr)}</option>)}
                </select>
                <select value={editingTask.assigned_to} onChange={(e) => setEditingTask({ ...editingTask, assigned_to: e.target.value })} className="input-field text-xs">
                  <option value="together">{tr('Together', 'Berdua')}</option>
                  {users.map(u => <option key={u.id} value={u.username}>{u.display_name || u.username}</option>)}
                </select>
                <input
                  type="date"
                  value={editingTask.due_date}
                  onChange={(e) => setEditingTask({ ...editingTask, due_date: e.target.value })}
                  className="input-field text-xs"
                />
              </div>
              <textarea
                value={editingTask.notes}
                onChange={(e) => setEditingTask({ ...editingTask, notes: e.target.value })}
                placeholder={`${t('common.notes')} (${t('common.optional')})`}
                rows={2}
                className="input-field text-xs resize-none"
              />
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditingTask(null)} className="btn-secondary flex-1 text-xs">{t('common.cancel')}</button>
                <button type="submit" className="btn-primary flex-1 text-xs">{t('common.saveChanges')}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

/* ─────────────────────────── VENDORS TAB ─────────────────────────── */
function VendorsTab({ vendors, targetBudget, onRefresh, onCelebrate }) {
  const { toast, confirm } = useUi();
  const { t, tr } = useLanguage();
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'compare'
  const [compareCategory, setCompareCategory] = useState('auto');
  const [showAdd, setShowAdd] = useState(false);
  const [editingVendor, setEditingVendor] = useState(null);
  const [payingVendorId, setPayingVendorId] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [syncToFinance, setSyncToFinance] = useState(false);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [pickingId, setPickingId] = useState(null);
  const [form, setForm] = useState({
    name: '',
    category: 'Venue',
    event_phase: 'wedding',
    status: 'shortlist',
    total_price: '',
    paid_amount: '',
    pax_included: '',
    rating: 0,
    due_date: '',
    contact_info: '',
    link: '',
    pros: '',
    cons: '',
    notes: ''
  });

  const activeVendors = vendors.filter(v => v.status !== 'cancelled');
  const booked = activeVendors.filter(v => ['booked', 'dp_paid', 'paid_off'].includes(v.status));
  const totalCommitted = booked.reduce((s, v) => s + Number(v.total_price || 0), 0);
  const totalPaid = booked.reduce((s, v) => s + Number(v.paid_amount || 0), 0);
  const totalRemaining = Math.max(0, totalCommitted - totalPaid);

  // Detect unpaid booked/dp_paid vendors due within 7 days (or recently overdue)
  const dueSoonVendors = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return activeVendors
      .filter((v) => {
        if (!['booked', 'dp_paid'].includes(v.status) || !v.due_date) return false;
        const left = Number(v.total_price || 0) - Number(v.paid_amount || 0);
        if (left <= 0) return false;
        const due = new Date(`${v.due_date}T00:00:00`);
        if (Number.isNaN(due.getTime())) return false;
        const diffDays = Math.ceil((due - today) / (1000 * 60 * 60 * 24));
        return diffDays <= 7 && diffDays >= -7;
      })
      .map((v) => {
        const due = new Date(`${v.due_date}T00:00:00`);
        const diffDays = Math.ceil((due - today) / (1000 * 60 * 60 * 24));
        return { ...v, diffDays, remaining: Math.max(0, Number(v.total_price || 0) - Number(v.paid_amount || 0)) };
      })
      .sort((a, b) => a.diffDays - b.diffDays);
  }, [activeVendors]);

  // Categories available in Compare mode
  const availableCategories = useMemo(() => {
    const counts = {};
    activeVendors.forEach((v) => {
      counts[v.category] = (counts[v.category] || 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([cat, count]) => ({ cat, count }));
  }, [activeVendors]);

  const effectiveCompareCategory = useMemo(() => {
    if (compareCategory !== 'auto') return compareCategory;
    const multi = availableCategories.find((c) => c.count >= 2);
    return multi ? multi.cat : (availableCategories[0]?.cat || 'all');
  }, [compareCategory, availableCategories]);

  const compareVendors = useMemo(() => {
    const list = effectiveCompareCategory === 'all'
      ? activeVendors
      : activeVendors.filter((v) => v.category === effectiveCompareCategory);
    return [...list].sort((a, b) => {
      const ra = Number(a.rating || 0);
      const rb = Number(b.rating || 0);
      if (rb !== ra) return rb - ra;
      return Number(a.total_price || 0) - Number(b.total_price || 0);
    });
  }, [activeVendors, effectiveCompareCategory]);

  const lowestComparePrice = useMemo(() => {
    const priced = compareVendors.map((v) => Number(v.total_price || 0)).filter((p) => p > 0);
    return priced.length >= 2 ? Math.min(...priced) : null;
  }, [compareVendors]);

  const handleTriggerReminders = async () => {
    setSendingReminders(true);
    try {
      const res = await apiPost('/api/wedding/vendors/check-reminders', {});
      if (res?.triggeredCount > 0) {
        toast.success(
          tr(
            'Sent {count} payment reminder(s) to both of you!',
            'Terkirim {count} pengingat pembayaran ke kalian berdua!',
            { count: res.triggeredCount }
          )
        );
      } else {
        toast.info(
          tr(
            'All due-soon payment reminders are already up to date.',
            'Semua pengingat pembayaran yang jatuh tempo sudah terbaru.'
          )
        );
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSendingReminders(false);
    }
  };

  const handlePickAndBook = async (vendor) => {
    setPickingId(vendor.id);
    try {
      await apiPut(`/api/wedding/vendors/${vendor.id}`, { status: 'booked' });
      toast.success(tr('"{name}" marked as Booked!', '"{name}" ditandai Dipesan!', { name: vendor.name }));
      if (onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPickingId(null);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    try {
      await apiPost('/api/wedding/vendors', {
        ...form,
        total_price: parseInt(form.total_price || '0', 10) || 0,
        paid_amount: parseInt(form.paid_amount || '0', 10) || 0,
        pax_included: parseInt(form.pax_included || '0', 10) || 0,
        rating: Number(form.rating || 0)
      });
      setForm({
        name: '', category: 'Venue', event_phase: 'wedding', status: 'shortlist',
        total_price: '', paid_amount: '', pax_included: '', rating: 0,
        due_date: '', contact_info: '', link: '', pros: '', cons: '', notes: ''
      });
      setShowAdd(false);
      toast.success(tr('Vendor added', 'Vendor ditambahkan'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaveVendorEdit = async (e) => {
    e.preventDefault();
    if (!editingVendor?.name?.trim()) return;
    try {
      await apiPut(`/api/wedding/vendors/${editingVendor.id}`, {
        name: editingVendor.name.trim(),
        category: editingVendor.category,
        event_phase: editingVendor.event_phase || 'wedding',
        status: editingVendor.status,
        total_price: parseInt(editingVendor.total_price || '0', 10) || 0,
        paid_amount: parseInt(editingVendor.paid_amount || '0', 10) || 0,
        pax_included: parseInt(editingVendor.pax_included || '0', 10) || 0,
        rating: Number(editingVendor.rating || 0),
        due_date: editingVendor.due_date || null,
        contact_info: editingVendor.contact_info || null,
        link: editingVendor.link || null,
        pros: editingVendor.pros || null,
        cons: editingVendor.cons || null,
        notes: editingVendor.notes || null
      });
      setEditingVendor(null);
      toast.success(tr('Vendor updated', 'Vendor diperbarui'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRecordPayment = async (e, vendorId) => {
    e.preventDefault();
    const amt = parseInt(payAmount, 10);
    if (!amt || amt <= 0) return;
    try {
      const res = await apiPost(`/api/wedding/vendors/${vendorId}/pay`, {
        amount: amt,
        sync_to_finance: syncToFinance
      });
      setPayingVendorId(null);
      setPayAmount('');
      toast.success(
        res.syncedFinanceEntry
          ? tr('Payment recorded & synced to Shared Finance!', 'Pembayaran dicatat & disinkronkan ke Keuangan Bersama!')
          : tr('Vendor payment recorded!', 'Pembayaran vendor dicatat!')
      );
      if (onCelebrate) onCelebrate();
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: tr('Remove this vendor?', 'Hapus vendor ini?'),
      message: tr('This vendor and its payment record will be deleted.', 'Vendor ini beserta catatan pembayarannya akan dihapus.'),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/vendors/${id}`);
      toast.success(tr('Vendor removed', 'Vendor dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const renderStars = (rating, onChange = null) => {
    const r = Number(rating || 0);
    return (
      <div className="inline-flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          onChange ? (
            <button
              key={n}
              type="button"
              onClick={() => onChange(r === n ? 0 : n)}
              className="p-0.5 transition-transform active:scale-90"
              aria-label={tr('Rate {n}', 'Beri nilai {n}', { n })}
            >
              <Star
                className={`w-4 h-4 ${n <= r ? 'text-amber-400' : 'text-zinc-600'}`}
                fill={n <= r ? 'currentColor' : 'none'}
              />
            </button>
          ) : (
            <Star
              key={n}
              className={`w-3 h-3 ${n <= r ? 'text-amber-400' : 'text-zinc-700'}`}
              fill={n <= r ? 'currentColor' : 'none'}
            />
          )
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary */}
      <div className="app-card p-4 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3 text-xs">
        <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start gap-1.5 min-w-0 overflow-hidden">
          <div className="min-w-0">
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider block">{t('vendor.committed')}</span>
            {targetBudget > 0 && (
              <span className={`text-[10px] block tabular-nums ${totalCommitted > targetBudget ? 'text-rose-400' : 'text-zinc-500'}`}>
                / {formatRp(targetBudget)}
              </span>
            )}
          </div>
          <span className="text-sm sm:text-base font-bold text-zinc-100 tabular-nums whitespace-nowrap">{formatRp(totalCommitted)}</span>
        </div>
        <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start gap-1.5 min-w-0 overflow-hidden">
          <span className="text-[10px] text-zinc-500 uppercase tracking-wider shrink-0">{t('vendor.paidDp')}</span>
          <span className="text-sm sm:text-base font-bold text-emerald-400 tabular-nums whitespace-nowrap">{formatRp(totalPaid)}</span>
        </div>
        <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start gap-1.5 min-w-0 overflow-hidden">
          <span className="text-[10px] text-zinc-500 uppercase tracking-wider shrink-0">{t('common.remaining')}</span>
          <span className="text-sm sm:text-base font-bold text-amber-300 tabular-nums whitespace-nowrap">{formatRp(totalRemaining)}</span>
        </div>
      </div>

      {/* Due-Soon Payment Alert Banner */}
      {dueSoonVendors.length > 0 && (
        <div className="rounded-2xl p-4 border border-amber-400/30 bg-amber-500/[0.08] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="text-xs font-bold">{t('vendor.dueSoonTitle')}</span>
            </div>
            <button
              type="button"
              onClick={handleTriggerReminders}
              disabled={sendingReminders}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 border border-amber-400/30 transition-all disabled:opacity-50"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{sendingReminders ? t('common.loading') : t('vendor.sendReminders')}</span>
            </button>
          </div>
          <div className="divide-y divide-amber-400/15">
            {dueSoonVendors.map((v) => (
              <div key={v.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-zinc-100">{v.name}</span>
                  <span className="text-zinc-400 ml-1.5">({getVendorCategoryLabel(v.category, tr)})</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold text-amber-300 tabular-nums whitespace-nowrap">{formatRp(v.remaining)}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                    v.diffDays <= 1 ? 'bg-rose-500/20 text-rose-300' : 'bg-amber-500/20 text-amber-200'
                  }`}>
                    {v.diffDays < 0
                      ? tr('{d}d overdue', 'Telat {d} hari', { d: Math.abs(v.diffDays) })
                      : v.diffDays === 0
                      ? tr('Due Today', 'Jatuh Tempo Hari Ini')
                      : tr('In {d}d', 'H-{d}', { d: v.diffDays })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Action Bar: View Toggle (List vs Compare) + Add Vendor */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex bg-[#141219] p-1 rounded-xl border border-white/[0.08] gap-1">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              viewMode === 'list' ? 'text-[#0b0a0e] font-semibold' : 'text-zinc-400 hover:text-zinc-100'
            }`}
            style={viewMode === 'list' ? { background: 'var(--color-accent)' } : undefined}
          >
            <List className="w-3.5 h-3.5" />
            <span>{t('vendor.listView')}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('compare')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              viewMode === 'compare' ? 'text-[#0b0a0e] font-semibold' : 'text-zinc-400 hover:text-zinc-100'
            }`}
            style={viewMode === 'compare' ? { background: 'var(--color-accent)' } : undefined}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>{t('vendor.compare')}</span>
          </button>
        </div>

        <button type="button" onClick={() => setShowAdd(!showAdd)} className="btn-primary text-xs py-2 px-3.5">
          {showAdd ? t('common.close') : t('vendor.addVendor')}
        </button>
      </div>

      {/* Add Vendor Form */}
      {showAdd && (
        <form onSubmit={handleAdd} className="app-card p-4 space-y-3 animate-fade-in">
          <input
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder={tr('Vendor name (e.g. Grand Ballroom / Photo Studio)', 'Nama vendor (cth. Gedung Serbaguna / Studio Foto)')}
            className="input-field text-sm"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="input-field text-xs">
              {VENDOR_CATEGORIES.map(c => <option key={c} value={c}>{getVendorCategoryLabel(c, tr)}</option>)}
            </select>
            <select value={form.event_phase} onChange={(e) => setForm({ ...form, event_phase: e.target.value })} className="input-field text-xs">
              <option value="wedding">{t('seserahan.phaseWedding')}</option>
              <option value="lamaran">{t('seserahan.phaseLamaran')}</option>
            </select>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="input-field text-xs">
              {VENDOR_STATUS_KEYS.map(k => <option key={k} value={k}>{getVendorStatusMeta(k, tr).label}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="number"
              value={form.total_price}
              onChange={(e) => setForm({ ...form, total_price: e.target.value })}
              placeholder={tr('Total price (IDR)', 'Harga total (Rp)')}
              className="input-field text-xs"
              min="0"
            />
            <input
              type="number"
              value={form.paid_amount}
              onChange={(e) => setForm({ ...form, paid_amount: e.target.value })}
              placeholder={tr('Deposit / Paid so far (IDR)', 'DP / Sudah dibayar (Rp)')}
              className="input-field text-xs"
              min="0"
            />
            <input
              type="number"
              value={form.pax_included}
              onChange={(e) => setForm({ ...form, pax_included: e.target.value })}
              placeholder={tr('{label} (e.g. 500)', '{label} (cth. 500)', { label: t('vendor.paxIncluded') })}
              className="input-field text-xs"
              min="0"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="date"
              value={form.due_date}
              onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              className="input-field text-xs"
            />
            <input
              type="text"
              value={form.contact_info}
              onChange={(e) => setForm({ ...form, contact_info: e.target.value })}
              placeholder={tr('WhatsApp / Contact', 'WhatsApp / Kontak')}
              className="input-field text-xs"
            />
          </div>
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.07]">
            <span className="text-xs text-zinc-400">{t('vendor.rating')}</span>
            {renderStars(form.rating, (r) => setForm({ ...form, rating: r }))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <textarea
              value={form.pros}
              onChange={(e) => setForm({ ...form, pros: e.target.value })}
              placeholder={tr('{label} (e.g. Free photobooth, spacious parking)', '{label} (cth. Gratis photobooth, parkir luas)', { label: t('vendor.pros') })}
              rows={2}
              className="input-field text-xs resize-none"
            />
            <textarea
              value={form.cons}
              onChange={(e) => setForm({ ...form, cons: e.target.value })}
              placeholder={tr('{label} (e.g. Extra power fee, 10 PM curfew)', '{label} (cth. Biaya listrik 2jt, maks jam 10 malam)', { label: t('vendor.cons') })}
              rows={2}
              className="input-field text-xs resize-none"
            />
          </div>
          <input
            type="url"
            value={form.link}
            onChange={(e) => setForm({ ...form, link: e.target.value })}
            placeholder={tr('Instagram / Website link (optional)', 'Tautan Instagram / Situs web (opsional)')}
            className="input-field text-xs"
          />
          <button type="submit" className="btn-primary w-full text-xs">{t('common.save')}</button>
        </form>
      )}

      {vendors.length === 0 ? (
        <div className="app-card p-8 text-center space-y-2">
          <div className="text-3xl">🏛️</div>
          <p className="text-sm font-semibold text-zinc-200">
            {tr('No vendors added yet', 'Belum ada vendor ditambahkan')}
          </p>
          <p className="text-xs text-zinc-500">
            {tr(
              'Shortlist venues, catering, makeup artists, or photographers and compare pros, cons & price per guest.',
              'Catat kandidat gedung, katering, MUA, atau fotografer lalu bandingkan kelebihan, kekurangan & harga per orang.'
            )}
          </p>
        </div>
      ) : viewMode === 'compare' ? (
        /* ─────────── COMPARE SHORTLIST MATRIX ─────────── */
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
            <button
              type="button"
              onClick={() => setCompareCategory('all')}
              className={`chip ${effectiveCompareCategory === 'all' ? 'chip-active' : ''}`}
            >
              {t('common.all')} ({activeVendors.length})
            </button>
            {availableCategories.map(({ cat, count }) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCompareCategory(cat)}
                className={`chip ${effectiveCompareCategory === cat ? 'chip-active' : ''}`}
              >
                {getVendorCategoryLabel(cat, tr)} ({count})
              </button>
            ))}
          </div>

          {compareVendors.length < 2 ? (
            <div className="app-card p-6 text-center space-y-2">
              <Columns2 className="w-7 h-7 mx-auto text-zinc-500" />
              <p className="text-xs text-zinc-400">{t('vendor.noCompare')}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {compareVendors.map((v) => {
                const st = getVendorStatusMeta(v.status, tr);
                const total = Number(v.total_price || 0);
                const pax = Number(v.pax_included || 0);
                const pricePerPax = total > 0 && pax > 0 ? Math.round(total / pax) : 0;
                const isLowest = lowestComparePrice !== null && total === lowestComparePrice;

                return (
                  <div
                    key={v.id}
                    className={`app-card p-4 flex flex-col justify-between gap-3 ${
                      v.status === 'booked' || v.status === 'dp_paid' || v.status === 'paid_off'
                        ? 'border-emerald-500/30'
                        : ''
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${st.cls}`}>
                              {st.label}
                            </span>
                            {isLowest && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                                {tr('Lowest Price', 'Harga Terendah')}
                              </span>
                            )}
                          </div>
                          <h4 className="font-bold text-sm text-zinc-100 mt-1.5 break-words">{v.name}</h4>
                          <p className="text-[11px] text-zinc-500">
                            {getVendorCategoryLabel(v.category, tr)} · {v.event_phase === 'lamaran' ? t('seserahan.phaseLamaran') : t('seserahan.phaseWedding')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingVendor({
                              ...v,
                              event_phase: v.event_phase || 'wedding',
                              total_price: String(v.total_price || ''),
                              paid_amount: String(v.paid_amount || ''),
                              pax_included: String(v.pax_included || ''),
                              rating: Number(v.rating || 0),
                              due_date: v.due_date || '',
                              contact_info: v.contact_info || '',
                              link: v.link || '',
                              pros: v.pros || '',
                              cons: v.cons || '',
                              notes: v.notes || ''
                            })
                          }
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-white/10 text-xs shrink-0"
                          title={t('common.edit')}
                        >
                          ✎
                        </button>
                      </div>

                      {/* Price & Price/Pax Block */}
                      <div className="rounded-xl p-3 bg-white/[0.03] border border-white/[0.06] space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-zinc-500">{t('common.total')}</span>
                          <span className="font-bold text-zinc-100 tabular-nums whitespace-nowrap">
                            {total > 0 ? formatRp(total) : '—'}
                          </span>
                        </div>
                        {pax > 0 && (
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-zinc-500">{t('vendor.paxIncluded')}</span>
                            <span className="font-semibold text-zinc-200 tabular-nums">{pax} {tr('pax', 'orang')}</span>
                          </div>
                        )}
                        {pricePerPax > 0 && (
                          <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-white/[0.06]">
                            <span className="text-zinc-400">{t('vendor.pricePerPax')}</span>
                            <span className="font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--color-accent)' }}>
                              {formatRp(pricePerPax)}/{tr('pax', 'orang')}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Star Rating */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-500">{t('vendor.rating')}</span>
                        {renderStars(v.rating)}
                      </div>

                      {/* Pros & Cons */}
                      <div className="space-y-2 text-xs">
                        <div className="rounded-xl p-2.5 bg-emerald-500/[0.07] border border-emerald-500/20">
                          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">
                            <ThumbsUp className="w-3 h-3" />
                            <span>{t('vendor.pros')}</span>
                          </div>
                          <p className="text-zinc-300 text-[11px] whitespace-pre-line">{v.pros || '—'}</p>
                        </div>
                        <div className="rounded-xl p-2.5 bg-rose-500/[0.07] border border-rose-500/20">
                          <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-300 mb-1">
                            <ThumbsDown className="w-3 h-3" />
                            <span>{t('vendor.cons')}</span>
                          </div>
                          <p className="text-zinc-300 text-[11px] whitespace-pre-line">{v.cons || '—'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Footer Action */}
                    {(() => {
                      const waUrl = buildWaUrl(
                        v.contact_info,
                        tr(
                          'Hi {name}, regarding our wedding inquiry...',
                          'Halo {name}, terkait pertanyaan pernikahan kami...',
                          { name: v.name }
                        )
                      );
                      return (
                        <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold transition-all"
                                title={tr('Chat on WhatsApp', 'Hubungi via WhatsApp')}
                              >
                                <MessageCircle className="w-3 h-3 shrink-0" />
                                <span>WA</span>
                              </a>
                            )}
                            {v.link && (
                              <a href={v.link} target="_blank" rel="noopener noreferrer" className="text-[11px] text-sky-400 hover:underline">
                                {tr('Link ↗', 'Tautan ↗')}
                              </a>
                            )}
                          </div>
                          {v.status === 'shortlist' ? (
                            <button
                              type="button"
                              onClick={() => handlePickAndBook(v)}
                              disabled={pickingId === v.id}
                              className="btn-primary text-xs py-1.5 px-3"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{pickingId === v.id ? t('common.saving') : t('vendor.pickVendor')}</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {st.label}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* ─────────── LIST VIEW ─────────── */
        <div className="space-y-3">
          {vendors.map(v => {
            const st = getVendorStatusMeta(v.status, tr);
            const total = Number(v.total_price || 0);
            const paid = Number(v.paid_amount || 0);
            const pax = Number(v.pax_included || 0);
            const pricePerPax = total > 0 && pax > 0 ? Math.round(total / pax) : 0;
            const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
            const left = Math.max(0, total - paid);

            return (
              <div key={v.id} className="app-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-bold text-sm text-zinc-100 truncate">{v.name}</h4>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${st.cls}`}>
                        {st.label}
                      </span>
                      {v.event_phase === 'lamaran' && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30 font-medium">
                          {t('seserahan.phaseLamaran')}
                        </span>
                      )}
                      {Number(v.rating || 0) > 0 && renderStars(v.rating)}
                    </div>
                    <p className="text-xs text-zinc-500 mt-0.5">
                      {getVendorCategoryLabel(v.category, tr)}
                      {pax > 0 ? ` · ${pax} ${tr('pax', 'orang')}` : ''}
                      {pricePerPax > 0 ? ` (${formatRp(pricePerPax)}/${tr('pax', 'orang')})` : ''}
                      {v.contact_info ? ` · ${v.contact_info}` : ''}
                      {v.due_date ? ` · ${tr('Due {date}', 'Jatuh tempo {date}', { date: v.due_date })}` : ''}
                    </p>
                    {v.notes && <p className="text-xs text-zinc-400 mt-1">{v.notes}</p>}
                    {(v.pros || v.cons) && (
                      <div className="flex flex-wrap gap-2 mt-2 text-[11px]">
                        {v.pros && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                            <ThumbsUp className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[220px]">{v.pros}</span>
                          </span>
                        )}
                        {v.cons && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/10 text-rose-300 border border-rose-500/20">
                            <ThumbsDown className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[220px]">{v.cons}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingVendor({
                          ...v,
                          event_phase: v.event_phase || 'wedding',
                          total_price: String(v.total_price || ''),
                          paid_amount: String(v.paid_amount || ''),
                          pax_included: String(v.pax_included || ''),
                          rating: Number(v.rating || 0),
                          due_date: v.due_date || '',
                          contact_info: v.contact_info || '',
                          link: v.link || '',
                          pros: v.pros || '',
                          cons: v.cons || '',
                          notes: v.notes || ''
                        })
                      }
                      className="p-2 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-white/10 text-xs"
                      aria-label={tr('Edit vendor', 'Ubah vendor')}
                      title={t('common.edit')}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(v.id)}
                      className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 text-xs"
                      aria-label={tr('Delete vendor', 'Hapus vendor')}
                      title={t('common.delete')}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {total > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs gap-2">
                      <span className="text-zinc-400 tabular-nums truncate">
                        {tr('Paid {paid} / {total}', 'Terbayar {paid} / {total}', { paid: formatRp(paid), total: formatRp(total) })}
                      </span>
                      <span className="font-semibold text-zinc-200 tabular-nums shrink-0">{pct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${pct}%`, background: pct >= 100 ? '#10b981' : 'var(--color-accent)' }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-3 text-xs">
                    {left > 0 && (
                      <button
                        type="button"
                        onClick={() => setPayingVendorId(payingVendorId === v.id ? null : v.id)}
                        className="font-semibold hover:underline"
                        style={{ color: 'var(--color-accent)' }}
                      >
                        {tr('+ Record Payment', '+ Catat Pembayaran')}
                      </button>
                    )}
                    {v.status === 'shortlist' && (
                      <button
                        type="button"
                        onClick={() => handlePickAndBook(v)}
                        disabled={pickingId === v.id}
                        className="text-emerald-400 font-semibold hover:underline"
                      >
                        ✓ {t('vendor.pickVendor')}
                      </button>
                    )}
                    {(() => {
                      const waUrl = buildWaUrl(
                        v.contact_info,
                        tr(
                          'Hi {name}, regarding our wedding inquiry...',
                          'Halo {name}, terkait pertanyaan pernikahan kami...',
                          { name: v.name }
                        )
                      );
                      return waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold transition-all"
                          title={tr('Chat on WhatsApp', 'Hubungi via WhatsApp')}
                        >
                          <MessageCircle className="w-3 h-3 shrink-0" />
                          <span>WhatsApp</span>
                        </a>
                      ) : null;
                    })()}
                    {v.link && (
                      <a href={v.link} target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">
                        {tr('Open Link ↗', 'Buka Tautan ↗')}
                      </a>
                    )}
                  </div>
                  {left > 0 && (
                    <span className="text-[11px] text-amber-300 font-medium tabular-nums whitespace-nowrap">
                      {tr('{amount} remaining', 'Sisa {amount}', { amount: formatRp(left) })}
                    </span>
                  )}
                </div>

                {payingVendorId === v.id && (
                  <form onSubmit={(e) => handleRecordPayment(e, v.id)} className="space-y-2.5 pt-2 border-t border-white/[0.07]">
                    <div className="flex gap-2">
                      <input
                        type="number"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        placeholder={tr('Amount (IDR)', 'Nominal (Rp)')}
                        className="input-field text-xs py-2 flex-1"
                        min="1"
                        required
                      />
                      <button type="submit" className="btn-primary text-xs py-2 px-4 shrink-0">{t('common.save')}</button>
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={syncToFinance}
                        onChange={(e) => setSyncToFinance(e.target.checked)}
                        className="rounded"
                        style={{ accentColor: 'var(--color-accent)' }}
                      />
                      {tr('Also record as Shared Expense in Finance', 'Catat juga sebagai Pengeluaran Bersama di Keuangan')}
                    </label>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Portaled Edit Vendor Modal */}
      {editingVendor && createPortal(
        <div className="modal-overlay" onClick={() => setEditingVendor(null)}>
          <div className="modal-sheet space-y-3.5 max-h-[88vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
              <h3 className="font-bold text-sm text-zinc-100">{tr('Edit Vendor', 'Ubah Vendor')}</h3>
              <button type="button" onClick={() => setEditingVendor(null)} className="text-zinc-400 hover:text-white text-xs">✕</button>
            </div>
            <form onSubmit={handleSaveVendorEdit} className="space-y-3">
              <input
                type="text"
                value={editingVendor.name}
                onChange={(e) => setEditingVendor({ ...editingVendor, name: e.target.value })}
                className="input-field text-sm"
                required
              />
              <div className="grid grid-cols-3 gap-2">
                <select value={editingVendor.category} onChange={(e) => setEditingVendor({ ...editingVendor, category: e.target.value })} className="input-field text-xs">
                  {VENDOR_CATEGORIES.map(c => <option key={c} value={c}>{getVendorCategoryLabel(c, tr)}</option>)}
                </select>
                <select value={editingVendor.event_phase || 'wedding'} onChange={(e) => setEditingVendor({ ...editingVendor, event_phase: e.target.value })} className="input-field text-xs">
                  <option value="wedding">{t('seserahan.phaseWedding')}</option>
                  <option value="lamaran">{t('seserahan.phaseLamaran')}</option>
                </select>
                <select value={editingVendor.status} onChange={(e) => setEditingVendor({ ...editingVendor, status: e.target.value })} className="input-field text-xs">
                  {VENDOR_STATUS_KEYS.map(k => <option key={k} value={k}>{getVendorStatusMeta(k, tr).label}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  value={editingVendor.total_price}
                  onChange={(e) => setEditingVendor({ ...editingVendor, total_price: e.target.value })}
                  placeholder={tr('Total price (IDR)', 'Harga total (Rp)')}
                  className="input-field text-xs"
                  min="0"
                />
                <input
                  type="number"
                  value={editingVendor.paid_amount}
                  onChange={(e) => setEditingVendor({ ...editingVendor, paid_amount: e.target.value })}
                  placeholder={tr('Paid amount (IDR)', 'Sudah dibayar (Rp)')}
                  className="input-field text-xs"
                  min="0"
                />
                <input
                  type="number"
                  value={editingVendor.pax_included}
                  onChange={(e) => setEditingVendor({ ...editingVendor, pax_included: e.target.value })}
                  placeholder={t('vendor.paxIncluded')}
                  className="input-field text-xs"
                  min="0"
                />
                <input
                  type="date"
                  value={editingVendor.due_date}
                  onChange={(e) => setEditingVendor({ ...editingVendor, due_date: e.target.value })}
                  className="input-field text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.07]">
                <span className="text-xs text-zinc-400">{t('vendor.rating')}</span>
                {renderStars(editingVendor.rating, (r) => setEditingVendor({ ...editingVendor, rating: r }))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <textarea
                  value={editingVendor.pros}
                  onChange={(e) => setEditingVendor({ ...editingVendor, pros: e.target.value })}
                  placeholder={t('vendor.pros')}
                  rows={2}
                  className="input-field text-xs resize-none"
                />
                <textarea
                  value={editingVendor.cons}
                  onChange={(e) => setEditingVendor({ ...editingVendor, cons: e.target.value })}
                  placeholder={t('vendor.cons')}
                  rows={2}
                  className="input-field text-xs resize-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={editingVendor.contact_info}
                  onChange={(e) => setEditingVendor({ ...editingVendor, contact_info: e.target.value })}
                  placeholder={tr('Contact', 'Kontak')}
                  className="input-field text-xs"
                />
                <input
                  type="url"
                  value={editingVendor.link}
                  onChange={(e) => setEditingVendor({ ...editingVendor, link: e.target.value })}
                  placeholder={tr('Website / Instagram URL', 'Tautan Situs / Instagram')}
                  className="input-field text-xs"
                />
              </div>
              <textarea
                value={editingVendor.notes}
                onChange={(e) => setEditingVendor({ ...editingVendor, notes: e.target.value })}
                placeholder={`${t('common.notes')} (${t('common.optional')})`}
                rows={2}
                className="input-field text-xs resize-none"
              />
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditingVendor(null)} className="btn-secondary flex-1 text-xs">{t('common.cancel')}</button>
                <button type="submit" className="btn-primary flex-1 text-xs">{t('common.saveChanges')}</button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

/* ─────────────────────────── GUESTS TAB ─────────────────────────── */
function GuestsTab({ guests, cateringCostPerPax, onOpenSettings, onRefresh }) {
  const { toast, confirm } = useUi();
  const { t, tr } = useLanguage();
  const [subTab, setSubTab] = useState('list'); // 'list' | 'rsvp' | 'seating'
  const [sideFilter, setSideFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'confirmed' | 'invited' | 'planned' | 'declined'
  const [searchQuery, setSearchQuery] = useState('');
  const [name, setName] = useState('');
  const [side, setSide] = useState('mutual');
  const [pax, setPax] = useState(2);
  const [rsvpBusyId, setRsvpBusyId] = useState(null);
  const guestListRef = useRef(null);

  const activeGuests = guests.filter(g => g.invitation_status !== 'declined');
  const totalPax = activeGuests.reduce((s, g) => s + Number(g.pax || 1), 0);
  const confirmedList = guests.filter(g => g.invitation_status === 'confirmed');
  const confirmedPax = confirmedList.reduce((s, g) => s + Number(g.pax || 1), 0);
  const estCost = totalPax * Number(cateringCostPerPax || 0);

  const sideMatched = guests.filter(g => sideFilter === 'all' || g.side === sideFilter);
  const statusCounts = {
    all: sideMatched.length,
    confirmed: sideMatched.filter(g => g.invitation_status === 'confirmed').length,
    invited: sideMatched.filter(g => g.invitation_status === 'invited').length,
    planned: sideMatched.filter(g => g.invitation_status === 'planned').length,
    declined: sideMatched.filter(g => g.invitation_status === 'declined').length
  };

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filtered = sideMatched.filter(g => {
    if (statusFilter !== 'all' && g.invitation_status !== statusFilter) return false;
    if (trimmedQuery && !String(g.name || '').toLowerCase().includes(trimmedQuery)) return false;
    return true;
  });
  const filteredPax = filtered.reduce((s, g) => s + Number(g.pax || 1), 0);
  const hasActiveFilter = sideFilter !== 'all' || statusFilter !== 'all' || Boolean(trimmedQuery);

  const jumpToStatusFilter = (nextStatus) => {
    setStatusFilter((prev) => (prev === nextStatus && nextStatus !== 'all' ? 'all' : nextStatus));
    setTimeout(() => {
      guestListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await apiPost('/api/wedding/guests', { name: name.trim(), side, pax: Number(pax) || 1 });
      setName('');
      setPax(2);
      toast.success(tr('Guest added', 'Tamu ditambahkan'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleStatusCycle = async (guest) => {
    const order = ['planned', 'invited', 'confirmed', 'declined'];
    const next = order[(order.indexOf(guest.invitation_status) + 1) % order.length];
    try {
      await apiPut(`/api/wedding/guests/${guest.id}`, { invitation_status: next });
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const buildGuestInviteMessage = (guestName, link) =>
    tr(
      'Hi {name}, you are warmly invited to our wedding! Please confirm your attendance here: {link}',
      'Halo {name}, kami mengundang Anda ke pernikahan kami! Mohon konfirmasi kehadiran melalui tautan ini: {link}',
      { name: guestName, link }
    );

  const handleCopyRsvpLink = async (g) => {
    setRsvpBusyId(g.id);
    try {
      const res = await apiPost(`/api/wedding/guests/${g.id}/rsvp-token`, {});
      const link = `${window.location.origin}/rsvp/${res.token}`;
      try {
        await navigator.clipboard.writeText(link);
        toast.success(
          tr('RSVP link copied for {name}!', 'Tautan RSVP disalin untuk {name}!', { name: g.name })
        );
      } catch {
        toast.success(
          tr('RSVP link ready for {name}: {link}', 'Tautan RSVP siap untuk {name}: {link}', { name: g.name, link })
        );
      }
      await onRefresh?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRsvpBusyId(null);
    }
  };

  const handleWaInvite = async (g) => {
    setRsvpBusyId(g.id);
    try {
      let token = g.rsvp_token;
      if (!token) {
        const res = await apiPost(`/api/wedding/guests/${g.id}/rsvp-token`, {});
        token = res.token;
        await onRefresh?.();
      }
      const link = `${window.location.origin}/rsvp/${token}`;
      const waUrl = buildWaUrl(g.notes, buildGuestInviteMessage(g.name, link));
      if (waUrl) {
        window.open(waUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRsvpBusyId(null);
    }
  };

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: tr('Remove guest?', 'Hapus tamu?'),
      message: tr('This guest will be removed from your invitation list.', 'Tamu ini akan dihapus dari daftar undangan.'),
      confirmText: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/wedding/guests/${id}`);
      toast.success(tr('Guest removed', 'Tamu dihapus'));
      await onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const statusFilterPills = [
    { id: 'all', label: tr('All', 'Semua'), activeCls: 'bg-white/15 text-white border-white/25' },
    { id: 'confirmed', label: tr('Confirmed', 'Hadir'), activeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' },
    { id: 'invited', label: tr('Invited', 'Diundang'), activeCls: 'bg-sky-500/20 text-sky-300 border-sky-400/40' },
    { id: 'planned', label: tr('Planned', 'Direncanakan'), activeCls: 'bg-zinc-500/25 text-zinc-100 border-zinc-400/40' },
    { id: 'declined', label: tr('Declined', 'Berhalangan'), activeCls: 'bg-rose-500/20 text-rose-300 border-rose-400/40' }
  ];

  return (
    <div className="space-y-4">
      {/* 3-button Pill Switcher */}
      <div className="flex bg-[#141219] p-1 rounded-2xl border border-white/[0.08] gap-1 overflow-x-auto scrollbar-hide">
        {[
          { id: 'list', label: tr('Guest List', 'Daftar Tamu'), Icon: Users },
          { id: 'rsvp', label: tr('RSVP & Gifts', 'RSVP & Angpao'), Icon: Gift },
          { id: 'seating', label: tr('Tables & Souvenirs', 'Meja & Souvenir'), Icon: LayoutGrid }
        ].map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`flex-1 min-w-[110px] py-2 px-3 rounded-xl text-[11px] sm:text-xs font-medium transition-all whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                active ? 'text-[#0b0a0e] font-semibold shadow-sm' : 'text-zinc-400 hover:text-zinc-100'
              }`}
              style={active ? { background: 'var(--color-accent)' } : undefined}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'rsvp' && (
        <Suspense fallback={TAB_FALLBACK}>
          <WeddingRsvpGiftsTab guests={guests} onRefresh={onRefresh} />
        </Suspense>
      )}

      {subTab === 'seating' && (
        <Suspense fallback={TAB_FALLBACK}>
          <WeddingSeatingTab guests={guests} onRefreshGuests={onRefresh} />
        </Suspense>
      )}

      {subTab === 'list' && (
        <>
          <div className="app-card p-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => jumpToStatusFilter('all')}
              className={`app-card-elevated p-3 min-w-0 overflow-hidden text-left transition-all active:scale-[0.98] cursor-pointer ${
                statusFilter === 'all' ? 'ring-1 ring-white/30 bg-white/[0.06]' : 'hover:bg-white/[0.05]'
              }`}
              title={tr('Show all guests', 'Tampilkan semua tamu')}
            >
              <span className="text-[10px] text-zinc-500 uppercase tracking-wider block">{t('guests.totalPax')}</span>
              <span className="text-xl font-bold text-zinc-100 tabular-nums">{totalPax}</span>
              <span className="text-[10px] text-zinc-500 block">
                {tr('{count} invites', '{count} undangan', { count: guests.length })}
              </span>
            </button>
            <button
              type="button"
              onClick={() => jumpToStatusFilter('confirmed')}
              className={`app-card-elevated p-3 min-w-0 overflow-hidden text-left transition-all active:scale-[0.98] cursor-pointer ${
                statusFilter === 'confirmed'
                  ? 'ring-1 ring-emerald-400/60 bg-emerald-500/10'
                  : 'hover:bg-white/[0.05]'
              }`}
              title={tr('Tap to filter confirmed guests', 'Ketuk untuk filter tamu yang hadir')}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-zinc-500 uppercase tracking-wider truncate">{t('guests.confirmed')}</span>
                {statusFilter === 'confirmed' && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold shrink-0">
                    {tr('Filter', 'Aktif')}
                  </span>
                )}
              </div>
              <span className="text-xl font-bold text-emerald-400 tabular-nums block">{confirmedPax}</span>
              <span className="text-[10px] text-zinc-500 block">
                {tr('{count} invites · tap to filter', '{count} undangan · ketuk filter', { count: confirmedList.length })}
              </span>
            </button>
            <div className="app-card-elevated p-3 col-span-2 sm:col-span-1 flex items-center justify-between sm:block gap-2 min-w-0 overflow-hidden">
              <span className="text-[10px] text-zinc-500 uppercase tracking-wider block shrink-0">{t('guests.estCatering')}</span>
              {cateringCostPerPax > 0 ? (
                <span className="text-sm font-bold text-zinc-100 sm:block sm:mt-1 tabular-nums whitespace-nowrap">{formatRp(estCost)}</span>
              ) : (
                <button type="button" onClick={onOpenSettings} className="text-[11px] font-semibold sm:mt-1 hover:underline shrink-0" style={{ color: 'var(--color-accent)' }}>
                  {tr('Set cost/pax →', 'Atur biaya/orang →')}
                </button>
              )}
            </div>
          </div>

          {/* Quick Add Guest */}
          <form onSubmit={handleAdd} className="app-card p-4 flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tr('Guest or family name', 'Nama tamu atau keluarga')}
              className="input-field text-xs flex-1"
              required
            />
            <div className="flex gap-2">
              <select value={side} onChange={(e) => setSide(e.target.value)} className="input-field text-xs w-28">
                {SIDE_KEYS.map(k => <option key={k} value={k}>{getSideLabel(k, tr)}</option>)}
              </select>
              <input
                type="number"
                value={pax}
                onChange={(e) => setPax(e.target.value)}
                min="1"
                max="50"
                className="input-field text-xs w-16 text-center"
                title={tr('Number of guests', 'Jumlah orang')}
              />
              <button type="submit" className="btn-primary text-xs px-4 shrink-0">{t('common.add')}</button>
            </div>
          </form>

          {/* Compact Filter Bar: Side + RSVP Status */}
          <div ref={guestListRef} className="space-y-2 scroll-mt-20">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
              {['all', ...SIDE_KEYS].map(s => (
                <button key={s} type="button" onClick={() => setSideFilter(s)} className={`chip ${sideFilter === s ? 'chip-active' : ''}`}>
                  {s === 'all' ? t('guests.allSides') : getSideLabel(s, tr)}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
              {statusFilterPills.map((pill) => {
                const active = statusFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-all whitespace-nowrap inline-flex items-center gap-1.5 shrink-0 ${
                      active
                        ? pill.activeCls
                        : 'bg-white/[0.03] text-zinc-400 border-white/[0.07] hover:text-zinc-200'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span className="text-[10px] opacity-80 tabular-nums">{statusCounts[pill.id]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="app-card overflow-hidden">
            {/* Quick Search + Filtered Count Header */}
            <div className="p-3 border-b border-white/[0.06] space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr('Search guest name…', 'Cari nama tamu…')}
                  className="input-field pl-8 py-1.5 text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white text-xs px-1"
                    aria-label={tr('Clear search', 'Hapus pencarian')}
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 px-0.5">
                <span className="tabular-nums">
                  {tr(
                    'Showing {invites} invites · {pax} pax',
                    'Menampilkan {invites} undangan · {pax} orang',
                    { invites: filtered.length, pax: filteredPax }
                  )}
                </span>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSideFilter('all');
                      setStatusFilter('all');
                      setSearchQuery('');
                    }}
                    className="font-semibold hover:underline"
                    style={{ color: 'var(--color-accent)' }}
                  >
                    {tr('Reset filter', 'Reset filter')}
                  </button>
                )}
              </div>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {filtered.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs text-zinc-500">
                    {hasActiveFilter
                      ? tr('No guests match this filter.', 'Tidak ada tamu yang cocok dengan filter ini.')
                      : tr('No guests in this list yet.', 'Belum ada tamu di daftar ini.')}
                  </p>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setSideFilter('all');
                        setStatusFilter('all');
                        setSearchQuery('');
                      }}
                      className="btn-secondary text-[11px] py-1.5 px-3"
                    >
                      {tr('Show All Guests', 'Tampilkan Semua Tamu')}
                    </button>
                  )}
                </div>
              ) : (
                filtered.map(g => {
                  const st = getInviteStatusMeta(g.invitation_status, tr);
                  const hasPhone = Boolean(buildWaUrl(g.notes));
                  const existingWaUrl = hasPhone && g.rsvp_token
                    ? buildWaUrl(g.notes, buildGuestInviteMessage(g.name, `${window.location.origin}/rsvp/${g.rsvp_token}`))
                    : null;
                  return (
                    <div key={g.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-zinc-100 truncate">{g.name}</p>
                        <p className="text-[11px] text-zinc-500">
                          {getSideLabel(g.side, tr)} · {g.pax} {tr('pax', 'orang')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyRsvpLink(g)}
                          disabled={rsvpBusyId === g.id}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/10 transition-colors disabled:opacity-50"
                          title={tr('Copy personalized RSVP link', 'Salin tautan RSVP personal')}
                          aria-label={tr('Copy personalized RSVP link', 'Salin tautan RSVP personal')}
                        >
                          <Link2 className="w-3.5 h-3.5" />
                        </button>
                        {hasPhone && (
                          existingWaUrl ? (
                            <a
                              href={existingWaUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold transition-all"
                              title={tr('Send RSVP invite on WhatsApp', 'Kirim undangan RSVP via WhatsApp')}
                              aria-label={tr('Send RSVP invite on WhatsApp', 'Kirim undangan RSVP via WhatsApp')}
                            >
                              <MessageCircle className="w-3 h-3 shrink-0" />
                              <span className="hidden sm:inline">WA</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleWaInvite(g)}
                              disabled={rsvpBusyId === g.id}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold transition-all disabled:opacity-50"
                              title={tr('Send RSVP invite on WhatsApp', 'Kirim undangan RSVP via WhatsApp')}
                              aria-label={tr('Send RSVP invite on WhatsApp', 'Kirim undangan RSVP via WhatsApp')}
                            >
                              <MessageCircle className="w-3 h-3 shrink-0" />
                              <span className="hidden sm:inline">WA</span>
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => handleStatusCycle(g)}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-all active:scale-95 ${st.cls}`}
                          title={tr('Tap to change RSVP status', 'Ketuk untuk ubah status kehadiran')}
                        >
                          {st.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(g.id)}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                          aria-label={tr('Delete guest', 'Hapus tamu')}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ─────────────────────────── SETTINGS MODAL ─────────────────────────── */
function SettingsModal({ settings, goals, onClose, onSaved }) {
  const { toast, confirm } = useUi();
  const { t, tr } = useLanguage();
  const [title, setTitle] = useState(settings?.title || tr('Our Wedding', 'Pernikahan Kami'));
  const [weddingDate, setWeddingDate] = useState(settings?.wedding_date || '');
  const [engagementDate, setEngagementDate] = useState(settings?.engagement_date || '');
  const [lamaranBudget, setLamaranBudget] = useState(settings?.lamaran_budget ? String(settings.lamaran_budget) : '');
  const [targetBudget, setTargetBudget] = useState(settings?.target_budget ? String(settings.target_budget) : '');
  const [linkedGoalId, setLinkedGoalId] = useState(settings?.linked_goal_id ? String(settings.linked_goal_id) : '');
  const [cateringCost, setCateringCost] = useState(settings?.catering_cost_per_pax ? String(settings.catering_cost_per_pax) : '');
  const [woEnabled, setWoEnabled] = useState(Boolean(settings?.wo_share_enabled));
  const [woToken, setWoToken] = useState(settings?.wo_share_token || '');
  const [woBusy, setWoBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const woShareUrl = woToken && typeof window !== 'undefined' ? `${window.location.origin}/wo/${woToken}` : '';

  const handleToggleWoShare = async () => {
    setWoBusy(true);
    try {
      const next = !woEnabled;
      const res = await apiPut('/api/wedding/settings', { wo_share_enabled: next });
      setWoEnabled(Boolean(res.settings?.wo_share_enabled));
      setWoToken(res.settings?.wo_share_token || '');
      toast.success(
        next
          ? tr('Committee / WO link enabled!', 'Tautan Panitia / WO aktif!')
          : tr('Committee / WO link paused', 'Tautan Panitia / WO dinonaktifkan')
      );
    } catch (err) {
      toast.error(err.message);
    } finally {
      setWoBusy(false);
    }
  };

  const handleRegenerateWoToken = async () => {
    const ok = await confirm({
      title: tr('Generate a new WO link?', 'Buat tautan WO baru?'),
      message: tr(
        'Anyone using the old link will no longer have access.',
        'Siapa pun yang masih memegang tautan lama tidak akan bisa membukanya lagi.'
      ),
      confirmText: tr('Regenerate', 'Buat Baru')
    });
    if (!ok) return;
    setWoBusy(true);
    try {
      const res = await apiPut('/api/wedding/settings', { regenerate_wo_token: true });
      setWoToken(res.settings?.wo_share_token || '');
      toast.success(tr('New WO link generated!', 'Tautan WO baru berhasil dibuat!'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setWoBusy(false);
    }
  };

  const handleCopyWoUrl = async () => {
    if (!woShareUrl) return;
    try {
      await navigator.clipboard.writeText(woShareUrl);
      toast.success(tr('WO link copied!', 'Tautan WO disalin!'));
    } catch {
      toast.error(tr('Could not copy link', 'Gagal menyalin tautan'));
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiPut('/api/wedding/settings', {
        title: title.trim() || tr('Our Wedding', 'Pernikahan Kami'),
        wedding_date: weddingDate || null,
        engagement_date: engagementDate || null,
        lamaran_budget: parseInt(lamaranBudget || '0', 10) || 0,
        target_budget: parseInt(targetBudget || '0', 10) || 0,
        linked_goal_id: linkedGoalId ? Number(linkedGoalId) : null,
        catering_cost_per_pax: parseInt(cateringCost || '0', 10) || 0,
        wo_share_enabled: woEnabled
      });
      toast.success(tr('Wedding settings saved', 'Pengaturan pernikahan disimpan'));
      await onSaved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet space-y-4 max-h-[88vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <h3 className="font-bold text-base text-zinc-100">{t('wedding.settingsTitle')}</h3>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 text-xs">
            ✕
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="text-xs font-medium text-zinc-400 block mb-1">
              {tr('Plan Title', 'Judul Rencana')}
            </label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="input-field text-sm" required />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-zinc-400 block mb-1">
                {tr('Engagement Date', 'Tanggal Lamaran')}
              </label>
              <input type="date" value={engagementDate} onChange={(e) => setEngagementDate(e.target.value)} className="input-field text-xs" />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-400 block mb-1">
                {tr('Target Wedding Date', 'Target Tanggal Pernikahan')}
              </label>
              <input type="date" value={weddingDate} onChange={(e) => setWeddingDate(e.target.value)} className="input-field text-xs" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-zinc-400 block mb-1">
                {t('budget.lamaranBudget')} ({tr('IDR', 'Rp')})
              </label>
              <input
                type="number"
                value={lamaranBudget}
                onChange={(e) => setLamaranBudget(e.target.value)}
                placeholder={tr('e.g. 25000000', 'cth. 25000000')}
                className="input-field text-sm tabular-nums"
                min="0"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-400 block mb-1">
                {t('budget.weddingBudget')} ({tr('IDR', 'Rp')})
              </label>
              <input
                type="number"
                value={targetBudget}
                onChange={(e) => setTargetBudget(e.target.value)}
                placeholder={tr('e.g. 150000000', 'cth. 150000000')}
                className="input-field text-sm tabular-nums"
                min="0"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-zinc-400 block mb-1">
              {tr('Link Finance Savings Goal', 'Hubungkan Target Tabungan Keuangan')}
            </label>
            <select value={linkedGoalId} onChange={(e) => setLinkedGoalId(e.target.value)} className="input-field text-xs">
              <option value="">{tr('— None (set up in Finance → Planning) —', '— Tidak ada (atur di Keuangan → Perencanaan) —')}</option>
              {goals.map(g => (
                <option key={g.id} value={g.id}>
                  {g.title} ({formatRp(g.current_amount)} / {formatRp(g.target_amount)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-zinc-400 block mb-1">
              {tr('Catering Cost per Pax (IDR)', 'Biaya Katering per Orang (Rp)')}
            </label>
            <input
              type="number"
              value={cateringCost}
              onChange={(e) => setCateringCost(e.target.value)}
              placeholder={tr('e.g. 120000', 'cth. 120000')}
              className="input-field text-sm tabular-nums"
              min="0"
            />
          </div>

          {/* Public Read-Only Committee / WO / Family Share Link */}
          <div className="rounded-2xl p-3.5 bg-white/[0.03] border border-white/[0.08] space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-pink-300 shrink-0" />
                  <span>{tr('Committee / WO Read-Only Link', 'Tautan Read-Only Panitia / WO')}</span>
                </p>
                <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                  {tr(
                    'Share Rundown, Vendor PICs & Seating Tables without login. Budgets, prices, angpao & private notes are hidden.',
                    'Bagikan Rundown, Kontak Vendor & Denah Meja tanpa login. Anggaran, harga, angpao & catatan pribadi tetap tersembunyi.'
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={woBusy}
                onClick={handleToggleWoShare}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all shrink-0 ${
                  woEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-white/[0.06] text-zinc-400 border-white/10'
                }`}
              >
                {woEnabled ? tr('Active', 'Aktif') : tr('Off', 'Nonaktif')}
              </button>
            </div>

            {woEnabled && woShareUrl && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={woShareUrl}
                    className="input-field text-[11px] font-mono py-1.5 flex-1 min-w-0"
                    onFocus={(e) => e.target.select()}
                  />
                  <button
                    type="button"
                    onClick={handleCopyWoUrl}
                    className="btn-secondary text-[11px] py-1.5 px-2.5 shrink-0"
                    title={tr('Copy link', 'Salin tautan')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href={woShareUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary text-[11px] py-1.5 px-2.5"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>{tr('Preview', 'Pratinjau')}</span>
                  </a>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      tr(
                        `Wedding Committee / WO Pack — ${title}:\n${woShareUrl}`,
                        `Panduan Panitia / WO — ${title}:\n${woShareUrl}`
                      )
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary text-[11px] py-1.5 px-2.5 text-emerald-300 border-emerald-500/30"
                  >
                    <MessageCircle className="w-3 h-3" />
                    <span>WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    disabled={woBusy}
                    onClick={handleRegenerateWoToken}
                    className="btn-secondary text-[11px] py-1.5 px-2.5 ml-auto text-zinc-400"
                    title={tr('Revoke old link & create a new one', 'Cabut tautan lama & buat baru')}
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{tr('Reset Link', 'Reset')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1 text-xs">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 text-xs disabled:opacity-50">
              {saving ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
