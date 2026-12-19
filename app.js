/**
 * Year-in-Review Analyst (PromptWars 2026)
 * Lightweight, zero-backend static app powered by live Gemini 3.1 Flash Lite.
 */

(() => {
  'use strict';

  const MAX_ROWS = 500;
  const REQUEST_TIMEOUT_MS = 30000;
  const STORAGE_KEY = 'yir_analyst_gemini_key';
  const API_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent';
  const PROXY_ENDPOINT = 'https://script.google.com/macros/s/AKfycbyW94ZVXIGyr5HWqC83c2i0J9lm0OnUvll4m7Q0gqU8OjyrlbuHBRTEblvkqECF6fXItA/exec';

  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const CSV_HEADER_RE = /^(date|month|timestamp)[,|\t]/i;
  const DATE_RE = /\b(20\d{2})-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?\b/;
  const YEAR_MONTH_RE = /\d{4}-\d{2}/;
  const ENERGY_RE = /energy\s*[:=]\s*(\d{1,2})/i;
  const FORMULA_RE = /^[=+\-@\t\r]/;
  const VALID_CATEGORIES = new Set(['Pattern', 'Turning Point', 'Blind Spot', 'Win', 'Drainer']);
  const VALID_SEVERITIES = new Set(['High', 'Medium', 'Low']);
  const VALID_EVIDENCE = new Set(['Strong', 'Moderate', 'Thin']);
  const SEV_RANK = { High: 1, Medium: 2, Low: 3 };
  const CONF_RANK = { Strong: 1, Moderate: 2, Thin: 3 };
  const CAT_COLORS = {
    Drainer: 'bg-rose-100 text-rose-800 border-rose-200',
    Pattern: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    'Turning Point': 'bg-amber-100 text-amber-900 border-amber-200',
    Win: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    'Blind Spot': 'bg-purple-100 text-purple-800 border-purple-200'
  };
  const SEV_COLORS = {
    High: 'bg-rose-50 text-rose-700 border-rose-200',
    Medium: 'bg-amber-50 text-amber-800 border-amber-200',
    Low: 'bg-slate-100 text-slate-700 border-slate-200'
  };
  const EV_COLORS = {
    Strong: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    Moderate: 'text-blue-700 bg-blue-50 border-blue-200',
    Thin: 'text-amber-800 bg-amber-50 border-amber-200'
  };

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
    lastEngine: 'gemini'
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
      showToast(state.apiKey ? 'Gemini API key saved locally.' : 'API key cleared. Enter a key to run live analysis.', state.apiKey ? 'success' : 'warning');
    });
    el.removeKeyBtn.addEventListener('click', () => {
      state.apiKey = '';
      el.apiKeyInput.value = '';
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      updateModeBadge();
      closeModal();
      showToast('API key removed. Enter a Gemini API key in Settings to run live analysis.', 'warning');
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

    // Tabs (click + WAI-ARIA ArrowLeft/ArrowRight keyboard navigation)
    const tabBtns = Array.from(document.querySelectorAll('.tab-btn'));
    tabBtns.forEach((btn, idx) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
      btn.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const nextIdx = e.key === 'ArrowRight'
          ? (idx + 1) % tabBtns.length
          : (idx - 1 + tabBtns.length) % tabBtns.length;
        const nextBtn = tabBtns[nextIdx];
        switchTab(nextBtn.dataset.tab);
        nextBtn.focus();
      });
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

  function requireApiKey() {
    if (state.apiKey || PROXY_ENDPOINT) return true;
    el.apiKeyInput.value = '';
    el.settingsModal.classList.remove('hidden');
    el.apiKeyInput.focus();
    showToast('Enter a Gemini API key in Settings to run live analysis.', 'warning');
    return false;
  }

  function updateModeBadge() {
    const isLive = Boolean(state.apiKey || PROXY_ENDPOINT);
    el.modeBadge.className = isLive
      ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-400/20 text-white border border-emerald-200/50 backdrop-blur-sm'
      : 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/25 text-white border border-rose-200/60 backdrop-blur-sm';
    el.modeBadge.replaceChildren();
    const dot = document.createElement('span');
    dot.className = `w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-300' : 'bg-amber-300'}`;
    el.modeBadge.appendChild(dot);
    el.modeBadge.appendChild(document.createTextNode(isLive ? ' Live Gemini (3.1 Flash Lite)' : ' API Key Required'));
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

  /**
   * Parse CSV, pipe-separated, or freeform year-in-review notes.
   * Strictly caps output at MAX_ROWS (500) data entries and never invents missing dates.
   * @param {string} raw
   * @returns {Array<{id:number, date:string, month:string, energy:number|null, tag:string, note:string}>}
   */
  function parseRawInput(raw) {
    if (!raw || typeof raw !== 'string') return [];
    const lines = raw.split(/\r?\n/);
    const entries = [];
    let isFirstNonEmpty = true;

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (!line) continue;

      if (isFirstNonEmpty) {
        isFirstNonEmpty = false;
        if (CSV_HEADER_RE.test(line)) continue;
      }

      if (entries.length >= MAX_ROWS) break;

      let dateStr = 'Not Specified';
      let monthKey = 'Not Specified';
      let energy = null;
      let tag = 'General';
      let note = line;

      const dateMatch = line.match(DATE_RE);
      if (dateMatch) {
        dateStr = dateMatch[0];
        const mIdx = parseInt(dateMatch[2], 10) - 1;
        monthKey = MONTH_NAMES[mIdx] || 'Not Specified';
      }

      if (line.includes('|')) {
        const parts = line.split('|').map((p) => p.trim());
        note = parts[parts.length - 1] || line;
        for (let j = 0; j < parts.length; j += 1) {
          const eMatch = parts[j].match(ENERGY_RE);
          if (eMatch) energy = Math.max(1, Math.min(10, parseInt(eMatch[1], 10)));
        }
      } else if (line.split(',').length >= 3) {
        const cols = parseCsvLine(line);
        if (cols[0] && YEAR_MONTH_RE.test(cols[0])) dateStr = cols[0].trim();
        const maybeNum = Number(cols[1]);
        if (cols[1] !== '' && !Number.isNaN(maybeNum) && maybeNum >= 1 && maybeNum <= 10) {
          energy = maybeNum;
          tag = (cols[2] || 'General').trim() || 'General';
          note = cols.slice(3).join(', ').trim() || cols[2] || line;
        } else {
          note = cols.join(', ').trim();
        }
      }

      entries.push({
        id: entries.length + 1,
        date: dateStr,
        month: monthKey,
        energy,
        tag,
        note
      });
    }

    return entries;
  }

  /** Parse a single CSV line respecting RFC 4180 quoted commas and doubled-quote escapes. */
  function parseCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  // --- Main Analysis Flow (Live-Only) ---
  async function handleAnalyze() {
    if (!requireApiKey()) return;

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
    el.analyzeBtn.setAttribute('aria-busy', 'true');
    el.analyzeBtnText.textContent = 'Analyzing...';

    // Always compute monthly stats deterministically so the chart never hallucinates dates
    state.monthlyStats = computeMonthlyStats(entries);

    try {
      const result = await runGeminiAnalysis(entries);
      state.lastEngine = 'gemini';
      state.insights = result.insights;
      state.plan = result.plan;

      renderAll();
      el.resultsSection.classList.remove('hidden');
      el.resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      showToast('Live analysis complete via Gemini 3.1 Flash Lite.', 'success');
    } catch (err) {
      const msg = err?.name === 'AbortError'
        ? 'Gemini API request timed out after 30 seconds. Please try again.'
        : `Gemini API failed (${err?.message || 'network error'}). No fallback data was generated.`;
      showToast(msg, 'error');
    } finally {
      el.analyzeBtn.disabled = false;
      el.analyzeBtn.setAttribute('aria-busy', 'false');
      el.analyzeBtnText.textContent = 'Analyze My Year';
    }
  }

  // --- Gemini 3.1 Flash Lite Structured JSON Call ---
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
        category: VALID_CATEGORIES.has(item.category) ? item.category : 'Pattern',
        severity: VALID_SEVERITIES.has(item.severity) ? item.severity : 'Medium',
        evidenceStrength: VALID_EVIDENCE.has(item.evidenceStrength) ? item.evidenceStrength : 'Moderate',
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
        : []
    };
  }

  /**
   * Call Gemini 3.1 Flash Lite via the Apps Script server proxy (default)
   * or directly via x-goog-api-key when a custom key is stored locally.
   * @param {string} prompt
   * @returns {Promise<string>}
   */
  async function callGeminiRaw(prompt) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const payload = JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: 'application/json'
      }
    });
    const useCustomKey = Boolean(state.apiKey);
    const targetUrl = useCustomKey ? API_ENDPOINT : PROXY_ENDPOINT;
    const headers = useCustomKey
      ? { 'Content-Type': 'application/json', 'x-goog-api-key': state.apiKey }
      : { 'Content-Type': 'text/plain' };

    try {
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: payload
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data?.error?.message) throw new Error(data.error.message);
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
    el.evidenceSummaryBadge.textContent = 'Engine: Gemini 3.1 Flash Lite (Live)';
    el.evidenceSummaryBadge.className = 'text-xs font-semibold px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200';
  }

  function renderChart() {
    const canvas = document.getElementById('energyChart');
    if (state.chartInstance) state.chartInstance.destroy();

    const ctx = canvas.getContext('2d');
    const energyGradient = ctx.createLinearGradient(0, 0, 0, 260);
    energyGradient.addColorStop(0, 'rgba(139, 92, 246, 0.34)');
    energyGradient.addColorStop(0.55, 'rgba(99, 102, 241, 0.14)');
    energyGradient.addColorStop(1, 'rgba(99, 102, 241, 0.01)');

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
            borderColor: '#6366f1',
            backgroundColor: energyGradient,
            pointBackgroundColor: '#8b5cf6',
            pointBorderColor: '#ffffff',
            pointBorderWidth: 2,
            pointRadius: 4.5,
            pointHoverRadius: 6,
            borderWidth: 3,
            tension: 0.35,
            fill: true,
            spanGaps: true,
            yAxisID: 'y'
          },
          {
            type: 'bar',
            label: 'Entries Logged',
            data: labels.length ? countData : [state.entries.length],
            backgroundColor: 'rgba(6, 182, 212, 0.55)',
            borderColor: '#0891b2',
            borderWidth: 1,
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

    const list = state.insights.filter((i) => cat === 'all' || i.category === cat);
    list.sort((a, b) => {
      if (sortBy === 'severity') return (SEV_RANK[a.severity] || 9) - (SEV_RANK[b.severity] || 9);
      if (sortBy === 'confidence') return (CONF_RANK[a.evidenceStrength] || 9) - (CONF_RANK[b.evidenceStrength] || 9);
      return a.category.localeCompare(b.category);
    });

    el.filteredCountText.textContent = `Showing ${list.length} of ${state.insights.length} insights`;
    el.insightsGrid.replaceChildren();

    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'col-span-full text-center py-8 text-sm text-slate-500 bg-white rounded-2xl border border-dashed border-slate-300';
      empty.textContent = 'No insights match this filter.';
      el.insightsGrid.appendChild(empty);
      return;
    }

    const makeIcon = (name, cls) => {
      const icon = document.createElement('i');
      icon.setAttribute('data-lucide', name);
      icon.setAttribute('aria-hidden', 'true');
      icon.className = cls;
      return icon;
    };

    const fragment = document.createDocumentFragment();
    list.forEach((item) => {
      const isPrivate = state.privateIds.has(item.id);
      const challengeNote = state.challengedIds.get(item.id);

      const card = document.createElement('article');
      card.className = `bg-white rounded-2xl border p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 flex flex-col justify-between gap-4 transition-all duration-200 ${isPrivate ? 'border-slate-300 opacity-80 bg-slate-50' : 'border-slate-200'}`;

      const body = document.createElement('div');
      body.className = 'space-y-2.5';

      const headerRow = document.createElement('div');
      headerRow.className = 'flex flex-wrap items-center justify-between gap-2';

      const badges = document.createElement('div');
      badges.className = 'flex flex-wrap items-center gap-1.5';

      const catBadge = document.createElement('span');
      catBadge.className = `px-2.5 py-0.5 rounded-full text-xs font-semibold border ${CAT_COLORS[item.category] || CAT_COLORS.Pattern}`;
      catBadge.textContent = item.category;

      const sevBadge = document.createElement('span');
      sevBadge.className = `px-2 py-0.5 rounded-md text-xs font-medium border ${SEV_COLORS[item.severity] || SEV_COLORS.Low}`;
      sevBadge.textContent = `${item.severity} Priority`;

      const evBadge = document.createElement('span');
      evBadge.className = `px-2 py-0.5 rounded-md text-xs font-medium border ${EV_COLORS[item.evidenceStrength] || EV_COLORS.Moderate}`;
      evBadge.textContent = `Evidence: ${item.evidenceStrength}`;

      badges.append(catBadge, sevBadge, evBadge);
      headerRow.appendChild(badges);

      if (isPrivate) {
        const privTag = document.createElement('span');
        privTag.className = 'text-xs font-semibold text-slate-600 flex items-center gap-1';
        privTag.append(makeIcon('lock', 'w-3 h-3'), document.createTextNode(' Private'));
        headerRow.appendChild(privTag);
      }

      const title = document.createElement('h4');
      title.className = 'text-base font-bold text-slate-900 leading-snug';
      title.textContent = item.title;

      const summary = document.createElement('p');
      summary.className = 'text-sm text-slate-600 leading-relaxed';
      summary.textContent = item.summary;

      body.append(headerRow, title, summary);

      if (challengeNote) {
        const noteBox = document.createElement('div');
        noteBox.className = 'rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-2 text-xs text-indigo-900';
        const strong = document.createElement('strong');
        strong.textContent = 'Your note / challenge: ';
        noteBox.append(strong, document.createTextNode(challengeNote));
        body.appendChild(noteBox);
      }

      const evBox = document.createElement('div');
      evBox.className = 'rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1';
      const evLabel = document.createElement('p');
      evLabel.className = 'text-[11px] font-semibold uppercase tracking-wider text-slate-500';
      evLabel.textContent = 'Evidence';
      evBox.appendChild(evLabel);
      item.evidence.forEach((ev) => {
        const evLine = document.createElement('p');
        evLine.className = 'text-xs text-slate-700 font-mono truncate';
        evLine.title = ev;
        evLine.textContent = `• ${ev}`;
        evBox.appendChild(evLine);
      });
      body.appendChild(evBox);

      const footer = document.createElement('div');
      footer.className = 'flex items-center justify-between gap-2 pt-2 border-t border-slate-100';

      const privBtn = document.createElement('button');
      privBtn.type = 'button';
      privBtn.dataset.privacy = item.id;
      privBtn.setAttribute('aria-pressed', isPrivate ? 'true' : 'false');
      privBtn.className = `inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors ${isPrivate ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`;
      privBtn.append(makeIcon(isPrivate ? 'eye' : 'eye-off', 'w-3.5 h-3.5'), document.createTextNode(isPrivate ? ' Show in Story' : ' Mark Private'));
      privBtn.addEventListener('click', () => {
        if (state.privateIds.has(item.id)) state.privateIds.delete(item.id);
        else state.privateIds.add(item.id);
        renderKPIs();
        renderInsights();
        renderStory();
        showToast(state.privateIds.has(item.id) ? 'Marked private — excluded from your Shareable Story.' : 'Insight restored to Shareable Story.', 'info');
      });

      const chalBtn = document.createElement('button');
      chalBtn.type = 'button';
      chalBtn.dataset.challenge = item.id;
      chalBtn.className = 'inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900 px-2 py-1.5 rounded-lg hover:bg-brand-50 transition-colors';
      chalBtn.append(makeIcon('message-square-plus', 'w-3.5 h-3.5'), document.createTextNode(' Challenge'));
      chalBtn.addEventListener('click', () => {
        switchTab('qa');
        el.qaInput.value = `I want to challenge "${item.title}": `;
        el.qaInput.focus();
      });

      footer.append(privBtn, chalBtn);
      card.append(body, footer);
      fragment.appendChild(card);
    });
    el.insightsGrid.appendChild(fragment);

    if (typeof lucide !== 'undefined') {
      lucide.createIcons({ root: el.insightsGrid });
    }
  }

  function renderPlan() {
    el.planList.replaceChildren();
    const fragment = document.createDocumentFragment();
    state.plan.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'flex gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200';

      const badge = document.createElement('div');
      badge.className = 'shrink-0 w-16 h-8 rounded-lg bg-brand-600 text-white text-xs font-bold flex items-center justify-center';
      badge.textContent = p.timeframe || `Step ${idx + 1}`;

      const body = document.createElement('div');
      const action = document.createElement('p');
      action.className = 'text-sm font-semibold text-slate-900';
      action.textContent = p.action;
      const reason = document.createElement('p');
      reason.className = 'text-xs text-slate-600 mt-1';
      reason.textContent = `Why: ${p.reason}`;

      body.append(action, reason);
      row.append(badge, body);
      fragment.appendChild(row);
    });
    el.planList.appendChild(fragment);
  }

  function renderStory() {
    el.storyPreview.textContent = buildShareableStory();
  }

  /** Build a privacy-filtered shareable story omitting all insights in state.privateIds. */
  function buildShareableStory() {
    const wins = [];
    const lessons = [];
    for (let i = 0; i < state.insights.length; i += 1) {
      const item = state.insights[i];
      if (state.privateIds.has(item.id)) continue;
      if (item.category === 'Win' || item.category === 'Turning Point') wins.push(item);
      else lessons.push(item);
    }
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

  // --- Ask & Challenge Q&A (Live-Only) ---
  async function handleAskQuestion(question) {
    // Allow local annotation when challenging an insight
    const challengeMatch = question.match(/challenge\s+"([^"]+)"\s*:\s*(.+)/i);
    if (challengeMatch) {
      const target = state.insights.find((i) => i.title.toLowerCase() === challengeMatch[1].toLowerCase());
      if (target) {
        state.chatHistory.push({ role: 'user', text: question });
        state.challengedIds.set(target.id, challengeMatch[2].trim());
        renderInsights();
        state.chatHistory.push({
          role: 'assistant',
          text: `Noted — I attached your perspective to "${target.title}" so the conclusion reflects your context. Re-review the card anytime in Insights & Trends.`
        });
        renderChatLog();
        return;
      }
    }

    if (!requireApiKey()) return;

    state.chatHistory.push({ role: 'user', text: question });
    renderChatLog();

    try {
      const ctx = state.entries.slice(0, 80).map((e) => `[${e.date}|${e.energy ?? '?'}] ${e.note}`).join('\n');
      const raw = await callGeminiRaw(`Answer strictly using these year-in-review entries. If evidence is thin, say so plainly. Return JSON {"answer": "..."}.\n\nQuestion: ${question}\n\nEntries:\n${ctx}`);
      const parsed = safeParseJson(raw);
      if (!parsed?.answer) throw new Error('Malformed JSON answer');
      state.chatHistory.push({ role: 'assistant', text: String(parsed.answer) });
      renderChatLog();
    } catch (err) {
      const msg = err?.name === 'AbortError'
        ? 'Gemini Q&A timed out after 30 seconds. Please try again.'
        : `Gemini Q&A failed (${err?.message || 'network error'}). No mock answer was returned.`;
      showToast(msg, 'error');
    }
  }

  function renderChatLog() {
    el.chatLog.replaceChildren();
    if (state.chatHistory.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-xs text-slate-400 italic py-2';
      empty.textContent = 'No questions asked yet. Click a prompt above or ask anything about your year.';
      el.chatLog.appendChild(empty);
      return;
    }
    const fragment = document.createDocumentFragment();
    state.chatHistory.forEach((m) => {
      const wrap = document.createElement('div');
      wrap.className = `flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`;
      const bubble = document.createElement('div');
      bubble.className = `max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${m.role === 'user' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-800 border border-slate-200'}`;
      bubble.textContent = m.text;
      wrap.appendChild(bubble);
      fragment.appendChild(wrap);
    });
    el.chatLog.appendChild(fragment);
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
    const safe = FORMULA_RE.test(str) ? `'${str}` : str;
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
      API_ENDPOINT,
      PROXY_ENDPOINT,
      SAMPLE_DATA,
      state,
      parseRawInput,
      parseCsvLine,
      safeParseJson,
      computeMonthlyStats,
      runGeminiAnalysis,
      callGeminiRaw,
      buildShareableStory,
      buildPlainReport,
      sanitizeCsvCell,
      buildCsvReport,
      escapeHtml
    };
  }
})();