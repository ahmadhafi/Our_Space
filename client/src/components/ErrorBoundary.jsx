import { Component } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

/**
 * Global React ErrorBoundary — catches runtime UI exceptions & post-deploy stale Vite chunks
 * so the app never renders a blank screen.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error) {
    const msg = String(error?.message || error || '');
    const isChunkError =
      /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(msg);
    return { hasError: true, isChunkError };
  }

  componentDidCatch(error, info) {
    console.error('[Ours ErrorBoundary]', error, info?.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const lang = (typeof localStorage !== 'undefined' && localStorage.getItem('ourspace_lang')) || 'id';
    const isId = lang === 'id';

    return (
      <div
        className="min-h-screen flex items-center justify-center p-5"
        style={{ backgroundColor: 'var(--color-bg, #0b0a0e)' }}
      >
        <div className="w-full max-w-sm rounded-3xl bg-[#141219] border border-white/[0.08] p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-300 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-semibold text-zinc-100 tracking-tight">
              {this.state.isChunkError
                ? (isId ? 'Versi Baru Ours Tersedia' : 'A New Version of Ours Is Ready')
                : (isId ? 'Terjadi Gangguan Tampilan' : 'Something Went Wrong')}
            </h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {this.state.isChunkError
                ? (isId
                    ? 'Aplikasi baru saja diperbarui di server. Muat ulang sebentar untuk memuat tampilan terbaru.'
                    : 'The app was just updated on the server. Reload once to load the latest version.')
                : (isId
                    ? 'Jangan khawatir, data Anda tetap aman. Ketuk tombol di bawah untuk memuat ulang halaman.'
                    : 'Your data is safe. Tap below to reload the page cleanly.')}
            </p>
          </div>
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full h-10 px-4 rounded-xl text-sm font-semibold text-[#0b0a0e] inline-flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
            style={{ background: 'var(--color-accent, #f472b6)' }}
          >
            <RefreshCw className="w-4 h-4" />
            <span>{isId ? 'Muat Ulang Ours' : 'Reload Ours'}</span>
          </button>
        </div>
      </div>
    );
  }
}
