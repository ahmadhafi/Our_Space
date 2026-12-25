import { useState, useEffect } from 'react';
import { useLanguage } from '../i18n';

export const CATEGORIES_CONFIG = {
  expense: [
    {
      group: 'Bills & Utilities',
      icon: '💡',
      color: '#ef4444',
      items: [
        { name: 'Bills', icon: '🧾' },
        { name: 'Electricity Bill', icon: '⚡' },
        { name: 'Water Bill', icon: '💧' },
        { name: 'Internet Bill', icon: '📶' },
        { name: 'Phone Bill', icon: '📱' },
        { name: 'Rent', icon: '🏠' },
        { name: 'Gas Bill', icon: '🔥' },
        { name: 'Television Bill', icon: '📺' }
      ]
    },
    {
      group: 'Food & Beverage',
      icon: '🍱',
      color: '#f97316',
      items: [
        { name: 'Food', icon: '🍱' },
        { name: 'Cafe & Coffee', icon: '☕' },
        { name: 'Restaurant', icon: '🍽️' },
        { name: 'Groceries', icon: '🛒' },
        { name: 'Snacks & Dessert', icon: '🍰' }
      ]
    },
    {
      group: 'Transportation',
      icon: '🚗',
      color: '#3b82f6',
      items: [
        { name: 'Transport', icon: '🚌' },
        { name: 'Fuel & Bensin', icon: '⛽' },
        { name: 'Vehicle Maintenance', icon: '🔧' },
        { name: 'Parking & Toll', icon: '🅿️' },
        { name: 'Taxi & Ride', icon: '🚕' }
      ]
    },
    {
      group: 'Shopping & Living',
      icon: '🛍️',
      color: '#ec4899',
      items: [
        { name: 'Shopping', icon: '🛍️' },
        { name: 'Personal Items', icon: '🧴' },
        { name: 'Makeup & Skincare', icon: '💄' },
        { name: 'Houseware', icon: '🛋️' },
        { name: 'Electronics', icon: '💻' }
      ]
    },
    {
      group: 'Entertainment',
      icon: '🎮',
      color: '#a855f7',
      items: [
        { name: 'Entertainment', icon: '🎉' },
        { name: 'Fun Money', icon: '🎡' },
        { name: 'Streaming Service', icon: '🎬' },
        { name: 'Games', icon: '🕹️' }
      ]
    },
    {
      group: 'Health & Fitness',
      icon: '🏥',
      color: '#fb7185',
      items: [
        { name: 'Healthcare', icon: '💊' },
        { name: 'Fitness & Gym', icon: '🏋️' },
        { name: 'Medical Check-up', icon: '🩺' },
        { name: 'Pharmacy', icon: '🩹' }
      ]
    },
    {
      group: 'Family & Home',
      icon: '🏡',
      color: '#10b981',
      items: [
        { name: 'Home Maintenance', icon: '🔨' },
        { name: 'Pets', icon: '🐾' },
        { name: 'Home Services', icon: '🧹' }
      ]
    },
    {
      group: 'Education',
      icon: '🎓',
      color: '#fbbf24',
      items: [
        { name: 'Education', icon: '📚' },
        { name: 'Courses & Lessons', icon: '💻' },
        { name: 'Books', icon: '📖' }
      ]
    },
    {
      group: 'Investment & Insurance',
      icon: '📈',
      color: '#14b8a6',
      items: [
        { name: 'Investment', icon: '📊' },
        { name: 'Insurance', icon: '🛡️' },
        { name: 'Savings', icon: '💰' }
      ]
    },
    {
      group: 'Other',
      icon: '📦',
      color: '#6b7280',
      items: [
        { name: 'Other', icon: '📦' },
        { name: 'Gifts & Donations', icon: '🎁' },
        { name: 'Outgoing Transfer', icon: '📤' }
      ]
    }
  ],
  income: [
    {
      group: 'Income Streams',
      icon: '💵',
      color: '#22c55e',
      items: [
        { name: 'Salary', icon: '💵' },
        { name: 'Bonus', icon: '🎯' },
        { name: 'Freelance', icon: '💻' },
        { name: 'Incoming Transfer', icon: '📥' },
        { name: 'Investment Return', icon: '📈' },
        { name: 'Collect Interest', icon: '🪙' },
        { name: 'Gift', icon: '🎁' },
        { name: 'Other Income', icon: '💰' }
      ]
    }
  ],
  debt: [
    {
      group: 'Debt & Loan Management',
      icon: '🤝',
      color: '#f59e0b',
      items: [
        { name: 'Loan Payment', icon: '💸' },
        { name: 'Credit Card', icon: '💳' },
        { name: 'Debt', icon: '📉' },
        { name: 'Debt Collection', icon: '🤝' },
        { name: 'Loan', icon: '🏦' },
        { name: 'Repayment', icon: '🔄' }
      ]
    }
  ]
};

const GROUP_LABELS = {
  'bills & utilities': { en: 'Bills & Utilities', id: 'Tagihan & Utilitas' },
  'food & beverage': { en: 'Food & Beverage', id: 'Makanan & Minuman' },
  'transportation': { en: 'Transportation', id: 'Transportasi' },
  'shopping & living': { en: 'Shopping & Living', id: 'Belanja & Kebutuhan' },
  'entertainment': { en: 'Entertainment', id: 'Hiburan' },
  'health & fitness': { en: 'Health & Fitness', id: 'Kesehatan & Kebugaran' },
  'family & home': { en: 'Family & Home', id: 'Keluarga & Rumah' },
  'education': { en: 'Education', id: 'Pendidikan' },
  'investment & insurance': { en: 'Investment & Insurance', id: 'Investasi & Asuransi' },
  'other': { en: 'Other', id: 'Lainnya' },
  'income streams': { en: 'Income Streams', id: 'Sumber Pemasukan' },
  'debt & loan management': { en: 'Debt & Loan Management', id: 'Utang & Cicilan' }
};

const CATEGORY_LABELS = {
  // Expense
  'bills': { en: 'Bills', id: 'Tagihan' },
  'electricity bill': { en: 'Electricity Bill', id: 'Tagihan Listrik' },
  'water bill': { en: 'Water Bill', id: 'Tagihan Air' },
  'internet bill': { en: 'Internet Bill', id: 'Tagihan Internet' },
  'phone bill': { en: 'Phone Bill', id: 'Tagihan Telepon / Pulsa' },
  'rent': { en: 'Rent', id: 'Sewa / Kost' },
  'gas bill': { en: 'Gas Bill', id: 'Tagihan Gas' },
  'television bill': { en: 'Television Bill', id: 'Tagihan TV Kabel' },
  'food': { en: 'Food', id: 'Makanan' },
  'cafe & coffee': { en: 'Cafe & Coffee', id: 'Kafe & Kopi' },
  'restaurant': { en: 'Restaurant', id: 'Restoran' },
  'groceries': { en: 'Groceries', id: 'Belanja Bahan Makanan' },
  'snacks & dessert': { en: 'Snacks & Dessert', id: 'Camilan & Pencuci Mulut' },
  'transport': { en: 'Transport', id: 'Transportasi' },
  'fuel & bensin': { en: 'Fuel & Gas', id: 'BBM & Bensin' },
  'vehicle maintenance': { en: 'Vehicle Maintenance', id: 'Perawatan Kendaraan' },
  'parking & toll': { en: 'Parking & Toll', id: 'Parkir & Tol' },
  'taxi & ride': { en: 'Taxi & Ride', id: 'Taksi & Ojek Online' },
  'shopping': { en: 'Shopping', id: 'Belanja' },
  'personal items': { en: 'Personal Items', id: 'Kebutuhan Pribadi' },
  'makeup & skincare': { en: 'Makeup & Skincare', id: 'Kosmetik & Perawatan Kulit' },
  'houseware': { en: 'Houseware', id: 'Perlengkapan Rumah' },
  'electronics': { en: 'Electronics', id: 'Elektronik' },
  'entertainment': { en: 'Entertainment', id: 'Hiburan' },
  'fun money': { en: 'Fun Money', id: 'Uang Jajan / Santai' },
  'streaming service': { en: 'Streaming Service', id: 'Layanan Streaming' },
  'games': { en: 'Games', id: 'Permainan / Game' },
  'healthcare': { en: 'Healthcare', id: 'Kesehatan' },
  'fitness & gym': { en: 'Fitness & Gym', id: 'Olahraga & Gym' },
  'medical check-up': { en: 'Medical Check-up', id: 'Pemeriksaan Medis' },
  'pharmacy': { en: 'Pharmacy', id: 'Apotek & Obat' },
  'home maintenance': { en: 'Home Maintenance', id: 'Perbaikan Rumah' },
  'pets': { en: 'Pets', id: 'Hewan Peliharaan' },
  'home services': { en: 'Home Services', id: 'Jasa Rumah Tangga' },
  'education': { en: 'Education', id: 'Pendidikan' },
  'courses & lessons': { en: 'Courses & Lessons', id: 'Kursus & Pelatihan' },
  'books': { en: 'Books', id: 'Buku' },
  'investment': { en: 'Investment', id: 'Investasi' },
  'insurance': { en: 'Insurance', id: 'Asuransi' },
  'savings': { en: 'Savings', id: 'Tabungan' },
  'other': { en: 'Other', id: 'Lainnya' },
  'gifts & donations': { en: 'Gifts & Donations', id: 'Hadiah & Donasi' },
  'outgoing transfer': { en: 'Outgoing Transfer', id: 'Transfer Keluar' },
  // Income
  'salary': { en: 'Salary', id: 'Gaji' },
  'bonus': { en: 'Bonus', id: 'Bonus' },
  'freelance': { en: 'Freelance', id: 'Pekerjaan Lepas' },
  'incoming transfer': { en: 'Incoming Transfer', id: 'Transfer Masuk' },
  'investment return': { en: 'Investment Return', id: 'Hasil Investasi' },
  'collect interest': { en: 'Interest Earned', id: 'Bunga Tabungan' },
  'gift': { en: 'Gift', id: 'Hadiah' },
  'other income': { en: 'Other Income', id: 'Pemasukan Lainnya' },
  // Debt
  'loan payment': { en: 'Loan Payment', id: 'Cicilan Pinjaman' },
  'credit card': { en: 'Credit Card', id: 'Kartu Kredit' },
  'debt': { en: 'Debt', id: 'Utang' },
  'debt collection': { en: 'Debt Collection', id: 'Penagihan Piutang' },
  'loan': { en: 'Loan', id: 'Pinjaman' },
  'repayment': { en: 'Repayment', id: 'Pelunasan' },
  // Special
  'overall': { en: 'Overall', id: 'Keseluruhan' }
};

export function getCategoryLabel(categoryName, lang = 'en') {
  if (!categoryName) return '';
  const entry = CATEGORY_LABELS[String(categoryName).toLowerCase()];
  if (!entry) return categoryName;
  return lang === 'id' ? entry.id : entry.en;
}

export function getCategoryGroupLabel(groupName, lang = 'en') {
  if (!groupName) return '';
  const entry = GROUP_LABELS[String(groupName).toLowerCase()];
  if (!entry) return groupName;
  return lang === 'id' ? entry.id : entry.en;
}

export const ALL_CATEGORY_LIST = [
  ...CATEGORIES_CONFIG.expense.flatMap(g => g.items.map(i => i.name)),
  ...CATEGORIES_CONFIG.income.flatMap(g => g.items.map(i => i.name)),
  ...CATEGORIES_CONFIG.debt.flatMap(g => g.items.map(i => i.name))
];

export function getCategoryIcon(categoryName) {
  for (const tab of ['expense', 'income', 'debt']) {
    for (const group of CATEGORIES_CONFIG[tab]) {
      const found = group.items.find(i => i.name.toLowerCase() === (categoryName || '').toLowerCase());
      if (found) return found.icon;
    }
  }
  return '💳';
}

export function getCategoryColor(categoryName) {
  for (const tab of ['expense', 'income', 'debt']) {
    for (const group of CATEGORIES_CONFIG[tab]) {
      const found = group.items.find(i => i.name.toLowerCase() === (categoryName || '').toLowerCase());
      if (found) return group.color;
    }
  }
  return '#6b7280';
}

export default function CategoryPickerModal({ isOpen = true, activeTab: propActiveTab, currentTab = 'expense', selectedCategory, onSelect, onClose }) {
  const { lang, tr } = useLanguage();
  const resolvedTab = propActiveTab || currentTab;
  const normalizeTab = (t) => (t === 'debt' ? 'debt' : (t === 'income' ? 'income' : 'expense'));
  const [activeTab, setActiveTab] = useState(normalizeTab(resolvedTab));
  const [search, setSearch] = useState('');

  useEffect(() => {
    setActiveTab(normalizeTab(resolvedTab));
  }, [resolvedTab, isOpen]);

  if (!isOpen) return null;

  const currentGroups = CATEGORIES_CONFIG[activeTab] || CATEGORIES_CONFIG.expense;
  const q = search.trim().toLowerCase();

  const filteredGroups = currentGroups.map(group => {
    const localizedGroup = getCategoryGroupLabel(group.group, lang).toLowerCase();
    const items = group.items.filter(item => {
      if (!q) return true;
      const localizedItem = getCategoryLabel(item.name, lang).toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        localizedItem.includes(q) ||
        group.group.toLowerCase().includes(q) ||
        localizedGroup.includes(q)
      );
    });
    return { ...group, items };
  }).filter(group => group.items.length > 0);

  return (
    <div className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm animate-fade-in text-white">
      <div className="w-full max-w-md bg-[#121212] rounded-t-3xl sm:rounded-3xl max-h-[85vh] flex flex-col border border-white/10 shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <h3 className="font-semibold text-base text-white">{tr('Select Category', 'Pilih Kategori')}</h3>
          <button 
            type="button"
            onClick={onClose}
            aria-label={tr('Close', 'Tutup')}
            className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-white text-sm"
          >
            ✕
          </button>
        </div>

        {/* Tabs: Expense | Income | Debt/Loan */}
        <div className="flex border-b border-white/10 bg-black/40">
          {[
            { id: 'expense', label: tr('EXPENSE', 'PENGELUARAN') },
            { id: 'income', label: tr('INCOME', 'PEMASUKAN') },
            { id: 'debt', label: tr('DEBT / LOAN', 'UTANG / CICILAN') }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => { setActiveTab(tab.id); setSearch(''); }}
              className={`flex-1 py-2.5 text-xs font-semibold tracking-wider transition-all border-b-2 ${
                activeTab === tab.id
                  ? 'border-white text-white bg-white/5'
                  : 'border-transparent text-gray-400 hover:text-gray-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search Bar */}
        <div className="p-3 border-b border-white/5 bg-black/20">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('Search categories...', 'Cari kategori...')}
            className="w-full bg-[#1c1c1c] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-white/30"
          />
        </div>

        {/* Categories List */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {filteredGroups.length === 0 ? (
            <div className="text-center py-8 text-gray-500 text-xs">
              {tr('No categories found matching "{query}"', 'Tidak ada kategori yang cocok dengan "{query}"', { query: search })}
            </div>
          ) : (
            filteredGroups.map(group => (
              <div key={group.group} className="space-y-1">
                <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider px-2 flex items-center gap-1.5">
                  <span>{group.icon}</span>
                  <span>{getCategoryGroupLabel(group.group, lang)}</span>
                </div>
                <div className="bg-white/[0.02] rounded-xl border border-white/5 divide-y divide-white/5 overflow-hidden">
                  {group.items.map(item => {
                    const isSelected = (selectedCategory || '').toLowerCase() === item.name.toLowerCase();
                    return (
                      <button
                        key={item.name}
                        type="button"
                        onClick={() => {
                          onSelect(item.name, activeTab === 'income' ? 'income' : 'expense', activeTab);
                          onClose();
                        }}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 transition-all text-xs ${
                          isSelected 
                            ? 'bg-white/10 text-white font-semibold' 
                            : 'hover:bg-white/5 text-gray-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="text-base">{item.icon}</span>
                          <span>{getCategoryLabel(item.name, lang)}</span>
                        </div>
                        {isSelected && <span className="text-xs text-white font-bold">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

      </div>
    </div>
  );
}
