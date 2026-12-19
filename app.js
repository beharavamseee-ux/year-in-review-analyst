/**
 * Year-in-Review Analyst (PromptWars 2026)
 * Lightweight, zero-backend static app with Gemini 2.5 Flash live integration
 * and a deterministic Instant Demo Mode fallback.
 */

(() => {
  'use strict';

  const MAX_ROWS = 500;
  const STORAGE_KEY = 'yir_analyst_gemini_key';
  const API_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent';

  // Application State
  const state = {
    entries: [],
    insights: [],
    monthlyStats: [],
    plan: [],
    chatHistory: [],
    privateIds: new Set(),
    challengedIds: new Map(), // insightId -> user note
    apiKey: '',
    chartInstance: null,
    lastEngine: 'local' // 'gemini' | 'local'
  };

  // Realistic, messy sample dataset (slang, typos, urgent vs routine, mixed formats)
  const SAMPLE_DATA = `date,energy,tag,note
2026-01-12,8,work,Shipped v2 auth flow 2 days early!! team was hyped af
2026-01-27,7,health,Started morning walks 4x/wk, feeling sharper
2026-02-09,5,work,Scope creep on billing export... kinda annoying tbh
2026-02-21,4,personal,Pulled 2 late nights helping friend move, wrecked sleep
2026-03-04,3,urgent,P0 prod outage at 2am - missed standup & felt totally burnt out
2026-03-19,2,urgent,3rd incident call this mnth, skipped gym all wk & lived on coffee
2026-03-29,3,finance,Unexpected car repair ₹28k, stressed about Q2 budget
2026-04-14,6,work,Pushed for automated rollback runbook after march chaos
2026-04-28,7,learning,Finished async systems course, brain feels fresh again
2026-05-11,6,routine,Quiet sprint, cleared 14 stale jira tickets
2026-06-03,8,win,Automated alerts cut false pages by ~60%, first full wknd offline
2026-06-22,7,personal,Family dinner + digital detox Sunday, actually recharged
2026-07-08,9,win,Took 6 days PTO in the hills — huge mental reset, sketched Q4 ideas
2026-08-15,5,work,Backlog piled up fast after vacay, too many meetings Tue-Thu
2026-09-09,4,blindspot,Said yes to 3 extra side-projects & realized im stretched super thin
2026-10-02,6,work,Declined non-critical committee to protect deep work mornings
2026-10-20,8,win,Demoed internal CLI tool at all-hands, leadership loved it
2026-11-11,5,finance,Holiday spend creeping up, need tighter cap next yr
2026-12-04,8,reflection,Overall way calmer than March. Need boundaries before burnout hits`;

  // DOM References (guarded for Node.js test environments)
  const byId = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  const el = {
    modeBadge: byId('modeBadge'),
    openSettingsBtn: byId('openSettingsBtn'),
    closeSettingsBtn: byId('closeSettingsBtn'),
    cancelSettingsBtn: byId('cancelSettingsBtn'),
    saveKeyBtn: byId('saveKeyBtn'),
    removeKeyBtn: byId('removeKeyBtn'),
    settingsModal: byId('settingsModal'),
    apiKeyInput: byId('apiKeyInput'),
    toastBanner: byId('toastBanner'),
    toastInner: byId('toastInner'),
    toastIcon: byId('toastIcon'),
    toastMessage: byId('toastMessage'),
    toastClose: byId('toastClose'),
    rawInput: byId('rawInput'),
    inputMeta: byId('inputMeta'),
    loadSampleBtn: byId('loadSampleBtn'),
    fileInput: byId('fileInput'),
    clearInputBtn: byId('clearInputBtn'),
    analyzeBtn: byId('analyzeBtn'),
    analyzeBtnText: byId('analyzeBtnText'),
    resultsSection: byId('resultsSection'),
    kpiEntries: byId('kpiEntries'),
    kpiMonthsCovered: byId('kpiMonthsCovered'),
    kpiInsights: byId('kpiInsights'),
    kpiThinEvidence: byId('kpiThinEvidence'),
    kpiPeakMonth: byId('kpiPeakMonth'),
    kpiDrainMonth: byId('kpiDrainMonth'),
    kpiPrivateCount: byId('kpiPrivateCount'),
    evidenceSummaryBadge: byId('evidenceSummaryBadge'),
    filterCategory: byId('filterCategory'),
    sortInsights: byId('sortInsights'),
    filteredCountText: byId('filteredCountText'),
    insightsGrid: byId('insightsGrid'),
    chatLog: byId('chatLog'),
    qaForm: byId('qaForm'),
    qaInput: byId('qaInput'),
    planList: byId('planList'),
    storyPreview: byId('storyPreview'),
    copySummaryBtn: byId('copySummaryBtn'),
    copyStoryBtn: byId('copyStoryBtn'),
    downloadTxtBtn: byId('downloadTxtBtn'),
    downloadCsvBtn: byId('downloadCsvBtn')
  };

  // --- Initialization ---
  function init() {
    try {
      state.apiKey = (localStorage.getItem(STORAGE_KEY) || '').trim();
    } catch {
      state.apiKey = '';
    }
    el.apiKeyInput.value = state.apiKey;
    updateModeBadge();
    bindEvents();
    lucide.createIcons();
  }

  function bindEvents() {
    // Settings Modal
    el.openSettingsBtn.addEventListener('click', () => {
      el.apiKeyInput.value = state.apiKey;
      el.settingsModal.classList.remove('hidden');
      el.apiKeyInput.focus();
    });
    const closeModal = () => {
      if (!el.settingsModal.classList.contains('hidden')) {
        el.settingsModal.classList.add('hidden');
        el.openSettingsBtn.focus();
      }
    };
    el.closeSettingsBtn.addEventListener('click', closeModal);
    el.cancelSettingsBtn.addEventListener('click', closeModal);
    el.settingsModal.addEventListener('click', (e) => {
      if (e.target === el.settingsModal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
    el.saveKeyBtn.addEventListener('click', () => {
      state.apiKey = el.apiKeyInput.value.trim();
      try {
        if (state.apiKey) localStorage.setItem(STORAGE_KEY, state.apiKey);
        else localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors in restricted contexts
      }
      updateModeBadge();
      closeModal();
      showToast(state.apiKey ? 'Gemini API key saved locally.' : 'Switched to Instant Demo Mode (no key).', 'success');
    });
    el.removeKeyBtn.addEventListener('click', () => {
      state.apiKey = '';
      el.apiKeyInput.value = '';
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      updateModeBadge();
      closeModal();
      showToast('API key removed. Running in Instant Demo Mode.', 'info');
    });

    // Toast dismiss
    el.toastClose.addEventListener('click', () => el.toastBanner.classList.add('hidden'));

    // Input controls (debounced line-count meta updates for large pastes)
    let inputTimer = null;
    el.rawInput.addEventListener('input', () => {
      clearTimeout(inputTimer);
      inputTimer = setTimeout(updateInputMeta, 100);
    });
    el.loadSampleBtn.addEventListener('click', () => {
      el.rawInput.value = SAMPLE_DATA;
      updateInputMeta();
      showToast('Loaded 19 realistic sample entries (including slang, typos, and urgent incidents).', 'success');
    });
    el.clearInputBtn.addEventListener('click', () => {
      el.rawInput.value = '';
      updateInputMeta();
      el.resultsSection.classList.add('hidden');
      showToast('Cleared input.', 'info');
    });
    el.fileInput.addEventListener('change', handleFileUpload);
    el.analyzeBtn.addEventListener('click', handleAnalyze);

    // Filter & Sort
    el.filterCategory.addEventListener('change', renderInsights);
    el.sortInsights.addEventListener('change', renderInsights);

    // Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Quick questions & QA form
    document.querySelectorAll('.quick-q').forEach((btn) => {
      btn.addEventListener('click', () => {
        el.qaInput.value = btn.dataset.q;
        handleAskQuestion(btn.dataset.q);
      });
    });
    el.qaForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = el.qaInput.value.trim();
      if (!q) {
        showToast('Enter a question or challenge to ask about your year.', 'warning');
        return;
      }
      handleAskQuestion(q);
      el.qaInput.value = '';
    });

    // Exports
    el.copySummaryBtn.addEventListener('click', () => copyToClipboard(buildPlainReport(), 'Summary copied to clipboard!'));
    el.copyStoryBtn.addEventListener('click', () => copyToClipboard(buildShareableStory(), 'Shareable story copied (private items omitted)!'));
    el.downloadTxtBtn.addEventListener('click', () => downloadFile('year-in-review-report.txt', buildPlainReport(), 'text/plain'));
    el.downloadCsvBtn.addEventListener('click', () => downloadFile('year-in-review-insights.csv', buildCsvReport(), 'text/csv'));
  }

  function updateModeBadge() {
    if (state.apiKey) {
      el.modeBadge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200';
      el.modeBadge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Live Gemini (gemini-4-hydrogen)';
    } else {
      el.modeBadge.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200';
      el.modeBadge.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Demo Mode (Local Engine)';
    }
  }

  function showToast(message, type = 'info') {
    const styles = {
      info: ['bg-slate-800 border-slate-700 text-white', 'info'],
      success: ['bg-emerald-50 border-emerald-200 text-emerald-900', 'check-circle-2'],
      warning: ['bg-amber-50 border-amber-200 text-amber-900', 'alert-triangle'],
      error: ['bg-rose-50 border-rose-200 text-rose-900', 'alert-circle']
    };
    const [cls, icon] = styles[type] || styles.info;
    el.toastInner.className = `flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium shadow-sm ${cls}`;
    el.toastIcon.setAttribute('data-lucide', icon);
    el.toastMessage.textContent = message;
    el.toastBanner.classList.remove('hidden');
    lucide.createIcons();
  }

  function updateInputMeta() {
    const lines = el.rawInput.value.split(/\r?\n/).filter((l) => l.trim().length > 0);
    el.inputMeta.textContent = `${lines.length} non-empty line${lines.length === 1 ? '' : 's'} ready${lines.length > MAX_ROWS ? ' (will cap at 500)' : ''}.`;
  }

  // --- File Upload Handler with Guardrails ---
  function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    const validExt = /\.(csv|txt)$/i.test(file.name);
    if (!validExt) {
      showToast('Please upload a .csv or .txt file only.', 'error');
      e.target.value = '';
      return;
    }
    if (file.size === 0) {
      showToast('The selected file is empty.', 'warning');
      e.target.value = '';
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      showToast('File is too large (>1.5 MB). Please trim to under 500 rows.', 'error');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '').trim();
        if (!text) {
          showToast('File contains only whitespace or unreadable text.', 'warning');
          return;
        }
        const rows = text.split(/\r?\n/);
        if (rows.length > MAX_ROWS + 1) {
          el.rawInput.value = rows.slice(0, MAX_ROWS + 1).join('\n');
          showToast(`Loaded first ${MAX_ROWS} rows from "${file.name}" (file had ${rows.length} lines).`, 'warning');
        } else {
          el.rawInput.value = text;
          showToast(`Loaded "${file.name}" (${rows.length} lines).`, 'success');
        }
        updateInputMeta();
      } catch {
        showToast('Could not read file contents. Try pasting the text directly.', 'error');
      }
    };
    reader.onerror = () => showToast('Failed to read file. It may be corrupted or blocked.', 'error');
    reader.readAsText(file);
    e.target.value = '';
  }

  // --- Robust Input Parser (CSV, Pipe-Separated, or Freeform Notes) ---
  function parseRawInput(raw) {
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, MAX_ROWS + 1);
    const entries = [];
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    lines.forEach((line, idx) => {
      // Skip obvious CSV header row
      if (idx === 0 && /^(date|month|timestamp)[,|\t]/i.test(line)) return;

      let dateStr = 'Not Specified';
      let monthKey = 'Not Specified';
      let energy = null;
      let tag = 'General';
      let note = line;

      // Try YYYY-MM-DD extraction anywhere on line
      const dateMatch = line.match(/\b(20\d{2})-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?\b/);
      if (dateMatch) {
        dateStr = dateMatch[0];
        const mIdx = parseInt(dateMatch[2], 10) - 1;
        monthKey = monthNames[mIdx] || 'Not Specified';
      }

      // Check pipe or CSV formatting
      if (line.includes('|')) {
        const parts = line.split('|').map((p) => p.trim());
        note = parts[parts.length - 1] || line;
        parts.forEach((p) => {
          const eMatch = p.match(/energy\s*[:=]\s*(\d{1,2})/i);
          if (eMatch) energy = Math.max(1, Math.min(10, parseInt(eMatch[1], 10)));
        });
      } else if (line.split(',').length >= 3) {
        const cols = parseCsvLine(line);
        if (cols[0] && /\d{4}-\d{2}/.test(cols[0])) dateStr = cols[0].trim();
        const maybeNum = Number(cols[1]);
        if (!Number.isNaN(maybeNum) && maybeNum >= 1 && maybeNum <= 10) {
          energy = maybeNum;
          tag = (cols[2] || 'General').trim() || 'General';
          note = cols.slice(3).join(', ').trim() || cols[2] || line;
        } else {
          note = cols.join(', ').trim();
        }
      }

      entries.push({
        id: idx + 1,
        date: dateStr,
        month: monthKey,
        energy,
        tag,
        note
      });
    });

    return entries;
  }

  function parseCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === ',' && !inQuotes) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  // --- Main Analysis Flow ---
  async function handleAnalyze() {
    const raw = el.rawInput.value.trim();
    if (!raw) {
      showToast('Please paste your notes/CSV or click "Load Sample Data" first.', 'warning');
      el.rawInput.focus();
      return;
    }

    const entries = parseRawInput(raw);
    if (entries.length === 0) {
      showToast('No usable entries found. Check formatting and try again.', 'error');
      return;
    }

    state.entries = entries;
    state.privateIds.clear();
    state.challengedIds.clear();
    state.chatHistory = [];

    el.analyzeBtn.disabled = true;
    el.analyzeBtnText.textContent = 'Analyzing...';

    // Always compute local monthly stats deterministically so chart never hallucinates dates
    state.monthlyStats = computeMonthlyStats(entries);

    let result = null;
    if (state.apiKey) {
      try {
        result = await runGeminiAnalysis(entries);
        state.lastEngine = 'gemini';
        showToast('Live analysis complete via Gemini 2.5 Flash.', 'success');
      } catch (err) {
        showToast(`Gemini API unavailable (${err.message}). Seamlessly fell back to Instant Demo Mode.`, 'warning');
        result = runLocalAnalysis(entries, state.monthlyStats);
        state.lastEngine = 'local';
      }
    } else {
      result = runLocalAnalysis(entries, state.monthlyStats);
      state.lastEngine = 'local';
      showToast('Analysis complete via Instant Demo Mode (add an API key for live AI).', 'success');
    }

    state.insights = result.insights;
    state.plan = result.plan;

    renderAll();
    el.resultsSection.classList.remove('hidden');
    el.resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });

    el.analyzeBtn.disabled = false;
    el.analyzeBtnText.textContent = 'Analyze My Year';
  }

  // --- Gemini 2.5 Flash Structured JSON Call ---
  async function runGeminiAnalysis(entries) {
    const compact = entries.slice(0, 120).map((e) =>
      `[${e.date} | energy:${e.energy ?? 'Not Specified'} | tag:${e.tag}] ${e.note}`
    ).join('\n');

    const prompt = `You are a candid Year-in-Review Analyst. Analyze ONLY the entries below.
Rules:
- Never invent dates, IDs, or metrics not in the text. Use "Not Specified" or "General" if missing.
- Tie every insight to an exact quote snippet from the entries.
- Plainly mark evidenceStrength as "Thin" when supported by fewer than 2 entries.
Return STRICT JSON with this exact shape:
{
  "insights": [
    {
      "id": "i1",
      "category": "Pattern" | "Turning Point" | "Blind Spot" | "Win" | "Drainer",
      "severity": "High" | "Medium" | "Low",
      "evidenceStrength": "Strong" | "Moderate" | "Thin",
      "title": "short headline",
      "summary": "honest insight tied to evidence",
      "evidence": ["exact short quote from entry"],
      "month": "Jan..Dec or Not Specified"
    }
  ],
  "plan": [
    { "timeframe": "Q1"|"Q2"|"Q3"|"Q4"|"Ongoing", "action": "specific realistic step", "reason": "linked to finding" }
  ]
}

Entries:
${compact}`;

    const text = await callGeminiRaw(prompt);
    const parsed = safeParseJson(text);
    if (!parsed || !Array.isArray(parsed.insights) || parsed.insights.length === 0) {
      throw new Error('Malformed JSON response');
    }
    return {
      insights: parsed.insights.map((item, idx) => ({
        id: item.id || `g_${idx + 1}`,
        category: ['Pattern', 'Turning Point', 'Blind Spot', 'Win', 'Drainer'].includes(item.category) ? item.category : 'Pattern',
        severity: ['High', 'Medium', 'Low'].includes(item.severity) ? item.severity : 'Medium',
        evidenceStrength: ['Strong', 'Moderate', 'Thin'].includes(item.evidenceStrength) ? item.evidenceStrength : 'Moderate',
        title: String(item.title || 'Untitled Insight'),
        summary: String(item.summary || 'No summary provided.'),
        evidence: Array.isArray(item.evidence) ? item.evidence.slice(0, 3).map(String) : ['Not Specified'],
        month: String(item.month || 'Not Specified')
      })),
      plan: Array.isArray(parsed.plan) && parsed.plan.length > 0
        ? parsed.plan.map((p) => ({
            timeframe: String(p.timeframe || 'Ongoing'),
            action: String(p.action || 'General reflection check-in'),
            reason: String(p.reason || 'Based on parsed year notes.')
          }))
        : buildDefaultPlan(entries)
    };
  }

  async function callGeminiRaw(prompt) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const res = await fetch(API_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': state.apiKey
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json'
          }
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty AI response');
      return text;
    } finally {
      clearTimeout(timer);
    }
  }

  function safeParseJson(raw) {
    try {
      return JSON.parse(raw);
    } catch {
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
      try { return JSON.parse(cleaned); } catch { return null; }
    }
  }

  // --- Deterministic Local Rule Engine (Zero-Key Fallback) ---
  function computeMonthlyStats(entries) {
    const order = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const map = new Map();

    entries.forEach((e) => {
      if (e.month === 'Not Specified') return;
      if (!map.has(e.month)) map.set(e.month, { month: e.month, energies: [], count: 0 });
      const bucket = map.get(e.month);
      bucket.count += 1;
      if (typeof e.energy === 'number') bucket.energies.push(e.energy);
    });

    return order
      .filter((m) => map.has(m))
      .map((m) => {
        const b = map.get(m);
        const avg = b.energies.length
          ? Number((b.energies.reduce((a, c) => a + c, 0) / b.energies.length).toFixed(1))
          : null;
        return { month: m, avgEnergy: avg, count: b.count };
      });
  }

  function runLocalAnalysis(entries, monthlyStats) {
    const insights = [];
    let counter = 1;
    const add = (obj) => insights.push({ id: `l_${counter++}`, ...obj });

    // Keyword buckets
    const drainHits = entries.filter((e) =>
      /outage|incident|burnt|burnout|late night|stressed|wrecked|drain|exhaust|p0|urgent|overwhelm/i.test(e.note) ||
      (typeof e.energy === 'number' && e.energy <= 4)
    );
    const winHits = entries.filter((e) =>
      /shipped|hyped|win|automated|loved|demoed|cut false|reset|pto|recharged|early/i.test(e.note) ||
      (typeof e.energy === 'number' && e.energy >= 8)
    );
    const blindspotHits = entries.filter((e) =>
      /scope creep|said yes|stretched|too many meetings|blindspot|creeping up|skipped gym/i.test(e.note)
    );
    const turningHits = entries.filter((e) =>
      /rollback|boundaries|declined|reset|pushed for|finally|detox|course/i.test(e.note)
    );
    const financeHits = entries.filter((e) =>
      /repair|budget|spend|₹|\$|cost|expense|finance/i.test(e.note) || /finance/i.test(e.tag)
    );

    // Worst vs Best Month from real monthlyStats
    const withEnergy = monthlyStats.filter((m) => m.avgEnergy !== null);
    if (withEnergy.length > 0) {
      const lowest = [...withEnergy].sort((a, b) => a.avgEnergy - b.avgEnergy)[0];
      const highest = [...withEnergy].sort((a, b) => b.avgEnergy - a.avgEnergy)[0];
      const lowNotes = entries.filter((e) => e.month === lowest.month).slice(0, 2).map((e) => `${e.date}: "${e.note}"`);
      const highNotes = entries.filter((e) => e.month === highest.month).slice(0, 2).map((e) => `${e.date}: "${e.note}"`);

      add({
        category: 'Drainer',
        severity: lowest.avgEnergy <= 4 ? 'High' : 'Medium',
        evidenceStrength: lowNotes.length >= 2 ? 'Strong' : 'Thin',
        title: `${lowest.month} was your lowest-energy month (${lowest.avgEnergy}/10)`,
        summary: `Average recorded energy dipped to ${lowest.avgEnergy}/10 across ${lowest.count} logged entr${lowest.count === 1 ? 'y' : 'ies'}.` +
          (lowNotes.length < 2 ? ' Evidence is thin — only one entry covers this month.' : ''),
        evidence: lowNotes,
        month: lowest.month
      });

      if (highest.month !== lowest.month) {
        add({
          category: 'Win',
          severity: 'Medium',
          evidenceStrength: highNotes.length >= 2 ? 'Strong' : 'Moderate',
          title: `${highest.month} was your peak energy month (${highest.avgEnergy}/10)`,
          summary: `Energy peaked at ${highest.avgEnergy}/10 in ${highest.month}. Look closely at the conditions present here so you can deliberately repeat them.`,
          evidence: highNotes,
          month: highest.month
        });
      }
    }

    if (drainHits.length > 0) {
      add({
        category: 'Pattern',
        severity: drainHits.length >= 3 ? 'High' : 'Medium',
        evidenceStrength: drainHits.length >= 3 ? 'Strong' : drainHits.length === 2 ? 'Moderate' : 'Thin',
        title: 'Reactive crunch & recovery debt cluster together',
        summary: `${drainHits.length} entr${drainHits.length === 1 ? 'y flags' : 'ies flag'} urgent incidents, late nights, or low energy (≤4/10). When sleep or routines drop, stress compounds quickly.`,
        evidence: drainHits.slice(0, 3).map((e) => `${e.date}: "${e.note}"`),
        month: drainHits[0].month
      });
    }

    if (turningHits.length > 0) {
      add({
        category: 'Turning Point',
        severity: 'High',
        evidenceStrength: turningHits.length >= 2 ? 'Strong' : 'Thin',
        title: 'Shifting from reactive fixes to proactive boundaries',
        summary: `Evidence suggests a deliberate pivot toward automation, rest, or saying no—each time followed by calmer reflections or higher energy.`,
        evidence: turningHits.slice(0, 3).map((e) => `${e.date}: "${e.note}"`),
        month: turningHits[0].month
      });
    }

    if (blindspotHits.length > 0) {
      add({
        category: 'Blind Spot',
        severity: 'Medium',
        evidenceStrength: blindspotHits.length >= 2 ? 'Moderate' : 'Thin',
        title: 'Saying yes too quickly when capacity feels temporarily high',
        summary: `Entries show recurring overcommitment (extra projects, scope creep, packed calendars) right after calmer stretches.`,
        evidence: blindspotHits.slice(0, 3).map((e) => `${e.date}: "${e.note}"`),
        month: blindspotHits[0].month
      });
    }

    if (financeHits.length > 0) {
      add({
        category: 'Blind Spot',
        severity: 'Low',
        evidenceStrength: financeHits.length >= 2 ? 'Moderate' : 'Thin',
        title: 'Financial surprises lack a visible buffer note',
        summary: `Only ${financeHits.length} entr${financeHits.length === 1 ? 'y mentions' : 'ies mention'} money or unexpected costs — evidence is limited, so treat this as a lightweight prompt to review expenses.`,
        evidence: financeHits.slice(0, 2).map((e) => `${e.date}: "${e.note}"`),
        month: financeHits[0].month
      });
    }

    if (insights.length === 0) {
      add({
        category: 'Pattern',
        severity: 'Low',
        evidenceStrength: 'Thin',
        title: 'General log captured — evidence is thin for strong conclusions',
        summary: `Parsed ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}, but dates or energy scores were sparse. Adding YYYY-MM-DD dates and 1–10 energy tags will sharpen future insights.`,
        evidence: entries.slice(0, 2).map((e) => `"${e.note}"`),
        month: 'Not Specified'
      });
    }

    return { insights, plan: buildDefaultPlan(entries) };
  }

  function buildDefaultPlan(entries) {
    const hasOutages = entries.some((e) => /outage|incident|urgent|burnout/i.test(e.note));
    const hasMeetings = entries.some((e) => /meeting|said yes|scope creep|stretched/i.test(e.note));
    const hasRest = entries.some((e) => /pto|detox|walks|reset|gym/i.test(e.note));

    return [
      {
        timeframe: 'Q1',
        action: hasOutages
          ? 'Automate top 2 noisy alerts and keep an on-call recovery rule (half-day off after late-night incidents).'
          : 'Define one measurable "early warning" metric for overload before it becomes a crunch week.',
        reason: 'Prevents the compounding stress seen during your lowest-energy stretch.'
      },
      {
        timeframe: 'Q2',
        action: hasMeetings
          ? 'Institute a "one-in, one-out" rule for extra commitments and block 2 deep-work mornings weekly.'
          : 'Audit recurring weekly commitments and drop one low-impact obligation.',
        reason: 'Directly counters capacity blind spots after calm sprints.'
      },
      {
        timeframe: 'Q3',
        action: hasRest
          ? 'Pre-book at least one 5+ day offline reset on the calendar before backlog fills the quarter.'
          : 'Schedule a short digital detox weekend to protect mid-year energy.',
        reason: 'Replicates the strongest energy rebound captured in your notes.'
      },
      {
        timeframe: 'Ongoing',
        action: 'Log 1 line per week with Date + Energy (1–10) + 1 honest takeaway.',
        reason: 'Eliminates thin-evidence blind spots for next year’s review.'
      }
    ];
  }

  // --- Rendering ---
  function renderAll() {
    renderKPIs();
    renderChart();
    renderInsights();
    renderPlan();
    renderStory();
    renderChatLog();
    lucide.createIcons();
  }

  function renderKPIs() {
    el.kpiEntries.textContent = String(state.entries.length);
    const monthsCount = state.monthlyStats.length;
    el.kpiMonthsCovered.textContent = monthsCount ? `${monthsCount} month${monthsCount === 1 ? '' : 's'} dated` : 'No dates detected';

    el.kpiInsights.textContent = String(state.insights.length);
    const thinCount = state.insights.filter((i) => i.evidenceStrength === 'Thin').length;
    el.kpiThinEvidence.textContent = `${thinCount} thin-evidence flag${thinCount === 1 ? '' : 's'}`;

    const withEnergy = state.monthlyStats.filter((m) => m.avgEnergy !== null);
    if (withEnergy.length > 0) {
      const peak = [...withEnergy].sort((a, b) => b.avgEnergy - a.avgEnergy)[0];
      const drain = [...withEnergy].sort((a, b) => a.avgEnergy - b.avgEnergy)[0];
      el.kpiPeakMonth.textContent = `Peak: ${peak.month} (${peak.avgEnergy}/10)`;
      el.kpiDrainMonth.textContent = `Drain: ${drain.month} (${drain.avgEnergy}/10)`;
    } else {
      el.kpiPeakMonth.textContent = 'Not Specified';
      el.kpiDrainMonth.textContent = 'No energy scores found';
    }

    el.kpiPrivateCount.textContent = String(state.privateIds.size);
    el.evidenceSummaryBadge.textContent = state.lastEngine === 'gemini' ? 'Engine: Gemini 2.5 Flash' : 'Engine: Local Demo Parser';
  }

  function renderChart() {
    const canvas = document.getElementById('energyChart');
    if (state.chartInstance) state.chartInstance.destroy();

    const labels = state.monthlyStats.map((m) => m.month);
    const energyData = state.monthlyStats.map((m) => m.avgEnergy);
    const countData = state.monthlyStats.map((m) => m.count);

    state.chartInstance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: labels.length ? labels : ['No Dated Entries'],
        datasets: [
          {
            type: 'line',
            label: 'Avg Energy (1–10)',
            data: labels.length ? energyData : [0],
            borderColor: '#4f46e5',
            backgroundColor: 'rgba(79, 70, 229, 0.12)',
            borderWidth: 2.5,
            tension: 0.35,
            fill: true,
            spanGaps: true,
            yAxisID: 'y'
          },
          {
            type: 'bar',
            label: 'Entries Logged',
            data: labels.length ? countData : [state.entries.length],
            backgroundColor: 'rgba(148, 163, 184, 0.35)',
            borderRadius: 6,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          y: { beginAtZero: true, max: 10, title: { display: true, text: 'Energy' } },
          y1: { beginAtZero: true, position: 'right', grid: { drawOnChartArea: false }, ticks: { stepSize: 1 }, title: { display: true, text: 'Count' } }
        },
        plugins: {
          legend: { position: 'top', labels: { boxWidth: 12, font: { size: 12 } } }
        }
      }
    });
  }

  function renderInsights() {
    const cat = el.filterCategory.value;
    const sortBy = el.sortInsights.value;
    const sevRank = { High: 1, Medium: 2, Low: 3 };
    const confRank = { Strong: 1, Moderate: 2, Thin: 3 };

    let list = state.insights.filter((i) => cat === 'all' || i.category === cat);
    list.sort((a, b) => {
      if (sortBy === 'severity') return (sevRank[a.severity] || 9) - (sevRank[b.severity] || 9);
      if (sortBy === 'confidence') return (confRank[a.evidenceStrength] || 9) - (confRank[b.evidenceStrength] || 9);
      return a.category.localeCompare(b.category);
    });

    el.filteredCountText.textContent = `Showing ${list.length} of ${state.insights.length} insights`;
    el.insightsGrid.innerHTML = '';

    if (list.length === 0) {
      el.insightsGrid.innerHTML = '<div class="col-span-full text-center py-8 text-sm text-slate-500 bg-white rounded-2xl border border-dashed border-slate-300">No insights match this filter.</div>';
      return;
    }

    const fragment = document.createDocumentFragment();
    list.forEach((item) => {
      const isPrivate = state.privateIds.has(item.id);
      const challengeNote = state.challengedIds.get(item.id);
      const sevColors = {
        High: 'bg-rose-50 text-rose-700 border-rose-200',
        Medium: 'bg-amber-50 text-amber-800 border-amber-200',
        Low: 'bg-slate-100 text-slate-700 border-slate-200'
      };
      const evColors = {
        Strong: 'text-emerald-700 bg-emerald-50 border-emerald-200',
        Moderate: 'text-blue-700 bg-blue-50 border-blue-200',
        Thin: 'text-amber-800 bg-amber-50 border-amber-200'
      };

      const card = document.createElement('article');
      card.className = `bg-white rounded-2xl border p-5 shadow-sm flex flex-col justify-between gap-4 transition-all ${isPrivate ? 'border-slate-300 opacity-80 bg-slate-50' : 'border-slate-200'}`;
      card.innerHTML = `
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-md text-xs font-semibold bg-brand-50 text-brand-700 border border-brand-200">${escapeHtml(item.category)}</span>
              <span class="px-2 py-0.5 rounded-md text-xs font-medium border ${sevColors[item.severity] || sevColors.Low}">${escapeHtml(item.severity)} Priority</span>
              <span class="px-2 py-0.5 rounded-md text-xs font-medium border ${evColors[item.evidenceStrength] || evColors.Moderate}">Evidence: ${escapeHtml(item.evidenceStrength)}</span>
            </div>
            ${isPrivate ? '<span class="text-xs font-semibold text-slate-600 flex items-center gap-1"><i data-lucide="lock" class="w-3 h-3"></i> Private</span>' : ''}
          </div>
          <h4 class="text-base font-bold text-slate-900 leading-snug">${escapeHtml(item.title)}</h4>
          <p class="text-sm text-slate-600 leading-relaxed">${escapeHtml(item.summary)}</p>
          ${challengeNote ? `<div class="rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs text-indigo-900"><strong>Your note / challenge:</strong> ${escapeHtml(challengeNote)}</div>` : ''}
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
            <p class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Evidence</p>
            ${item.evidence.map((ev) => `<p class="text-xs text-slate-700 font-mono truncate" title="${escapeHtml(ev)}">• ${escapeHtml(ev)}</p>`).join('')}
          </div>
        </div>
        <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <button data-privacy="${escapeHtml(item.id)}" type="button" aria-pressed="${isPrivate ? 'true' : 'false'}" class="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors ${isPrivate ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}">
            <i data-lucide="${isPrivate ? 'eye' : 'eye-off'}" class="w-3.5 h-3.5"></i>
            ${isPrivate ? 'Show in Story' : 'Mark Private'}
          </button>
          <button data-challenge="${escapeHtml(item.id)}" type="button" class="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900 px-2 py-1.5 rounded-lg hover:bg-brand-50 transition-colors">
            <i data-lucide="message-square-plus" class="w-3.5 h-3.5"></i>
            Challenge
          </button>
        </div>
      `;
      fragment.appendChild(card);
    });
    el.insightsGrid.appendChild(fragment);

    el.insightsGrid.querySelectorAll('[data-privacy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.privacy;
        if (state.privateIds.has(id)) state.privateIds.delete(id);
        else state.privateIds.add(id);
        renderKPIs();
        renderInsights();
        renderStory();
        showToast(state.privateIds.has(id) ? 'Marked private — excluded from your Shareable Story.' : 'Insight restored to Shareable Story.', 'info');
      });
    });

    el.insightsGrid.querySelectorAll('[data-challenge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = state.insights.find((i) => i.id === btn.dataset.challenge);
        if (!item) return;
        switchTab('qa');
        el.qaInput.value = `I want to challenge "${item.title}": `;
        el.qaInput.focus();
      });
    });

    lucide.createIcons();
  }

  function renderPlan() {
    el.planList.innerHTML = state.plan.map((p, idx) => `
      <div class="flex gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
        <div class="shrink-0 w-16 h-8 rounded-lg bg-brand-600 text-white text-xs font-bold flex items-center justify-center">
          ${escapeHtml(p.timeframe || `Step ${idx + 1}`)}
        </div>
        <div>
          <p class="text-sm font-semibold text-slate-900">${escapeHtml(p.action)}</p>
          <p class="text-xs text-slate-600 mt-1">Why: ${escapeHtml(p.reason)}</p>
        </div>
      </div>
    `).join('');
  }

  function renderStory() {
    el.storyPreview.textContent = buildShareableStory();
  }

  function buildShareableStory() {
    const publicInsights = state.insights.filter((i) => !state.privateIds.has(i.id));
    const wins = publicInsights.filter((i) => i.category === 'Win' || i.category === 'Turning Point');
    const lessons = publicInsights.filter((i) => i.category !== 'Win' && i.category !== 'Turning Point');
    const lines = [
      'MY YEAR IN REVIEW — HONEST HIGHLIGHTS',
      '------------------------------------',
      `Based on ${state.entries.length} logged notes across ${state.monthlyStats.length || 'multiple'} months.`,
      state.privateIds.size > 0 ? `(${state.privateIds.size} private item${state.privateIds.size === 1 ? '' : 's'} intentionally omitted.)` : '',
      ''
    ];
    if (wins.length) {
      lines.push('HIGHLIGHTS & TURNING POINTS');
      wins.forEach((w) => lines.push(`• ${w.title} — ${w.summary}`));
      lines.push('');
    }
    if (lessons.length) {
      lines.push('PATTERNS & HONEST LESSONS');
      lessons.forEach((l) => lines.push(`• ${l.title} — ${l.summary}`));
      lines.push('');
    }
    lines.push('NEXT YEAR FOCUS');
    state.plan.slice(0, 3).forEach((p) => lines.push(`• [${p.timeframe}] ${p.action}`));
    return lines.filter((l) => l !== undefined).join('\n').trim();
  }

  // --- Ask & Challenge Q&A ---
  async function handleAskQuestion(question) {
    state.chatHistory.push({ role: 'user', text: question });
    renderChatLog();

    let reply = '';
    if (state.apiKey) {
      try {
        const ctx = state.entries.slice(0, 80).map((e) => `[${e.date}|${e.energy ?? '?'}] ${e.note}`).join('\n');
        const raw = await callGeminiRaw(`Answer strictly using these year-in-review entries. If evidence is thin, say so plainly. Return JSON {"answer": "..."}.\n\nQuestion: ${question}\n\nEntries:\n${ctx}`);
        const parsed = safeParseJson(raw);
        reply = parsed?.answer || buildLocalAnswer(question);
      } catch (err) {
        showToast(`Gemini Q&A failed (${err?.message || 'network error'}). Using local fallback.`, 'error');
        reply = buildLocalAnswer(question);
      }
    } else {
      reply = buildLocalAnswer(question);
    }

    // If user is challenging an insight, save the note to that insight card
    const challengeMatch = question.match(/challenge\s+"([^"]+)"\s*:\s*(.+)/i);
    if (challengeMatch) {
      const target = state.insights.find((i) => i.title.toLowerCase() === challengeMatch[1].toLowerCase());
      if (target) {
        state.challengedIds.set(target.id, challengeMatch[2].trim());
        renderInsights();
        reply = `Noted — I attached your perspective to "${target.title}" so the conclusion reflects your context. Re-review the card anytime in Insights & Trends.`;
      }
    }

    state.chatHistory.push({ role: 'assistant', text: reply });
    renderChatLog();
  }

  function buildLocalAnswer(q) {
    const lower = q.toLowerCase();
    const withEnergy = state.monthlyStats.filter((m) => m.avgEnergy !== null);

    if (/drain|worst|lowest|burn/.test(lower) && withEnergy.length) {
      const low = [...withEnergy].sort((a, b) => a.avgEnergy - b.avgEnergy)[0];
      const quotes = state.entries.filter((e) => e.month === low.month).map((e) => `"${e.note}"`).slice(0, 2);
      return `${low.month} drained you most (avg ${low.avgEnergy}/10 across ${low.count} entries). Evidence: ${quotes.join(' | ') || 'Not Specified'}.`;
    }
    if (/turning|pivot|change|shift/.test(lower)) {
      const tp = state.insights.find((i) => i.category === 'Turning Point');
      return tp ? `Biggest turning point: ${tp.title}. ${tp.summary} Evidence: ${tp.evidence[0]}` : 'No clear turning point stood out strongly; evidence is thin.';
    }
    if (/thin|weak|missing|evidence/.test(lower)) {
      const thin = state.insights.filter((i) => i.evidenceStrength === 'Thin');
      return thin.length
        ? `${thin.length} insight(s) have thin evidence: ${thin.map((t) => `"${t.title}"`).join(', ')}. Add more dated entries to verify these.`
        : 'All current insights are backed by at least 2 entries.';
    }
    return `Based on ${state.entries.length} entries, your clearest signal is: ${state.insights[0]?.title || 'General log'}. Add a Gemini API key in Settings for open-ended reasoning, or try asking "Which months drained me most, and why?".`;
  }

  function renderChatLog() {
    if (state.chatHistory.length === 0) {
      el.chatLog.innerHTML = '<p class="text-xs text-slate-400 italic py-2">No questions asked yet. Click a prompt above or ask anything about your year.</p>';
      return;
    }
    el.chatLog.innerHTML = state.chatHistory.map((m) => `
      <div class="flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}">
        <div class="max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${m.role === 'user' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-800 border border-slate-200'}">
          ${escapeHtml(m.text)}
        </div>
      </div>
    `).join('');
    el.chatLog.scrollTop = el.chatLog.scrollHeight;
  }

  // --- Tabs & Exports ---
  function switchTab(name) {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === name;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.className = active
        ? 'tab-btn px-3.5 py-2 rounded-lg text-sm font-semibold bg-brand-600 text-white transition-colors'
        : 'tab-btn px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-200/70 transition-colors';
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `tab-${name}`);
    });
  }

  function buildPlainReport() {
    return [
      'YEAR-IN-REVIEW ANALYST REPORT',
      `Entries Parsed: ${state.entries.length} | Engine: ${state.lastEngine}`,
      '',
      'INSIGHTS:',
      ...state.insights.map((i) => {
        const priv = state.privateIds.has(i.id) ? ' [PRIVATE]' : '';
        return `- [${i.category} | ${i.severity} | Evidence: ${i.evidenceStrength}]${priv} ${i.title}\n  ${i.summary}\n  Evidence: ${i.evidence.join(' ; ')}`;
      }),
      '',
      'NEXT-YEAR PLAN:',
      ...state.plan.map((p) => `- [${p.timeframe}] ${p.action} (Why: ${p.reason})`)
    ].join('\n');
  }

  /** Neutralize spreadsheet formula injection prefixes (=, +, -, @, tab, CR). */
  function sanitizeCsvCell(value) {
    const str = String(value ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  }

  function buildCsvReport() {
    const headers = ['Category', 'Severity', 'EvidenceStrength', 'Month', 'Private', 'Title', 'Summary', 'Evidence'];
    const rows = state.insights.map((i) => [
      i.category, i.severity, i.evidenceStrength, i.month,
      state.privateIds.has(i.id) ? 'Yes' : 'No',
      i.title, i.summary, i.evidence.join(' | ')
    ].map(sanitizeCsvCell).join(','));
    return [headers.join(','), ...rows].join('\n');
  }

  async function copyToClipboard(text, msg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(msg, 'success');
    } catch {
      showToast('Clipboard permission denied. Use Download .TXT instead.', 'warning');
    }
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${filename}`, 'success');
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', init);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      MAX_ROWS,
      SAMPLE_DATA,
      state,
      parseRawInput,
      parseCsvLine,
      safeParseJson,
      computeMonthlyStats,
      runLocalAnalysis,
      buildDefaultPlan,
      buildShareableStory,
      buildLocalAnswer,
      sanitizeCsvCell,
      buildCsvReport,
      escapeHtml
    };
  }
})();