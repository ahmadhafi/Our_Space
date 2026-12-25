import { useState, useEffect, useCallback } from 'react';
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
import { getCategoryColor } from '../components/CategoryPickerModal';
import ReceiptScannerModal from '../components/ReceiptScannerModal';
import InvestmentVault from '../components/InvestmentVault';
import AiFinanceCoach from '../components/AiFinanceCoach';
import WeeklyReportModal from '../components/WeeklyReportModal';
import { HeartBurst } from '../components/LoveAnimations';
import { useAuth } from '../hooks/useAuth';
import { useUi } from '../components/UiProvider';
import { useT } from '../i18n';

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
  const t = useT();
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

  const handleEntryCreated = () => {
    fetchData();
    setShowForm(false);
    toast.success('Transaction saved');
  };

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: 'Delete transaction?',
      message: 'This financial entry will be permanently removed.',
      confirmText: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/${id}`);
      toast.success('Transaction deleted');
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
      toast.success('Transaction updated');
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSettleBalance = async () => {
    const s = data?.settlement;
    if (!s || !s.owedAmount || settling) return;
    const ok = await confirm({
      title: 'Mark balance as settled?',
      message: `Confirm that ${s.debtorName} has settled ${formatRp(s.owedAmount)} with ${s.creditorName} for ${getMonthLabel()}?`,
      confirmText: 'Mark Settled'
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
      toast.success('Settlement recorded & partner notified!');
    } catch (err) {
      toast.error(err.message || 'Failed to record settlement');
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
      toast.success('Recurring bill added');
      fetchData();
    } catch (err) {
      toast.error(err.message || 'Failed to add recurring bill');
    }
  };

  const handleRecordRecurring = async (item) => {
    try {
      await apiPost(`/api/finance/recurring/${item.id}/record`, { month });
      toast.success(`Recorded "${item.title}" for ${getMonthLabel()}`);
      fetchData();
    } catch (err) {
      toast.error(err.message || 'Failed to record bill');
    }
  };

  const handleDeleteRecurring = async (id) => {
    const ok = await confirm({
      title: 'Delete recurring bill?',
      message: 'Past recorded transactions will remain untouched.',
      confirmText: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/recurring/${id}`);
      toast.success('Recurring bill removed');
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
      toast.success('Budget saved');
      fetchData();
    } catch (err) {
      setBudgetError(err.message || 'Failed to update budget');
    }
  };

  const handleCopyPreviousBudget = async () => {
    const ok = await confirm({
      title: 'Copy previous month budgets?',
      message: 'Category budgets from last month will be copied to this month.',
      confirmText: 'Copy Budgets'
    });
    if (!ok) return;
    setBudgetError('');
    try {
      setCopyingBudget(true);
      const res = await apiPost('/api/finance/budget/copy-previous', {
        month,
        type: view === 'all' ? 'shared' : view
      });
      toast.success(res.message || 'Budgets copied successfully!');
      fetchData();
    } catch (err) {
      toast.error(err.message || 'Failed to copy previous budgets');
    } finally {
      setCopyingBudget(false);
    }
  };

  const handleDeleteBudget = async (id) => {
    const ok = await confirm({
      title: 'Delete this budget?',
      message: 'Category spending limit will be removed for this month.',
      confirmText: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/budget/${id}`);
      toast.success('Budget deleted');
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
      toast.success('Savings goal created');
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
      toast.success('Savings goal updated');
      fetchData();
    } catch (err) {
      toast.error(err.message || 'Failed to update goal');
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
      toast.success('Deposit added to goal!');
      triggerHeartBurst();
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteContribution = async (goalId, contribId) => {
    const ok = await confirm({
      title: 'Remove this deposit?',
      message: 'The goal total will be reduced accordingly.',
      confirmText: 'Remove',
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/goals/contributions/${contribId}`);
      toast.success('Deposit removed');
      fetchData();
    } catch (err) {
      toast.error(err.message || 'Failed to remove deposit');
    }
  };

  const handleDeleteGoal = async (goalId) => {
    const ok = await confirm({
      title: 'Delete savings goal?',
      message: 'This goal and its deposit history will be removed.',
      confirmText: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/finance/goals/${goalId}`);
      toast.success('Savings goal deleted');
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
    return new Date(y, m - 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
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
      toast.info('No transactions to export');
      return;
    }
    const headers = ['Date', 'Type', 'Split', 'Category', 'Amount', 'Paid By', 'Note'];
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      headers.join(','),
      ...rows.map((e) =>
        [
          formatDateStr(e.date),
          e.type,
          e.split_type || 'personal',
          e.category || '',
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
    toast.success(`Exported ${rows.length} transactions to CSV`);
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
      const currentMonthIndex = trendsList.findIndex(t => t.month === month);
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
          title: 'Budget Exceeded',
          badge: 'Over Budget',
          description: `Total expenses exceed your budgeted amount by ${formatRp(totalExpense - totalBudgeted)}.`,
          recommendation: 'Pause all non-essential purchases for the rest of the month and adjust category limits.'
        });
      } else if (budgetSpentPct > monthProgress + 15) {
        reviews.push({
          type: 'warning',
          icon: '⚡',
          title: 'High Spending Velocity',
          badge: 'Burn Rate Alert',
          description: `You have spent ${budgetSpentPct}% of your budget, but only ${monthProgress}% of the month has passed (${daysRemaining} days left).`,
          recommendation: `Recommended spending limit to finish within budget: ${formatRp(dailySafe)}/day.`
        });
      } else {
        reviews.push({
          type: 'good',
          icon: '🎯',
          title: 'Healthy Spending Pace',
          badge: 'On Track',
          description: `You have used ${budgetSpentPct}% of your budget while ${monthProgress}% of the month has elapsed. Excellent pacing!`,
          recommendation: `Safe daily spending allowance: ${formatRp(dailySafe)}/day.`
        });
      }
    }

    // 2. Zero-Based Budgeting Allocation Review
    if (totalIncome > 0) {
      if (unallocated > 0) {
        reviews.push({
          type: 'tip',
          icon: '💰',
          title: 'Unallocated Income',
          badge: 'ZBB Opportunity',
          description: `You have ${formatRp(unallocated)} of monthly income that has not been assigned a job yet.`,
          recommendation: 'In Zero-Based Budgeting, give every Rupiah a purpose by assigning this to a Savings Goal or Emergency Reserve.'
        });
      } else if (unallocated < 0) {
        reviews.push({
          type: 'warning',
          icon: '⚠️',
          title: 'Budget Exceeds Income',
          badge: 'Over-allocated',
          description: `Category budgets total ${formatRp(totalBudgeted)}, which is ${formatRp(Math.abs(unallocated))} higher than your actual income.`,
          recommendation: 'Reduce category budgets so that total allocations do not exceed your earnings.'
        });
      } else {
        reviews.push({
          type: 'good',
          icon: '✨',
          title: '100% Balanced Budget',
          badge: 'ZBB Achieved',
          description: 'Every single Rupiah of your income is assigned to a category budget! Zero money is leaking unaccounted.',
          recommendation: 'Stick to your category limits to maintain full financial control.'
        });
      }
    } else {
      reviews.push({
        type: 'tip',
        icon: '💵',
        title: 'Add Income to Enable Zero-Based Budgeting',
        badge: 'Setup Tip',
        description: 'Zero-Based Budgeting works by budgeting every Rupiah of your actual income down to zero.',
        recommendation: 'Record your monthly salary or earnings in Transactions to unlock full income-bound budgeting.'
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
          title: 'Food & Dining Optimization',
          badge: `${foodPct}% of Spent`,
          description: `Food & beverage accounts for ${formatRp(foodAmt)} (${foodPct}% of your total spending).`,
          recommendation: `Cooking at home or reducing 2 dining-out orders per week could save ~${formatRp(potentialSavings)} this month.`
        });
      }

      // Check Discretionary (Shopping & Entertainment)
      const discAmt = (catTotals['Shopping'] || 0) + (catTotals['Entertainment'] || 0) + (catTotals['Personal Items'] || 0);
      const discPct = Math.round((discAmt / totalExpense) * 100);
      if (discPct > 25 && discAmt > 300000) {
        reviews.push({
          type: 'tip',
          icon: '🛍️',
          title: 'Discretionary Spending Review',
          badge: `${discPct}% of Spent`,
          description: `Shopping & entertainment make up ${formatRp(discAmt)} (${discPct}% of total expenses).`,
          recommendation: 'Use the 48-hour rule: wait 2 full days before buying non-essential items to curb impulse spending.'
        });
      }

      // Check Bills & Utilities
      const billsAmt = (catTotals['Bills'] || 0) + (catTotals['Internet Bill'] || 0) + (catTotals['Electricity Bill'] || 0) + (catTotals['Water Bill'] || 0);
      if (billsAmt > 0) {
        reviews.push({
          type: 'tip',
          icon: '🧾',
          title: 'Recurring Bills & Utilities',
          badge: 'Fixed Costs',
          description: `Recurring bills and utilities total ${formatRp(billsAmt)}.`,
          recommendation: 'Audit active streaming subscriptions and turn off appliances when not in use.'
        });
      }
    }

    // 4. Month-over-Month Review
    if (monthComp.previousSpent > 0) {
      if (monthComp.isDecrease) {
        reviews.push({
          type: 'good',
          icon: '📉',
          title: 'Spending Down vs Last Month',
          badge: `${Math.abs(monthComp.diffPercent)}% Less`,
          description: `Great job! Spending is down ${Math.abs(monthComp.diffPercent)}% compared to the same period last month.`,
          recommendation: 'Direct any end-of-month surplus straight into your savings goals!'
        });
      } else if (monthComp.diffPercent > 20) {
        reviews.push({
          type: 'warning',
          icon: '📈',
          title: 'Spending Up vs Last Month',
          badge: `+${monthComp.diffPercent}% More`,
          description: `Spending has increased by ${monthComp.diffPercent}% compared to last month (${formatRp(monthComp.currentSpent)} vs ${formatRp(monthComp.previousSpent)}).`,
          recommendation: 'Review your largest transactions in Top Spending to identify what drove the sudden cost increase.'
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
        <p className="text-xs text-gray-500">Loading financial data...</p>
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
            <span className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">Net Balance</span>
            <button
              type="button"
              onClick={() => setHideBalance(!hideBalance)}
              className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors"
              aria-label={hideBalance ? 'Show amounts' : 'Hide amounts'}
            >
              {hideBalance ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="flex rounded-xl p-0.5 bg-black/35 border border-white/[0.08] text-xs">
            {[
              { id: 'personal', label: 'Personal' },
              { id: 'shared', label: 'Shared' },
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
              Couple Split Settlement
            </span>
            {Number(data.settlement.owedAmount) > 0 ? (
              <p className="text-sm text-zinc-200">
                <strong className="text-white">{data.settlement.debtorName}</strong> owes{' '}
                <strong className="text-white">{data.settlement.creditorName}</strong>{' '}
                <span className="font-bold" style={{ color: 'var(--color-accent)' }}>
                  {displayAmount(data.settlement.owedAmount)}
                </span>
              </p>
            ) : (
              <p className="text-sm font-medium text-emerald-400">
                All shared expenses are evenly settled.
              </p>
            )}
            <p className="text-[11px] text-zinc-500">
              Total shared expenses this month: {displayAmount(data.settlement.totalShared)}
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
              {settling ? 'Recording...' : 'Mark Settled'}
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
            <span>Prev</span>
          </button>
          <span className="font-bold text-zinc-100">{getMonthLabel()}</span>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            className="text-zinc-400 hover:text-white font-semibold p-1 inline-flex items-center gap-1"
          >
            <span>Next</span>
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
          { name: 'Expense', value: exp, color: '#fb7185' },
          { name: 'Saved', value: Math.max(0, inc - exp), color: '#34d399' }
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
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">Monthly Ratio</span>
                  <span className="badge text-[10px]">{savedPct}% Saved</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-zinc-400 flex items-center gap-1.5 text-[11px]">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      Expense ({expPct}%)
                    </span>
                    <span className="font-bold text-rose-400 block">{displayAmount(exp)}</span>
                  </div>
                  <div>
                    <span className="text-zinc-400 flex items-center gap-1.5 text-[11px]">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      Income left ({savedPct}%)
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
                  {selectedCategory ? selectedCategory : 'Transactions'}
                </span>
                {selectedCategory && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory(null)}
                    className="text-[11px] text-zinc-400 hover:text-white underline"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 text-[11px] text-zinc-400">
                <button type="button" onClick={() => toggleSort('date')} className="hover:text-white">
                  Date {sortField === 'date' && (sortDir === 'asc' ? '↑' : '↓')}
                </button>
                <span>•</span>
                <button type="button" onClick={() => toggleSort('amount')} className="hover:text-white">
                  Amount {sortField === 'amount' && (sortDir === 'asc' ? '↑' : '↓')}
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-white/15 text-zinc-200 font-medium transition-colors"
                  title="Export filtered transactions as CSV"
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
                placeholder="Search category, note, or payer..."
                className="input-field text-xs py-2 flex-1"
              />
              <div className="flex items-center gap-1.5">
                {['all', 'expense', 'income'].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTxTypeFilter(t)}
                    className={`px-3 py-2 rounded-xl text-[11px] font-semibold capitalize transition-colors ${
                      txTypeFilter === t ? 'bg-white text-black' : 'bg-white/[0.06] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
                {uniquePayers.length > 1 && (
                  <select
                    value={txPayerFilter}
                    onChange={(e) => setTxPayerFilter(e.target.value)}
                    className="input-field text-[11px] py-2 w-auto"
                  >
                    <option value="all">All Payers</option>
                    {uniquePayers.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {sortedEntries().length === 0 ? (
              <div className="py-10 text-center text-zinc-500 text-xs">
                No transactions recorded for this period.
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
                          <span className="font-semibold text-xs text-white truncate">{entry.category}</span>
                          {entry.split_type === 'shared' && (
                            <span className="text-[10px] px-1.5 py-0.5 bg-white/[0.08] text-zinc-300 rounded-md font-medium shrink-0">
                              Shared
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500 truncate">
                          {entry.note || (entry.type === 'income' ? 'Income' : 'Expense')} • {formatDateStr(entry.date)}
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
                          aria-label="Edit entry"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(entry.id)}
                          className="p-2 rounded-lg bg-rose-500/10 sm:bg-transparent hover:bg-rose-500/20 text-rose-400 transition-all"
                          aria-label="Delete entry"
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
        <InvestmentVault
          investmentsData={investmentsData}
          hideBalance={hideBalance}
          onRefresh={fetchData}
          onCelebrate={triggerHeartBurst}
        />
      )}

      {/* ───────────────────────────────────────────────────────────── */}
      {/* TAB 2: PLANNING */}
      {/* ───────────────────────────────────────────────────────────── */}
      {activeTab === 'planning' && (
        <div className="space-y-4">
          
          {/* Zero-Based Budgeting (ZBB) Card */}
          <div className="app-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/5 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">Zero-Based Budgeting</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-gray-300 font-medium">
                    Every Rupiah has a job
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Allocate 100% of your income to category budgets until unallocated is IDR 0.
                </p>
              </div>

              <div>
                {Number(data?.summary?.totalIncome || 0) === 0 ? (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-gray-500/20 text-gray-300 border border-gray-500/30 flex items-center gap-1.5">
                    <span>⚪</span> No Income Recorded
                  </span>
                ) : Number(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0))) === 0 ? (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5">
                    <span>✓</span> Balanced (Goal Met: IDR 0 Left)
                  </span>
                ) : Number(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0))) > 0 ? (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5">
                    <span>⏳</span> {displayAmount(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0)))} Left to Allocate
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1.5">
                    <span>⚠️</span> Over-allocated by {displayAmount(Math.abs(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0))))}
                  </span>
                )}
              </div>
            </div>

            {/* Visual Allocation Bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-gray-400">
                <span>Income Allocation</span>
                <span className="font-semibold text-white">
                  {Number(data?.summary?.totalIncome || 0) > 0 
                    ? Math.min(100, Math.round((Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0) / Number(data?.summary?.totalIncome || 1)) * 100)) 
                    : 0}% Allocated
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
                      title={`${b.category}: ${displayAmount(b.amount)} (${Math.round(catShare)}%)`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 text-xs pt-1">
              <div className="bg-white/[0.02] rounded-xl p-3 border border-white/5 min-w-0 overflow-hidden">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider block mb-0.5 truncate">Total Income</span>
                <span className="text-xs sm:text-sm font-bold text-emerald-400 tabular-nums block break-words">{displayAmount(data?.summary?.totalIncome || 0)}</span>
              </div>
              <div className="bg-white/[0.02] rounded-xl p-3 border border-white/5 min-w-0 overflow-hidden">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider block mb-0.5 truncate">Total Budgeted</span>
                <span className="text-xs sm:text-sm font-bold text-white tabular-nums block break-words">{displayAmount(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0)}</span>
              </div>
              <div className="bg-white/[0.02] rounded-xl p-3 border border-white/5 min-w-0 overflow-hidden">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider block mb-0.5 truncate">Left to Allocate</span>
                <span className={`text-xs sm:text-sm font-bold tabular-nums block break-words ${
                  (data?.zeroBasedBudget?.unallocated ?? 0) === 0 ? 'text-emerald-400' : ((data?.zeroBasedBudget?.unallocated ?? 0) > 0 ? 'text-amber-300' : 'text-rose-400')
                }`}>
                  {displayAmount(data?.zeroBasedBudget?.unallocated ?? (Number(data?.summary?.totalIncome || 0) - Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0)))}
                </span>
              </div>
              <div className="bg-white/[0.02] rounded-xl p-3 border border-white/5 min-w-0 overflow-hidden">
                <span className="text-[10px] text-gray-400 uppercase tracking-wider block mb-0.5 truncate">Remaining to Spend</span>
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
                    <span className="text-gray-300 font-medium">Daily Safe-to-Spend:</span>
                    <span className="text-gray-500 ml-1.5 text-[11px]">({pacingInfo.daysRemaining} days left)</span>
                  </div>
                </div>
                <span className="font-bold text-white text-xs sm:text-sm tabular-nums whitespace-nowrap">
                  {displayAmount(Math.max(0, Math.floor((Number(data?.zeroBasedBudget?.totalBudgeted || data?.budget || 0) - Number(data?.summary?.totalExpense || 0)) / pacingInfo.daysRemaining)))} / day
                </span>
              </div>
            )}
          </div>

          {/* Category Budgets */}
          <div className="app-card p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <div>
                <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Category Budgets</span>
                <p className="text-[10px] text-gray-500">Set limits bounded by your total monthly income</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPreviousBudget}
                  disabled={copyingBudget}
                  className="text-xs text-gray-400 hover:text-white transition-colors"
                  title="Copy category budgets from the previous month"
                >
                  {copyingBudget ? 'Copying...' : '↻ Copy Last Month'}
                </button>
                <span className="text-gray-600">•</span>
                <button
                  onClick={() => { setShowBudgetForm(!showBudgetForm); setBudgetError(''); }}
                  className="text-xs text-white font-medium hover:underline"
                >
                  {showBudgetForm ? 'Cancel' : '+ Add Budget'}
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

              return (
                <form onSubmit={handleSetBudget} className="p-3.5 bg-white/[0.02] rounded-xl border border-white/5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-gray-400 block mb-1">Expense Category</label>
                      <select
                        value={budgetCategory}
                        onChange={(e) => { setBudgetCategory(e.target.value); setBudgetError(''); }}
                        className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-white/30"
                      >
                        {EXPENSE_CATEGORIES.map(cat => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] text-gray-400 block mb-1">
                        Budget Limit (IDR)
                        <span className="text-gray-500 font-normal ml-1">
                          (Max available: {displayAmount(maxAvailableForCat)})
                        </span>
                      </label>
                      <input
                        type="number"
                        value={budgetInput}
                        onChange={(e) => { setBudgetInput(e.target.value); setBudgetError(''); }}
                        placeholder={`e.g. ${maxAvailableForCat > 0 ? maxAvailableForCat : 1000000}`}
                        className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white font-semibold focus:outline-none focus:border-white/30"
                        min="1"
                        max={maxAvailableForCat > 0 ? maxAvailableForCat : undefined}
                        required
                      />
                    </div>
                  </div>

                  {/* Dynamic allocation capacity overview */}
                  <div className="flex flex-wrap items-center justify-between text-[11px] px-1 text-gray-400">
                    <span>Monthly Income: <strong className="text-emerald-400">{displayAmount(totalIncomeAmt)}</strong></span>
                    <span>Other Budgets: <strong className="text-white">{displayAmount(otherBudgetsTotal)}</strong></span>
                    <span>Max for {budgetCategory}: <strong className="text-white">{displayAmount(maxAvailableForCat)}</strong></span>
                  </div>

                  {isOverLimit && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                      ⚠️ Total budget cannot exceed your income ({displayAmount(totalIncomeAmt)}). You can allocate at most {displayAmount(maxAvailableForCat)} for {budgetCategory}.
                    </div>
                  )}

                  {totalIncomeAmt === 0 && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
                      ⚠️ No income recorded yet for this month. Please record your income (Salary, Bonus) in Transactions first.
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
                    Save Budget
                  </button>
                </form>
              );
            })()}

            {data?.budgetList?.length === 0 ? (
              <p className="text-center py-4 text-xs text-gray-500">No category budgets set for this month.</p>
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
                          <span className="font-medium text-white">{b.category}</span>
                          {isOver && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-rose-500/20 text-rose-300 rounded font-semibold">
                              Overbudget
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <span className={isOver ? 'text-rose-400 font-semibold' : 'text-gray-400'}>
                            {displayAmount(spent)} / {displayAmount(b.amount)}
                          </span>
                          <button onClick={() => handleDeleteBudget(b.id)} className="text-red-400 hover:text-red-300 ml-1" title="Delete budget">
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
              <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Savings Goals</span>
              <button
                onClick={() => setShowGoalForm(!showGoalForm)}
                className="text-xs text-white font-medium hover:underline"
              >
                {showGoalForm ? 'Cancel' : '+ New Goal'}
              </button>
            </div>

            {showGoalForm && (
              <form onSubmit={handleCreateGoal} className="p-3 bg-white/[0.02] rounded-xl border border-white/5 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={goalInput.title}
                    onChange={(e) => setGoalInput({ ...goalInput, title: e.target.value })}
                    placeholder="Goal title (e.g. Wedding, Travel)"
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
                    required
                  />
                  <input
                    type="number"
                    value={goalInput.target_amount}
                    onChange={(e) => setGoalInput({ ...goalInput, target_amount: e.target.value })}
                    placeholder="Target amount (IDR)"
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
                  Create Goal
                </button>
              </form>
            )}

            {goals.length === 0 ? (
              <p className="text-center py-4 text-xs text-gray-500">No savings goals created.</p>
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
                              Target: {formatDateStr(goal.deadline)}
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
                            + Deposit
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedGoalHistoryId(isHistoryOpen ? null : goal.id)}
                            className="text-zinc-400 hover:text-white text-[11px]"
                          >
                            History ({historyList.length})
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditGoal(goal)}
                            className="text-zinc-400 hover:text-white text-[11px]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteGoal(goal.id)}
                            className="text-red-400 hover:text-red-300 text-[11px]"
                          >
                            Delete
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
                              placeholder="Amount (IDR)"
                              className="w-full bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                              min="1"
                              required
                            />
                            <select
                              value={contributeInput.instrument}
                              onChange={(e) => setContributeInput({ ...contributeInput, instrument: e.target.value })}
                              className="w-full bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white"
                            >
                              {INSTRUMENTS.map((inst) => (
                                <option key={inst} value={inst}>{inst}</option>
                              ))}
                            </select>
                          </div>
                          <button type="submit" className="w-full py-1.5 bg-white text-black font-semibold text-xs rounded-lg">
                            Save Deposit
                          </button>
                        </form>
                      )}

                      {isHistoryOpen && (
                        <div className="pt-2 border-t border-white/5 space-y-1.5 max-h-44 overflow-y-auto">
                          {historyList.length === 0 ? (
                            <p className="text-[11px] text-zinc-500 text-center py-2">No deposits yet.</p>
                          ) : (
                            historyList.map((h) => (
                              <div key={h.id} className="flex items-center justify-between text-[11px] bg-black/30 px-2.5 py-1.5 rounded-lg">
                                <div className="min-w-0">
                                  <p className="text-zinc-200 font-medium truncate">
                                    {displayAmount(h.amount)} <span className="text-zinc-500">• {h.instrument || 'Cash'}</span>
                                  </p>
                                  <p className="text-[10px] text-zinc-500">
                                    {h.display_name || h.username} • {formatDateStr(h.created_at)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteContribution(goal.id, h.id)}
                                  className="text-red-400 hover:text-red-300 px-1.5 py-0.5 text-xs"
                                  title="Remove deposit"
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
                <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Recurring Bills</span>
                <p className="text-[10px] text-gray-500">1-tap record monthly rent, internet, subscriptions</p>
              </div>
              <button
                type="button"
                onClick={() => setShowRecurringForm((v) => !v)}
                className="text-xs text-white font-medium hover:underline"
              >
                {showRecurringForm ? 'Cancel' : '+ Add Bill'}
              </button>
            </div>

            {showRecurringForm && (
              <form onSubmit={handleCreateRecurring} className="p-3 bg-white/[0.02] rounded-xl border border-white/5 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={recurringInput.title}
                    onChange={(e) => setRecurringInput({ ...recurringInput, title: e.target.value })}
                    placeholder="Bill name (e.g. WiFi, Netflix, Kost)"
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
                    required
                  />
                  <input
                    type="number"
                    value={recurringInput.amount}
                    onChange={(e) => setRecurringInput({ ...recurringInput, amount: e.target.value })}
                    placeholder="Amount (IDR)"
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
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="1"
                      max="31"
                      value={recurringInput.due_day}
                      onChange={(e) => setRecurringInput({ ...recurringInput, due_day: e.target.value })}
                      placeholder="Due day (1-31)"
                      className="w-full bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    />
                    <select
                      value={recurringInput.split_type}
                      onChange={(e) => setRecurringInput({ ...recurringInput, split_type: e.target.value })}
                      className="w-full bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="shared">Shared</option>
                      <option value="personal">Personal</option>
                    </select>
                  </div>
                </div>
                <button type="submit" className="w-full py-1.5 bg-white text-black font-semibold rounded-lg text-xs">
                  Save Recurring Bill
                </button>
              </form>
            )}

            {recurring.length === 0 ? (
              <p className="text-center py-4 text-xs text-gray-500">No recurring bills saved yet.</p>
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
                              Day {item.due_day}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            {displayAmount(item.amount)} • {item.category} • {item.split_type}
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
                          {alreadyRecorded ? '✓ Recorded' : 'Record'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRecurring(item.id)}
                          className="p-1.5 text-red-400 hover:text-red-300 rounded-lg hover:bg-red-500/10"
                          title="Delete recurring bill"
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
      {activeTab === 'reports' && (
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
                <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Category Breakdown</span>
                <p className="text-[10px] text-gray-500">Tap any pie slice to inspect detailed expenses</p>
              </div>
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="text-xs text-gray-400 hover:text-white underline"
                >
                  Clear Selection
                </button>
              )}
            </div>
            
            {(!data?.charts?.categoryBreakdown || data.charts.categoryBreakdown.length === 0) ? (
              <p className="text-center py-6 text-xs text-gray-500">No expense breakdown data available.</p>
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.charts.categoryBreakdown}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      paddingAngle={3}
                      dataKey="value"
                      onClick={(entry) => setSelectedCategory(selectedCategory === entry.name ? null : entry.name)}
                      className="cursor-pointer"
                    >
                      {data.charts.categoryBreakdown.map((entry, index) => (
                        <Cell 
                          key={`cell-${index}`} 
                          fill={getCategoryColor(entry.name)} 
                          className="cursor-pointer hover:opacity-85 transition-opacity"
                          stroke={selectedCategory === entry.name ? '#ffffff' : 'none'}
                          strokeWidth={selectedCategory === entry.name ? 2 : 0}
                        />
                      ))}
                    </Pie>
                    <Tooltip 
                      formatter={(val) => [formatRp(val), 'Amount']}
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
                        <h3 className="font-bold text-base text-white">{selectedCategory}</h3>
                        <span 
                          className="text-[10px] px-2.5 py-0.5 rounded-full font-bold text-white shadow-sm"
                          style={{ backgroundColor: getCategoryColor(selectedCategory) }}
                        >
                          {catPercentage}% of Expenses
                        </span>
                      </div>
                      <p className="text-xs text-gray-300 mt-0.5">
                        {catTransactions.length} transaction{catTransactions.length !== 1 ? 's' : ''} in {getMonthLabel()}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedCategory(null)}
                    className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors shadow-sm"
                  >
                    ✕ Close Details
                  </button>
                </div>

                {/* Spending vs Category Budget Comparison Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-black/50 rounded-xl p-3.5 border border-white/15">
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">Total Spent</span>
                    <span className="text-base font-bold text-rose-400">{displayAmount(catSpent)}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">Category Budget</span>
                    <span className="text-base font-bold text-white">
                      {catBudget > 0 ? displayAmount(catBudget) : 'Not Budgeted'}
                    </span>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">Budget Status</span>
                    {catBudget > 0 ? (
                      isOverBudget ? (
                        <span className="text-xs font-bold text-rose-400 block mt-0.5">
                          ⚠️ Over by {displayAmount(catSpent - catBudget)}
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-emerald-400 block mt-0.5">
                          ✓ {displayAmount(catBudget - catSpent)} left
                        </span>
                      )
                    ) : (
                      <span className="text-xs text-gray-400 block mt-0.5">No limit set</span>
                    )}
                  </div>
                </div>

                {/* Budget Progress Bar */}
                {catBudget > 0 && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-gray-300">
                      <span>Budget Usage</span>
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
                    Recorded Transactions
                  </span>
                  {catTransactions.length === 0 ? (
                    <p className="text-xs text-gray-400 py-3 text-center">No transactions recorded for this category.</p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto divide-y divide-white/15 rounded-xl bg-black/40 border border-white/15 px-3">
                      {catTransactions.map(t => (
                        <div key={t.id} className="py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-semibold text-white text-xs">{t.note || selectedCategory}</p>
                            <p className="text-[11px] text-gray-300 font-medium">{formatDateStr(t.date)} • {t.display_name || t.username}</p>
                          </div>
                          <span className="font-bold text-rose-300 text-xs">
                            - {displayAmount(t.amount)}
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
              <span className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Income vs Expense Trend</span>
              
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData.trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                    <XAxis dataKey="month" stroke="#666" fontSize={10} />
                    <YAxis stroke="#666" fontSize={10} tickFormatter={(v) => `${v/1000000}M`} />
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
                    <Bar dataKey="income" fill="#10b981" name="Income" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expense" fill="#f43f5e" name="Expense" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

        </div>
      )}

      {/* Edit Entry Modal */}
      {editingEntryId && (
        <div className="modal-overlay" onClick={() => setEditingEntryId(null)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">Edit Transaction</h3>
              <button
                type="button"
                onClick={() => setEditingEntryId(null)}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEditEntry} className="space-y-3">
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">Amount (IDR)</label>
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
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Category</label>
                  <input
                    type="text"
                    value={editEntryInput.category}
                    onChange={(e) => setEditEntryInput({ ...editEntryInput, category: e.target.value })}
                    className="input-field text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Date</label>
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
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">Note</label>
                <input
                  type="text"
                  value={editEntryInput.note}
                  onChange={(e) => setEditEntryInput({ ...editEntryInput, note: e.target.value })}
                  className="input-field text-xs"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button type="button" onClick={() => setEditingEntryId(null)} className="btn-secondary flex-1 text-xs">
                  Cancel
                </button>
                <button type="submit" className="btn-primary flex-1 text-xs">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Savings Goal Modal */}
      {editingGoalId && (
        <div className="modal-overlay" onClick={() => setEditingGoalId(null)}>
          <div className="modal-sheet space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="font-bold text-base text-white">Edit Savings Goal</h3>
              <button
                type="button"
                onClick={() => setEditingGoalId(null)}
                className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateGoal} className="space-y-3">
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">Goal Title</label>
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
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Target Amount (IDR)</label>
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
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Target Date</label>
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
                  Cancel
                </button>
                <button type="submit" className="btn-primary flex-1 text-xs">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Smart Receipt Scanner Modal */}
      <ReceiptScannerModal
        isOpen={showScannerModal}
        defaultSplitType={view === 'shared' ? 'shared' : 'personal'}
        onClose={() => setShowScannerModal(false)}
        onEntrySaved={() => {
          fetchData();
        }}
      />

      <WeeklyReportModal isOpen={showWeeklyReport} onClose={() => setShowWeeklyReport(false)} />

    </div>
  );
}
