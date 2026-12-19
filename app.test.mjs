import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('./app.js');

test('parseRawInput handles empty input gracefully', () => {
  const entries = core.parseRawInput('   \n\n  ');
  assert.deepEqual(entries, []);
});

test('parseRawInput caps 500+ rows at MAX_ROWS + 1', () => {
  const lines = Array.from({ length: 525 }, (_, i) => `2026-01-01,7,work,Entry ${i + 1}`);
  const entries = core.parseRawInput(lines.join('\n'));
  assert.ok(entries.length <= core.MAX_ROWS + 1);
  assert.ok(entries.length >= core.MAX_ROWS);
});

test('parseRawInput parses CSV header, quoted commas, and pipe-delimited logs', () => {
  const input = [
    'date,energy,tag,note',
    '2026-02-10,8,win,"Shipped v2, zero regressions"',
    '2026-03-15 | Energy: 3 | Late night incident call'
  ].join('\n');
  const entries = core.parseRawInput(input);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].energy, 8);
  assert.equal(entries[0].month, 'Feb');
  assert.match(entries[0].note, /Shipped v2, zero regressions/);
  assert.equal(entries[1].energy, 3);
  assert.equal(entries[1].month, 'Mar');
});

test('computeMonthlyStats omits months with no entries (no invented data)', () => {
  const entries = core.parseRawInput('2026-01-05,8,win,Great start\n2026-05-10,4,work,Busy week');
  const stats = core.computeMonthlyStats(entries);
  assert.deepEqual(stats.map((s) => s.month), ['Jan', 'May']);
  assert.equal(stats[0].avgEnergy, 8);
  assert.equal(stats[1].avgEnergy, 4);
});

test('runLocalAnalysis attaches evidence quotes to every insight', () => {
  const entries = core.parseRawInput(core.SAMPLE_DATA);
  const stats = core.computeMonthlyStats(entries);
  const { insights, plan } = core.runLocalAnalysis(entries, stats);
  assert.ok(insights.length >= 3);
  assert.ok(plan.length >= 1);
  for (const item of insights) {
    assert.ok(Array.isArray(item.evidence) && item.evidence.length > 0, `Missing evidence on ${item.title}`);
  }
});

test('buildShareableStory omits insights marked Private', () => {
  const entries = core.parseRawInput(core.SAMPLE_DATA);
  core.state.entries = entries;
  core.state.monthlyStats = core.computeMonthlyStats(entries);
  const { insights, plan } = core.runLocalAnalysis(entries, core.state.monthlyStats);
  core.state.insights = insights;
  core.state.plan = plan;
  core.state.privateIds.clear();

  const hiddenTarget = core.state.insights[0];
  core.state.privateIds.add(hiddenTarget.id);

  const story = core.buildShareableStory();
  assert.equal(story.includes(hiddenTarget.title), false);
  if (core.state.insights.length > 1) {
    assert.equal(story.includes(core.state.insights[1].title), true);
  }
});

test('buildLocalAnswer returns evidence-backed response for drain query', () => {
  const entries = core.parseRawInput(core.SAMPLE_DATA);
  core.state.entries = entries;
  core.state.monthlyStats = core.computeMonthlyStats(entries);
  const { insights } = core.runLocalAnalysis(entries, core.state.monthlyStats);
  core.state.insights = insights;

  const answer = core.buildLocalAnswer('Which months drained me most, and why?');
  assert.match(answer, /Evidence:/);
});

test('escapeHtml and sanitizeCsvCell neutralize XSS and CSV formula injection', () => {
  assert.equal(core.escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.equal(core.sanitizeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
  assert.equal(core.sanitizeCsvCell('+SUM(A1:A2)'), '"\'+SUM(A1:A2)"');
  assert.equal(core.sanitizeCsvCell('Normal text'), '"Normal text"');
});

test('safeParseJson parses fenced JSON and rejects invalid JSON', () => {
  assert.deepEqual(core.safeParseJson('```json\n{"answer":"ok"}\n```'), { answer: 'ok' });
  assert.equal(core.safeParseJson('not-json'), null);
});
