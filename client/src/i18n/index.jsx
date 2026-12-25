import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useAuth } from '../hooks/useAuth';
import { apiPut } from '../hooks/useApi';

const STORAGE_KEY = 'ourspace_lang';

const DICTIONARY = {
  en: {
    // Common
    'common.loading': 'Loading...',
    'common.save': 'Save',
    'common.saving': 'Saving...',
    'common.saveChanges': 'Save Changes',
    'common.cancel': 'Cancel',
    'common.delete': 'Delete',
    'common.edit': 'Edit',
    'common.add': 'Add',
    'common.close': 'Close',
    'common.search': 'Search...',
    'common.all': 'All',
    'common.total': 'Total',
    'common.remaining': 'Remaining',
    'common.planned': 'Planned',
    'common.spent': 'Spent',
    'common.notes': 'Notes',
    'common.remark': 'Remark',
    'common.optional': 'optional',
    'common.loadMore': 'Load More',
    'common.logout': 'Log Out',

    // Navigation & Layout
    'nav.feed': 'Feed',
    'nav.wedding': 'Wedding',
    'nav.chat': 'Chat',
    'nav.finance': 'Finance',
    'nav.activity': 'Activity',
    'nav.profile': 'Profile',
    'layout.taglineMobile': 'Private Space for Two',
    'layout.taglineDesktop': 'Private Couples App',
    'layout.activityLog': 'Activity Log',
    'layout.logoutConfirmTitle': 'Log out of OurSpace?',
    'layout.logoutConfirmMsg': 'You can sign back in anytime.',

    // Stories
    'story.yourStory': 'Your Story',
    'story.newStory': 'New Story',
    'story.openCamera': 'Open Camera',
    'story.photoVideo': 'Photo / Video',
    'story.chooseLibrary': 'Choose from Library',
    'story.writeText': 'Write Text Status',
    'story.replyPlaceholder': 'Reply to {name}...',
    'story.send': 'Send',
    'story.seenByPartner': 'Seen by partner',
    'story.notSeenYet': 'Not seen yet',
    'story.deleteConfirm': 'Are you sure you want to delete this story?',
    'story.unseen': 'New',
    'story.seen': 'Seen',

    // Feed
    'feed.noPosts': 'No posts yet',
    'feed.shareFirst': 'Share your first moment together!',

    // Profile & Settings
    'profile.title': 'Profile',
    'profile.editProfile': 'Edit Profile',
    'profile.changePassword': 'Change Password',
    'profile.cancelPassword': 'Cancel Password Change',
    'profile.displayName': 'Display Name',
    'profile.username': 'Username',
    'profile.emailRecovery': 'Email (for Forgot Password recovery)',
    'profile.bio': 'Bio',
    'profile.link': 'Link',
    'profile.splitRatio': 'Your Expense Split Percentage',
    'profile.splitHint': 'How much of shared expenses are you responsible for?',
    'profile.youPay': 'You pay {pct}%',
    'profile.partnerPays': 'Partner pays {pct}%',
    'profile.joined': 'Joined',
    'profile.noEmailWarn': 'No recovery email yet — tap Edit Profile to add your email.',
    'profile.currentPassword': 'Current Password',
    'profile.newPassword': 'New Password',
    'profile.updatePassword': 'Update Password',
    'profile.languageTitle': 'App Language',
    'profile.languageDesc': 'Switch the interface between English and Bahasa Indonesia',
    'profile.languageSaved': 'Language updated to English',
    'profile.pushTitle': 'Push Notifications',
    'profile.pushDesc': 'Receive alerts for messages, posts, & finances',
    'profile.enablePush': 'Enable Push Notifications',
    'profile.sendTestPush': 'Send Test Push',
    'profile.resyncDevice': 'Re-sync Device',
    'profile.turnOff': 'Turn Off',
    'profile.installIos': 'Install on iPhone / iPad',
    'profile.posts': 'Posts',
    'profile.saved': 'Saved',
    'profile.savedMemories': 'Saved Memories',
    'profile.postsBy': 'Posts by {name}',
    'profile.noSaved': 'No saved memories yet. Tap the bookmark icon on any post to save it here!',
    'profile.noPosts': 'No posts yet.',

    // Wedding Hub
    'wedding.subtitle': 'Lamaran to Wedding — customizable budget, seserahan, checklist & vendors',
    'wedding.aiCoach': 'AI Coach',
    'wedding.reportExcel': 'Report & Excel',
    'wedding.settings': 'Settings',
    'wedding.loading': 'Loading your wedding hub...',
    'wedding.tabOverview': 'Overview',
    'wedding.tabBudget': 'Budget',
    'wedding.tabSeserahan': 'Seserahan',
    'wedding.tabChecklist': 'Checklist',
    'wedding.tabVendors': 'Vendors',
    'wedding.tabGuests': 'Guests',
    'wedding.tabNotes': 'Notes & MoM',
    'wedding.daysToWedding': 'days to Wedding ({months} months)',
    'wedding.happyDay': 'Happy Wedding Day!',
    'wedding.marriedBegun': 'Married life has begun!',
    'wedding.setDates': 'Set your Lamaran & Wedding dates',
    'wedding.configurePlan': 'Configure Plan',
    'wedding.ready': 'Ready',
    'wedding.step1Lamaran': 'Step 1 · Lamaran:',
    'wedding.setLamaranDate': 'Set Lamaran date',
    'wedding.openBudget': 'Open Budget & Breakdown →',
    'wedding.combinedFund': 'Combined Fund & Monthly Pace',
    'wedding.saved': 'Saved',
    'wedding.target': 'Target',
    'wedding.fundingProgress': 'Funding Progress',
    'wedding.monthlyNeeded': 'Monthly Target Needed',
    'wedding.upcomingDeadlines': 'Upcoming Deadlines',
    'wedding.noDeadlines': 'No upcoming due dates yet. Add due dates to your checklist tasks or vendor payments.',
    'wedding.openFinanceGoals': 'Open Finance Goals to Deposit →',
    'wedding.vendorsPaid': 'Vendors Paid',
    'wedding.guestsPax': 'Guests (Pax)',
    'wedding.seserahanCard': 'Seserahan & Hantaran',
    'wedding.settingsTitle': 'Lamaran & Wedding Settings',

    // Budget Customizer
    'budget.title': 'Budget Customization & Breakdown',
    'budget.subtitle': 'Adjust Lamaran & Wedding budgets freely or build a per-item plan',
    'budget.lamaranBudget': 'Lamaran Budget',
    'budget.weddingBudget': 'Wedding Budget (Akad & Resepsi)',
    'budget.editBudget': 'Edit Budget',
    'budget.breakdown': 'Per-Item Breakdown',
    'budget.hideBreakdown': 'Hide Breakdown',
    'budget.showBreakdown': 'Customize Breakdown',
    'budget.autoSync': 'Auto-sum from breakdown',
    'budget.manualMode': 'Manual budget total',
    'budget.addItem': 'Add Budget Item',
    'budget.editItem': 'Edit Budget Item',
    'budget.loadTemplate': 'Load Starter Breakdown',
    'budget.itemName': 'Item / Component Name',
    'budget.category': 'Category',
    'budget.plannedAmount': 'Planned Budget (IDR)',
    'budget.breakdownTotal': 'Breakdown Total',
    'budget.manualTarget': 'Phase Budget Target',
    'budget.syncedAuto': 'Auto-synced to phase budget',
    'budget.overWarning': 'Breakdown exceeds your manual target by {diff}',
    'budget.emptyPhase': 'No breakdown items for {phase} yet. Add items or load a starter template.',
    'budget.cashflowBadge': '100% Separate from Daily Finance',
    'budget.cashflowTitle': 'Lamaran & Wedding Cashflow',
    'budget.cashflowDesc': 'Dedicated ledger for deposits, lamaran, seserahan & vendors',
    'budget.addEntry': 'Add Entry',
    'budget.income': 'Income',
    'budget.expense': 'Expense',
    'budget.cashLeft': 'Cash Left',
    'budget.ledger': 'Wedding Ledger',
    'budget.noTx': 'No wedding transactions yet.',

    // Seserahan Planner
    'seserahan.title': 'Seserahan & Hantaran Planner',
    'seserahan.subtitle': 'Separate Lamaran & Wedding lists with custom sections, remarks, tracker & e-commerce links',
    'seserahan.phaseLamaran': 'Lamaran',
    'seserahan.phaseWedding': 'Wedding',
    'seserahan.totalNeeded': 'Total Budget Plan',
    'seserahan.totalSpent': 'Total Paid',
    'seserahan.stillNeeded': 'Remaining Needed',
    'seserahan.checkedProgress': 'Tracker Progress',
    'seserahan.combinedOverview': 'Combined Lamaran + Wedding',
    'seserahan.addSection': 'Add Section',
    'seserahan.addItem': 'Add Need / Item',
    'seserahan.editItem': 'Edit Item',
    'seserahan.sectionName': 'Section Name',
    'seserahan.sectionPlaceholder': 'e.g. Ibadah, Skincare, Fashion, Mahar, Elektronik',
    'seserahan.itemName': 'Item / Need Name',
    'seserahan.itemPlaceholder': 'e.g. Mukena Silk, Tas Charles & Keith',
    'seserahan.quantity': 'Qty',
    'seserahan.estimatedPrice': 'Budget Plan (IDR)',
    'seserahan.actualPrice': 'Actual Paid (IDR)',
    'seserahan.ecommerceLink': 'E-Commerce Link (Shopee / Tokopedia / etc.)',
    'seserahan.linkPlaceholder': 'https://shopee.co.id/... or https://tokopedia.com/...',
    'seserahan.remarkPlaceholder': 'Color, size, store note, promo target...',
    'seserahan.statusPlanned': 'Planned',
    'seserahan.statusBought': 'Bought',
    'seserahan.statusWrapped': 'Wrapped',
    'seserahan.openLink': 'Buy Link',
    'seserahan.loadStarter': 'Load 6 Starter {phase} Items',
    'seserahan.emptyPhase': 'No {phase} seserahan sections or items yet.',
    'seserahan.emptySection': 'No items in this section yet.',
    'seserahan.sectionSubtotal': 'Section Plan',
    'seserahan.doneCount': '{done}/{total} checked',
    'seserahan.filterAll': 'All',
    'seserahan.filterUnchecked': 'To Buy',
    'seserahan.filterDone': 'Checked',

    // Finance, Chat, Activity headers
    'finance.title': 'Finance',
    'chat.title': 'Messages',
    'activity.title': 'Activity Log'
  },

  id: {
    // Common
    'common.loading': 'Memuat...',
    'common.save': 'Simpan',
    'common.saving': 'Menyimpan...',
    'common.saveChanges': 'Simpan Perubahan',
    'common.cancel': 'Batal',
    'common.delete': 'Hapus',
    'common.edit': 'Ubah',
    'common.add': 'Tambah',
    'common.close': 'Tutup',
    'common.search': 'Cari...',
    'common.all': 'Semua',
    'common.total': 'Total',
    'common.remaining': 'Sisa',
    'common.planned': 'Rencana',
    'common.spent': 'Terpakai',
    'common.notes': 'Catatan',
    'common.remark': 'Catatan / Remark',
    'common.optional': 'opsional',
    'common.loadMore': 'Muat Lebih Banyak',
    'common.logout': 'Keluar',

    // Navigation & Layout
    'nav.feed': 'Beranda',
    'nav.wedding': 'Pernikahan',
    'nav.chat': 'Obrolan',
    'nav.finance': 'Keuangan',
    'nav.activity': 'Aktivitas',
    'nav.profile': 'Profil',
    'layout.taglineMobile': 'Ruang Pribadi Berdua',
    'layout.taglineDesktop': 'Aplikasi Pribadi Pasangan',
    'layout.activityLog': 'Log Aktivitas',
    'layout.logoutConfirmTitle': 'Keluar dari OurSpace?',
    'layout.logoutConfirmMsg': 'Kamu bisa masuk kembali kapan saja.',

    // Stories
    'story.yourStory': 'Story Kamu',
    'story.newStory': 'Story Baru',
    'story.openCamera': 'Buka Kamera',
    'story.photoVideo': 'Foto / Video',
    'story.chooseLibrary': 'Pilih dari Galeri',
    'story.writeText': 'Tulis Status Teks',
    'story.replyPlaceholder': 'Balas ke {name}...',
    'story.send': 'Kirim',
    'story.seenByPartner': 'Dilihat pasangan',
    'story.notSeenYet': 'Belum dilihat',
    'story.deleteConfirm': 'Yakin ingin menghapus story ini?',
    'story.unseen': 'Baru',
    'story.seen': 'Dilihat',

    // Feed
    'feed.noPosts': 'Belum ada postingan',
    'feed.shareFirst': 'Bagikan momen pertama kalian bersama!',

    // Profile & Settings
    'profile.title': 'Profil & Pengaturan',
    'profile.editProfile': 'Edit Profil',
    'profile.changePassword': 'Ganti Password',
    'profile.cancelPassword': 'Batal Ganti Password',
    'profile.displayName': 'Nama Tampilan',
    'profile.username': 'Username',
    'profile.emailRecovery': 'Email (untuk pemulihan Lupa Password)',
    'profile.bio': 'Bio',
    'profile.link': 'Tautan',
    'profile.splitRatio': 'Persentase Pembagian Pengeluaran Bersama',
    'profile.splitHint': 'Berapa persen porsi pengeluaran bersama yang menjadi tanggung jawabmu?',
    'profile.youPay': 'Kamu bayar {pct}%',
    'profile.partnerPays': 'Pasangan bayar {pct}%',
    'profile.joined': 'Bergabung',
    'profile.noEmailWarn': 'Belum ada email recovery — klik Edit Profil untuk menambahkan email.',
    'profile.currentPassword': 'Password Saat Ini',
    'profile.newPassword': 'Password Baru',
    'profile.updatePassword': 'Simpan Password Baru',
    'profile.languageTitle': 'Bahasa Aplikasi',
    'profile.languageDesc': 'Pilih bahasa tampilan aplikasi (Bahasa Indonesia / English)',
    'profile.languageSaved': 'Bahasa diubah ke Bahasa Indonesia',
    'profile.pushTitle': 'Notifikasi Push',
    'profile.pushDesc': 'Terima notifikasi pesan, postingan, dan keuangan',
    'profile.enablePush': 'Aktifkan Notifikasi Push',
    'profile.sendTestPush': 'Kirim Tes Notifikasi',
    'profile.resyncDevice': 'Sinkron Ulang Perangkat',
    'profile.turnOff': 'Matikan',
    'profile.installIos': 'Pasang di iPhone / iPad',
    'profile.posts': 'Postingan',
    'profile.saved': 'Tersimpan',
    'profile.savedMemories': 'Kenangan Tersimpan',
    'profile.postsBy': 'Postingan {name}',
    'profile.noSaved': 'Belum ada kenangan tersimpan. Ketuk ikon bookmark di postingan mana saja!',
    'profile.noPosts': 'Belum ada postingan.',

    // Wedding Hub
    'wedding.subtitle': 'Lamaran hingga Pernikahan — budget kustom, seserahan, checklist & vendor',
    'wedding.aiCoach': 'AI Coach',
    'wedding.reportExcel': 'Laporan & Excel',
    'wedding.settings': 'Pengaturan',
    'wedding.loading': 'Memuat pusat persiapan pernikahan...',
    'wedding.tabOverview': 'Ringkasan',
    'wedding.tabBudget': 'Anggaran',
    'wedding.tabSeserahan': 'Seserahan',
    'wedding.tabChecklist': 'Checklist',
    'wedding.tabVendors': 'Vendor',
    'wedding.tabGuests': 'Tamu',
    'wedding.tabNotes': 'Catatan & MoM',
    'wedding.daysToWedding': 'hari menuju Pernikahan ({months} bulan)',
    'wedding.happyDay': 'Selamat Hari Pernikahan!',
    'wedding.marriedBegun': 'Hidup baru bersama telah dimulai!',
    'wedding.setDates': 'Atur tanggal Lamaran & Pernikahan kalian',
    'wedding.configurePlan': 'Atur Rencana',
    'wedding.ready': 'Siap',
    'wedding.step1Lamaran': 'Tahap 1 · Lamaran:',
    'wedding.setLamaranDate': 'Atur tanggal Lamaran',
    'wedding.openBudget': 'Buka Anggaran & Rincian →',
    'wedding.combinedFund': 'Dana Gabungan & Target Bulanan',
    'wedding.saved': 'Terkumpul',
    'wedding.target': 'Target',
    'wedding.fundingProgress': 'Progres Dana',
    'wedding.monthlyNeeded': 'Target Tabungan / Bulan',
    'wedding.upcomingDeadlines': 'Tenggat Waktu Mendatang',
    'wedding.noDeadlines': 'Belum ada tenggat waktu. Tambahkan tanggal jatuh tempo di checklist atau vendor.',
    'wedding.openFinanceGoals': 'Buka Target Keuangan untuk Setor →',
    'wedding.vendorsPaid': 'Vendor Terbayar',
    'wedding.guestsPax': 'Tamu (Pax)',
    'wedding.seserahanCard': 'Seserahan & Hantaran',
    'wedding.settingsTitle': 'Pengaturan Lamaran & Pernikahan',

    // Budget Customizer
    'budget.title': 'Kustomisasi & Rincian Anggaran',
    'budget.subtitle': 'Sesuaikan anggaran Lamaran & Pernikahan bebas atau buat rincian per item',
    'budget.lamaranBudget': 'Anggaran Lamaran',
    'budget.weddingBudget': 'Anggaran Wedding (Akad & Resepsi)',
    'budget.editBudget': 'Ubah Budget',
    'budget.breakdown': 'Rincian Per Item',
    'budget.hideBreakdown': 'Tutup Rincian',
    'budget.showBreakdown': 'Atur Rincian Item',
    'budget.autoSync': 'Hitung otomatis dari rincian',
    'budget.manualMode': 'Total anggaran manual',
    'budget.addItem': 'Tambah Item Anggaran',
    'budget.editItem': 'Ubah Item Anggaran',
    'budget.loadTemplate': 'Muat Template Rincian',
    'budget.itemName': 'Nama Item / Kebutuhan',
    'budget.category': 'Kategori',
    'budget.plannedAmount': 'Rencana Anggaran (Rp)',
    'budget.breakdownTotal': 'Total Rincian',
    'budget.manualTarget': 'Target Anggaran Tahap',
    'budget.syncedAuto': 'Otomatis tersinkron ke budget utama',
    'budget.overWarning': 'Total rincian melebihi target manual sebesar {diff}',
    'budget.emptyPhase': 'Belum ada rincian anggaran untuk {phase}. Tambah item atau muat template.',
    'budget.cashflowBadge': '100% Terpisah dari Keuangan Harian',
    'budget.cashflowTitle': 'Arus Kas Lamaran & Pernikahan',
    'budget.cashflowDesc': 'Buku kas khusus setoran, lamaran, seserahan & vendor',
    'budget.addEntry': 'Tambah Catatan',
    'budget.income': 'Pemasukan',
    'budget.expense': 'Pengeluaran',
    'budget.cashLeft': 'Sisa Kas',
    'budget.ledger': 'Riwayat Transaksi Pernikahan',
    'budget.noTx': 'Belum ada transaksi pernikahan.',

    // Seserahan Planner
    'seserahan.title': 'Perencana Seserahan & Hantaran',
    'seserahan.subtitle': 'Terpisah antara Lamaran & Pernikahan — buat bagian sendiri, catatan, ceklis & link e-commerce',
    'seserahan.phaseLamaran': 'Lamaran',
    'seserahan.phaseWedding': 'Pernikahan',
    'seserahan.totalNeeded': 'Total Rencana Budget',
    'seserahan.totalSpent': 'Total Terbayar',
    'seserahan.stillNeeded': 'Sisa Dana Dibutuhkan',
    'seserahan.checkedProgress': 'Progres Ceklis',
    'seserahan.combinedOverview': 'Gabungan Lamaran + Pernikahan',
    'seserahan.addSection': 'Tambah Bagian',
    'seserahan.addItem': 'Tambah Kebutuhan',
    'seserahan.editItem': 'Ubah Kebutuhan',
    'seserahan.sectionName': 'Nama Bagian / Seksi',
    'seserahan.sectionPlaceholder': 'cth. Ibadah, Skincare, Fashion, Mahar, Elektronik',
    'seserahan.itemName': 'Nama Barang / Kebutuhan',
    'seserahan.itemPlaceholder': 'cth. Mukena Silk, Tas Charles & Keith',
    'seserahan.quantity': 'Jml',
    'seserahan.estimatedPrice': 'Rencana Harga (Rp)',
    'seserahan.actualPrice': 'Harga Beli Aktual (Rp)',
    'seserahan.ecommerceLink': 'Link E-Commerce (Shopee / Tokopedia / dll)',
    'seserahan.linkPlaceholder': 'https://shopee.co.id/... atau https://tokopedia.com/...',
    'seserahan.remarkPlaceholder': 'Warna, ukuran, catatan toko, target promo...',
    'seserahan.statusPlanned': 'Rencana',
    'seserahan.statusBought': 'Sudah Beli',
    'seserahan.statusWrapped': 'Siap / Dihias',
    'seserahan.openLink': 'Link Toko',
    'seserahan.loadStarter': 'Muat 6 Contoh Item {phase}',
    'seserahan.emptyPhase': 'Belum ada bagian atau item seserahan {phase}.',
    'seserahan.emptySection': 'Belum ada item di bagian ini.',
    'seserahan.sectionSubtotal': 'Subtotal Bagian',
    'seserahan.doneCount': '{done}/{total} selesai',
    'seserahan.filterAll': 'Semua',
    'seserahan.filterUnchecked': 'Belum Dibeli',
    'seserahan.filterDone': 'Sudah Ceklis',

    // Finance, Chat, Activity headers
    'finance.title': 'Keuangan',
    'chat.title': 'Obrolan',
    'activity.title': 'Log Aktivitas'
  }
};

const LanguageContext = createContext({
  lang: 'en',
  setLanguage: async () => {},
  t: (key) => key
});

export function LanguageProvider({ children }) {
  const { user, updateUser } = useAuth();
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'id' || saved === 'en') return saved;
    } catch {
      // ignore storage errors
    }
    return 'en';
  });

  // Sync from authenticated user profile when loaded
  useEffect(() => {
    if (user?.language === 'id' || user?.language === 'en') {
      setLangState(user.language);
      try {
        localStorage.setItem(STORAGE_KEY, user.language);
      } catch {
        // ignore
      }
    }
  }, [user?.id, user?.language]);

  useEffect(() => {
    try {
      document.documentElement.lang = lang;
    } catch {
      // ignore
    }
  }, [lang]);

  const setLanguage = useCallback(async (nextLang) => {
    const normalized = nextLang === 'id' ? 'id' : 'en';
    setLangState(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      // ignore
    }
    if (user) {
      updateUser({ language: normalized });
      try {
        await apiPut('/api/profile/language', { language: normalized });
      } catch (err) {
        console.warn('Could not persist language to server:', err?.message);
      }
    }
  }, [user, updateUser]);

  const t = useCallback((key, params = {}) => {
    const table = DICTIONARY[lang] || DICTIONARY.en;
    let str = table[key] ?? DICTIONARY.en[key] ?? key;
    if (params && typeof str === 'string') {
      for (const [k, v] of Object.entries(params)) {
        str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v ?? ''));
      }
    }
    return str;
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useT() {
  return useContext(LanguageContext).t;
}
