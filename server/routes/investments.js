const express = require('express');
const { body, param, validationResult } = require('express-validator');
const { getDb } = require('../db/connection');
const { authenticateToken } = require('../middleware/auth');
const { aiChatLimiter } = require('../middleware/rateLimit');

const router = express.Router();
router.use(authenticateToken);

const VALID_ASSET_TYPES = ['mutual_fund', 'gold', 'stock', 'crypto', 'deposit', 'other'];

function formatRp(n) {
  return `Rp ${Math.round(Number(n || 0)).toLocaleString('id-ID')}`;
}

async function fetchJsonWithTimeout(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'OurSpace/2.1' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Fetch live USD->IDR exchange rate
async function fetchUsdToIdr() {
  try {
    const data = await fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD', 5000);
    if (data?.rates?.IDR) return Number(data.rates.IDR);
  } catch { /* fallback */ }
  return 16200;
}

// Fetch live price in IDR per unit for gold (gram), Indonesian/US stocks (ticker), or crypto (coingecko id / symbol)
async function fetchLiveUnitPriceIdr(assetType, ticker) {
  const sym = String(ticker || '').trim().toUpperCase();

  if (assetType === 'gold') {
    // Yahoo Finance GC=F (USD/oz) -> convert to IDR/gram (1 troy oz = 31.1035 g)
    try {
      const [yf, usdIdr] = await Promise.all([
        fetchJsonWithTimeout('https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1d&range=1d', 5000),
        fetchUsdToIdr()
      ]);
      const priceUsdOz = yf?.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (priceUsdOz && usdIdr) {
        return Math.round((priceUsdOz / 31.1035) * usdIdr);
      }
    } catch { /* ignore */ }
    return null;
  }

  if (assetType === 'stock' && sym) {
    // Auto-append .JK for 4-letter Indonesian stocks if no dot present
    const yahooSym = sym.includes('.') ? sym : (sym.length === 4 ? `${sym}.JK` : sym);
    try {
      const yf = await fetchJsonWithTimeout(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=1d&range=1d`,
        5000
      );
      const meta = yf?.chart?.result?.[0]?.meta;
      if (meta?.regularMarketPrice) {
        if (meta.currency === 'IDR') return Math.round(meta.regularMarketPrice);
        const usdIdr = await fetchUsdToIdr();
        return Math.round(meta.regularMarketPrice * usdIdr);
      }
    } catch { /* ignore */ }
    return null;
  }

  if (assetType === 'crypto' && sym) {
    const coinMap = {
      BTC: 'bitcoin',
      ETH: 'ethereum',
      SOL: 'solana',
      USDT: 'tether',
      BNB: 'binancecoin',
      XRP: 'ripple',
      ADA: 'cardano',
      DOGE: 'dogecoin'
    };
    const coinId = coinMap[sym] || sym.toLowerCase();
    try {
      const cg = await fetchJsonWithTimeout(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coinId)}&vs_currencies=idr`,
        5000
      );
      if (cg?.[coinId]?.idr) return Math.round(cg[coinId].idr);
    } catch { /* ignore */ }
    return null;
  }

  return null;
}

// GET /api/investments — List all couple investment pockets + summary
router.get('/', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(`
      SELECT
        i.*,
        u.username,
        u.display_name,
        u.avatar
      FROM investments i
      JOIN users u ON i.user_id = u.id
      ORDER BY i.current_value DESC, i.updated_at DESC
    `);

    const investments = rows.map((r) => ({
      ...r,
      units: Number(r.units || 0),
      invested_amount: Number(r.invested_amount || 0),
      current_value: Number(r.current_value || 0),
      gain: Number(r.current_value || 0) - Number(r.invested_amount || 0),
      gain_pct:
        Number(r.invested_amount || 0) > 0
          ? Number((((Number(r.current_value || 0) - Number(r.invested_amount || 0)) / Number(r.invested_amount)) * 100).toFixed(2))
          : 0
    }));

    const totalValue = investments.reduce((s, i) => s + i.current_value, 0);
    const totalInvested = investments.reduce((s, i) => s + i.invested_amount, 0);
    const totalGain = totalValue - totalInvested;
    const gainPct = totalInvested > 0 ? Number(((totalGain / totalInvested) * 100).toFixed(2)) : 0;
    const weddingAllocatedValue = investments
      .filter((i) => i.include_in_wedding)
      .reduce((s, i) => s + i.current_value, 0);

    // Platform breakdown
    const platformMap = {};
    for (const inv of investments) {
      const p = inv.platform || 'Other';
      platformMap[p] = (platformMap[p] || 0) + inv.current_value;
    }
    const byPlatform = Object.entries(platformMap)
      .map(([name, value]) => ({
        name,
        value,
        percentage: totalValue > 0 ? Math.round((value / totalValue) * 100) : 0
      }))
      .sort((a, b) => b.value - a.value);

    res.json({
      investments,
      summary: {
        totalValue,
        totalInvested,
        totalGain,
        gainPct,
        weddingAllocatedValue,
        count: investments.length,
        byPlatform
      }
    });
  } catch (err) {
    console.error('Get investments error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/investments — Add investment pocket
router.post(
  '/',
  [
    body('platform').trim().notEmpty().withMessage('Platform is required'),
    body('name').trim().notEmpty().withMessage('Investment name is required'),
    body('asset_type').optional().isIn(VALID_ASSET_TYPES),
    body('current_value').isInt({ min: 0 }).withMessage('Current value must be 0 or greater')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const {
        platform,
        name,
        asset_type = 'mutual_fund',
        ticker = null,
        units = 0,
        invested_amount,
        current_value,
        include_in_wedding = true,
        notes = ''
      } = req.body;

      const curVal = Math.max(0, parseInt(current_value, 10) || 0);
      const invAmt = invested_amount !== undefined && invested_amount !== '' && invested_amount !== null
        ? Math.max(0, parseInt(invested_amount, 10) || 0)
        : curVal;

      const { rows } = await db.query(
        `INSERT INTO investments (user_id, platform, name, asset_type, ticker, units, invested_amount, current_value, include_in_wedding, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          req.user.id,
          platform.trim(),
          name.trim(),
          asset_type,
          ticker ? String(ticker).trim().toUpperCase() : null,
          Number(units) || 0,
          invAmt,
          curVal,
          Boolean(include_in_wedding),
          String(notes || '').trim()
        ]
      );

      res.status(201).json({ investment: rows[0] });
    } catch (err) {
      console.error('Create investment error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// PUT /api/investments/:id — Update investment pocket / balance
router.put(
  '/:id',
  [param('id').isInt().toInt()],
  async (req, res) => {
    try {
      const db = getDb();
      const { rows: existingRows } = await db.query('SELECT * FROM investments WHERE id = $1', [req.params.id]);
      const existing = existingRows[0];
      if (!existing) return res.status(404).json({ error: 'Investment not found' });

      const platform = req.body.platform !== undefined ? String(req.body.platform).trim() : existing.platform;
      const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
      const asset_type = req.body.asset_type && VALID_ASSET_TYPES.includes(req.body.asset_type) ? req.body.asset_type : existing.asset_type;
      const ticker = req.body.ticker !== undefined ? (req.body.ticker ? String(req.body.ticker).trim().toUpperCase() : null) : existing.ticker;
      const units = req.body.units !== undefined ? Number(req.body.units) || 0 : Number(existing.units);
      const invested_amount = req.body.invested_amount !== undefined ? Math.max(0, parseInt(req.body.invested_amount, 10) || 0) : Number(existing.invested_amount);
      const current_value = req.body.current_value !== undefined ? Math.max(0, parseInt(req.body.current_value, 10) || 0) : Number(existing.current_value);
      const include_in_wedding = req.body.include_in_wedding !== undefined ? Boolean(req.body.include_in_wedding) : existing.include_in_wedding;
      const notes = req.body.notes !== undefined ? String(req.body.notes).trim() : existing.notes;

      const { rows } = await db.query(
        `UPDATE investments
         SET platform = $1, name = $2, asset_type = $3, ticker = $4, units = $5,
             invested_amount = $6, current_value = $7, include_in_wedding = $8, notes = $9, updated_at = NOW()
         WHERE id = $10
         RETURNING *`,
        [platform, name, asset_type, ticker, units, invested_amount, current_value, include_in_wedding, notes, req.params.id]
      );

      res.json({ investment: rows[0] });
    } catch (err) {
      console.error('Update investment error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

// DELETE /api/investments/:id
router.delete('/:id', [param('id').isInt().toInt()], async (req, res) => {
  try {
    const db = getDb();
    const result = await db.query('DELETE FROM investments WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Investment not found' });
    res.json({ message: 'Investment removed' });
  } catch (err) {
    console.error('Delete investment error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/investments/sync-prices — Refresh live market prices for gold/stock/crypto pockets that have units > 0
router.post('/sync-prices', async (req, res) => {
  try {
    const db = getDb();
    const { rows } = await db.query(
      "SELECT * FROM investments WHERE asset_type IN ('gold', 'stock', 'crypto') AND units > 0"
    );

    const updated = [];
    for (const inv of rows) {
      const unitPrice = await fetchLiveUnitPriceIdr(inv.asset_type, inv.ticker);
      if (unitPrice && unitPrice > 0) {
        const newVal = Math.round(unitPrice * Number(inv.units));
        await db.query(
          'UPDATE investments SET current_value = $1, updated_at = NOW() WHERE id = $2',
          [newVal, inv.id]
        );
        updated.push({ id: inv.id, name: inv.name, unitPrice, newValue: newVal });
      }
    }

    res.json({
      syncedCount: updated.length,
      totalEligible: rows.length,
      updated
    });
  } catch (err) {
    console.error('Sync prices error:', err);
    res.status(500).json({ error: 'Could not sync live market prices right now' });
  }
});

// GET /api/investments/ai-insights — Hybrid AI Financial & Marriage Coach (Gemini + Built-in Smart Fallback)
router.get('/ai-insights', async (req, res) => {
  try {
    const db = getDb();
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const [
      monthEntriesRes,
      investmentsRes,
      goalsRes,
      weddingSettingsRes,
      vendorsRes,
      tasksRes
    ] = await Promise.all([
      db.query("SELECT type, category, amount, split_type FROM finance_entries WHERE date LIKE $1", [`${currentMonth}%`]),
      db.query('SELECT platform, name, asset_type, invested_amount, current_value, include_in_wedding FROM investments'),
      db.query('SELECT id, title, target_amount, current_amount FROM finance_goals'),
      db.query('SELECT * FROM wedding_settings LIMIT 1'),
      db.query("SELECT status, total_price, paid_amount FROM wedding_vendors WHERE status != 'cancelled'"),
      db.query('SELECT is_completed FROM wedding_tasks')
    ]);

    const entries = monthEntriesRes.rows;
    const totalIncome = entries.filter((e) => e.type === 'income').reduce((s, e) => s + Number(e.amount || 0), 0);
    const totalExpense = entries.filter((e) => e.type === 'expense').reduce((s, e) => s + Number(e.amount || 0), 0);
    const monthlyNetSavings = Math.max(0, totalIncome - totalExpense);
    const savingsRatePct = totalIncome > 0 ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100) : 0;

    // Top expense category
    const catMap = {};
    entries.filter((e) => e.type === 'expense').forEach((e) => {
      catMap[e.category || 'Other'] = (catMap[e.category || 'Other'] || 0) + Number(e.amount || 0);
    });
    const topCategory = Object.entries(catMap).sort((a, b) => b[1] - a[1])[0] || null;

    // Investments
    const investments = investmentsRes.rows;
    const totalInvested = investments.reduce((s, i) => s + Number(i.invested_amount || 0), 0);
    const totalInvestmentValue = investments.reduce((s, i) => s + Number(i.current_value || 0), 0);
    const weddingInvestmentValue = investments.filter((i) => i.include_in_wedding).reduce((s, i) => s + Number(i.current_value || 0), 0);

    // Wedding metrics
    const settings = weddingSettingsRes.rows[0] || {};
    const linkedGoal = goalsRes.rows.find((g) => g.id === settings.linked_goal_id);
    const goalSaved = linkedGoal ? Number(linkedGoal.current_amount || 0) : 0;
    const combinedWeddingFund = goalSaved + weddingInvestmentValue;
    const targetBudget = Number(settings.target_budget || 0);
    const weddingGap = Math.max(0, targetBudget - combinedWeddingFund);

    let monthsRemaining = null;
    if (settings.wedding_date) {
      const diffDays = Math.ceil((new Date(`${settings.wedding_date}T00:00:00`) - now) / (1000 * 60 * 60 * 24));
      monthsRemaining = Math.max(1, Math.ceil(diffDays / 30));
    }
    const monthlyNeededForWedding = monthsRemaining && weddingGap > 0 ? Math.ceil(weddingGap / monthsRemaining) : 0;

    const vendorsCommitted = vendorsRes.rows.reduce((s, v) => s + Number(v.total_price || 0), 0);
    const tasksTotal = tasksRes.rows.length;
    const tasksDone = tasksRes.rows.filter((t) => t.is_completed).length;

    // Compute Couple Financial Health Score (0-100)
    let score = 45;
    if (savingsRatePct >= 30) score += 20;
    else if (savingsRatePct >= 15) score += 12;
    else if (savingsRatePct > 0) score += 5;

    if (totalInvestmentValue > 0) score += 15;
    if (targetBudget > 0) {
      const fundPct = Math.min(1, combinedWeddingFund / targetBudget);
      score += Math.round(fundPct * 20);
    } else if (goalSaved > 0) {
      score += 10;
    }
    score = Math.min(100, Math.max(15, score));

    // Built-in Smart Couple Recommendations
    const tips = [];
    if (targetBudget > 0 && weddingGap > 0 && monthsRemaining) {
      if (monthlyNetSavings >= monthlyNeededForWedding && monthlyNetSavings > 0) {
        tips.push({
          title: 'Wedding Target On Track',
          tone: 'positive',
          detail: `Your current monthly surplus (${formatRp(monthlyNetSavings)}) covers the ${formatRp(monthlyNeededForWedding)}/mo needed to hit ${formatRp(targetBudget)} in ${monthsRemaining} months. Keep auto-investing into low-risk RDPU/Obligasi on Bibit or Bareksa!`
        });
      } else {
        const shortfall = Math.max(0, monthlyNeededForWedding - monthlyNetSavings);
        tips.push({
          title: 'Boost Monthly Wedding Savings',
          tone: 'warning',
          detail: `To reach ${formatRp(targetBudget)} in ${monthsRemaining} months, you need ${formatRp(monthlyNeededForWedding)}/mo (${formatRp(Math.ceil(monthlyNeededForWedding / 2))} each at 50/50). Right now you need about ${formatRp(shortfall)}/mo more in savings or extra income.`
        });
      }
    } else if (targetBudget === 0) {
      tips.push({
        title: 'Set Your Wedding Budget Target',
        tone: 'info',
        detail: 'Open Wedding Hub → Plan Settings to set your target wedding date and budget so our AI coach can calculate your exact monthly saving roadmap.'
      });
    }

    if (totalInvestmentValue === 0) {
      tips.push({
        title: 'Put Your Wedding Fund to Work',
        tone: 'info',
        detail: 'Add your Bibit, Bareksa, Gold, or Deposito pockets in the Investment Vault. Even a conservative 5–6% p.a. money-market fund (RDPU) helps your wedding savings grow safely while staying liquid.'
      });
    } else {
      const gain = totalInvestmentValue - totalInvested;
      tips.push({
        title: 'Investment Portfolio Contribution',
        tone: gain >= 0 ? 'positive' : 'warning',
        detail: `Your combined investments are worth ${formatRp(totalInvestmentValue)} (${gain >= 0 ? '+' : ''}${formatRp(gain)} return), with ${formatRp(weddingInvestmentValue)} linked directly toward your wedding fund.`
      });
    }

    if (topCategory && totalExpense > 0) {
      const topPct = Math.round((topCategory[1] / totalExpense) * 100);
      if (topPct >= 30) {
        tips.push({
          title: `Watch ${topCategory[0]} Spending`,
          tone: 'warning',
          detail: `${topCategory[0]} makes up ${topPct}% (${formatRp(topCategory[1])}) of this month's expenses. Trimming just 15% frees up ${formatRp(Math.round(topCategory[1] * 0.15))}/mo directly for your wedding fund.`
        });
      }
    }

    if (vendorsCommitted > targetBudget && targetBudget > 0) {
      tips.push({
        title: 'Vendor Commitments Exceed Budget',
        tone: 'warning',
        detail: `Booked vendors total ${formatRp(vendorsCommitted)}, which is ${formatRp(vendorsCommitted - targetBudget)} above your target budget. Review vendor packages or adjust your budget ceiling.`
      });
    }

    let summaryHeadline =
      score >= 80
        ? 'You two are in awesome financial shape for your wedding journey.'
        : score >= 60
        ? 'Steady progress! A few small tweaks will get you to your wedding goal even faster.'
        : 'Great start building awareness together — let’s tighten spending and grow your wedding vault.';

    let aiPowered = false;

    // Optional Gemini AI upgrade when GEMINI_API_KEY is configured in cPanel .env
    if (process.env.GEMINI_API_KEY && process.env.NODE_ENV !== 'test') {
      try {
        const prompt = `You are a warm, encouraging financial coach for an Indonesian couple preparing to get married.
Given their live snapshot:
- Monthly Income: ${formatRp(totalIncome)}, Monthly Expense: ${formatRp(totalExpense)}, Savings Rate: ${savingsRatePct}%
- Top Expense Category: ${topCategory ? `${topCategory[0]} (${formatRp(topCategory[1])})` : 'None yet'}
- Total Investments (Bibit/Bareksa/Gold/etc): ${formatRp(totalInvestmentValue)} (allocated to wedding: ${formatRp(weddingInvestmentValue)})
- Combined Wedding Fund (Goal + Investments): ${formatRp(combinedWeddingFund)} / Target: ${formatRp(targetBudget)}
- Months until Wedding: ${monthsRemaining ?? 'Not set'}
- Monthly needed to reach target: ${formatRp(monthlyNeededForWedding)}
- Wedding Checklist: ${tasksDone}/${tasksTotal} completed

Respond in JSON ONLY with this exact schema:
{"headline": "one warm, encouraging 1-2 sentence summary", "tips": [{"title": "short title", "tone": "positive|warning|info", "detail": "concise 2 sentence actionable advice in English"}]}`;

        const { text: rawText } = await callGemini(
          {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 1024 }
          },
          { mode: 'fast', timeoutMs: 16000 }
        );
        if (rawText) {
          const parsed = JSON.parse(rawText);
          if (parsed.headline) summaryHeadline = parsed.headline;
          if (Array.isArray(parsed.tips) && parsed.tips.length > 0) {
            tips.splice(0, tips.length, ...parsed.tips.slice(0, 4));
          }
          aiPowered = true;
        }
      } catch (aiErr) {
        console.warn('Gemini AI fallback to built-in analyzer:', aiErr.message);
      }
    }

    res.json({
      score,
      aiPowered,
      headline: summaryHeadline,
      metrics: {
        month: currentMonth,
        totalIncome,
        totalExpense,
        monthlyNetSavings,
        savingsRatePct,
        totalInvestmentValue,
        weddingInvestmentValue,
        combinedWeddingFund,
        targetBudget,
        weddingGap,
        monthsRemaining,
        monthlyNeededForWedding
      },
      tips
    });
  } catch (err) {
    console.error('AI insights error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Prefer IPv4 first so cPanel hosts with blackholed IPv6 don't stall outbound Gemini HTTPS calls
try {
  const dns = require('dns');
  if (typeof dns.setDefaultResultOrder === 'function') {
    dns.setDefaultResultOrder('ipv4first');
  }
} catch {
  // ignore if unavailable
}

// Shared Gemini caller: supports 'pro' (Gemini 3.1 Pro / Helium) and 'fast' (Gemini 3.8 Flash / 3.5 Flash-Lite) with LOW thinkingLevel for snappy replies
async function callGemini(payload, { mode = 'fast', timeoutMs = 20000 } = {}) {
  const proChain = [
    process.env.GEMINI_PRO_MODEL,
    process.env.GEMINI_MODEL,
    'gemini-3.1-pro-preview',
    'gemini-helium',
    'gemini-3.8-flash'
  ];
  const fastChain = [
    process.env.GEMINI_FAST_MODEL,
    process.env.GEMINI_MODEL,
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-helium'
  ];

  const models = Array.from(new Set((mode === 'pro' ? proChain : fastChain).filter(Boolean)));

  const runOnce = async (model, bodyPayload) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const gRes = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY
        },
        signal: controller.signal,
        body: JSON.stringify(bodyPayload)
      });

      const gData = await gRes.json().catch(() => ({}));
      if (gRes.ok) {
        const parts = gData?.candidates?.[0]?.content?.parts || [];
        const text = parts
          .filter((p) => !p.thought && typeof p.text === 'string')
          .map((p) => p.text)
          .join('')
          .trim();
        if (text) return { ok: true, text };
        return { ok: false, status: 502, msg: 'Empty response from Gemini' };
      }

      const msg = gData?.error?.message || `Gemini HTTP ${gRes.status}`;
      return { ok: false, status: gRes.status, msg };
    } catch (err) {
      const isAbort = err?.name === 'AbortError' || /aborted/i.test(err?.message || '');
      return {
        ok: false,
        status: isAbort ? 408 : 500,
        msg: isAbort ? `Timeout (${Math.round(timeoutMs / 1000)}s) on ${model}` : err.message
      };
    } finally {
      clearTimeout(timer);
    }
  };

  let lastErr = new Error('No Gemini models available');
  for (const model of models) {
    // Gemini 3 / Helium uses thinkingLevel: 'LOW' for fast real-time chat (valid: LOW, MEDIUM, HIGH)
    const fastPayload = {
      ...payload,
      generationConfig: {
        ...(payload.generationConfig || {}),
        thinkingConfig: { thinkingLevel: 'LOW' }
      }
    };

    let result = await runOnce(model, fastPayload);
    if (!result.ok && result.status === 400 && /thinking|level|temperature/i.test(result.msg)) {
      result = await runOnce(model, payload);
    }

    if (result.ok) return { text: result.text, model };

    lastErr = new Error(result.msg);
    const shouldTryNext =
      result.status === 404 ||
      result.status === 408 ||
      result.status === 429 ||
      result.status === 500 ||
      result.status === 502 ||
      result.status === 503 ||
      /no longer available|not found|not supported|deprecated|timeout|overloaded|quota|rate|permission|billing/i.test(result.msg);
    if (shouldTryNext) {
      console.warn(`[Gemini] Model ${model} failed (${result.msg}), trying next fallback...`);
      continue;
    }
    throw lastErr;
  }
  throw lastErr;
}

// Helper to gather live couple financial + wedding snapshot for AI Coach & Gemini Pro export
async function buildCoupleLiveContext(db, user) {
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [
    monthEntriesRes,
    investmentsRes,
    goalsRes,
    weddingSettingsRes,
    weddingTxRes,
    vendorsRes,
    tasksRes,
    seserahanRes,
    notesRes
  ] = await Promise.all([
    db.query('SELECT type, category, amount, split_type FROM finance_entries WHERE date LIKE $1', [`${currentMonth}%`]),
    db.query('SELECT platform, name, asset_type, invested_amount, current_value, include_in_wedding FROM investments'),
    db.query('SELECT id, title, target_amount, current_amount FROM finance_goals'),
    db.query('SELECT * FROM wedding_settings LIMIT 1'),
    db.query('SELECT type, event_phase, category, amount FROM wedding_transactions'),
    db.query("SELECT name, category, status, total_price, paid_amount FROM wedding_vendors WHERE status != 'cancelled'"),
    db.query('SELECT stage, is_completed FROM wedding_tasks'),
    db.query('SELECT status, estimated_price, actual_price FROM wedding_seserahan'),
    db.query('SELECT topic, note_type, event_phase, meeting_date, decisions, content FROM wedding_notes ORDER BY is_pinned DESC, updated_at DESC LIMIT 6')
  ]);

  const entries = monthEntriesRes.rows;
  const dailyIncome = entries.filter((e) => e.type === 'income').reduce((s, e) => s + Number(e.amount || 0), 0);
  const dailyExpense = entries.filter((e) => e.type === 'expense').reduce((s, e) => s + Number(e.amount || 0), 0);
  const dailySurplus = Math.max(0, dailyIncome - dailyExpense);
  const catTotals = {};
  entries.filter((e) => e.type === 'expense').forEach((e) => {
    catTotals[e.category || 'Other'] = (catTotals[e.category || 'Other'] || 0) + Number(e.amount || 0);
  });
  const topCatsArr = Object.entries(catTotals).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const topCats = topCatsArr.map(([k, v]) => `${k}: ${formatRp(v)}`).join(', ');

  const investments = investmentsRes.rows;
  const totalInv = investments.reduce((s, i) => s + Number(i.current_value || 0), 0);
  const weddingInv = investments.filter((i) => i.include_in_wedding).reduce((s, i) => s + Number(i.current_value || 0), 0);
  const invBreakdown = investments
    .map((i) => `${i.platform} - ${i.name}: ${formatRp(i.current_value)}${i.include_in_wedding ? ' (Wedding)' : ''}`)
    .join('; ');

  const settings = weddingSettingsRes.rows[0] || {};
  const lamaranBudget = Number(settings.lamaran_budget || 0);
  const weddingBudget = Number(settings.target_budget || 0);
  const totalTarget = lamaranBudget + weddingBudget;

  const wedTx = weddingTxRes.rows;
  const wedIncome = wedTx.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount || 0), 0);
  const wedExpense = wedTx.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
  const lamaranSpent = wedTx.filter((t) => t.type === 'expense' && t.event_phase === 'lamaran').reduce((s, t) => s + Number(t.amount || 0), 0);

  const linkedGoal = goalsRes.rows.find((g) => g.id === settings.linked_goal_id);
  const goalSaved = linkedGoal ? Number(linkedGoal.current_amount || 0) : 0;
  const combinedWeddingFund = goalSaved + weddingInv + wedIncome;
  const gap = Math.max(0, totalTarget - combinedWeddingFund);

  let monthsToWedding = null;
  if (settings.wedding_date) {
    const diffDays = Math.ceil((new Date(`${settings.wedding_date}T00:00:00`) - now) / (1000 * 60 * 60 * 24));
    monthsToWedding = Math.max(1, Math.ceil(diffDays / 30));
  }
  const monthlyNeeded = monthsToWedding && gap > 0 ? Math.ceil(gap / monthsToWedding) : 0;

  const tasksDone = tasksRes.rows.filter((t) => t.is_completed).length;
  const tasksTotal = tasksRes.rows.length;
  const seserahanDone = seserahanRes.rows.filter((s) => s.status === 'bought' || s.status === 'wrapped').length;
  const seserahanTotal = seserahanRes.rows.length;
  const recentMeetings = (notesRes.rows || [])
    .map((n) => {
      const tag = n.note_type === 'meeting' ? `Meeting${n.meeting_date ? ` (${n.meeting_date})` : ''}` : 'Note';
      const detail = (n.decisions || n.content || '').replace(/\s+/g, ' ').slice(0, 140);
      return `[${tag}] ${n.topic}: ${detail}`;
    })
    .join(' | ');

  const summaryBlock = `LIVE COUPLE DATA (${currentMonth}):
- Daily Finance (this month): Income ${formatRp(dailyIncome)}, Expense ${formatRp(dailyExpense)}, Surplus ${formatRp(dailySurplus)}. Top daily categories: ${topCats || 'None yet'}.
- Investment Vault (Bibit/Bareksa/Gold/etc): Total ${formatRp(totalInv)}, allocated to Wedding: ${formatRp(weddingInv)}. Pockets: ${invBreakdown || 'None yet'}.
- Lamaran Plan: Date ${settings.engagement_date || 'Not set'}, Budget ${formatRp(lamaranBudget)}, Spent ${formatRp(lamaranSpent)}.
- Wedding Plan (Akad & Resepsi): Date ${settings.wedding_date || 'Not set'}, Budget ${formatRp(weddingBudget)}, Combined Target ${formatRp(totalTarget)}.
- Separate Wedding Finance Ledger: Total Deposits/Income ${formatRp(wedIncome)}, Total Wedding Expense ${formatRp(wedExpense)}, Cash Left ${formatRp(wedIncome - wedExpense)}.
- Combined Wedding Fund (Wedding Deposits + Wedding Investments + Linked Goal): ${formatRp(combinedWeddingFund)} / Target ${formatRp(totalTarget)} (Gap: ${formatRp(gap)}${monthlyNeeded > 0 ? `, need ~${formatRp(monthlyNeeded)}/mo` : ''}).
- Vendors booked/listed: ${vendorsRes.rows.length}. Checklist progress: ${tasksDone}/${tasksTotal} done. Seserahan: ${seserahanDone}/${seserahanTotal} bought/wrapped.
- Recent Meetings & Decisions: ${recentMeetings || 'None recorded yet'}.`;

  const systemContext = `You are "OurSpace AI Coach", a warm, supportive, practical personal financial & wedding planning advisor for a loving Indonesian couple (${user.display_name || user.username} and their partner) preparing from Lamaran (Engagement) to Wedding (Akad & Resepsi).
Reply in the SAME language the user writes in (Indonesian or English). Keep answers concise, warm, encouraging, well-structured with short bullet points, and grounded in their REAL live data below:

${summaryBlock}`;

  return {
    currentMonth,
    dailyIncome,
    dailyExpense,
    dailySurplus,
    topCatsArr,
    totalInv,
    weddingInv,
    lamaranBudget,
    lamaranSpent,
    weddingBudget,
    totalTarget,
    wedIncome,
    wedExpense,
    combinedWeddingFund,
    gap,
    monthsToWedding,
    monthlyNeeded,
    tasksDone,
    tasksTotal,
    seserahanDone,
    seserahanTotal,
    summaryBlock,
    systemContext
  };
}

function buildSmartFallbackReply(userMessage, ctx) {
  const q = userMessage.toLowerCase();
  const lines = [`📊 Ringkasan Live Our Space (${ctx.currentMonth}):`];

  if (/hemat|pengeluaran|expense|boros|spend/.test(q)) {
    lines.push(`• Pemasukan harian: ${formatRp(ctx.dailyIncome)} | Pengeluaran: ${formatRp(ctx.dailyExpense)} (Surplus: ${formatRp(ctx.dailySurplus)})`);
    if (ctx.topCatsArr.length > 0) {
      lines.push(`• Pengeluaran terbesar bulan ini: ${ctx.topCatsArr.map(([k, v]) => `${k} (${formatRp(v)})`).join(', ')}.`);
      const top = ctx.topCatsArr[0];
      lines.push(`💡 Tips: Jika kategori "${top[0]}" dihemat 15%, kalian bisa tambah ${formatRp(Math.round(top[1] * 0.15))}/bulan langsung ke dana nikah!`);
    } else {
      lines.push(`💡 Belum ada pengeluaran harian tercatat bulan ini — terus catat di tab Finance ya!`);
    }
  } else if (/bibit|bareksa|invest|emas|rdpu|saham/.test(q)) {
    lines.push(`• Total Investment Vault: ${formatRp(ctx.totalInv)} (Alokasi Dana Nikah: ${formatRp(ctx.weddingInv)})`);
    lines.push(`• Sisa target Lamaran & Wedding: ${formatRp(ctx.gap)}.`);
    lines.push(`💡 Strategi aman untuk dana nikah (< 2 tahun): 70% Reksa Dana Pasar Uang (RDPU) / Deposito agar likuid & minim risiko, 30% Obligasi jangka pendek / Emas untuk menjaga nilai terhadap inflasi.`);
  } else if (/setoran|bulan|split|hafi|lila|ideal/.test(q)) {
    if (ctx.monthlyNeeded > 0) {
      lines.push(`• Sisa target gabungan: ${formatRp(ctx.gap)} dalam ~${ctx.monthsToWedding} bulan.`);
      lines.push(`• Setoran ideal bersama: ${formatRp(ctx.monthlyNeeded)}/bulan (atau ${formatRp(Math.ceil(ctx.monthlyNeeded / 2))}/orang jika 50:50).`);
    } else {
      lines.push(`• Dana Lamaran & Nikah terkumpul: ${formatRp(ctx.combinedWeddingFund)} dari target ${formatRp(ctx.totalTarget)}.`);
      lines.push(`💡 Atur tanggal & budget Lamaran/Wedding di Wedding Hub → Plan Settings untuk menghitung setoran bulanan otomatis.`);
    }
  } else {
    lines.push(`• Keuangan Harian: Masuk ${formatRp(ctx.dailyIncome)} | Keluar ${formatRp(ctx.dailyExpense)} | Surplus ${formatRp(ctx.dailySurplus)}`);
    lines.push(`• Investasi (Bibit/Bareksa/dll): ${formatRp(ctx.totalInv)} (${formatRp(ctx.weddingInv)} untuk dana nikah)`);
    lines.push(`• Dana Lamaran & Nikah: ${formatRp(ctx.combinedWeddingFund)} / Target ${formatRp(ctx.totalTarget)} (Sisa: ${formatRp(ctx.gap)})`);
    if (ctx.monthlyNeeded > 0) {
      lines.push(`• Target nabung bulanan: ~${formatRp(ctx.monthlyNeeded)}/bulan (${formatRp(Math.ceil(ctx.monthlyNeeded / 2))}/orang).`);
    }
    lines.push(`• Checklist: ${ctx.tasksDone}/${ctx.tasksTotal} selesai · Seserahan: ${ctx.seserahanDone}/${ctx.seserahanTotal} siap.`);
  }

  return lines.join('\n');
}

// GET /api/investments/ai-context — Export live couple financial + wedding snapshot for 1-click paste into Gemini Pro
router.get('/ai-context', async (req, res) => {
  try {
    const db = getDb();
    const ctx = await buildCoupleLiveContext(db, req.user);
    const promptForGeminiPro = `Act as our personal couple financial & wedding planning coach (from Lamaran to Akad & Resepsi in Indonesia). Analyze our live data below and give us a clear action plan:\n\n${ctx.summaryBlock}\n\nPlease analyze:\n1. Are we on track for Lamaran & Wedding?\n2. Ideal monthly saving split & Bibit/Bareksa allocation\n3. Top 3 actionable next steps for this month.`;
    res.json({ prompt: promptForGeminiPro });
  } catch (err) {
    console.error('AI context export error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/investments/ai-chat — Interactive in-app conversation with Gemini AI Coach using live couple data
router.post(
  '/ai-chat',
  aiChatLimiter,
  [
    body('message').trim().isLength({ min: 1, max: 1500 }).withMessage('Message is required')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg });
    }

    try {
      const db = getDb();
      const userMessage = req.body.message.trim();
      const mode = req.body.mode === 'fast' ? 'fast' : 'pro';
      const rawHistory = Array.isArray(req.body.history) ? req.body.history.slice(-8) : [];
      const ctx = await buildCoupleLiveContext(db, req.user);

      // Fallback reply when GEMINI_API_KEY is not configured or in test mode
      if (!process.env.GEMINI_API_KEY || process.env.NODE_ENV === 'test') {
        return res.json({
          aiPowered: false,
          model: 'smart-local',
          reply: buildSmartFallbackReply(userMessage, ctx)
        });
      }

      // Gemini 3 strict turn validation: history must start with a 'user' turn (never a prefilled 'model' greeting)
      const cleanedHistory = rawHistory
        .filter((h) => h && (h.role === 'user' || h.role === 'model') && typeof h.text === 'string' && h.text.trim())
        .map((h) => ({
          role: h.role,
          parts: [{ text: h.text.trim().slice(0, 1500) }]
        }));
      while (cleanedHistory.length > 0 && cleanedHistory[0].role !== 'user') {
        cleanedHistory.shift();
      }
      // Ensure alternating user/model turns before appending current user message
      const contents = [];
      for (const turn of cleanedHistory) {
        if (contents.length > 0 && contents[contents.length - 1].role === turn.role) continue;
        contents.push(turn);
      }
      if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
        contents.pop();
      }
      contents.push({ role: 'user', parts: [{ text: userMessage }] });

      try {
        const { text: reply, model } = await callGemini(
          {
            systemInstruction: { parts: [{ text: ctx.systemContext }] },
            contents,
            generationConfig: { maxOutputTokens: 1200 }
          },
          { mode, timeoutMs: mode === 'pro' ? 22000 : 14000 }
        );
        return res.json({ aiPowered: true, model, reply });
      } catch (geminiErr) {
        console.warn('Gemini AI chat fallback to smart analyzer:', geminiErr.message);
        return res.json({
          aiPowered: false,
          model: 'smart-local',
          fallbackReason: geminiErr.message,
          reply: buildSmartFallbackReply(userMessage, ctx)
        });
      }
    } catch (err) {
      console.error('AI chat error:', err.message);
      res.status(500).json({
        error: 'Could not load couple financial data right now. Please try again.'
      });
    }
  }
);

router.callGemini = callGemini;
module.exports = router;
