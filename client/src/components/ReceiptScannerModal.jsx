import { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { scanReceiptImage } from '../utils/receiptOcr';
import { apiPost } from '../hooks/useApi';
import { useLanguage } from '../i18n';

const OCR_STATUS_ID = {
  'Optimizing receipt image...': 'Mengoptimalkan gambar struk...',
  'Initializing OCR engine...': 'Menyiapkan mesin OCR...',
  'Recognizing text and prices...': 'Mengenali teks dan nominal...',
  'Extracting amount and store name...': 'Mengekstrak nominal dan nama toko...',
  'Complete!': 'Selesai!'
};

export default function ReceiptScannerModal({ isOpen, onClose, onEntrySaved, defaultSplitType = 'personal' }) {
  const { lang, tr } = useLanguage();
  const [imageSrc, setImageSrc] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [progressInfo, setProgressInfo] = useState({ status: '', progress: 0 });
  const [scanResult, setScanResult] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showRawText, setShowRawText] = useState(false);

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  if (!isOpen) return null;

  const getLocalizedProgressStatus = (status) => {
    if (!status) return tr('Scanning receipt...', 'Memindai struk...');
    if (lang === 'id' && OCR_STATUS_ID[status]) return OCR_STATUS_ID[status];
    return status;
  };

  const handleImageSelected = async (file) => {
    if (!file) return;
    setError('');
    setSuccessMsg('');
    setScanResult(null);
    setShowRawText(false);

    try {
      // Compress with high resolution ceiling so tall receipt lines remain crisp for OCR
      let fileToProcess = file;
      if (file.size > 800 * 1024) {
        try {
          const imageCompression = (await import('browser-image-compression')).default;
          fileToProcess = await imageCompression(file, {
            maxSizeMB: 1.2,
            maxWidthOrHeight: 2400,
            useWebWorker: true
          });
        } catch (compErr) {
          console.warn('Compression skipped:', compErr);
        }
      }

      const reader = new FileReader();
      reader.onload = async (e) => {
        const dataUrl = e.target.result;
        setImageSrc(dataUrl);

        setIsScanning(true);
        try {
          const result = await scanReceiptImage(dataUrl, (progress) => {
            setProgressInfo(progress);
          });

          setScanResult({
            amount: result.amount || '',
            allAmounts: result.allAmounts || [],
            rawText: result.rawText || '',
            date: result.date || new Date().toISOString().split('T')[0],
            category: result.category || 'Food',
            note: result.note || tr('Receipt Expense', 'Pengeluaran Struk'),
            splitType: defaultSplitType || 'personal'
          });
        } catch (err) {
          console.warn('OCR Scan warning:', err);
          setError(
            tr(
              'Could not auto-detect all fields. Please confirm details below:',
              'Tidak dapat mendeteksi semua kolom secara otomatis. Silakan periksa detail di bawah:'
            )
          );
          // Provide fallback fields so user is never blocked
          setScanResult({
            amount: '',
            allAmounts: [],
            rawText: '',
            date: new Date().toISOString().split('T')[0],
            category: 'Food',
            note: tr('Receipt Expense', 'Pengeluaran Struk'),
            splitType: defaultSplitType || 'personal'
          });
        } finally {
          setIsScanning(false);
        }
      };
      reader.readAsDataURL(fileToProcess);
    } catch (err) {
      console.error('File load error:', err);
      setError(tr('Could not load image. Please try again.', 'Gagal memuat gambar. Silakan coba lagi.'));
    }
  };

  // Save transaction directly into database
  const handleAutoSave = async () => {
    if (!scanResult || !scanResult.amount || isSaving) return;

    const amountInt = parseInt(scanResult.amount, 10);
    if (isNaN(amountInt) || amountInt <= 0) {
      setError(tr('Please enter a valid amount', 'Masukkan nominal yang valid'));
      return;
    }

    setIsSaving(true);
    setError('');

    try {
      const response = await apiPost('/api/finance', {
        amount: amountInt,
        type: 'expense',
        category: (scanResult.category || 'Food').trim(),
        note: (scanResult.note || tr('Receipt Expense', 'Pengeluaran Struk')).trim(),
        date: scanResult.date || new Date().toISOString().split('T')[0],
        split_type: scanResult.splitType || defaultSplitType || 'personal'
      });

      setSuccessMsg(tr('Transaction recorded successfully!', 'Transaksi berhasil dicatat!'));
      setTimeout(() => {
        if (onEntrySaved) onEntrySaved(response.entry);
        onClose();
      }, 600);
    } catch (err) {
      console.error('Save transaction error:', err);
      setError(err.message || tr('Failed to save transaction', 'Gagal menyimpan transaksi'));
    } finally {
      setIsSaving(false);
    }
  };

  const resetScanner = () => {
    setImageSrc(null);
    setScanResult(null);
    setError('');
    setSuccessMsg('');
    setIsScanning(false);
  };

  return createPortal(
    <div className="modal-overlay text-white" onClick={onClose}>
      <div className="modal-sheet !p-0 flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-base text-white">{tr('Receipt Scanner', 'Pemindai Struk')}</h3>
            <p className="text-xs text-gray-400">
              {tr('Capture or upload to record expense', 'Foto atau unggah struk untuk mencatat pengeluaran')}
            </p>
          </div>
          <button 
            type="button"
            onClick={onClose}
            aria-label={tr('Close', 'Tutup')}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          
          {/* Upload / Capture Trigger */}
          {!imageSrc && (
            <div className="space-y-4 py-2">
              <div className="border border-dashed border-white/15 rounded-2xl p-6 text-center bg-white/[0.02] flex flex-col items-center justify-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-gray-300">
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                  </svg>
                </div>
                <div>
                  <h4 className="font-medium text-white text-sm">
                    {tr('Upload or capture receipt', 'Unggah atau foto struk')}
                  </h4>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {tr(
                      'Amount, store name, and date will be recognized automatically.',
                      'Nominal, nama toko, dan tanggal akan terdeteksi secara otomatis.'
                    )}
                  </p>
                </div>

                <div className="flex gap-2.5 w-full mt-2">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-white text-black font-semibold text-xs transition-all hover:bg-gray-200"
                  >
                    {tr('Camera', 'Kamera')}
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs transition-all"
                  >
                    {tr('Gallery / File', 'Galeri / Berkas')}
                  </button>
                </div>
              </div>

              {/* Hidden Inputs */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageSelected(e.target.files?.[0])}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleImageSelected(e.target.files?.[0])}
              />
            </div>
          )}

          {/* Active Image Preview & Scanning State */}
          {imageSrc && (
            <div className="space-y-4">
              <div className="relative rounded-2xl overflow-hidden max-h-48 bg-black border border-white/10 flex items-center justify-center">
                <img
                  src={imageSrc}
                  alt={tr('Receipt preview', 'Pratinjau struk')}
                  className="w-full h-full object-contain max-h-48 opacity-80"
                />
                
                {isScanning && (
                  <div className="absolute inset-0 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-4">
                    <div className="w-8 h-8 rounded-full border-2 border-white border-t-transparent animate-spin mb-2" />
                    <p className="text-xs font-medium text-white">{getLocalizedProgressStatus(progressInfo.status)}</p>
                    <div className="w-36 bg-white/20 h-1.5 rounded-full mt-2.5 overflow-hidden">
                      <div 
                        className="bg-white h-full transition-all duration-300 rounded-full"
                        style={{ width: `${progressInfo.progress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {error && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-300">
                  {error}
                </div>
              )}

              {successMsg && (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs text-emerald-400 font-medium text-center">
                  {successMsg}
                </div>
              )}

              {/* Extracted Details & Auto-Save Confirmation */}
              {scanResult && !isScanning && !successMsg && (
                <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-white/5 pb-2">
                    <span className="text-xs font-semibold text-gray-300">
                      {tr('Transaction Details', 'Detail Transaksi')}
                    </span>
                    <button
                      type="button"
                      onClick={resetScanner}
                      className="text-xs text-gray-400 hover:text-white"
                    >
                      {tr('Scan another photo', 'Pindai foto lain')}
                    </button>
                  </div>

                  {/* Amount Field */}
                  <div>
                    <label className="text-[11px] font-medium text-gray-400 block mb-1">
                      {tr('Total Amount (IDR)', 'Total Nominal (Rp)')}
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 font-medium">Rp</span>
                      <input
                        type="number"
                        value={scanResult.amount}
                        onChange={(e) => setScanResult({ ...scanResult, amount: e.target.value })}
                        placeholder="0"
                        className="w-full bg-black/40 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-white font-semibold text-base focus:outline-none focus:border-white/30"
                        required
                      />
                    </div>

                    {/* Candidate numbers detected on receipt */}
                    {scanResult.allAmounts && scanResult.allAmounts.length > 1 && (
                      <div className="mt-2 pt-2 border-t border-white/5 space-y-1">
                        <span className="text-[10px] text-gray-400 block">
                          {tr(
                            'Detected numbers on receipt (tap to select):',
                            'Angka terdeteksi di struk (ketuk untuk memilih):'
                          )}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {scanResult.allAmounts.map((amt) => {
                            const isSelected = String(scanResult.amount) === String(amt);
                            return (
                              <button
                                key={amt}
                                type="button"
                                onClick={() => setScanResult({ ...scanResult, amount: String(amt) })}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                                  isSelected
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-semibold'
                                    : 'bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10'
                                }`}
                              >
                                Rp {Number(amt).toLocaleString('id-ID')}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Date & Category Grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-medium text-gray-400 block mb-1">
                        {tr('Date', 'Tanggal')}
                      </label>
                      <input
                        type="date"
                        value={scanResult.date}
                        onChange={(e) => setScanResult({ ...scanResult, date: e.target.value })}
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-white/30"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-medium text-gray-400 block mb-1">
                        {tr('Category', 'Kategori')}
                      </label>
                      <select
                        value={scanResult.category || 'Food'}
                        onChange={(e) => setScanResult({ ...scanResult, category: e.target.value })}
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-white/30"
                      >
                        <option value="Food">🍱 {tr('Food', 'Makanan')}</option>
                        <option value="Bills">🧾 {tr('Bills / Laundry', 'Tagihan / Laundry')}</option>
                        <option value="Transport">🚗 {tr('Transport', 'Transportasi')}</option>
                        <option value="Healthcare">💊 {tr('Healthcare', 'Kesehatan')}</option>
                        <option value="Entertainment">🎮 {tr('Entertainment', 'Hiburan')}</option>
                        <option value="Rent">🏠 {tr('Rent', 'Sewa / Kost')}</option>
                        <option value="Education">📚 {tr('Education', 'Pendidikan')}</option>
                        <option value="Other">🛍️ {tr('Other', 'Lainnya')}</option>
                      </select>
                    </div>
                  </div>

                  {/* Note / Merchant */}
                  <div>
                    <label className="text-[11px] font-medium text-gray-400 block mb-1">
                      {tr('Store / Note', 'Toko / Catatan')}
                    </label>
                    <input
                      type="text"
                      value={scanResult.note}
                      onChange={(e) => setScanResult({ ...scanResult, note: e.target.value })}
                      placeholder={tr('e.g. Supermarket, Coffee Shop, Laundry', 'cth. Superindo, Kedai Kopi, Laundry')}
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-white/30"
                    />
                  </div>

                  {/* Account / Split Selection */}
                  <div className="flex items-center justify-between pt-1 border-t border-white/5 text-xs">
                    <span className="text-gray-400 text-[11px]">{tr('Save as:', 'Simpan sebagai:')}</span>
                    <div className="flex rounded-lg p-0.5 bg-black/40 border border-white/10">
                      <button
                        type="button"
                        onClick={() => setScanResult({ ...scanResult, splitType: 'personal' })}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all ${
                          scanResult.splitType === 'personal' ? 'bg-white text-black font-semibold' : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        {tr('Personal', 'Pribadi')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setScanResult({ ...scanResult, splitType: 'shared' })}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all ${
                          scanResult.splitType === 'shared' ? 'bg-white text-black font-semibold' : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        {tr('Shared', 'Bersama')}
                      </button>
                    </div>
                  </div>

                  {/* Raw OCR Text Accordion */}
                  {scanResult.rawText && (
                    <div className="pt-2 border-t border-white/5">
                      <button
                        type="button"
                        onClick={() => setShowRawText(!showRawText)}
                        className="text-[10px] text-gray-400 hover:text-white flex items-center gap-1 font-medium transition-colors"
                      >
                        <span>
                          {showRawText
                            ? tr('▼ Hide Recognized OCR Text ({count} chars)', '▼ Sembunyikan Teks OCR Terdeteksi ({count} karakter)', { count: scanResult.rawText.length })
                            : tr('▶ Show Recognized OCR Text ({count} chars)', '▶ Tampilkan Teks OCR Terdeteksi ({count} karakter)', { count: scanResult.rawText.length })}
                        </span>
                      </button>
                      {showRawText && (
                        <pre className="mt-1.5 p-2.5 bg-black/60 rounded-xl text-[10px] text-gray-300 font-mono whitespace-pre-wrap max-h-36 overflow-y-auto border border-white/10">
                          {scanResult.rawText}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              )}

            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-white/10 bg-black/30 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-medium transition-colors"
          >
            {tr('Cancel', 'Batal')}
          </button>
          
          {scanResult && !isScanning && !successMsg && (
            <button
              type="button"
              onClick={handleAutoSave}
              disabled={isSaving || !scanResult.amount}
              className="px-5 py-2 rounded-xl bg-white text-black font-semibold text-xs flex items-center gap-1.5 transition-all hover:bg-gray-200 disabled:opacity-50"
            >
              {isSaving ? tr('Saving...', 'Menyimpan...') : tr('Save to Finance', 'Simpan ke Keuangan')}
            </button>
          )}
        </div>

      </div>
    </div>,
    document.body
  );
}
