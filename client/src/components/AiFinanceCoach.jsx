import { useState } from 'react';
import { Sparkles, RefreshCw, TrendingUp, AlertTriangle, Info, MessageCircle } from 'lucide-react';
import AiCoachChatModal from './AiCoachChatModal';

const formatRp = (n) => `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;

export default function AiFinanceCoach({ insights, loading, hideBalance, onRefresh }) {
  const [chatOpen, setChatOpen] = useState(false);
  const displayAmount = (amt) => (hideBalance ? 'Rp ••••••' : formatRp(amt));

  if (loading && !insights) {
    return (
      <div className="app-card p-6 flex items-center justify-center gap-3">
        <div className="spinner !w-5 !h-5" />
        <span className="text-xs text-zinc-400">Analyzing your couple financial & wedding roadmap...</span>
      </div>
    );
  }

  if (!insights) return null;

  const { score = 0, aiPowered = false, headline = '', metrics = {}, tips = [] } = insights;

  return (
    <div className="app-card p-5 space-y-5 relative overflow-hidden">
      {/* Header + Readiness Ring */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="badge text-[10px] inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              {aiPowered ? 'Gemini AI Coach' : 'Smart Couple Coach'}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1 transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
          <h3 className="text-base font-bold text-white leading-snug">{headline}</h3>
        </div>

        {/* Circular Financial Readiness Score */}
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center p-1 shrink-0"
          style={{
            background: `conic-gradient(var(--color-accent) ${score * 3.6}deg, rgba(255,255,255,0.08) 0deg)`
          }}
        >
          <div className="w-full h-full rounded-full bg-[#141219] flex flex-col items-center justify-center">
            <span className="text-base font-extrabold text-white leading-none">{score}</span>
            <span className="text-[8px] text-zinc-500 uppercase tracking-wider mt-0.5">Score</span>
          </div>
        </div>
      </div>

      {/* Interactive AI Coach Chat CTA */}
      <div
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border"
        style={{
          background: 'linear-gradient(135deg, var(--color-accent-light), rgba(255,255,255,0.02))',
          borderColor: 'var(--color-accent-border)'
        }}
      >
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-white">Ask OurSpace AI Coach Anything</p>
          <p className="text-[11px] text-zinc-400">
            Chat live about your savings, Bibit/Bareksa investments, Lamaran & Wedding roadmap.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="btn-primary text-xs py-2 px-4 shrink-0 inline-flex items-center justify-center gap-1.5"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Chat with AI Coach</span>
        </button>
      </div>

      {/* Equal-proportion Key Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 text-xs">
        <div className="app-card-elevated p-3 flex flex-col justify-between min-w-0 overflow-hidden">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Savings Rate</span>
          <span className="text-sm font-bold text-emerald-400 mt-1 block tabular-nums">
            {metrics.savingsRatePct ?? 0}%
          </span>
        </div>
        <div className="app-card-elevated p-3 flex flex-col justify-between min-w-0 overflow-hidden">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Investments</span>
          <span className="text-xs sm:text-sm font-bold text-white mt-1 block tabular-nums break-words">
            {displayAmount(metrics.totalInvestmentValue || 0)}
          </span>
        </div>
        <div className="app-card-elevated p-3 flex flex-col justify-between min-w-0 overflow-hidden">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Wedding Fund</span>
          <span className="text-xs sm:text-sm font-bold text-white mt-1 block tabular-nums break-words">
            {displayAmount(metrics.combinedWeddingFund || 0)}
          </span>
        </div>
        <div className="app-card-elevated p-3 flex flex-col justify-between min-w-0 overflow-hidden">
          <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">Monthly Target</span>
          <span className="text-xs sm:text-sm font-bold mt-1 block tabular-nums break-words" style={{ color: 'var(--color-accent)' }}>
            {metrics.monthlyNeededForWedding > 0
              ? `${displayAmount(metrics.monthlyNeededForWedding)}/mo`
              : 'On Track'}
          </span>
        </div>
      </div>

      {/* Actionable Insight Cards */}
      {tips.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {tips.map((tip, idx) => {
            const isPositive = tip.tone === 'positive';
            const isWarning = tip.tone === 'warning';
            return (
              <div
                key={idx}
                className={`p-3.5 rounded-2xl border flex flex-col gap-1.5 min-w-0 h-full ${
                  isPositive
                    ? 'bg-emerald-500/[0.06] border-emerald-500/20'
                    : isWarning
                    ? 'bg-amber-500/[0.06] border-amber-500/20'
                    : 'bg-white/[0.03] border-white/[0.08]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isPositive ? (
                    <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : isWarning ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <Info className="w-4 h-4 shrink-0" style={{ color: 'var(--color-accent)' }} />
                  )}
                  <h4 className="text-xs font-bold text-white leading-snug">{tip.title}</h4>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">{tip.detail}</p>
              </div>
            );
          })}
        </div>
      )}

      <AiCoachChatModal isOpen={chatOpen} onClose={() => setChatOpen(false)} />
    </div>
  );
}
