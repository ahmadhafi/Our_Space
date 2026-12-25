import { Link } from 'react-router-dom';
import useSWR from 'swr';
import { apiGet } from '../hooks/useApi';
import { useLanguage } from '../i18n';

export default function WeddingBanner() {
  const { tr } = useLanguage();
  const { data } = useSWR('/api/wedding/overview', apiGet, {
    revalidateOnFocus: false,
    dedupingInterval: 30000
  });

  if (!data) return null;

  const { settings, countdown, readinessPct, tasksSummary, savings } = data;
  const hasDate = countdown?.daysRemaining !== null && countdown?.daysRemaining !== undefined;

  return (
    <Link
      to="/wedding"
      className="block mt-2 mb-4 rounded-2xl p-4 border transition-all duration-200 hover:brightness-110 active:scale-[0.99]"
      style={{
        background: 'linear-gradient(135deg, var(--color-accent-light), rgba(167, 139, 250, 0.08))',
        borderColor: 'var(--color-accent-border)'
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center text-xl shrink-0"
            style={{ background: 'rgba(9, 9, 11, 0.55)', border: '1px solid var(--color-accent-border)' }}
          >
            💍
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-bold text-zinc-100 truncate">
                {settings?.title || tr('Our Wedding', 'Pernikahan Kami')}
              </p>
              <span className="badge text-[10px] py-0 px-2 shrink-0">
                {tr(`${readinessPct}% ready`, `${readinessPct}% siap`)}
              </span>
            </div>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              {hasDate
                ? countdown.daysRemaining > 0
                  ? tr(
                      `${countdown.daysRemaining} days to go · ${tasksSummary.completed}/${tasksSummary.total} tasks`,
                      `${countdown.daysRemaining} hari lagi · ${tasksSummary.completed}/${tasksSummary.total} tugas`
                    )
                  : countdown.daysRemaining === 0
                  ? tr('Today is the big day! 🎉', 'Hari ini adalah hari bahagianya! 🎉')
                  : tr(
                      `Happily married! · ${tasksSummary.completed}/${tasksSummary.total} tasks`,
                      `Selamat menempuh hidup baru! · ${tasksSummary.completed}/${tasksSummary.total} tugas`
                    )
                : tr('Tap to set your wedding date & savings goal', 'Ketuk untuk atur tanggal pernikahan & target tabungan')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {savings?.target > 0 && (
            <span className="hidden sm:inline text-[11px] font-semibold text-zinc-300">
              {tr(`${savings.progressPct}% saved`, `${savings.progressPct}% terkumpul`)}
            </span>
          )}
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold"
            style={{ background: 'var(--color-accent)', color: '#09090b' }}
          >
            →
          </span>
        </div>
      </div>

      {(savings?.target > 0 || tasksSummary?.total > 0) && (
        <div className="mt-3 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${Math.min(100, readinessPct)}%`, background: 'var(--color-accent)' }}
          />
        </div>
      )}
    </Link>
  );
}
