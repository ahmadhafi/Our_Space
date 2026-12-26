import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Plus,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Trash2,
  X,
  Check,
  BarChart3
} from 'lucide-react';
import { apiGet, apiPost, apiPut, apiDelete } from '../hooks/useApi';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import FinanceForm from '../components/FinanceForm';
import { getCategoryColor, getCategoryLabel } from '../components/CategoryPickerModal';
import AiFinanceCoach from '../components/AiFinanceCoach';
import { HeartBurst } from '../components/LoveAnimations';
import { useAuth } from '../hooks/useAuth';
import { useUi } from '../components/UiProvider';
import { useLanguage } from '../i18n';

const ReceiptScannerModal = lazy(() => import('../components/ReceiptScannerModal'));
const InvestmentVault = lazy(() => import('../components/InvestmentVault'));
const WeeklyReportModal = lazy(() => import('../components/WeeklyReportModal'));

const EXPENSE_CATEGORIES = [
  'Food', 'Groceries', 'Restaurant', 'Cafe & Coffee',
  'Transport', 'Fuel & Bensin', 'Vehicle Maintenance',
  'Bills', 'Rent', 'Electricity Bill', 'Internet Bill', 'Water Bill', 'Phone Bill',
  'Shopping', 'Personal Items', 'Makeup & Skincare', 'Houseware', 'Electronics',
  'Entertainment', 'Streaming Service', 'Games',
  'Healthcare', 'Pharmacy', 'Fitness & Gym',
  'Education', 'Books',
  'Investment', 'Savings',
  'Other', 'Gifts & Donations'
];

const INSTRUMENTS = ['Cash', 'Bank', 'Gold', 'Mutual Fund', 'Stocks', 'Crypto', 'Other'];

const formatRp = (amount) => {
  return `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;
};

const formatDateStr = (dateVal) => {
  if (!dateVal) return '';
  try {
    const str = String(dateVal);
    if (str.includes('T')) return str.split('T')[0];
    return str;
  } catch {
    return '';
  }
};

export default function FinancePage() {
  const { user } = useAuth();
  const { toast, confirm } = useUi();
  const { lang, locale, t, tr } = useLanguage();
  const [data, setData] = useState(null);
  const [investmentsData, setInvestmentsData] = useState(null);
  const [aiInsights, setAiInsights] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [view, setView] = useState('all'); // 'personal' | 'shared' | 'all'
  const [activeTab, setActiveTab] = useState('transactions'); // 'transactions' | 'investments' | 'planning' | 'reports'
  
  const [hideBalance, setHideBalance] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [editEntryInput, setEditEntryInput] = useState({ amount: '', type: 'expense', category: 'Food', note: '', date: '' });
  
  // Transaction Search & Filters
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('all'); // 'all' | 'expense' | 'income'
  const [txPayerFilter, setTxPayerFilter] = useState('all');
  const [settling, setSettling] = useState(false);

  // Recurring Bills State
  const [recurring, setRecurring] = useState([]);
  const [showRecurringForm, setShowRecurringForm] = useState(false);
  const [recurringInput, setRecurringInput] = useState({
    title: '',
    amount: '',
    category: 'Bills',
    due_day: '1',
    split_type: 'shared'
  });

  // Budgets & Goals State
  const [editingGoalId, setEditingGoalId] = useState(null);
  const [editGoalInput, setEditGoalInput] = useState({ title: '', target_amount: '', deadline: '' });
  const [expandedGoalHistoryId, setExpandedGoalHistoryId] = useState(null);
  const [budgetInput, setBudgetInput] = useState('');
  const [budgetCategory, setBudgetCategory] = useState('Food');
  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [budgetError, setBudgetError] = useState('');
  const [copyingBudget, setCopyingBudget] = useState(false);
  const [goals, setGoals] = useState([]);
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [goalInput, setGoalInput] = useState({ title: '', target_amount: '', deadline: '' });
  const [contributeGoalId, setContributeGoalId] = useState(null);
  const [contributeInput, setContributeInput] = useState({ amount: '', instrument: 'Cash' });

  const [month, setMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [loading, setLoading] = useState(true);
  const [sortField, setSortField] = useState('date');
  const [sortDir, setSortDir] = useState('desc');
  const [trendData, setTrendData] = useState({ trends: [] });
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [showWeeklyReport, setShowWeeklyReport] = useState(false);

  const triggerHeartBurst = () => {
    setShowHeartBurst(true);
    setTimeout(() => setShowHeartBurst(false), 1000);
  };

  const fetchAiInsights = useCallback(async () => {
    setAiLoading(true);
    try {
      const res = await apiGet('/api/investments/ai-insights');
      setAiInsights(res);
    } catch (e) {
      console.error('ai insights error:', e);
    } finally {
      setAiLoading(false);
    }
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const [financeRes, goalsRes, trendsRes, recurringRes, invRes] = await Promise.all([
        apiGet(`/api/finance?month=${month}&view=${view}`).catch(e => {
          console.error('finance error:', e);
          return null;
        }),
        apiGet(`/api/finance/goals?view=${view}`).catch(e => {
          console.error('goals error:', e);
          return { goals: [] };
        }),
        apiGet(`/api/finance/trends?view=${view}`).catch(e => {
          console.error('trends error:', e);
          return { trends: [] };
        }),
        apiGet('/api/finance/recurring').catch(e => {
          console.error('recurring error:', e);
          return { recurring: [] };
        }),
        apiGet('/api/investments').catch(e => {
          console.error('investments error:', e);
          return null;
        })
      ]);

      if (financeRes) setData(financeRes);
      if (invRes) setInvestmentsData(invRes);
      setGoals(goalsRes?.goals || []);
      const trends = Array.isArray(trendsRes) ? { trends: trendsRes } : (trendsRes || { trends: [] });
      setTrendData(trends);
      setRecurring(recurringRes?.recurring || []);
    } catch (err) {
      console.error('Failed to fetch finance data:', err);
    }
  }, [month, view]);

  useEffect(() => {
    setLoading(true);
    fetchData().finally(() => setLoading(false));
  }, [fetchData]);

  useEffect(() => {
    if (activeTab === 'reports' && !aiInsights) {
      fetchAiInsights();
    }
  }, [activeTab, aiInsights, fetchAiInsights]);

  const getInstrumentLabel = (inst) => {
    const map = {
      Cash: tr('Cash', 'Tunai'),
      Bank: tr('Bank', 'Bank'),
      Gold: tr('Gold', 'Emas'),
      'Mutual Fund': tr('Mutual Fund', 'Reksa Dana'),
      Stocks: tr('Stocks', 'Saham'),
      Crypto: tr('Crypto', 'Kripto'),
      Other: tr('Other', 'Lainnya')
    };
    return map[inst] || inst;
  };

  const getSplitLabel = (splitType) => {
    if (splitType === 'shared') return tr('Shared', 'Bersama');
    if (splitType === 'personal') return tr('Personal', 'Pribadi');
    return splitType || '';
  };

  const handleEntryCreated = () => {
    fetchData();
    setShowForm(false);
    toast.success(tr('Transaction saved', 'Transaksi tersimpan'));
  };

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: tr('Delete transaction?', 'Hapus transaksi?'),
      message: tr('This financial entry will be permanently removed.', 'Catatan keuangan ini akan dihapus secara permanen.'),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/${id}`);
      toast.success(tr('Transaction deleted', 'Transaksi dihapus'));
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const startEditEntry = (entry) => {
    setEditingEntryId(entry.id);
    setEditEntryInput({
      amount: entry.amount ? String(entry.amount) : '',
      type: entry.type || 'expense',
      category: entry.category || 'Food',
      note: entry.note || '',
      date: formatDateStr(entry.date) || new Date().toISOString().split('T')[0]
    });
  };

  const handleEditEntry = async (e) => {
    e.preventDefault();
    const amount = parseInt(editEntryInput.amount, 10);
    if (isNaN(amount) || amount <= 0) return;
    try {
      await apiPut(`/api/finance/${editingEntryId}`, {
        amount,
        type: editEntryInput.type,
        category: editEntryInput.category,
        note: editEntryInput.note,
        date: editEntryInput.date
      });
      setEditingEntryId(null);
      toast.success(tr('Transaction updated', 'Transaksi diperbarui'));
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSettleBalance = async () => {
    const s = data?.settlement;
    if (!s || !s.owedAmount || settling) return;
    const ok = await confirm({
      title: tr('Mark balance as settled?', 'Tandai saldo sebagai lunas?'),
      message: tr(
        'Confirm that {debtor} has settled {amount} with {creditor} for {month}?',
        'Konfirmasi bahwa {debtor} telah melunasi {amount} kepada {creditor} untuk {month}?',
        {
          debtor: s.debtorName,
          amount: formatRp(s.owedAmount),
          creditor: s.creditorName,
          month: getMonthLabel()
        }
      ),
      confirmText: tr('Mark Settled', 'Tandai Lunas')
    });
    if (!ok) return;

    setSettling(true);
    try {
      await apiPost('/api/finance/settle', {
        amount: s.owedAmount,
        debtorName: s.debtorName,
        creditorName: s.creditorName,
        month
      });
      toast.success(tr('Settlement recorded & partner notified!', 'Pelunasan tercatat & pasangan telah diberi tahu!'));
    } catch (err) {
      toast.error(err.message || tr('Failed to record settlement', 'Gagal mencatat pelunasan'));
    } finally {
      setSettling(false);
    }
  };

  const handleCreateRecurring = async (e) => {
    e.preventDefault();
    if (!recurringInput.title.trim() || !recurringInput.amount) return;
    try {
      await apiPost('/api/finance/recurring', {
        title: recurringInput.title.trim(),
        amount: parseInt(recurringInput.amount, 10),
        category: recurringInput.category,
        due_day: parseInt(recurringInput.due_day, 10) || 1,
        split_type: recurringInput.split_type
      });
      setShowRecurringForm(false);
      setRecurringInput({ title: '', amount: '', category: 'Bills', due_day: '1', split_type: 'shared' });
      toast.success(tr('Recurring bill added', 'Tagihan rutin ditambahkan'));
      fetchData();
    } catch (err) {
      toast.error(err.message || tr('Failed to add recurring bill', 'Gagal menambahkan tagihan rutin'));
    }
  };

  const handleRecordRecurring = async (item) => {
    try {
      await apiPost(`/api/finance/recurring/${item.id}/record`, { month });
      toast.success(
        tr('Recorded "{title}" for {month}', 'Berhasil mencatat "{title}" untuk {month}', {
          title: item.title,
          month: getMonthLabel()
        })
      );
      fetchData();
    } catch (err) {
      toast.error(err.message || tr('Failed to record bill', 'Gagal mencatat tagihan'));
    }
  };

  const handleDeleteRecurring = async (id) => {
    const ok = await confirm({
      title: tr('Delete recurring bill?', 'Hapus tagihan rutin?'),
      message: tr('Past recorded transactions will remain untouched.', 'Transaksi yang sudah tercatat sebelumnya tidak akan terhapus.'),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/recurring/${id}`);
      toast.success(tr('Recurring bill removed', 'Tagihan rutin dihapus'));
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSetBudget = async (e) => {
    e.preventDefault();
    if (!budgetInput) return;
    setBudgetError('');
    try {
      await apiPost('/api/finance/budget', { 
        month, 
        amount: parseInt(budgetInput, 10), 
        category: budgetCategory, 
        type: view === 'all' ? 'shared' : view 
      });
      setShowBudgetForm(false);
      setBudgetInput('');
      setBudgetError('');
      toast.success(tr('Budget saved', 'Anggaran tersimpan'));
      fetchData();
    } catch (err) {
      setBudgetError(err.message || tr('Failed to update budget', 'Gagal memperbarui anggaran'));
    }
  };

  const handleCopyPreviousBudget = async () => {
    const ok = await confirm({
      title: tr('Copy previous month budgets?', 'Salin anggaran bulan lalu?'),
      message: tr(
        'Category budgets from last month will be copied to this month.',
        'Anggaran per kategori dari bulan lalu akan disalin ke bulan ini.'
      ),
      confirmText: tr('Copy Budgets', 'Salin Anggaran')
    });
    if (!ok) return;
    setBudgetError('');
    try {
      setCopyingBudget(true);
      const res = await apiPost('/api/finance/budget/copy-previous', {
        month,
        type: view === 'all' ? 'shared' : view
      });
      toast.success(res.message || tr('Budgets copied successfully!', 'Anggaran berhasil disalin!'));
      fetchData();
    } catch (err) {
      toast.error(err.message || tr('Failed to copy previous budgets', 'Gagal menyalin anggaran bulan lalu'));
    } finally {
      setCopyingBudget(false);
    }
  };

  const handleDeleteBudget = async (id) => {
    const ok = await confirm({
      title: tr('Delete this budget?', 'Hapus anggaran ini?'),
      message: tr(
        'Category spending limit will be removed for this month.',
        'Batas pengeluaran kategori ini akan dihapus untuk bulan ini.'
      ),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/budget/${id}`);
      toast.success(tr('Budget deleted', 'Anggaran dihapus'));
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateGoal = async (e) => {
    e.preventDefault();
    if (!goalInput.title || !goalInput.target_amount) return;
    try {
      await apiPost('/api/finance/goals', {
        title: goalInput.title.trim(),
        target_amount: parseInt(goalInput.target_amount, 10),
        deadline: goalInput.deadline || null,
        type: view === 'all' ? 'shared' : view
      });
      setShowGoalForm(false);
      setGoalInput({ title: '', target_amount: '', deadline: '' });
      toast.success(tr('Savings goal created', 'Target tabungan dibuat'));
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const startEditGoal = (goal) => {
    setEditingGoalId(goal.id);
    setEditGoalInput({
      title: goal.title || '',
      target_amount: String(goal.target_amount || ''),
      deadline: formatDateStr(goal.deadline) || ''
    });
  };

  const handleUpdateGoal = async (e) => {
    e.preventDefault();
    if (!editingGoalId || !editGoalInput.title.trim()) return;
    try {
      await apiPut(`/api/finance/goals/${editingGoalId}`, {
        title: editGoalInput.title.trim(),
        target_amount: parseInt(editGoalInput.target_amount, 10),
        deadline: editGoalInput.deadline || null
      });
      setEditingGoalId(null);
      toast.success(tr('Savings goal updated', 'Target tabungan diperbarui'));
      fetchData();
    } catch (err) {
      toast.error(err.message || tr('Failed to update goal', 'Gagal memperbarui target'));
    }
  };

  const handleContributeSubmit = async (e) => {
    e.preventDefault();
    if (!contributeInput.amount || !contributeGoalId) return;
    const amount = parseInt(contributeInput.amount, 10);
    if (isNaN(amount) || amount <= 0) return;
    try {
      await apiPut(`/api/finance/goals/${contributeGoalId}/contribute`, {
        amount,
        instrument: contributeInput.instrument
      });
      setContributeGoalId(null);
      setContributeInput({ amount: '', instrument: 'Cash' });
      toast.success(tr('Deposit added to goal!', 'Setoran ditambahkan ke target!'));
      triggerHeartBurst();
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteContribution = async (goalId, contribId) => {
    const ok = await confirm({
      title: tr('Remove this deposit?', 'Hapus setoran ini?'),
      message: tr('The goal total will be reduced accordingly.', 'Total tabungan target akan dikurangi sesuai nominal setoran.'),
      confirmText: tr('Remove', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/goals/contributions/${contribId}`);
      toast.success(tr('Deposit removed', 'Setoran dihapus'));
      fetchData();
    } catch (err) {
      toast.error(err.message || tr('Failed to remove deposit', 'Gagal menghapus setoran'));
    }
  };

  const handleDeleteGoal = async (goalId) => {
    const ok = await confirm({
      title: tr('Delete savings goal?', 'Hapus target tabungan?'),
      message: tr('This goal and its deposit history will be removed.', 'Target ini beserta riwayat setorannya akan dihapus.'),
      confirmText: tr('Delete', 'Hapus'),
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/goals/${goalId}`);
      toast.success(tr('Savings goal deleted', 'Target tabungan dihapus'));
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const changeMonth = (delta) => {
    const [y, m] = month.split('-').map(Number);
    const date = new Date(y, m - 1 + delta, 1);
    setMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  };

  const getMonthLabel = () => {
    const [y, m] = month.split('-').map(Number);
    return new Date(y, m - 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  };

  const displayAmount = (amt) => {
    if (hideBalance) return 'Rp ••••••';
    return formatRp(amt);
  };

  const toggleSort = (field) => {
    if (sortField === field) {
      setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const uniquePayers = Array.from(
    new Map(
      (data?.entries || []).map((e) => [
        String(e.user_id),
        { id: String(e.user_id), name: e.display_name || e.username }
      ])
    ).values()
  );

  const sortedEntries = () => {
    if (!data?.entries || !Array.isArray(data.entries)) return [];
    let entries = [...data.entries];
    if (selectedCategory) {
      entries = entries.filter(e => (e.category || '').toLowerCase() === selectedCategory.toLowerCase());
    }
    if (txTypeFilter !== 'all') {
      entries = entries.filter(e => e.type === txTypeFilter);
    }
    if (txPayerFilter !== 'all') {
      entries = entries.filter(e => String(e.user_id) === txPayerFilter);
    }
    if (txSearch.trim()) {
      const q = txSearch.trim().toLowerCase();
      entries = entries.filter(
        (e) =>
          (e.category || '').toLowerCase().includes(q) ||
          getCategoryLabel(e.category, lang).toLowerCase().includes(q) ||
          (e.note || '').toLowerCase().includes(q) ||
          (e.display_name || e.username || '').toLowerCase().includes(q)
      );
    }
    return entries.sort((a, b) => {
      if (sortField === 'date') {
        const dateA = a.date || '';
        const dateB = b.date || '';
        return sortDir === 'asc' ? dateA.localeCompare(dateB) : dateB.localeCompare(dateA);
      } else {
        const amtA = Number(a.amount) || 0;
        const amtB = Number(b.amount) || 0;
        return sortDir === 'asc' ? amtA - amtB : amtB - amtA;
      }
    });
  };

  const handleExportCsv = () => {
    const rows = sortedEntries();
    if (rows.length === 0) {
      toast.info(tr('No transactions to export', 'Tidak ada transaksi untuk diekspor'));
      return;
    }
    const headers = lang === 'id'
      ? ['Tanggal', 'Jenis', 'Pembagian', 'Kategori', 'Nominal', 'Dibayar Oleh', 'Catatan']
      : ['Date', 'Type', 'Split', 'Category', 'Amount', 'Paid By', 'Note'];
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      headers.join(','),
      ...rows.map((e) =>
        [
          formatDateStr(e.date),
          e.type === 'income' ? tr('Income', 'Pemasukan') : tr('Expense', 'Pengeluaran'),
          getSplitLabel(e.split_type || 'personal'),
          getCategoryLabel(e.category || '', lang),
          Number(e.amount || 0),
          e.display_name || e.username || '',
          e.note || ''
        ]
          .map(escapeCsv)
          .join(',')
      )
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ourspace-finance-${month}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(
      tr('Exported {count} transactions to CSV', 'Berhasil mengekspor {count} transaksi ke CSV', {
        count: rows.length
      })
    );
  };

  const getTopSpendings = () => {
    if (!data?.entries || !Array.isArray(data.entries)) return [];
    const expenses = data.entries.filter(e => e.type === 'expense');
    const totalExpense = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    if (totalExpense === 0) return [];

    const categoryMap = {};
    expenses.forEach(e => {
      const cat = e.category || 'Other';
      categoryMap[cat] = (categoryMap[cat] || 0) + (Number(e.amount) || 0);
    });

    return Object.entries(categoryMap)
      .map(([category, amount]) => ({
        category,
        amount,
        percentage: Math.round((amount / totalExpense) * 100)
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  };

  const getMonthComparison = () => {
    const currentSpent = Number(data?.summary?.totalExpense) || 0;
    let previousSpent = 0;
    const trendsList = Array.isArray(trendData?.trends) ? trendData.trends : [];
    if (trendsList.length >= 2) {
      const currentMonthIndex = trendsList.findIndex(item => item.month === month);
      if (currentMonthIndex > 0) {
        previousSpent = Number(trendsList[currentMonthIndex - 1]?.expense) || 0;
      } else if (currentMonthIndex === -1 && trendsList.length > 0) {
        previousSpent = Number(trendsList[trendsList.length - 2]?.expense) || 0;
      }
    }

    let diffPercent = 0;
    if (previousSpent > 0) {
      diffPercent = Math.round(((currentSpent - previousSpent) / previousSpent) * 100);
    }

    return {
      currentSpent,
      previousSpent,
      diffPercent,
      isDecrease: diffPercent <= 0
    };
  };

  const getMonthPacingInfo = () => {
    const [y, m] = month.split('-').map(Number);
    const now = new Date();
    const isCurrentMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
    const daysInMonth = new Date(y, m, 0).getDate();
    const dayOfMonth = isCurrentMonth ? Math.min(now.getDate(), daysInMonth) : daysInMonth;
    const daysRemaining = Math.max(1, daysInMonth - dayOfMonth);
    const monthProgress = Math.round((dayOfMonth / daysInMonth) * 100);
    return { isCurrentMonth, daysInMonth, dayOfMonth, daysRemaining, monthProgress };
  };

  const getFinancialReviews = () => {
    const reviews = [];
    const totalIncome = Number(data?.summary?.totalIncome || 0);
    const totalExpense = Number(data?.summary?.totalExpense || 0);
    const totalBudgeted = Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0);
    const unallocated = totalIncome - totalBudgeted;
    const { daysRemaining, monthProgress } = getMonthPacingInfo();
    const budgetSpentPct = totalBudgeted > 0 ? Math.round((totalExpense / totalBudgeted) * 100) : 0;

    // 1. Pacing & Velocity Review
    if (totalBudgeted > 0) {
      const remainingBudget = Math.max(0, totalBudgeted - totalExpense);
      const dailySafe = Math.floor(remainingBudget / daysRemaining);

      if (totalExpense > totalBudgeted) {
        reviews.push({
          type: 'warning',
          icon: '🚨',
          title: tr('Budget Exceeded', 'Anggaran Terlampaui'),
          badge: tr('Over Budget', 'Melebihi Anggaran'),
          description: tr(
            'Total expenses exceed your budgeted amount by {diff}.',
            'Total pengeluaran melebihi anggaran sebesar {diff}.',
            { diff: formatRp(totalExpense - totalBudgeted) }
          ),
          recommendation: tr(
            'Pause all non-essential purchases for the rest of the month and adjust category limits.',
            'Tunda pembelian non-esensial selama sisa bulan ini dan sesuaikan batas kategori.'
          )
        });
      } else if (budgetSpentPct > monthProgress + 15) {
        reviews.push({
          type: 'warning',
          icon: '⚡',
          title: tr('High Spending Velocity', 'Laju Pengeluaran Tinggi'),
          badge: tr('Burn Rate Alert', 'Peringatan Laju Belanja'),
          description: tr(
            'You have spent {spentPct}% of your budget, but only {monthPct}% of the month has passed ({days} days left).',
            'Kamu sudah memakai {spentPct}% anggaran, padahal bulan baru berjalan {monthPct}% (sisa {days} hari).',
            { spentPct: budgetSpentPct, monthPct: monthProgress, days: daysRemaining }
          ),
          recommendation: tr(
            'Recommended spending limit to finish within budget: {daily}/day.',
            'Batas pengeluaran harian yang disarankan agar tetap sesuai anggaran: {daily}/hari.',
            { daily: formatRp(dailySafe) }
          )
        });
      } else {
        reviews.push({
          type: 'good',
          icon: '🎯',
          title: tr('Healthy Spending Pace', 'Ritme Pengeluaran Sehat'),
          badge: tr('On Track', 'Sesuai Rencana'),
          description: tr(
            'You have used {spentPct}% of your budget while {monthPct}% of the month has elapsed. Excellent pacing!',
            'Kamu telah menggunakan {spentPct}% anggaran sementara bulan sudah berjalan {monthPct}%. Ritme yang sangat baik!',
            { spentPct: budgetSpentPct, monthPct: monthProgress }
          ),
          recommendation: tr(
            'Safe daily spending allowance: {daily}/day.',
            'Batas aman pengeluaran harian: {daily}/hari.',
            { daily: formatRp(dailySafe) }
          )
        });
      }
    }

    // 2. Zero-Based Budgeting Allocation Review
    if (totalIncome > 0) {
      if (unallocated > 0) {
        reviews.push({
          type: 'tip',
          icon: '💰',
          title: tr('Unallocated Income', 'Pemasukan Belum Teralokasi'),
          badge: tr('ZBB Opportunity', 'Peluang ZBB'),
          description: tr(
            'You have {amount} of monthly income that has not been assigned a job yet.',
            'Kamu memiliki {amount} pemasukan bulanan yang belum dialokasikan.',
            { amount: formatRp(unallocated) }
          ),
          recommendation: tr(
            'In Zero-Based Budgeting, give every Rupiah a purpose by assigning this to a Savings Goal or Emergency Reserve.',
            'Dalam Anggaran Berbasis Nol, beri setiap Rupiah tujuan dengan mengalokasikannya ke Target Tabungan atau Dana Darurat.'
          )
        });
      } else if (unallocated < 0) {
        reviews.push({
          type: 'warning',
          icon: '⚠️',
          title: tr('Budget Exceeds Income', 'Anggaran Melebihi Pemasukan'),
          badge: tr('Over-allocated', 'Kelebihan Alokasi'),
          description: tr(
            'Category budgets total {budgeted}, which is {diff} higher than your actual income.',
            'Total anggaran kategori mencapai {budgeted}, yaitu {diff} lebih tinggi dari pemasukan aktualmu.',
            { budgeted: formatRp(totalBudgeted), diff: formatRp(Math.abs(unallocated)) }
          ),
          recommendation: tr(
            'Reduce category budgets so that total allocations do not exceed your earnings.',
            'Kurangi anggaran kategori agar total alokasi tidak melebihi pemasukanmu.'
          )
        });
      } else {
        reviews.push({
          type: 'good',
          icon: '✨',
          title: tr('100% Balanced Budget', 'Anggaran 100% Seimbang'),
          badge: tr('ZBB Achieved', 'ZBB Tercapai'),
          description: tr(
            'Every single Rupiah of your income is assigned to a category budget! Zero money is leaking unaccounted.',
            'Setiap Rupiah pemasukanmu telah dialokasikan ke anggaran kategori! Tidak ada dana yang terlewat.'
          ),
          recommendation: tr(
            'Stick to your category limits to maintain full financial control.',
            'Patuhi batas tiap kategori untuk menjaga kendali keuangan penuh.'
          )
        });
      }
    } else {
      reviews.push({
        type: 'tip',
        icon: '💵',
        title: tr('Add Income to Enable Zero-Based Budgeting', 'Catat Pemasukan untuk Mengaktifkan ZBB'),
        badge: tr('Setup Tip', 'Tips Pengaturan'),
        description: tr(
          'Zero-Based Budgeting works by budgeting every Rupiah of your actual income down to zero.',
          'Anggaran Berbasis Nol bekerja dengan mengalokasikan setiap Rupiah pemasukan aktualmu hingga nol.'
        ),
        recommendation: tr(
          'Record your monthly salary or earnings in Transactions to unlock full income-bound budgeting.',
          'Catat gaji atau penghasilan bulananmu di tab Transaksi untuk mengaktifkan penganggaran berbasis pemasukan.'
        )
      });
    }

    // 3. Category Optimization Reviews
    if (totalExpense > 0 && Array.isArray(data?.entries)) {
      const catTotals = {};
      data.entries.filter(e => e.type === 'expense').forEach(e => {
        catTotals[e.category] = (catTotals[e.category] || 0) + Number(e.amount || 0);
      });

      // Check Food & Dining
      const foodAmt = (catTotals['Food'] || 0) + (catTotals['Groceries'] || 0) + (catTotals['Restaurant'] || 0) + (catTotals['Cafe & Coffee'] || 0);
      const foodPct = Math.round((foodAmt / totalExpense) * 100);
      if (foodPct > 35 && foodAmt > 500000) {
        const potentialSavings = Math.round(foodAmt * 0.15);
        reviews.push({
          type: 'tip',
          icon: '🍱',
          title: tr('Food & Dining Optimization', 'Optimasi Pengeluaran Makan'),
          badge: tr('{pct}% of Spent', '{pct}% Pengeluaran', { pct: foodPct }),
          description: tr(
            'Food & beverage accounts for {amount} ({pct}% of your total spending).',
            'Makanan & minuman mencapai {amount} ({pct}% dari total pengeluaranmu).',
            { amount: formatRp(foodAmt), pct: foodPct }
          ),
          recommendation: tr(
            'Cooking at home or reducing 2 dining-out orders per week could save ~{savings} this month.',
            'Memasak di rumah atau mengurangi 2 kali makan di luar per minggu dapat menghemat ~{savings} bulan ini.',
            { savings: formatRp(potentialSavings) }
          )
        });
      }

      // Check Discretionary (Shopping & Entertainment)
      const discAmt = (catTotals['Shopping'] || 0) + (catTotals['Entertainment'] || 0) + (catTotals['Personal Items'] || 0);
      const discPct = Math.round((discAmt / totalExpense) * 100);
      if (discPct > 25 && discAmt > 300000) {
        reviews.push({
          type: 'tip',
          icon: '🛍️',
          title: tr('Discretionary Spending Review', 'Evaluasi Belanja Gaya Hidup'),
          badge: tr('{pct}% of Spent', '{pct}% Pengeluaran', { pct: discPct }),
          description: tr(
            'Shopping & entertainment make up {amount} ({pct}% of total expenses).',
            'Belanja & hiburan mencapai {amount} ({pct}% dari total pengeluaran).',
            { amount: formatRp(discAmt), pct: discPct }
          ),
          recommendation: tr(
            'Use the 48-hour rule: wait 2 full days before buying non-essential items to curb impulse spending.',
            'Gunakan aturan 48 jam: tunggu 2 hari penuh sebelum membeli barang non-esensial untuk mencegah belanja impulsif.'
          )
        });
      }

      // Check Bills & Utilities
      const billsAmt = (catTotals['Bills'] || 0) + (catTotals['Internet Bill'] || 0) + (catTotals['Electricity Bill'] || 0) + (catTotals['Water Bill'] || 0);
      if (billsAmt > 0) {
        reviews.push({
          type: 'tip',
          icon: '🧾',
          title: tr('Recurring Bills & Utilities', 'Tagihan Rutin & Utilitas'),
          badge: tr('Fixed Costs', 'Biaya Tetap'),
          description: tr(
            'Recurring bills and utilities total {amount}.',
            'Total tagihan rutin dan utilitas sebesar {amount}.',
            { amount: formatRp(billsAmt) }
          ),
          recommendation: tr(
            'Audit active streaming subscriptions and turn off appliances when not in use.',
            'Tinjau langganan streaming yang aktif dan matikan peralatan listrik saat tidak digunakan.'
          )
        });
      }
    }

    // 4. Month-over-Month Review
    if (monthComp.previousSpent > 0) {
      if (monthComp.isDecrease) {
        reviews.push({
          type: 'good',
          icon: '📉',
          title: tr('Spending Down vs Last Month', 'Pengeluaran Turun vs Bulan Lalu'),
          badge: tr('{pct}% Less', 'Turun {pct}%', { pct: Math.abs(monthComp.diffPercent) }),
          description: tr(
            'Great job! Spending is down {pct}% compared to the same period last month.',
            'Kerja bagus! Pengeluaran turun {pct}% dibandingkan periode yang sama bulan lalu.',
            { pct: Math.abs(monthComp.diffPercent) }
          ),
          recommendation: tr(
            'Direct any end-of-month surplus straight into your savings goals!',
            'Alokasikan sisa dana akhir bulan langsung ke target tabungan kalian!'
          )
        });
      } else if (monthComp.diffPercent > 20) {
        reviews.push({
          type: 'warning',
          icon: '📈',
          title: tr('Spending Up vs Last Month', 'Pengeluaran Naik vs Bulan Lalu'),
          badge: tr('+{pct}% More', 'Naik +{pct}%', { pct: monthComp.diffPercent }),
          description: tr(
            'Spending has increased by {pct}% compared to last month ({current} vs {previous}).',
            'Pengeluaran meningkat sebesar {pct}% dibanding bulan lalu ({current} vs {previous}).',
            {
              pct: monthComp.diffPercent,
              current: formatRp(monthComp.currentSpent),
              previous: formatRp(monthComp.previousSpent)
            }
          ),
          recommendation: tr(
            'Review your largest transactions in Top Spending to identify what drove the sudden cost increase.',
            'Tinjau transaksi terbesarmu untuk mengidentifikasi penyebab kenaikan pengeluaran.'
          )
        });
      }
    }

    return reviews;
  };

  const monthComp = getMonthComparison();
  const topSpendings = getTopSpendings();
  const pacingInfo = getMonthPacingInfo();
  const financialReviews = getFinancialReviews();

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <div className="spinner !w-8 !h-8 mb-2.5" />
        <p className="text-xs text-gray-500">{tr('Loading financial data...', 'Memuat data keuangan...')}</p>
      </div>
    );
  }

  return (
    <div className="animate-fade-in px-3 sm:px-4 pb-24 max-w-3xl mx-auto text-white space-y-4">
      <HeartBurst active={showHeartBurst} />

      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">{t('finance.title')}</h1>
          <p className="text-xs text-zinc-500">{t('finance.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWeeklyReport(true)}
            className="btn-secondary text-xs py-2 px-3"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{t('wedding.reportExcel')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowScannerModal(true)}
            className="btn-secondary text-xs py-2 px-3"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{t('finance.scan')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="btn-primary text-xs py-2 px-3.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('budget.addEntry')}</span>
          </button>
        </div>
      </div>

      {/* Unified Proportional Balance Card */}
      <div
        className="app-card p-5 space-y-4 relative overflow-hidden"
        style={{
          background: 'linear-gradient(145deg, var(--color-accent-light), var(--color-surface) 62%)'
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
              {tr('Net Balance', 'Saldo Bersih')}
            </span>
            <button
              type="button"
              onClick={() => setHideBalance(!hideBalance)}
              className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors"
              aria-label={hideBalance ? tr('Show amounts', 'Tampilkan nominal') : tr('Hide amounts', 'Sembunyikan nominal')}
            >
              {hideBalance ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="flex rounded-xl p-0.5 bg-black/35 border border-white/[0.08] text-xs">
            {[
              { id: 'personal', label: tr('Personal', 'Pribadi') },
              { id: 'shared', label: tr('Shared', 'Bersama') },
              { id: 'all', label: t('common.all') }
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setView(v.id)}
                className={`px-2.5 py-1 rounded-lg transition-all ${
                  view === v.id ? 'bg-white text-black font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        <div className="text-3xl font-extrabold text-white tracking-tight">
          {displayAmount(data?.summary?.netBalance || 0)}
        </div>

        {/* Proportional 3-Metric Summary Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 pt-3 border-t border-white/[0.07] text-xs">
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">{t('budget.income')}</span>
            <span className="font-bold text-emerald-400 text-sm tabular-nums whitespace-nowrap">
              {displayAmount(data?.summary?.totalIncome || 0)}
            </span>
          </div>
          <div className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 min-w-0 overflow-hidden">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">{t('budget.expense')}</span>
            <span className="font-bold text-rose-400 text-sm tabular-nums whitespace-nowrap">
              {displayAmount(data?.summary?.totalExpense || 0)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('investments')}
            className="app-card-elevated p-3 flex items-center justify-between sm:flex-col sm:items-start sm:justify-between gap-2 text-left hover:border-white/20 transition-colors min-w-0 overflow-hidden"
          >
            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">{t('finance.tabInvestments')}</span>
            <span className="font-bold text-sm tabular-nums whitespace-nowrap" style={{ color: 'var(--color-accent)' }}>
              {displayAmount(investmentsData?.summary?.totalValue || 0)}
            </span>
          </button>
        </div>
      </div>

      {/* Couple Split Settlement Card */}
      {view !== 'personal' && data?.settlement && Number(data.settlement.totalShared) > 0 && (
        <div className="app-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400 block">
              {tr('Couple Split Settlement', 'Penyelesaian Patungan Pasangan')}
            </span>
            {Number(data.settlement.owedAmount) > 0 ? (
              <p className="text-sm text-zinc-200">
                {lang === 'id' ? (
                  <>
                    <strong className="text-white">{data.settlement.debtorName}</strong> perlu membayar ke{' '}
                    <strong className="text-white">{data.settlement.creditorName}</strong>{' '}
                    <span className="font-bold" style={{ color: 'var(--color-accent)' }}>
                      {displayAmount(data.settlement.owedAmount)}
                    </span>
                  </>
                ) : (
                  <>
                    <strong className="text-white">{data.settlement.debtorName}</strong> owes{' '}
                    <strong className="text-white">{data.settlement.creditorName}</strong>{' '}
                    <span className="font-bold" style={{ color: 'var(--color-accent)' }}>
                      {displayAmount(data.settlement.owedAmount)}
                    </span>
                  </>
                )}
              </p>
            ) : (
              <p className="text-sm font-medium text-emerald-400">
                {tr('All shared expenses are evenly settled.', 'Semua pengeluaran bersama sudah seimbang dan lunas.')}
              </p>
            )}
            <p className="text-[11px] text-zinc-500">
              {tr('Total shared expenses this month:', 'Total pengeluaran bersama bulan ini:')}{' '}
              {displayAmount(data.settlement.totalShared)}
            </p>
          </div>

          {Number(data.settlement.owedAmount) > 0 && (
            <button
              type="button"
              onClick={handleSettleBalance}
              disabled={settling}
              className="btn-primary px-4 py-2 rounded-xl text-xs font-bold shrink-0 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              {settling ? tr('Recording...', 'Mencatat...') : tr('Mark Settled', 'Tandai Lunas')}
            </button>
          )}
        </div>
      )}

      {/* Segmented 4-Tab Navigation */}
      <div className="grid grid-cols-4 bg-[#141219] p-1 rounded-2xl border border-white/[0.08] gap-1 text-[11px] sm:text-xs font-medium">
        {[
          { id: 'transactions', label: t('finance.tabHistory') },
          { id: 'investments', label: t('finance.tabInvestments') },
          { id: 'planning', label: t('finance.tabPlanning') },
          { id: 'reports', label: t('finance.tabAnalytics') }
        ].map(tab => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-2 px-1 rounded-xl transition-all truncate ${
                isActive ? 'text-[#0b0a0e] font-semibold shadow-sm' : 'text-zinc-400 hover:text-white'
              }`}
              style={isActive ? { background: 'var(--color-accent)' } : undefined}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Unified New Transaction Modal */}
      {showForm && (
        <FinanceForm
          asModal
          onEntryCreated={handleEntryCreated}
          defaultSplitType={view === 'shared' ? 'shared' : 'personal'}
          onCancel={() => setShowForm(false)}
        />
      )}

      {/* Month Selector Bar (hidden on Investments tab) */}
      {activeTab !== 'investments' && (
        <div className="flex items-center justify-between app-card px-4 py-2.5 text-xs">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            className="text-zinc-400 hover:text-white font-semibold p-1 inline-flex items-center gap-1"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{tr('Prev', 'Sebelumnya')}</span>
          </button>
          <span className="font-bold text-zinc-100">{getMonthLabel()}</span>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            className="text-zinc-400 hover:text-white font-semibold p-1 inline-flex items-center gap-1"
          >
            <span>{tr('Next', 'Berikutnya')}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 1: TRANSACTIONS (Clean & Focused + Income/Expense % Diagram) */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'transactions' && (() => {
        const inc = Number(data?.summary?.totalIncome || 0);
        const exp = Number(data?.summary?.totalExpense || 0);
        const expPct = inc > 0 ? Math.min(100, Math.round((exp / inc) * 100)) : (exp > 0 ? 100 : 0);
        const savedPct = inc > 0 ? Math.max(0, 100 - expPct) : 0;
        const ratioPie = [
          { name: tr('Expense', 'Pengeluaran'), value: exp, color: '#fb7185' },
          { name: tr('Saved', 'Tersimpan'), value: Math.max(0, inc - exp), color: '#34d399' }
        ].filter((d) => d.value > 0);

        return (
        <div className="space-y-4">
          {/* Compact Income vs Expense Percentage Diagram */}
          {(inc > 0 || exp > 0) && (
            <div className="app-card p-5 flex items-center gap-4">
              <div className="w-24 h-24 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={ratioPie}
                      cx="50%"
                      cy="50%"
                      innerRadius={28}
                      outerRadius={44}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {ratioPie.map((d, i) => (
                        <Cell key={i} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v) => [formatRp(v)]}
                      contentStyle={{ backgroundColor: '#141219', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '10px', fontSize: '11px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    {tr('Monthly Ratio', 'Rasio Bulanan')}
                  </span>
                  <span className="badge text-[10px]">
                    {tr('{pct}% Saved', '{pct}% Tersimpan', { pct: savedPct })}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-zinc-400 flex items-center gap-1.5 text-[11px]">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      {tr('Expense ({pct}%)', 'Pengeluaran ({pct}%)', { pct: expPct })}
                    </span>
                    <span className="font-bold text-rose-400 block">{displayAmount(exp)}</span>
                  </div>
                  <div>
                    <span className="text-zinc-400 flex items-center gap-1.5 text-[11px]">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      {tr('Income left ({pct}%)', 'Sisa pemasukan ({pct}%)', { pct: savedPct })}
                    </span>
                    <span className="font-bold text-emerald-400 block">{displayAmount(Math.max(0, inc - exp))}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="app-card p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider">
                  {selectedCategory ? getCategoryLabel(selectedCategory, lang) : tr('Transactions', 'Transaksi')}
                </span>
                {selectedCategory && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory(null)}
                    className="text-[11px] text-zinc-400 hover:text-white underline"
                  >
                    {tr('Clear', 'Hapus Filter')}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 text-[11px] text-zinc-400">
                <button type="button" onClick={() => toggleSort('date')} className="hover:text-white">
                  {tr('Date', 'Tanggal')} {sortField === 'date' && (sortDir === 'asc' ? '↑' : '↓')}
                </button>
                <span>•</span>
                <button type="button" onClick={() => toggleSort('amount')} className="hover:text-white">
                  {tr('Amount', 'Nominal')} {sortField === 'amount' && (sortDir === 'asc' ? '↑' : '↓')}
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/15 text-zinc-200 font-medium transition-colors"
                  title={tr('Export filtered transactions as CSV', 'Ekspor transaksi tersaring sebagai CSV')}
                >
                  <Download className="w-3 h-3" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            {/* Search & Filter Row */}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder={tr('Search category, note, or payer...', 'Cari kategori, catatan, atau pembayar...')}
                className="input-field text-xs py-2 flex-1"
              />
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'all', label: tr('All', 'Semua') },
                  { id: 'expense', label: tr('Expense', 'Pengeluaran') },
                  { id: 'income', label: tr('Income', 'Pemasukan') }
                ].map((filterType) => (
                  <button
                    key={filterType.id}
                    type="button"
                    onClick={() => setTxTypeFilter(filterType.id)}
                    className={`px-3 py-2 rounded-xl text-[11px] font-semibold transition-colors ${
                      txTypeFilter === filterType.id ? 'bg-white text-black' : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {filterType.label}
                  </button>
                ))}
                {uniquePayers.length > 1 && (
                  <select
                    value={txPayerFilter}
                    onChange={(e) => setTxPayerFilter(e.target.value)}
                    className="input-field text-[11px] py-2 w-auto"
                  >
                    <option value="all">{tr('All Payers', 'Semua Pembayar')}</option>
                    {uniquePayers.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {sortedEntries().length === 0 ? (
              <div className="py-10 text-center text-zinc-500 text-xs">
                {tr('No transactions recorded for this period.', 'Belum ada transaksi tercatat pada periode ini.')}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {sortedEntries().map(entry => (
                  <div
                    key={entry.id}
                    className="py-3 flex items-center justify-between gap-3 hover:bg-white/[0.02] px-1.5 rounded-xl transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: getCategoryColor(entry.category) }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-xs text-white truncate">
                            {getCategoryLabel(entry.category, lang)}
                          </span>
                          {entry.split_type === 'shared' && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-white/[0.08] text-zinc-300 rounded-md font-medium shrink-0">
                              {tr('Shared', 'Bersama')}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500 truncate">
                          {entry.note || (entry.type === 'income' ? tr('Income', 'Pemasukan') : tr('Expense', 'Pengeluaran'))} • {formatDateStr(entry.date)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 text-right shrink-0">
                      <div>
                        <span className={`font-bold text-xs ${entry.type === 'income' ? 'text-emerald-400' : 'text-white'}`}>
                          {entry.type === 'income' ? '+' : '-'} {displayAmount(entry.amount)}
                        </span>
                        <p className="text-[10px] text-zinc-500">{entry.display_name || entry.username}</p>
                      </div>

                      <div className="flex items-center gap-1 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => startEditEntry(entry)}
                          className="p-2 rounded-lg bg-white/5 sm:bg-transparent hover:bg-white/10 text-zinc-400 hover:text-white transition-all"
                          aria-label={tr('Edit entry', 'Ubah transaksi')}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(entry.id)}
                          className="p-2 rounded-lg bg-rose-500/10 sm:bg-transparent hover:bg-rose-500/20 text-rose-400 transition-all"
                          aria-label={tr('Delete entry', 'Hapus transaksi')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 2: INVESTMENTS (Bibit / Bareksa / Gold / Stocks Vault) */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'investments' && (
        <Suspense fallback={<div className="py-10 flex justify-center"><div className="spinner !w-6 !h-6" /></div>}>
          <InvestmentVault
            investmentsData={investmentsData}
            hideBalance={hideBalance}
            onRefresh={fetchData}
            onCelebrate={triggerHeartBurst}
          />
        </Suspense>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 3: PLANNING */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'planning' && (
        <div className="space-y-4">
          
          {/* Zero-Based Budgeting (ZBB) Card */}
          <div className="app-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/5 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    {tr('Zero-Based Budgeting', 'Anggaran Berbasis Nol (ZBB)')}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-gray-300 font-medium">
                    {tr('Every Rupiah has a job', 'Setiap Rupiah punya tujuan')}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {tr(
                    'Allocate 100% of your income to category budgets until unallocated is IDR 0.',
                    'Alokasikan 100% pemasukanmu ke anggaran kategori hingga sisa belum teralokasi Rp 0.'
                  )}
                </p>
              </div>

              <div>
                {Number(data?.summary?.totalIncome || 0) === 0 ? (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-gray-500/20 text-gray-300 border border-gray-500/30 flex items-center gap-1.5">
                    <span>⚪</span> {tr('No Income Recorded', 'Belum Ada Pemasukan')}
                  </span>
                ) : Number(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0))) === 0 ? (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5">
                    <span>✓</span> {tr('Balanced (Goal Met: IDR 0 Left)', 'Seimbang (Target Tercapai: Sisa Rp 0)')}
                  </span>
                ) : Number(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0))) > 0 ? (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5">
                    <span>⏳</span> {displayAmount(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0)))} {tr('Left to Allocate', 'Belum Teralokasi')}
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1.5">
                    <span>⚠️</span> {tr('Over-allocated by', 'Melebihi pemasukan sebesar')} {displayAmount(Math.abs(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0))))}
                  </span>
                )}
              </div>
            </div>

            {/* Visual Allocation Bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-gray-400">
                <span>{tr('Income Allocation', 'Alokasi Pemasukan')}</span>
                <span className="font-semibold text-white">
                  {Number(data?.summary?.totalIncome || 0) > 0 
                    ? Math.min(100, Math.round((Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0) / Number(data?.summary?.totalIncome || 1)) * 100)) 
                    : 0}% {tr('Allocated', 'Teralokasi')}
                </span>
              </div>
              <div className="w-full bg-white/5 h-2.5 rounded-full overflow-hidden flex">
                {Number(data?.summary?.totalIncome || 0) > 0 && (data?.budgetList || []).filter(b => b.category !== 'Overall').map((b, idx) => {
                  const catShare = Math.min(100, Math.max(0, (Number(b.amount) / Number(data?.summary?.totalIncome || 1)) * 100));
                  if (catShare <= 0) return null;
                  return (
                    <div
                      key={b.id || idx}
                      style={{ width: `${catShare}%`, backgroundColor: getCategoryColor(b.category) }}
                      className="h-full first:rounded-l-full transition-all duration-300 relative group"
                      title={`${getCategoryLabel(b.category, lang)}: ${displayAmount(b.amount)} (${Math.round(catShare)}%)`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 text-xs pt-1">
              <div className="bg-white/[0.02] rounded-xl p-3 border border-white/5 min-w-0 overflow-hidden">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider block mb-0.5 truncate">
                  {tr('Total Income', 'Total Pemasukan')}
                </span>
                <span className="text-xs sm:text-sm font-bold text-emerald-400 tabular-nums block break-words">{displayAmount(data?.summary?.totalIncome || 0)}</span>
              </div>
              <div className="bg-white/[0.02] rounded-xl p-3 border border-white/5 min-w-0 overflow-hidden">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider block mb-0.5 truncate">
                  {tr('Total Budgeted', 'Total Dianggarkan')}
                </span>
                <span className="text-xs sm:text-sm font-bold text-white tabular-nums block break-words">{displayAmount(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0)}</span>
              </div>
              <div className="bg-white/[0.02] rounded-xl p-3 border border-white/5 min-w-0 overflow-hidden">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider block mb-0.5 truncate">
                  {tr('Left to Allocate', 'Belum Teralokasi')}
                </span>
                <span className={`text-xs sm:text-sm font-bold tabular-nums block break-words ${
                  (data?.zeroBasedBudget?.unallocated ?? 0) === 0 ? 'text-emerald-400' : ((data?.zeroBasedBudget?.unallocated ?? 0) > 0 ? 'text-amber-300' : 'text-rose-400')
                }`}>
                  {displayAmount(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0)))}
                </span>
              </div>
              <div className="bg-white/[0.02] rounded-xl p-3 border border-white/5 min-w-0 overflow-hidden">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider block mb-0.5 truncate">
                  {tr('Remaining to Spend', 'Sisa Anggaran')}
                </span>
                <span className="text-xs sm:text-sm font-bold text-blue-400 tabular-nums block break-words">
                  {displayAmount(Math.max(0, Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0) - Number(data?.summary?.totalExpense || 0)))}
                </span>
              </div>
            </div>

            {/* Pacing Widget */}
            {Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0) > 0 && pacingInfo.daysRemaining > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white/[0.03] rounded-xl px-3.5 py-2.5 border border-white/5 text-xs overflow-hidden">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm shrink-0">📅</span>
                  <div className="min-w-0">
                    <span className="text-gray-300 font-medium">{tr('Daily Safe-to-Spend:', 'Batas Aman Harian:')}</span>
                    <span className="text-gray-500 ml-1.5 text-[11px]">
                      ({tr('{days} days left', 'sisa {days} hari', { days: pacingInfo.daysRemaining })})
                    </span>
                  </div>
                </div>
                <span className="font-bold text-white text-xs sm:text-sm tabular-nums whitespace-nowrap">
                  {displayAmount(Math.max(0, Math.floor((Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0) - Number(data?.summary?.totalExpense || 0)) / pacingInfo.daysRemaining)))} / {tr('day', 'hari')}
                </span>
              </div>
            )}
          </div>

          {/* Category Budgets */}
          <div className="app-card p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <div>
                <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">
                  {tr('Category Budgets', 'Anggaran Kategori')}
                </span>
                <p className="text-[10px] text-gray-500">
                  {tr('Set limits bounded by your total monthly income', 'Atur batas pengeluaran sesuai total pemasukan bulanan')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPreviousBudget}
                  disabled={copyingBudget}
                  className="text-xs text-gray-400 hover:text-white transition-colors"
                  title={tr('Copy category budgets from the previous month', 'Salin anggaran kategori dari bulan sebelumnya')}
                >
                  {copyingBudget ? tr('Copying...', 'Menyalin...') : tr('↻ Copy Last Month', '↻ Salin Bulan Lalu')}
                </button>
                <span className="text-gray-600">•</span>
                <button
                  type="button"
                  onClick={() => { setShowBudgetForm(!showBudgetForm); setBudgetError(''); }}
                  className="text-xs text-white font-medium hover:underline"
                >
                  {showBudgetForm ? tr('Cancel', 'Batal') : tr('+ Add Budget', '+ Tambah Anggaran')}
                </button>
              </div>
            </div>

            {showBudgetForm && (() => {
              const totalIncomeAmt = Number(data?.summary?.totalIncome || 0);
              const otherBudgetsTotal = (data?.budgetList || [])
                .filter(b => b.category !== budgetCategory && b.category !== 'Overall')
                .reduce((s, b) => s + Number(b.amount || 0), 0);
              const maxAvailableForCat = Math.max(0, totalIncomeAmt - otherBudgetsTotal);
              const isOverLimit = Number(budgetInput || 0) > maxAvailableForCat;
              const budgetCategoryLabel = getCategoryLabel(budgetCategory, lang);

              return (
                <form onSubmit={handleSetBudget} className="p-3.5 bg-white/[0.02] rounded-xl border border-white/5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-gray-400 block mb-1">
                        {tr('Expense Category', 'Kategori Pengeluaran')}
                      </label>
                      <select
                        value={budgetCategory}
                        onChange={(e) => { setBudgetCategory(e.target.value); setBudgetError(''); }}
                        className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-white/30"
                      >
                        {EXPENSE_CATEGORIES.map(cat => (
                          <option key={cat} value={cat}>
                            {getCategoryLabel(cat, lang)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] text-gray-400 block mb-1">
                        {tr('Budget Limit (IDR)', 'Batas Anggaran (Rp)')}
                        <span className="text-gray-500 font-normal ml-1">
                          ({tr('Max available:', 'Maks. tersedia:')} {displayAmount(maxAvailableForCat)})
                        </span>
                      </label>
                      <input
                        type="number"
                        value={budgetInput}
                        onChange={(e) => { setBudgetInput(e.target.value); setBudgetError(''); }}
                        placeholder={`${tr('e.g.', 'cth.')} ${maxAvailableForCat > 0 ? maxAvailableForCat : 1000000}`}
                        className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-white/30"
                        min="1"
                        max={maxAvailableForCat > 0 ? maxAvailableForCat : undefined}
                        required
                      />
                    </div>
                  </div>

                  {/* Dynamic allocation capacity overview */}
                  <div className="flex flex-wrap items-center justify-between text-[11px] px-1 text-gray-400">
                    <span>{tr('Monthly Income:', 'Pemasukan Bulanan:')} <strong className="text-emerald-400">{displayAmount(totalIncomeAmt)}</strong></span>
                    <span>{tr('Other Budgets:', 'Anggaran Lainnya:')} <strong className="text-white">{displayAmount(otherBudgetsTotal)}</strong></span>
                    <span>{tr('Max for {category}:', 'Maks. untuk {category}:', { category: budgetCategoryLabel })} <strong className="text-white">{displayAmount(maxAvailableForCat)}</strong></span>
                  </div>

                  {isOverLimit && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                      ⚠️ {tr(
                        'Total budget cannot exceed your income ({income}). You can allocate at most {max} for {category}.',
                        'Total anggaran tidak boleh melebihi pemasukan ({income}). Kamu dapat mengalokasikan maksimal {max} untuk {category}.',
                        {
                          income: displayAmount(totalIncomeAmt),
                          max: displayAmount(maxAvailableForCat),
                          category: budgetCategoryLabel
                        }
                      )}
                    </div>
                  )}

                  {totalIncomeAmt === 0 && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
                      ⚠️ {tr(
                        'No income recorded yet for this month. Please record your income (Salary, Bonus) in Transactions first.',
                        'Belum ada pemasukan tercatat bulan ini. Silakan catat pemasukan (Gaji, Bonus) di tab Transaksi terlebih dahulu.'
                      )}
                    </div>
                  )}

                  {budgetError && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                      {budgetError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isOverLimit || totalIncomeAmt === 0}
                    className="w-full py-2 bg-white hover:bg-gray-200 disabled:opacity-40 text-black font-semibold rounded-lg text-xs transition-colors"
                  >
                    {tr('Save Budget', 'Simpan Anggaran')}
                  </button>
                </form>
              );
            })()}

            {data?.budgetList?.length === 0 ? (
              <p className="text-center py-4 text-xs text-gray-500">
                {tr('No category budgets set for this month.', 'Belum ada anggaran kategori untuk bulan ini.')}
              </p>
            ) : (
              <div className="space-y-2">
                {data?.budgetList?.map(b => {
                  const spent = b.category === 'Overall' 
                    ? data?.summary?.totalExpense || 0
                    : data?.entries?.filter(e => e.type === 'expense' && e.category === b.category).reduce((s, e) => s + (Number(e.amount) || 0), 0) || 0;
                  const pct = Math.round((spent / (Number(b.amount) || 1)) * 100);
                  const isOver = spent > Number(b.amount);

                  return (
                    <div key={b.id} className="p-3 bg-white/[0.02] rounded-xl border border-white/5 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: getCategoryColor(b.category) }} />
                          <span className="font-medium text-white">{getCategoryLabel(b.category, lang)}</span>
                          {isOver && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-rose-500/20 text-rose-300 rounded font-semibold">
                              {tr('Over Budget', 'Melebihi Anggaran')}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <span className={isOver ? 'text-rose-400 font-semibold' : 'text-gray-400'}>
                            {displayAmount(spent)} / {displayAmount(b.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteBudget(b.id)}
                            className="text-red-400 hover:text-red-300 ml-1"
                            title={tr('Delete budget', 'Hapus anggaran')}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className={`h-full rounded-full transition-all duration-300 ${isOver ? 'bg-rose-500' : 'bg-emerald-400'}`}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Savings Goals */}
          <div className="app-card p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">
                {tr('Savings Goals', 'Target Tabungan')}
              </span>
              <button
                type="button"
                onClick={() => setShowGoalForm(!showGoalForm)}
                className="text-xs text-white font-medium hover:underline"
              >
                {showGoalForm ? tr('Cancel', 'Batal') : tr('+ New Goal', '+ Target Baru')}
              </button>
            </div>

            {showGoalForm && (
              <form onSubmit={handleCreateGoal} className="p-3 bg-white/[0.02] rounded-xl border border-white/5 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={goalInput.title}
                    onChange={(e) => setGoalInput({ ...goalInput, title: e.target.value })}
                    placeholder={tr('Goal title (e.g. Wedding, Travel)', 'Nama target (cth. Pernikahan, Liburan)')}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
                    required
                  />
                  <input
                    type="number"
                    value={goalInput.target_amount}
                    onChange={(e) => setGoalInput({ ...goalInput, target_amount: e.target.value })}
                    placeholder={tr('Target amount (IDR)', 'Nominal target (Rp)')}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
                    min="1"
                    required
                  />
                  <input
                    type="date"
                    value={goalInput.deadline}
                    onChange={(e) => setGoalInput({ ...goalInput, deadline: e.target.value })}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <button type="submit" className="w-full py-1.5 bg-white text-black font-semibold rounded-lg text-xs">
                  {tr('Create Goal', 'Buat Target')}
                </button>
              </form>
            )}

            {goals.length === 0 ? (
              <p className="text-center py-4 text-xs text-gray-500">
                {tr('No savings goals created.', 'Belum ada target tabungan.')}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {goals.map(goal => {
                  const pct = Math.round(((Number(goal.current_amount) || 0) / (Number(goal.target_amount) || 1)) * 100);
                  const historyList = Array.isArray(goal.history) ? goal.history : [];
                  const isHistoryOpen = expandedGoalHistoryId === goal.id;
                  return (
                    <div key={goal.id} className="p-3.5 bg-white/[0.02] rounded-xl border border-white/5 space-y-2">
                      <div className="flex justify-between items-start text-xs gap-2">
                        <div className="min-w-0">
                          <h4 className="font-semibold text-white truncate">{goal.title}</h4>
                          <p className="text-gray-400 text-[11px]">
                            {displayAmount(goal.current_amount)} / {displayAmount(goal.target_amount)}
                          </p>
                          {goal.deadline && (
                            <p className="text-[10px] text-zinc-500 mt-0.5">
                              {tr('Target:', 'Target:')} {formatDateStr(goal.deadline)}
                            </p>
                          )}
                        </div>
                        <span className="text-[11px] font-bold shrink-0" style={{ color: 'var(--color-accent)' }}>
                          {pct}%
                        </span>
                      </div>

                      <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden">
                        <div 
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.min(100, pct)}%`, background: 'var(--color-accent)' }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setContributeGoalId(contributeGoalId === goal.id ? null : goal.id)}
                            className="text-zinc-200 hover:text-white underline text-[11px] font-medium"
                          >
                            {tr('+ Deposit', '+ Setor')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedGoalHistoryId(isHistoryOpen ? null : goal.id)}
                            className="text-zinc-400 hover:text-white text-[11px]"
                          >
                            {tr('History', 'Riwayat')} ({historyList.length})
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditGoal(goal)}
                            className="text-zinc-400 hover:text-white text-[11px]"
                          >
                            {tr('Edit', 'Ubah')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteGoal(goal.id)}
                            className="text-red-400 hover:text-red-300 text-[11px]"
                          >
                            {tr('Delete', 'Hapus')}
                          </button>
                        </div>
                      </div>

                      {contributeGoalId === goal.id && (
                        <form onSubmit={handleContributeSubmit} className="pt-2 border-t border-white/5 space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              value={contributeInput.amount}
                              onChange={(e) => setContributeInput({ ...contributeInput, amount: e.target.value })}
                              placeholder={tr('Amount (IDR)', 'Nominal (Rp)')}
                              className="w-full bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                              min="1"
                              required
                            />
                            <select
                              value={contributeInput.instrument}
                              onChange={(e) => setContributeInput({ ...contributeInput, instrument: e.target.value })}
                              className="w-full bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                            >
                              {INSTRUMENTS.map((inst) => (
                                <option key={inst} value={inst}>{getInstrumentLabel(inst)}</option>
                              ))}
                            </select>
                          </div>
                          <button type="submit" className="w-full py-1.5 bg-white text-black font-semibold text-xs rounded-lg">
                            {tr('Save Deposit', 'Simpan Setoran')}
                          </button>
                        </form>
                      )}

                      {isHistoryOpen && (
                        <div className="pt-2 border-t border-white/5 space-y-1.5 max-h-44 overflow-y-auto">
                          {historyList.length === 0 ? (
                            <p className="text-[11px] text-zinc-500 text-center py-2">
                              {tr('No deposits yet.', 'Belum ada setoran.')}
                            </p>
                          ) : (
                            historyList.map((h) => (
                              <div key={h.id} className="flex items-center justify-between text-[11px] bg-black/30 px-2.5 py-1.5 rounded-lg">
                                <div className="min-w-0">
                                  <p className="text-zinc-200 font-medium truncate">
                                    {displayAmount(h.amount)} <span className="text-zinc-500">• {getInstrumentLabel(h.instrument || 'Cash')}</span>
                                  </p>
                                  <p className="text-[10px] text-zinc-500">
                                    {h.display_name || h.username} • {formatDateStr(h.created_at)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteContribution(goal.id, h.id)}
                                  className="text-red-400 hover:text-red-300 px-1.5 py-0.5 text-xs"
                                  title={tr('Remove deposit', 'Hapus setoran')}
                                >
                                  ✕
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recurring Monthly Bills */}
          <div className="app-card p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <div>
                <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">
                  {tr('Recurring Bills', 'Tagihan Rutin')}
                </span>
                <p className="text-[10px] text-gray-500">
                  {tr('1-tap record monthly rent, internet, subscriptions', 'Catat sewa, internet, dan langganan bulanan dalam 1 ketukan')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRecurringForm((v) => !v)}
                className="text-xs text-white font-medium hover:underline"
              >
                {showRecurringForm ? tr('Cancel', 'Batal') : tr('+ Add Bill', '+ Tambah Tagihan')}
              </button>
            </div>

            {showRecurringForm && (
              <form onSubmit={handleCreateRecurring} className="p-3 bg-white/[0.02] rounded-xl border border-white/5 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={recurringInput.title}
                    onChange={(e) => setRecurringInput({ ...recurringInput, title: e.target.value })}
                    placeholder={tr('Bill name (e.g. WiFi, Netflix, Rent)', 'Nama tagihan (cth. WiFi, Netflix, Kost)')}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
                    required
                  />
                  <input
                    type="number"
                    value={recurringInput.amount}
                    onChange={(e) => setRecurringInput({ ...recurringInput, amount: e.target.value })}
                    placeholder={tr('Amount (IDR)', 'Nominal (Rp)')}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
                    min="1"
                    required
                  />
                  <select
                    value={recurringInput.category}
                    onChange={(e) => setRecurringInput({ ...recurringInput, category: e.target.value })}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{getCategoryLabel(cat, lang)}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={recurringInput.due_day}
                      onChange={(e) => setRecurringInput({ ...recurringInput, due_day: e.target.value })}
                      placeholder={tr('Due day (1-31)', 'Tgl jatuh tempo (1-31)')}
                      className="w-full bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    />
                    <select
                      value={recurringInput.split_type}
                      onChange={(e) => setRecurringInput({ ...recurringInput, split_type: e.target.value })}
                      className="w-full bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="shared">{tr('Shared', 'Bersama')}</option>
                      <option value="personal">{tr('Personal', 'Pribadi')}</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="w-full py-1.5 bg-white text-black font-semibold rounded-lg text-xs">
                  {tr('Save Recurring Bill', 'Simpan Tagihan Rutin')}
                </button>
              </form>
            )}

            {recurring.length === 0 ? (
              <p className="text-center py-4 text-xs text-gray-500">
                {tr('No recurring bills saved yet.', 'Belum ada tagihan rutin tersimpan.')}
              </p>
            ) : (
              <div className="divide-y divide-white/5">
                {recurring.map((item) => {
                  const alreadyRecorded = item.last_recorded_month === month;
                  return (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: getCategoryColor(item.category) }} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-white truncate">{item.title}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-zinc-300">
                              {tr('Day {day}', 'Tgl {day}', { day: item.due_day })}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            {displayAmount(item.amount)} • {getCategoryLabel(item.category, lang)} • {getSplitLabel(item.split_type)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRecordRecurring(item)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                            alreadyRecorded
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-white text-black hover:bg-zinc-200'
                          }`}
                        >
                          {alreadyRecorded ? tr('✓ Recorded', '✓ Tercatat') : tr('Record', 'Catat')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRecurring(item.id)}
                          className="p-1.5 text-red-400 hover:text-red-300 rounded-lg hover:bg-red-500/10"
                          title={tr('Delete recurring bill', 'Hapus tagihan rutin')}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

        </div>
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 4: AI INSIGHTS & REPORTS */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'reports' && (() => {
        const categoryPieData = (data?.charts?.categoryBreakdown || []).map((entry) => ({
          ...entry,
          rawName: entry.name,
          name: getCategoryLabel(entry.name, lang)
        }));

        return (
        <div className="space-y-4">
          <AiFinanceCoach
            insights={aiInsights}
            loading={aiLoading}
            hideBalance={hideBalance}
            onRefresh={fetchAiInsights}
          />

          {/* 2. Category Breakdown Pie Chart */}
          <div className="app-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">
                  {tr('Category Breakdown', 'Rincian Kategori')}
                </span>
                <p className="text-[10px] text-gray-500">
                  {tr('Tap any pie slice to inspect detailed expenses', 'Ketuk irisan diagram untuk melihat detail pengeluaran')}
                </p>
              </div>
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="text-xs text-gray-400 hover:text-white underline"
                >
                  {tr('Clear Selection', 'Hapus Pilihan')}
                </button>
              )}
            </div>
            
            {categoryPieData.length === 0 ? (
              <p className="text-center py-6 text-xs text-gray-500">
                {tr('No expense breakdown data available.', 'Belum ada data rincian pengeluaran.')}
              </p>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryPieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      paddingAngle={3}
                      dataKey="value"
                      onClick={(entry) => setSelectedCategory(selectedCategory === entry.rawName ? null : entry.rawName)}
                      className="cursor-pointer"
                    >
                      {categoryPieData.map((entry, index) => (
                        <Cell 
                          key={`cell-${index}`} 
                          fill={getCategoryColor(entry.rawName)} 
                          className="cursor-pointer hover:opacity-85 transition-opacity"
                          stroke={selectedCategory === entry.rawName ? '#ffffff' : 'none'}
                          strokeWidth={selectedCategory === entry.rawName ? 2 : 0}
                        />
                      ))}
                    </Pie>
                    <Tooltip 
                      formatter={(val) => [formatRp(val), tr('Amount', 'Nominal')]}
                      contentStyle={{ 
                        backgroundColor: '#181a20', 
                        border: '1px solid #444', 
                        borderRadius: '8px', 
                        fontSize: '11px',
                        boxShadow: '0 4px 20px rgba(0,0,0,0.6)'
                      }}
                      itemStyle={{ color: '#ffffff', fontWeight: 600 }}
                      labelStyle={{ color: '#ffffff', fontWeight: 700 }}
                    />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 3. High-Contrast Category Expense Detail Card (Visible on Dark Background) */}
          {selectedCategory && (() => {
            const catTransactions = (data?.entries || []).filter(
              e => e.type === 'expense' && (e.category || '').toLowerCase() === selectedCategory.toLowerCase()
            );
            const catSpent = catTransactions.reduce((s, e) => s + Number(e.amount || 0), 0);
            const catBudget = Number(data?.budgets?.[selectedCategory] || 0);
            const totalExp = Number(data?.summary?.totalExpense || 1);
            const catPercentage = Math.round((catSpent / totalExp) * 100);
            const isOverBudget = catBudget > 0 && catSpent > catBudget;
            const selectedCategoryLabel = getCategoryLabel(selectedCategory, lang);

            return (
              <div className="bg-[#1c1e28] rounded-2xl p-5 border-2 border-white/20 shadow-2xl space-y-4 animate-fade-in relative overflow-hidden">
                {/* Category Accent Color Banner */}
                <div 
                  className="absolute top-0 left-0 right-0 h-1.5"
                  style={{ backgroundColor: getCategoryColor(selectedCategory) }}
                />

                {/* Header */}
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center bg-white/5 border border-white/15"
                      style={{ borderColor: `${getCategoryColor(selectedCategory)}80` }}
                    >
                      <span
                        className="w-4 h-4 rounded-full"
                        style={{ backgroundColor: getCategoryColor(selectedCategory) }}
                      />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-base text-white">{selectedCategoryLabel}</h3>
                        <span 
                          className="text-[10px] px-2.5 py-0.5 rounded-full font-bold text-white shadow-sm"
                          style={{ backgroundColor: getCategoryColor(selectedCategory) }}
                        >
                          {tr('{pct}% of Expenses', '{pct}% dari Pengeluaran', { pct: catPercentage })}
                        </span>
                      </div>
                      <p className="text-xs text-gray-300 mt-0.5">
                        {catTransactions.length === 1
                          ? tr('1 transaction in {month}', '1 transaksi pada {month}', { month: getMonthLabel() })
                          : tr('{count} transactions in {month}', '{count} transaksi pada {month}', {
                              count: catTransactions.length,
                              month: getMonthLabel()
                            })}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedCategory(null)}
                    className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors shadow-sm"
                  >
                    ✕ {tr('Close Details', 'Tutup Detail')}
                  </button>
                </div>

                {/* Spending vs Category Budget Comparison Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-black/50 rounded-xl p-3.5 border border-white/15">
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">
                      {tr('Total Spent', 'Total Terpakai')}
                    </span>
                    <span className="text-base font-bold text-rose-400">{displayAmount(catSpent)}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">
                      {tr('Category Budget', 'Anggaran Kategori')}
                    </span>
                    <span className="text-base font-bold text-white">
                      {catBudget > 0 ? displayAmount(catBudget) : tr('Not Budgeted', 'Belum Dianggarkan')}
                    </span>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">
                      {tr('Budget Status', 'Status Anggaran')}
                    </span>
                    {catBudget > 0 ? (
                      isOverBudget ? (
                        <span className="text-xs font-bold text-rose-400 block mt-0.5">
                          ⚠️ {tr('Over by {amount}', 'Melebihi {amount}', { amount: displayAmount(catSpent - catBudget) })}
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-emerald-400 block mt-0.5">
                          ✓ {tr('{amount} left', 'Sisa {amount}', { amount: displayAmount(catBudget - catSpent) })}
                        </span>
                      )
                    ) : (
                      <span className="text-xs text-gray-400 block mt-0.5">{tr('No limit set', 'Belum ada batas')}</span>
                    )}
                  </div>
                </div>

                {/* Budget Progress Bar */}
                {catBudget > 0 && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-gray-300">
                      <span>{tr('Budget Usage', 'Penggunaan Anggaran')}</span>
                      <span className="font-semibold text-white">
                        {Math.round((catSpent / catBudget) * 100)}%
                      </span>
                    </div>
                    <div className="w-full bg-white/10 h-2 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-300 ${
                          isOverBudget ? 'bg-rose-500' : 'bg-emerald-400'
                        }`}
                        style={{ width: `${Math.min(100, Math.round((catSpent / catBudget) * 100))}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* High Contrast Transactions List */}
                <div className="space-y-2 pt-1">
                  <span className="text-xs font-semibold text-gray-200 uppercase tracking-wider block">
                    {tr('Recorded Transactions', 'Transaksi Tercatat')}
                  </span>
                  {catTransactions.length === 0 ? (
                    <p className="text-xs text-gray-400 py-3 text-center">
                      {tr('No transactions recorded for this category.', 'Belum ada transaksi untuk kategori ini.')}
                    </p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto divide-y divide-white/15 rounded-xl bg-black/40 border border-white/15 px-3">
                      {catTransactions.map(tx => (
                        <div key={tx.id} className="py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-semibold text-white text-xs">{tx.note || selectedCategoryLabel}</p>
                            <p className="text-[11px] text-gray-300 font-medium">{formatDateStr(tx.date)} • {tx.display_name || tx.username}</p>
                          </div>
                          <span className="font-bold text-rose-300 text-xs">
                            - {displayAmount(tx.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 4. Monthly Trend Bar Chart */}
          {trendData?.trends && trendData.trends.length > 0 && (
            <div className="app-card p-5 space-y-3">
              <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">
                {tr('Income vs Expense Trend', 'Tren Pemasukan vs Pengeluaran')}
              </span>
              
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData.trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                    <XAxis dataKey="month" stroke="#666" fontSize={10} />
                    <YAxis
                      stroke="#666"
                      fontSize={10}
                      tickFormatter={(v) => (lang === 'id' ? `${v / 1000000}jt` : `${v / 1000000}M`)}
                    />
                    <Tooltip 
                      formatter={(val) => [formatRp(val)]}
                      contentStyle={{ 
                        backgroundColor: '#181a20', 
                        border: '1px solid #444', 
                        borderRadius: '8px', 
                        fontSize: '11px',
                        boxShadow: '0 4px 20px rgba(0,0,0,0.6)'
                      }}
                      itemStyle={{ color: '#ffffff', fontWeight: 600 }}
                      labelStyle={{ color: '#ffffff', fontWeight: 700 }}
                    />
                    <Legend />
                    <Bar dataKey="income" fill="#10b981" name={tr('Income', 'Pemasukan')} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expense" fill="#f43f5e" name={tr('Expense', 'Pengeluaran')} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

        </div>
        );
      })()}

      {/* Edit Entry Modal */}
      {editingEntryId && createPortal(
        <div className="modal-overlay" onClick={() => setEditingEntryId(null)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">{tr('Edit Transaction', 'Ubah Transaksi')}</h3>
              <button
                type="button"
                onClick={() => setEditingEntryId(null)}
                aria-label={tr('Close', 'Tutup')}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEditEntry} className="space-y-3">
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {tr('Amount (IDR)', 'Nominal (Rp)')}
                </label>
                <input
                  type="number"
                  value={editEntryInput.amount}
                  onChange={(e) => setEditEntryInput({ ...editEntryInput, amount: e.target.value })}
                  className="input-field text-sm font-semibold"
                  min="1"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Category', 'Kategori')}
                  </label>
                  <input
                    type="text"
                    value={editEntryInput.category}
                    onChange={(e) => setEditEntryInput({ ...editEntryInput, category: e.target.value })}
                    className="input-field text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Date', 'Tanggal')}
                  </label>
                  <input
                    type="date"
                    value={editEntryInput.date}
                    onChange={(e) => setEditEntryInput({ ...editEntryInput, date: e.target.value })}
                    className="input-field text-xs"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {tr('Note', 'Catatan')}
                </label>
                <input
                  type="text"
                  value={editEntryInput.note}
                  onChange={(e) => setEditEntryInput({ ...editEntryInput, note: e.target.value })}
                  className="input-field text-xs"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={() => setEditingEntryId(null)} className="btn-secondary flex-1 text-xs">
                  {tr('Cancel', 'Batal')}
                </button>
                <button type="submit" className="btn-primary flex-1 text-xs">
                  {tr('Save Changes', 'Simpan Perubahan')}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Savings Goal Modal */}
      {editingGoalId && createPortal(
        <div className="modal-overlay" onClick={() => setEditingGoalId(null)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">{tr('Edit Savings Goal', 'Ubah Target Tabungan')}</h3>
              <button
                type="button"
                onClick={() => setEditingGoalId(null)}
                aria-label={tr('Close', 'Tutup')}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateGoal} className="space-y-3">
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  {tr('Goal Title', 'Nama Target')}
                </label>
                <input
                  type="text"
                  value={editGoalInput.title}
                  onChange={(e) => setEditGoalInput({ ...editGoalInput, title: e.target.value })}
                  className="input-field text-sm"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Target Amount (IDR)', 'Nominal Target (Rp)')}
                  </label>
                  <input
                    type="number"
                    value={editGoalInput.target_amount}
                    onChange={(e) => setEditGoalInput({ ...editGoalInput, target_amount: e.target.value })}
                    className="input-field text-sm font-semibold"
                    min="1"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                    {tr('Target Date', 'Tanggal Target')}
                  </label>
                  <input
                    type="date"
                    value={editGoalInput.deadline}
                    onChange={(e) => setEditGoalInput({ ...editGoalInput, deadline: e.target.value })}
                    className="input-field text-xs"
                  />
                </div>
              </div>
              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={() => setEditingGoalId(null)} className="btn-secondary flex-1 text-xs">
                  {tr('Cancel', 'Batal')}
                </button>
                <button type="submit" className="btn-primary flex-1 text-xs">
                  {tr('Save Changes', 'Simpan Perubahan')}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Smart Receipt Scanner Modal */}
      {showScannerModal && (
        <Suspense fallback={<div className="py-10 flex justify-center"><div className="spinner !w-6 !h-6" /></div>}>
          <ReceiptScannerModal
            isOpen={showScannerModal}
            defaultSplitType={view === 'shared' ? 'shared' : 'personal'}
            onClose={() => setShowScannerModal(false)}
            onEntrySaved={() => {
              fetchData();
            }}
          />
        </Suspense>
      )}

      {showWeeklyReport && (
        <Suspense fallback={<div className="py-10 flex justify-center"><div className="spinner !w-6 !h-6" /></div>}>
          <WeeklyReportModal isOpen={showWeeklyReport} onClose={() => setShowWeeklyReport(false)} />
        </Suspense>
      )}

    </div>
  );
}
