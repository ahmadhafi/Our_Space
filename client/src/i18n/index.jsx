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
    'layout.logoutConfirmTitle': 'Log out of Our Space?',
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
    'profile.title': 'Profile & Settings',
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
    'profile.languageDesc': 'Switch the entire app between English and Indonesian',
    'profile.languageSaved': 'Language switched to English',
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
    'wedding.subtitle': 'Engagement to Wedding — budget, item planner, checklist & vendors',
    'wedding.aiCoach': 'AI Coach',
    'wedding.reportExcel': 'Report & Excel',
    'wedding.settings': 'Settings',
    'wedding.loading': 'Loading your wedding hub...',
    'wedding.tabOverview': 'Overview',
    'wedding.tabBudget': 'Budget',
    'wedding.tabSeserahan': 'Planner',
    'wedding.tabChecklist': 'Checklist',
    'wedding.tabVendors': 'Vendors',
    'wedding.tabMoodboard': 'Moodboard',
    'wedding.tabRundown': 'Rundown',
    'wedding.tabGuests': 'Guests',
    'wedding.tabNotes': 'Notes & MoM',
    'wedding.daysToWedding': 'days to Wedding ({months} months)',
    'wedding.happyDay': 'Happy Wedding Day!',
    'wedding.marriedBegun': 'Married life has begun!',
    'wedding.setDates': 'Set your Engagement & Wedding dates',
    'wedding.configurePlan': 'Configure Plan',
    'wedding.ready': 'Ready',
    'wedding.step1Lamaran': 'Step 1 · Engagement:',
    'wedding.setLamaranDate': 'Set engagement date',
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
    'wedding.seserahanCard': 'Wedding Planner',
    'wedding.settingsTitle': 'Engagement & Wedding Settings',

    // Budget Customizer
    'budget.title': 'Budget Customization & Breakdown',
    'budget.subtitle': 'Adjust Engagement & Wedding budgets freely or build a per-item plan',
    'budget.lamaranBudget': 'Engagement Budget',
    'budget.weddingBudget': 'Wedding Budget (Ceremony & Reception)',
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
    'budget.cashflowTitle': 'Engagement & Wedding Cashflow',
    'budget.cashflowDesc': 'Dedicated ledger for deposits, engagement, planner items & vendors',
    'budget.addEntry': 'Add Entry',
    'budget.income': 'Income',
    'budget.expense': 'Expense',
    'budget.cashLeft': 'Cash Left',
    'budget.ledger': 'Wedding Ledger',
    'budget.noTx': 'No wedding transactions yet.',

    // Planner (Engagement & Wedding Needs, Budget, Items, Gifts)
    'seserahan.title': 'Engagement & Wedding Planner',
    'seserahan.subtitle': 'Customize everything you need — categories, items, brand, budget vs actual, photos & store links',
    'seserahan.phaseLamaran': 'Engagement',
    'seserahan.phaseWedding': 'Wedding',
    'seserahan.bride': 'Bride List',
    'seserahan.groom': 'Groom List',
    'seserahan.brideShort': 'Bride',
    'seserahan.groomShort': 'Groom',
    'seserahan.allRecipients': 'All',
    'seserahan.cardView': 'Cards',
    'seserahan.tableView': 'Sheet View',
    'seserahan.totalNeeded': 'Total Budget',
    'seserahan.totalSpent': 'Actual Spent',
    'seserahan.stillNeeded': 'Remaining Needed',
    'seserahan.savingsLabel': 'Saved vs Budget',
    'seserahan.overLabel': 'Over Budget',
    'seserahan.checkedProgress': 'Completion Progress',
    'seserahan.combinedOverview': 'Grand Total (Engagement + Wedding)',
    'seserahan.addSection': 'Add Category',
    'seserahan.addItem': 'Add Item',
    'seserahan.editItem': 'Edit Item',
    'seserahan.sectionName': 'Category / Section',
    'seserahan.sectionPlaceholder': 'e.g. Gifts, Attire, Skincare, Rings, Favors, Decor',
    'seserahan.itemName': 'Detail / Item Name',
    'seserahan.itemPlaceholder': 'e.g. Foundation, Prayer Set, Watch, Perfume',
    'seserahan.brand': 'Brand',
    'seserahan.brandPlaceholder': 'e.g. Brand name or store',
    'seserahan.quantity': 'Qty',
    'seserahan.estimatedPrice': 'Budget (IDR)',
    'seserahan.actualPrice': 'Actual Price (IDR)',
    'seserahan.channel': 'Purchase Channel',
    'seserahan.online': 'Online Link',
    'seserahan.offline': 'Offline Store',
    'seserahan.ecommerceLink': 'Store / E-Commerce Link',
    'seserahan.linkPlaceholder': 'https://shopee.co.id/... or https://tokopedia.com/...',
    'seserahan.remarkPlaceholder': 'Shade, size, color, store note, promo target...',
    'seserahan.statusPlanned': 'Planned',
    'seserahan.statusOrdered': 'Ordered',
    'seserahan.statusBought': 'Done',
    'seserahan.statusWrapped': 'Wrapped',
    'seserahan.openLink': 'Buy Link',
    'seserahan.loadTemplateBride': 'Load Starter Bride Template (6 Categories)',
    'seserahan.loadTemplateGroom': 'Load Starter Groom Template (5 Categories)',
    'seserahan.emptyPhase': 'No {recipient} items for {phase} yet.',
    'seserahan.emptySection': 'No items in this category yet.',
    'seserahan.sectionSubtotal': 'Total',
    'seserahan.doneCount': '{done}/{total} done',
    'seserahan.inOrder': '{count} ordered',
    'seserahan.filterAll': 'All',
    'seserahan.filterUnchecked': 'Pending',
    'seserahan.filterOrdered': 'Ordered',
    'seserahan.filterDone': 'Done',
    'seserahan.syncExpense': 'Sync Expense',
    'seserahan.syncedBadge': 'Synced',
    'seserahan.addPhoto': 'Photo',
    'seserahan.changePhoto': 'Change Photo',
    'seserahan.removePhoto': 'Remove Photo',

    // Moodboard
    'moodboard.title': 'Wedding Moodboard & Inspiration',
    'moodboard.subtitle': 'Save attire, decor, ring, makeup & color palette inspiration together',
    'moodboard.addBtn': 'Add Inspiration',
    'moodboard.pickPhoto': 'Tap to upload inspiration photo',
    'moodboard.changePhoto': 'Change Photo',
    'moodboard.itemTitle': 'Title',
    'moodboard.titlePlaceholder': 'e.g. Sage Green Stage Decor, Ceremony Attire Inspo',
    'moodboard.attachColor': 'Attach color palette swatch',
    'moodboard.notesPlaceholder': 'Why we like this, vendor reference, fabric note...',
    'moodboard.emptyTitle': 'Your moodboard is empty',
    'moodboard.emptyDesc': 'Upload screenshots of decor, attire, rings, and color palettes to stay aligned.',
    'moodboard.deleteMsg': 'This inspiration photo will be permanently deleted.',

    // Rundown
    'rundown.title': 'Event Day Rundown',
    'rundown.subtitle': 'Minute-by-minute schedule for Engagement, Ceremony & Reception with PICs',
    'rundown.phaseLamaran': 'Engagement',
    'rundown.phaseAkad': 'Ceremony',
    'rundown.phaseResepsi': 'Reception',
    'rundown.addSlot': 'Add Slot',
    'rundown.editSlot': 'Edit Rundown Slot',
    'rundown.startTime': 'Start Time',
    'rundown.endTime': 'End Time',
    'rundown.activity': 'Activity / Agenda',
    'rundown.activityPlaceholder': 'e.g. Vow Ceremony, Gift Exchange, Family Photos',
    'rundown.location': 'Location',
    'rundown.notesPlaceholder': 'Audio cue, props needed, family reminder...',
    'rundown.shareWa': 'Copy for WhatsApp',
    'rundown.printPdf': 'Print / Save PDF',
    'rundown.copiedWa': 'Rundown copied — ready to paste to WhatsApp!',
    'rundown.loadStarter': 'Load Starter {phase} Rundown',
    'rundown.emptyTitle': 'No {phase} rundown slots yet',
    'rundown.emptyDesc': 'Load a starter timeline template or build your own schedule slot by slot.',

    // Vendors Compare & Reminders
    'vendor.compare': 'Compare Shortlist',
    'vendor.listView': 'List View',
    'vendor.dueSoonTitle': 'Upcoming Vendor Payments (≤ 7 days)',
    'vendor.sendReminders': 'Send Push Reminder',
    'vendor.pickVendor': 'Pick & Book',
    'vendor.pricePerPax': 'Price / Pax',
    'vendor.paxIncluded': 'Pax Included',
    'vendor.rating': 'Rating (1-5)',
    'vendor.pros': 'Pros',
    'vendor.cons': 'Cons',
    'vendor.noCompare': 'Add at least 2 vendors in the same category to compare side-by-side.',
    'vendor.addVendor': '+ Add Vendor',
    'vendor.committed': 'Committed',
    'vendor.paidDp': 'Paid (Deposit/Full)',

    // Checklist & Guests
    'checklist.allStages': 'All Stages',
    'checklist.addTask': '+ Add Task',
    'guests.totalPax': 'Total Pax',
    'guests.confirmed': 'Confirmed',
    'guests.estCatering': 'Est. Catering',
    'guests.allSides': 'All Sides',

    // Finance, Chat, Activity headers & tabs
    'finance.title': 'Finance',
    'finance.subtitle': 'Cashflow, investments & wedding roadmap',
    'finance.tabOverview': 'Overview',
    'finance.tabHistory': 'Transactions',
    'finance.tabAnalytics': 'AI Insights',
    'finance.tabInvestments': 'Investments',
    'finance.tabPlanning': 'Planning',
    'finance.scan': 'Scan',
    'chat.title': 'Messages',
    'activity.title': 'Activity Log',
    'activity.user': 'User',
    'activity.action': 'Action Type',
    'activity.from': 'From Date',
    'activity.to': 'To Date'
  },

  id: {
    // Umum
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
    'common.remark': 'Catatan Tambahan',
    'common.optional': 'opsional',
    'common.loadMore': 'Muat Lebih Banyak',
    'common.logout': 'Keluar',

    // Navigasi & Tata Letak
    'nav.feed': 'Beranda',
    'nav.wedding': 'Pernikahan',
    'nav.chat': 'Obrolan',
    'nav.finance': 'Keuangan',
    'nav.activity': 'Aktivitas',
    'nav.profile': 'Profil',
    'layout.taglineMobile': 'Ruang Pribadi Berdua',
    'layout.taglineDesktop': 'Aplikasi Pribadi Pasangan',
    'layout.activityLog': 'Riwayat Aktivitas',
    'layout.logoutConfirmTitle': 'Keluar dari Our Space?',
    'layout.logoutConfirmMsg': 'Kamu bisa masuk kembali kapan saja.',

    // Cerita / Status
    'story.yourStory': 'Cerita Kamu',
    'story.newStory': 'Cerita Baru',
    'story.openCamera': 'Buka Kamera',
    'story.photoVideo': 'Foto / Video',
    'story.chooseLibrary': 'Pilih dari Galeri',
    'story.writeText': 'Tulis Status Teks',
    'story.replyPlaceholder': 'Balas ke {name}...',
    'story.send': 'Kirim',
    'story.seenByPartner': 'Dilihat pasangan',
    'story.notSeenYet': 'Belum dilihat',
    'story.deleteConfirm': 'Yakin ingin menghapus cerita ini?',
    'story.unseen': 'Baru',
    'story.seen': 'Dilihat',

    // Beranda
    'feed.noPosts': 'Belum ada kiriman',
    'feed.shareFirst': 'Bagikan momen pertama kalian bersama!',

    // Profil & Pengaturan
    'profile.title': 'Profil & Pengaturan',
    'profile.editProfile': 'Ubah Profil',
    'profile.changePassword': 'Ganti Kata Sandi',
    'profile.cancelPassword': 'Batal Ganti Kata Sandi',
    'profile.displayName': 'Nama Tampilan',
    'profile.username': 'Nama Pengguna',
    'profile.emailRecovery': 'Email (untuk pemulihan Lupa Kata Sandi)',
    'profile.bio': 'Bio',
    'profile.link': 'Tautan',
    'profile.splitRatio': 'Persentase Pembagian Pengeluaran Bersama',
    'profile.splitHint': 'Berapa persen porsi pengeluaran bersama yang menjadi tanggung jawabmu?',
    'profile.youPay': 'Kamu bayar {pct}%',
    'profile.partnerPays': 'Pasangan bayar {pct}%',
    'profile.joined': 'Bergabung',
    'profile.noEmailWarn': 'Belum ada email pemulihan — ketuk Ubah Profil untuk menambahkan email.',
    'profile.currentPassword': 'Kata Sandi Saat Ini',
    'profile.newPassword': 'Kata Sandi Baru',
    'profile.updatePassword': 'Simpan Kata Sandi Baru',
    'profile.languageTitle': 'Bahasa Aplikasi',
    'profile.languageDesc': 'Ubah seluruh bahasa tampilan aplikasi antara Bahasa Indonesia dan Bahasa Inggris',
    'profile.languageSaved': 'Bahasa diubah ke Bahasa Indonesia',
    'profile.pushTitle': 'Notifikasi Push',
    'profile.pushDesc': 'Terima pemberitahuan pesan, kiriman, dan keuangan',
    'profile.enablePush': 'Aktifkan Notifikasi Push',
    'profile.sendTestPush': 'Kirim Tes Notifikasi',
    'profile.resyncDevice': 'Sinkron Ulang Perangkat',
    'profile.turnOff': 'Matikan',
    'profile.installIos': 'Pasang di iPhone / iPad',
    'profile.posts': 'Kiriman',
    'profile.saved': 'Tersimpan',
    'profile.savedMemories': 'Kenangan Tersimpan',
    'profile.postsBy': 'Kiriman {name}',
    'profile.noSaved': 'Belum ada kenangan tersimpan. Ketuk ikon simpan di kiriman mana saja!',
    'profile.noPosts': 'Belum ada kiriman.',

    // Pusat Pernikahan
    'wedding.subtitle': 'Lamaran hingga Pernikahan — anggaran, planner kebutuhan, daftar tugas & vendor',
    'wedding.aiCoach': 'Asisten AI',
    'wedding.reportExcel': 'Laporan & Excel',
    'wedding.settings': 'Pengaturan',
    'wedding.loading': 'Memuat pusat persiapan pernikahan...',
    'wedding.tabOverview': 'Ringkasan',
    'wedding.tabBudget': 'Anggaran',
    'wedding.tabSeserahan': 'Planner',
    'wedding.tabChecklist': 'Daftar Tugas',
    'wedding.tabVendors': 'Vendor',
    'wedding.tabMoodboard': 'Inspirasi',
    'wedding.tabRundown': 'Susunan Acara',
    'wedding.tabGuests': 'Tamu',
    'wedding.tabNotes': 'Catatan & Rapat',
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
    'wedding.noDeadlines': 'Belum ada tenggat waktu. Tambahkan tanggal jatuh tempo di daftar tugas atau vendor.',
    'wedding.openFinanceGoals': 'Buka Target Keuangan untuk Setor →',
    'wedding.vendorsPaid': 'Vendor Terbayar',
    'wedding.guestsPax': 'Tamu (Orang)',
    'wedding.seserahanCard': 'Planner Kebutuhan',
    'wedding.settingsTitle': 'Pengaturan Lamaran & Pernikahan',

    // Kustomisasi Anggaran
    'budget.title': 'Kustomisasi & Rincian Anggaran',
    'budget.subtitle': 'Sesuaikan anggaran Lamaran & Pernikahan bebas atau buat rincian per item',
    'budget.lamaranBudget': 'Anggaran Lamaran',
    'budget.weddingBudget': 'Anggaran Pernikahan (Akad & Resepsi)',
    'budget.editBudget': 'Ubah Anggaran',
    'budget.breakdown': 'Rincian Per Item',
    'budget.hideBreakdown': 'Tutup Rincian',
    'budget.showBreakdown': 'Atur Rincian Item',
    'budget.autoSync': 'Hitung otomatis dari rincian',
    'budget.manualMode': 'Total anggaran manual',
    'budget.addItem': 'Tambah Item Anggaran',
    'budget.editItem': 'Ubah Item Anggaran',
    'budget.loadTemplate': 'Muat Templat Rincian',
    'budget.itemName': 'Nama Item / Kebutuhan',
    'budget.category': 'Kategori',
    'budget.plannedAmount': 'Rencana Anggaran (Rp)',
    'budget.breakdownTotal': 'Total Rincian',
    'budget.manualTarget': 'Target Anggaran Tahap',
    'budget.syncedAuto': 'Otomatis tersinkron ke anggaran utama',
    'budget.overWarning': 'Total rincian melebihi target manual sebesar {diff}',
    'budget.emptyPhase': 'Belum ada rincian anggaran untuk {phase}. Tambah item atau muat templat.',
    'budget.cashflowBadge': '100% Terpisah dari Keuangan Harian',
    'budget.cashflowTitle': 'Arus Kas Lamaran & Pernikahan',
    'budget.cashflowDesc': 'Buku kas khusus setoran, lamaran, item planner & vendor',
    'budget.addEntry': 'Tambah Catatan',
    'budget.income': 'Pemasukan',
    'budget.expense': 'Pengeluaran',
    'budget.cashLeft': 'Sisa Kas',
    'budget.ledger': 'Riwayat Transaksi Pernikahan',
    'budget.noTx': 'Belum ada transaksi pernikahan.',

    // Planner (Kebutuhan Lamaran & Pernikahan, Anggaran, Item, Seserahan)
    'seserahan.title': 'Planner Lamaran & Pernikahan',
    'seserahan.subtitle': 'Atur semua kebutuhan — kategori, item, merek, anggaran vs realisasi, foto & tautan toko',
    'seserahan.phaseLamaran': 'Lamaran',
    'seserahan.phaseWedding': 'Pernikahan',
    'seserahan.bride': 'Kebutuhan Wanita',
    'seserahan.groom': 'Kebutuhan Pria',
    'seserahan.brideShort': 'Wanita (Mempelai Wanita)',
    'seserahan.groomShort': 'Pria (Mempelai Pria)',
    'seserahan.allRecipients': 'Semua',
    'seserahan.cardView': 'Kartu',
    'seserahan.tableView': 'Tabel',
    'seserahan.totalNeeded': 'Total Anggaran',
    'seserahan.totalSpent': 'Total Realisasi',
    'seserahan.stillNeeded': 'Sisa Dana Dibutuhkan',
    'seserahan.savingsLabel': 'Hemat vs Anggaran',
    'seserahan.overLabel': 'Melebihi Anggaran',
    'seserahan.checkedProgress': 'Progres Penyelesaian',
    'seserahan.combinedOverview': 'Total Semua (Lamaran + Pernikahan)',
    'seserahan.addSection': 'Tambah Kategori',
    'seserahan.addItem': 'Tambah Item',
    'seserahan.editItem': 'Ubah Item',
    'seserahan.sectionName': 'Nama Kategori / Bagian',
    'seserahan.sectionPlaceholder': 'cth. Seserahan, Pakaian, Skincare, Mahar, Souvenir, Dekorasi',
    'seserahan.itemName': 'Detail / Nama Barang',
    'seserahan.itemPlaceholder': 'cth. Foundation, Mukena, Jam Tangan, Parfum',
    'seserahan.brand': 'Merek',
    'seserahan.brandPlaceholder': 'cth. Skintific, Cosrx, Wardah, nama toko',
    'seserahan.quantity': 'Jml',
    'seserahan.estimatedPrice': 'Anggaran (Rp)',
    'seserahan.actualPrice': 'Realisasi / Harga Beli (Rp)',
    'seserahan.channel': 'Cara Pembelian',
    'seserahan.online': 'Belanja Daring',
    'seserahan.offline': 'Toko Langsung',
    'seserahan.ecommerceLink': 'Tautan Toko Daring (Shopee / Tokopedia / dll)',
    'seserahan.linkPlaceholder': 'https://shopee.co.id/... atau https://tokopedia.com/...',
    'seserahan.remarkPlaceholder': 'Warna, ukuran, varian, catatan toko, target promo...',
    'seserahan.statusPlanned': 'Rencana',
    'seserahan.statusOrdered': 'Dipesan',
    'seserahan.statusBought': 'Selesai',
    'seserahan.statusWrapped': 'Dihias',
    'seserahan.openLink': 'Tautan Toko',
    'seserahan.loadTemplateBride': 'Muat Templat Kebutuhan Wanita (6 Kategori)',
    'seserahan.loadTemplateGroom': 'Muat Templat Kebutuhan Pria (5 Kategori)',
    'seserahan.emptyPhase': 'Belum ada item {recipient} untuk {phase}.',
    'seserahan.emptySection': 'Belum ada item di kategori ini.',
    'seserahan.sectionSubtotal': 'Total',
    'seserahan.doneCount': '{done}/{total} selesai',
    'seserahan.inOrder': '{count} sedang dipesan',
    'seserahan.filterAll': 'Semua',
    'seserahan.filterUnchecked': 'Belum',
    'seserahan.filterOrdered': 'Dipesan',
    'seserahan.filterDone': 'Selesai',
    'seserahan.syncExpense': 'Catat ke Kas',
    'seserahan.syncedBadge': 'Tercatat',
    'seserahan.addPhoto': 'Foto',
    'seserahan.changePhoto': 'Ganti Foto',
    'seserahan.removePhoto': 'Hapus Foto',

    // Papan Inspirasi
    'moodboard.title': 'Papan Inspirasi Pernikahan',
    'moodboard.subtitle': 'Simpan inspirasi busana, dekorasi, cincin, riasan & palet warna bersama',
    'moodboard.addBtn': 'Tambah Inspirasi',
    'moodboard.pickPhoto': 'Ketuk untuk unggah foto inspirasi',
    'moodboard.changePhoto': 'Ganti Foto',
    'moodboard.itemTitle': 'Judul',
    'moodboard.titlePlaceholder': 'cth. Pelaminan Hijau Sage, Kebaya Akad',
    'moodboard.attachColor': 'Tambahkan warna palet',
    'moodboard.notesPlaceholder': 'Alasan suka, referensi vendor, catatan bahan...',
    'moodboard.emptyTitle': 'Papan inspirasi masih kosong',
    'moodboard.emptyDesc': 'Unggah referensi dekorasi, busana, cincin, dan palet warna agar konsep kalian selalu selaras.',
    'moodboard.deleteMsg': 'Foto inspirasi ini akan dihapus permanen.',

    // Susunan Acara
    'rundown.title': 'Susunan Acara Hari-H',
    'rundown.subtitle': 'Jadwal acara menit demi menit untuk Lamaran, Akad & Resepsi lengkap dengan penanggung jawab',
    'rundown.phaseLamaran': 'Lamaran',
    'rundown.phaseAkad': 'Akad Nikah',
    'rundown.phaseResepsi': 'Resepsi',
    'rundown.addSlot': 'Tambah Sesi',
    'rundown.editSlot': 'Ubah Sesi Acara',
    'rundown.startTime': 'Jam Mulai',
    'rundown.endTime': 'Jam Selesai',
    'rundown.activity': 'Agenda / Kegiatan',
    'rundown.activityPlaceholder': 'cth. Prosesi Ijab Qobul, Penyerahan Seserahan',
    'rundown.location': 'Lokasi',
    'rundown.notesPlaceholder': 'Catatan audio, perlengkapan, pengingat keluarga...',
    'rundown.shareWa': 'Salin ke WhatsApp',
    'rundown.printPdf': 'Cetak / Simpan PDF',
    'rundown.copiedWa': 'Susunan acara disalin — siap tempel ke grup WhatsApp!',
    'rundown.loadStarter': 'Muat Templat Susunan {phase}',
    'rundown.emptyTitle': 'Belum ada sesi susunan acara {phase}',
    'rundown.emptyDesc': 'Muat contoh susunan acara pernikahan atau susun jadwal kalian sendiri.',

    // Vendor & Pengingat
    'vendor.compare': 'Bandingkan Pilihan',
    'vendor.listView': 'Daftar Vendor',
    'vendor.dueSoonTitle': 'Tagihan Vendor Jatuh Tempo (≤ 7 hari)',
    'vendor.sendReminders': 'Kirim Pengingat Push',
    'vendor.pickVendor': 'Pilih & Pesan',
    'vendor.pricePerPax': 'Harga / Orang',
    'vendor.paxIncluded': 'Kapasitas (Orang)',
    'vendor.rating': 'Penilaian (1-5)',
    'vendor.pros': 'Kelebihan',
    'vendor.cons': 'Kekurangan',
    'vendor.noCompare': 'Tambahkan minimal 2 vendor di kategori yang sama untuk membandingkan berdampingan.',
    'vendor.addVendor': '+ Tambah Vendor',
    'vendor.committed': 'Total Komitmen',
    'vendor.paidDp': 'Terbayar (DP/Lunas)',

    // Daftar Tugas & Tamu
    'checklist.allStages': 'Semua Tahap',
    'checklist.addTask': '+ Tambah Tugas',
    'guests.totalPax': 'Total Tamu (Orang)',
    'guests.confirmed': 'Konfirmasi Hadir',
    'guests.estCatering': 'Est. Katering',
    'guests.allSides': 'Semua Pihak',

    // Keuangan, Obrolan, Aktivitas
    'finance.title': 'Keuangan',
    'finance.subtitle': 'Arus kas, investasi & rencana pernikahan',
    'finance.tabOverview': 'Ringkasan',
    'finance.tabHistory': 'Transaksi',
    'finance.tabAnalytics': 'Wawasan AI',
    'finance.tabInvestments': 'Investasi',
    'finance.tabPlanning': 'Perencanaan',
    'finance.scan': 'Pindai',
    'chat.title': 'Obrolan',
    'activity.title': 'Riwayat Aktivitas',
    'activity.user': 'Pengguna',
    'activity.action': 'Jenis Aktivitas',
    'activity.from': 'Dari Tanggal',
    'activity.to': 'Sampai Tanggal'
  }
};

function interpolate(str, params) {
  if (!params || typeof str !== 'string') return str;
  let out = str;
  for (const [k, v] of Object.entries(params)) {
    out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v ?? ''));
  }
  return out;
}

const LanguageContext = createContext({
  lang: 'en',
  locale: 'en-US',
  setLanguage: async () => {},
  t: (key) => key,
  tr: (en) => en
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
    const str = table[key] ?? DICTIONARY.en[key] ?? key;
    return interpolate(str, params);
  }, [lang]);

  const tr = useCallback((en, id, params = null) => {
    const chosen = lang === 'id' ? id : en;
    return params ? interpolate(chosen, params) : chosen;
  }, [lang]);

  const locale = lang === 'id' ? 'id-ID' : 'en-US';

  return (
    <LanguageContext.Provider value={{ lang, locale, setLanguage, t, tr }}>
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

export function useTr() {
  return useContext(LanguageContext).tr;
}
