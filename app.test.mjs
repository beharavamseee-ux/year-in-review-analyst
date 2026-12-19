import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('./app.js');

const ROOT = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

function resetState() {
  core.state.entries = [];
  core.state.insights = [];
  core.state.monthlyStats = [];
  core.state.plan = [];
  core.state.chatHistory = [];
  core.state.privateIds.clear();
  core.state.challengedIds.clear();
  core.state.apiKey = '';
  core.state.lastEngine = 'gemini';
}

function mockFetchOnce(impl) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  return () => {
    globalThis.fetch = original;
  };
}

// --- Static Security, CSP & Accessibility Compliance ---

test('static audit: zero innerHTML usage and zero hardcoded API keys in app code', () => {
  const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const twConfig = fs.readFileSync(path.join(ROOT, 'tailwind-config.js'), 'utf8');

  assert.equal(/\.innerHTML\b/.test(appJs), false, 'app.js must not use innerHTML');
  assert.equal(/AIza[0-9A-Za-z_-]{10,}/.test(appJs + indexHtml + twConfig), false, 'No hardcoded Gemini API keys allowed');
});

test('static audit: strict CSP with no script-src unsafe-inline and pinned SRI hashes on libraries', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const cspMatch = indexHtml.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i);
  assert.ok(cspMatch, 'CSP meta tag must exist');
  const scriptSrc = cspMatch[1].match(/script-src\s+([^;]+)/i)?.[1] || '';
  assert.equal(scriptSrc.includes('unsafe-inline'), false, 'script-src must not permit unsafe-inline');
  assert.match(indexHtml, /chart\.js@4\.4\.1\/dist\/chart\.umd\.min\.js"[^>]*integrity="sha384-/);
  assert.match(indexHtml, /lucide@0\.468\.0\/dist\/umd\/lucide\.min\.js"[^>]*integrity="sha384-/);
  const scripts = [...indexHtml.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 4, 'Expected external script tags');
  for (const [, body] of scripts) {
    assert.equal(body.trim(), '', 'No inline script bodies allowed');
  }
  assert.match(indexHtml, /href="#main-content"/);
});

// --- Parsing & Edge Cases ---

test('parseRawInput handles empty, whitespace-only, and non-string input', () => {
  assert.deepEqual(core.parseRawInput(''), []);
  assert.deepEqual(core.parseRawInput('   \n\n\t  '), []);
  assert.deepEqual(core.parseRawInput(null), []);
  assert.deepEqual(core.parseRawInput(undefined), []);
});

test('parseRawInput strictly caps 500+ rows at MAX_ROWS (500) with and without header', () => {
  const noHeader = Array.from({ length: 530 }, (_, i) => `2026-01-01,7,work,Entry ${i + 1}`).join('\n');
  assert.equal(core.parseRawInput(noHeader).length, core.MAX_ROWS);

  const withHeader = ['date,energy,tag,note', ...Array.from({ length: 530 }, (_, i) => `2026-01-01,7,work,Entry ${i + 1}`)].join('\n');
  assert.equal(core.parseRawInput(withHeader).length, core.MAX_ROWS);
});

test('parseRawInput parses CSV headers, quoted commas, pipe-delimited logs, and freeform notes', () => {
  const input = [
    'date,energy,tag,note',
    '2026-02-10,8,win,"Shipped v2, zero regressions"',
    '2026-03-15 | Energy: 3 | Late night incident call',
    'Random undated note about reading'
  ].join('\n');
  const entries = core.parseRawInput(input);
  assert.equal(entries.length, 3);
  assert.equal(entries[0].energy, 8);
  assert.equal(entries[0].month, 'Feb');
  assert.match(entries[0].note, /Shipped v2, zero regressions/);
  assert.equal(entries[1].energy, 3);
  assert.equal(entries[1].month, 'Mar');
  assert.equal(entries[2].date, 'Not Specified');
  assert.equal(entries[2].month, 'Not Specified');
  assert.equal(entries[2].energy, null);
});

test('parseRawInput clamps out-of-range pipe energy values to 1..10', () => {
  const entries = core.parseRawInput('2026-04-01 | Energy: 99 | Overhyped\n2026-04-02 | Energy: 0 | Exhausted');
  assert.equal(entries[0].energy, 10);
  assert.equal(entries[1].energy, 1);
});

test('parseRawInput ignores empty CSV energy column instead of coercing to 0', () => {
  const entries = core.parseRawInput('2026-05-01,,work,Empty energy cell');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].energy, null);
});

test('parseCsvLine handles RFC 4180 escaped double quotes and empty trailing columns', () => {
  assert.deepEqual(core.parseCsvLine('"a, ""b""",c,'), ['a, "b"', 'c', '']);
});

// --- Monthly Stats (Anti-Hallucination) ---

test('computeMonthlyStats orders chronologically and omits months with no entries', () => {
  const entries = core.parseRawInput([
    '2026-09-01,6,work,Sep note',
    '2026-01-05,8,win,Jan note 1',
    '2026-01-12,6,work,Jan note 2',
    'Undated entry should be ignored'
  ].join('\n'));
  const stats = core.computeMonthlyStats(entries);
  assert.deepEqual(stats.map((s) => s.month), ['Jan', 'Sep']);
  assert.equal(stats[0].avgEnergy, 7);
  assert.equal(stats[0].count, 2);
  assert.equal(stats[1].avgEnergy, 6);
  assert.equal(stats[1].count, 1);
});

test('computeMonthlyStats returns null avgEnergy when entries have dates but no energy scores', () => {
  const entries = core.parseRawInput('2026-06-10 | Just a reflection without a score');
  const stats = core.computeMonthlyStats(entries);
  assert.equal(stats.length, 1);
  assert.equal(stats[0].month, 'Jun');
  assert.equal(stats[0].avgEnergy, null);
});

// --- Privacy & Exports ---

test('buildShareableStory omits Private insights and reports omitted count', () => {
  resetState();
  core.state.entries = core.parseRawInput(core.SAMPLE_DATA);
  core.state.monthlyStats = core.computeMonthlyStats(core.state.entries);
  core.state.insights = [
    { id: 'i1', category: 'Drainer', severity: 'High', evidenceStrength: 'Strong', title: 'Private Burnout', summary: 'Secret context', evidence: ['e1'], month: 'Mar' },
    { id: 'i2', category: 'Win', severity: 'Medium', evidenceStrength: 'Strong', title: 'Public Launch Win', summary: 'Shipped early', evidence: ['e2'], month: 'Jan' }
  ];
  core.state.plan = [{ timeframe: 'Q1', action: 'Keep deep work blocks', reason: 'Worked well' }];
  core.state.privateIds.add('i1');

  const story = core.buildShareableStory();
  assert.equal(story.includes('Private Burnout'), false);
  assert.equal(story.includes('Public Launch Win'), true);
  assert.match(story, /1 private item intentionally omitted/);
});

test('buildPlainReport tags private insights clearly', () => {
  resetState();
  core.state.entries = [{ id: 1, date: '2026-01-01', month: 'Jan', energy: 8, tag: 'win', note: 'Shipped' }];
  core.state.insights = [
    { id: 'i1', category: 'Win', severity: 'Medium', evidenceStrength: 'Thin', title: 'Solo Launch', summary: 'Done', evidence: ['Shipped'], month: 'Jan' }
  ];
  core.state.privateIds.add('i1');
  const report = core.buildPlainReport();
  assert.match(report, /\[PRIVATE\] Solo Launch/);
});

test('escapeHtml and sanitizeCsvCell neutralize XSS and CSV formula injection', () => {
  assert.equal(core.escapeHtml('<img src=x onerror="alert(\'1\')"> &'), '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt; &amp;');
  assert.equal(core.sanitizeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
  assert.equal(core.sanitizeCsvCell('+SUM(A1:A2)'), '"\'+SUM(A1:A2)"');
  assert.equal(core.sanitizeCsvCell('-1+2'), '"\'-1+2"');
  assert.equal(core.sanitizeCsvCell('@HYPERLINK("http://x")'), '"\'@HYPERLINK(""http://x"")"');
  assert.equal(core.sanitizeCsvCell('Normal text'), '"Normal text"');
});

test('buildCsvReport produces quoted, formula-safe CSV rows', () => {
  resetState();
  core.state.insights = [
    { id: 'i1', category: 'Pattern', severity: 'High', evidenceStrength: 'Strong', month: 'Mar', title: '=Evil', summary: 'Has "quotes"', evidence: ['q1', 'q2'] }
  ];
  const csv = core.buildCsvReport();
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^Category,Severity,EvidenceStrength/);
  assert.match(lines[1], /"'=Evil"/);
  assert.match(lines[1], /"Has ""quotes"""/);
});

// --- JSON Parsing ---

test('safeParseJson parses raw JSON, markdown-fenced JSON, and returns null on invalid JSON', () => {
  assert.deepEqual(core.safeParseJson('{"answer":"ok"}'), { answer: 'ok' });
  assert.deepEqual(core.safeParseJson('```json\n{"answer":"fenced"}\n```'), { answer: 'fenced' });
  assert.equal(core.safeParseJson('{broken'), null);
});

// --- Live Gemini Integration (Mocked Fetch) ---

test('callGeminiRaw routes through Apps Script proxy with text/plain when no custom API key is set', async () => {
  resetState();
  let capturedUrl = '';
  let capturedOpts = null;
  const restore = mockFetchOnce(async (url, opts) => {
    capturedUrl = url;
    capturedOpts = opts;
    return {
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] })
    };
  });
  try {
    const out = await core.callGeminiRaw('test prompt');
    assert.equal(out, '{"ok":true}');
    assert.equal(capturedUrl, core.PROXY_ENDPOINT);
    assert.equal(capturedOpts.headers['Content-Type'], 'text/plain');
    assert.equal(capturedOpts.headers['x-goog-api-key'], undefined);
  } finally {
    restore();
  }
});

test('callGeminiRaw uses direct API endpoint and x-goog-api-key header when custom key is set', async () => {
  resetState();
  core.state.apiKey = 'test-user-key-123';
  let capturedUrl = '';
  let capturedOpts = null;
  const restore = mockFetchOnce(async (url, opts) => {
    capturedUrl = url;
    capturedOpts = opts;
    return {
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '{"direct":true}' }] } }] })
    };
  });
  try {
    const out = await core.callGeminiRaw('direct prompt');
    assert.equal(out, '{"direct":true}');
    assert.equal(capturedUrl, core.API_ENDPOINT);
    assert.equal(capturedOpts.headers['x-goog-api-key'], 'test-user-key-123');
    assert.equal(capturedUrl.includes('test-user-key-123'), false);
  } finally {
    restore();
  }
});

test('callGeminiRaw surfaces HTTP errors, API error payloads, and empty responses honestly', async () => {
  resetState();
  let restore = mockFetchOnce(async () => ({ ok: false, status: 503 }));
  try {
    await assert.rejects(() => core.callGeminiRaw('p'), /HTTP 503/);
  } finally {
    restore();
  }

  restore = mockFetchOnce(async () => ({ ok: true, json: async () => ({ error: { message: 'Quota exceeded' } }) }));
  try {
    await assert.rejects(() => core.callGeminiRaw('p'), /Quota exceeded/);
  } finally {
    restore();
  }

  restore = mockFetchOnce(async () => ({ ok: true, json: async () => ({ candidates: [] }) }));
  try {
    await assert.rejects(() => core.callGeminiRaw('p'), /Empty AI response/);
  } finally {
    restore();
  }
});

test('runGeminiAnalysis validates and normalizes live JSON output and rejects malformed payloads', async () => {
  resetState();
  const entries = core.parseRawInput(core.SAMPLE_DATA);

  let restore = mockFetchOnce(async () => ({
    ok: true,
    json: async () => ({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              insights: [{
                id: 'x1',
                category: 'InvalidCat',
                severity: 'Extreme',
                evidenceStrength: 'Guess',
                title: 'Valid Headline',
                summary: 'Grounded summary',
                evidence: ['q1', 'q2', 'q3', 'q4'],
                month: 'Mar'
              }]
            })
          }]
        }
      }]
    })
  }));
  try {
    const res = await core.runGeminiAnalysis(entries);
    assert.equal(res.insights.length, 1);
    assert.equal(res.insights[0].category, 'Pattern');
    assert.equal(res.insights[0].severity, 'Medium');
    assert.equal(res.insights[0].evidenceStrength, 'Moderate');
    assert.equal(res.insights[0].evidence.length, 3);
    assert.deepEqual(res.plan, []);
  } finally {
    restore();
  }

  restore = mockFetchOnce(async () => ({
    ok: true,
    json: async () => ({ candidates: [{ content: { parts: [{ text: '{"insights":[]}' }] } }] })
  }));
  try {
    await assert.rejects(() => core.runGeminiAnalysis(entries), /Malformed JSON response/);
  } finally {
    restore();
  }
});
