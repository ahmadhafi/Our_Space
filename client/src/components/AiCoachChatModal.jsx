import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, Send, X, RotateCcw, Copy, Check } from 'lucide-react';
import { apiGet, apiPost } from '../hooks/useApi';
import { useUi } from './UiProvider';
import { useLanguage } from '../i18n';

const QUICK_PROMPTS_BY_LANG = {
  en: [
    'Are our savings & investments on track for our Engagement & Wedding?',
    'Which monthly expenses can we trim the most?',
    'What is the ideal monthly deposit for both of us?',
    'Suggest a Bibit / Bareksa allocation strategy for our wedding fund'
  ],
  id: [
    'Apakah tabungan & investasi kita cukup untuk Lamaran & Nikah tepat waktu?',
    'Pengeluaran bulanan mana yang paling bisa kita hemat?',
    'Berapa setoran ideal per bulan buat Hafi & Lila?',
    'Saran strategi alokasi Bibit / Bareksa untuk dana nikah'
  ]
};

export default function AiCoachChatModal({ isOpen, onClose }) {
  const { toast } = useUi();
  const { lang, tr } = useLanguage();

  const welcomeText = tr(
    "Hi! I'm OurSpace AI Coach. I've reviewed your live savings, investments, and Engagement & Wedding plan. What would you like to discuss today?",
    'Halo! Aku Asisten AI OurSpace. Aku sudah baca data tabungan, investasi, dan rencana Lamaran & Pernikahan kalian secara langsung. Mau tanya atau diskusi apa hari ini?'
  );
  const resetText = tr(
    'New conversation started! Ask anything about daily finances, investments, or your Engagement & Wedding goals.',
    'Obrolan baru dimulai! Tanyakan apa saja tentang keuangan harian, investasi Bibit/Bareksa, atau target Lamaran & Pernikahan kalian.'
  );
  const quickPrompts = QUICK_PROMPTS_BY_LANG[lang] || QUICK_PROMPTS_BY_LANG.en;

  const [messages, setMessages] = useState([
    {
      role: 'model',
      text: welcomeText,
      systemType: 'welcome'
    }
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState('pro'); // 'pro' | 'fast'
  const [isGemini, setIsGemini] = useState(true);
  const [activeModel, setActiveModel] = useState('');
  const [copiedPro, setCopiedPro] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].systemType === 'welcome') {
        return [{ role: 'model', text: welcomeText, systemType: 'welcome' }];
      }
      if (prev.length === 1 && prev[0].systemType === 'reset') {
        return [{ role: 'model', text: resetText, systemType: 'reset' }];
      }
      return prev;
    });
  }, [lang, welcomeText, resetText]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [isOpen, messages.length, sending]);

  if (!isOpen) return null;

  const sendMessage = async (textToSend) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || sending) return;

    const historyToSend = messages.slice(-8).map(({ role, text }) => ({ role, text }));
    setMessages((prev) => [...prev, { role: 'user', text: clean }]);
    setInput('');
    setSending(true);

    try {
      const res = await apiPost('/api/investments/ai-chat', {
        message: clean,
        history: historyToSend,
        mode
      });
      setIsGemini(Boolean(res.aiPowered));
      if (res.model) setActiveModel(res.model);
      setMessages((prev) => [...prev, { role: 'model', text: res.reply }]);
    } catch (err) {
      toast.error(err.message || tr('Could not reach AI Coach', 'Gagal menghubungi Asisten AI'));
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: tr(
            'Sorry, there was a brief connection issue. Please try sending your message again.',
            'Maaf, terjadi gangguan koneksi sebentar. Coba kirim ulang ya.'
          )
        }
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleCopyForGeminiPro = async () => {
    try {
      const data = await apiGet('/api/investments/ai-context');
      if (data?.prompt) {
        await navigator.clipboard.writeText(data.prompt);
        setCopiedPro(true);
        toast.success(
          tr(
            'Copied live snapshot — paste directly into Gemini Pro!',
            'Ringkasan data langsung disalin — tempel langsung ke Gemini Pro!'
          )
        );
        setTimeout(() => setCopiedPro(false), 2500);
      }
    } catch {
      toast.error(tr('Could not copy snapshot', 'Gagal menyalin ringkasan data'));
    }
  };

  const handleReset = () => {
    setMessages([
      {
        role: 'model',
        text: resetText,
        systemType: 'reset'
      }
    ]);
  };

  return createPortal(
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-sheet !p-0 flex flex-col h-[88dvh] sm:h-[620px] max-h-[90dvh] w-full sm:max-w-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-white/[0.08] space-y-2.5 bg-[#141219]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                style={{ background: 'var(--color-accent-light)', color: 'var(--color-accent)' }}
              >
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-white truncate">
                  {tr('OurSpace AI Coach', 'Asisten AI OurSpace')}
                </h3>
                <p className="text-[11px] text-zinc-400 truncate">
                  {isGemini
                    ? tr('Powered by {model} · Live Data', 'Didukung oleh {model} · Data Langsung', {
                        model:
                          activeModel && activeModel !== 'smart-local'
                            ? activeModel
                            : mode === 'pro'
                            ? 'Gemini Pro'
                            : 'Gemini Flash'
                      })
                    : tr('Smart Live Financial Advisor', 'Penasihat Keuangan Cerdas Langsung')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyForGeminiPro}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
                title={tr('Copy live snapshot for external Gemini Pro', 'Salin ringkasan data untuk Gemini Pro eksternal')}
                aria-label={tr('Copy live snapshot', 'Salin ringkasan data')}
              >
                {copiedPro ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
                title={tr('New conversation', 'Obrolan baru')}
                aria-label={tr('New conversation', 'Obrolan baru')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
                aria-label={tr('Close AI Coach', 'Tutup Asisten AI')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Model Mode Toggle: Pro vs Fast */}
          <div className="flex items-center bg-white/[0.04] p-0.5 rounded-xl border border-white/[0.07] gap-1">
            {[
              { id: 'pro', label: tr('Gemini Pro (Smartest)', 'Gemini Pro (Tercerdas)') },
              { id: 'fast', label: tr('Gemini Flash (Fastest)', 'Gemini Flash (Tercepat)') }
            ].map((opt) => {
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-medium transition-all ${
                    active ? 'text-[#0b0a0e] font-semibold shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={active ? { background: 'var(--color-accent)' } : undefined}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-[#0b0a0e]/60">
          {messages.map((m, idx) => {
            const isUser = m.role === 'user';
            return (
              <div key={idx} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                    isUser
                      ? 'text-[#0b0a0e] font-medium rounded-tr-sm'
                      : 'bg-[#1e1b26] text-zinc-100 border border-white/[0.08] rounded-tl-sm'
                  }`}
                  style={isUser ? { background: 'var(--color-accent)' } : undefined}
                >
                  {m.text}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex justify-start">
              <div className="bg-[#1e1b26] border border-white/[0.08] rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}

          {/* Starter Quick Prompt Chips (only shown before user sends first message) */}
          {messages.length === 1 && !sending && (
            <div className="pt-2 space-y-2">
              <p className="text-[10px] uppercase tracking-wider font-semibold text-zinc-500 px-1">
                {tr('Quick Questions', 'Pertanyaan Cepat')}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {quickPrompts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="text-left text-[11px] px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200 border border-white/[0.08] transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Form — always pinned cleanly above safe-area */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="shrink-0 px-3 sm:px-4 pt-3 border-t border-white/[0.08] bg-[#141219] flex items-center gap-2"
          style={{ paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom))' }}
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={tr('Ask about savings, engagement, investments...', 'Tanya soal tabungan, lamaran, investasi...')}
            className="input-field text-sm py-2.5 flex-1 min-w-0 rounded-full"
            maxLength={1500}
            autoComplete="off"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#0b0a0e] shrink-0 active:scale-95 transition-all disabled:opacity-40"
            style={{ background: 'var(--color-accent)' }}
            aria-label={tr('Send message', 'Kirim pesan')}
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
