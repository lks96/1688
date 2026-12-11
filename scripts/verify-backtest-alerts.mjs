import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BACKTEST_ALERT_THRESHOLD, buildHistoryAlerts, buildOmissionAlerts, appendBacktestAlert } from '../lib/backtest-alerts.ts';
import { replayLongHistory } from '../lib/long-history.ts';
import { replayAnnualHistory } from '../lib/annual-history.ts';
import { buildIntersectionHistory } from '../lib/intersection-history.ts';
import { analyze } from '../lib/model.ts';

const miss = { stakeCents: 1000, hit: false };
const hit = { stakeCents: 1000, hit: true };
const skipped = { stakeCents: 0, hit: false };
const skippedCandidateHit = { stakeCents: 0, hit: false, signalHit: true };
const streak = [
  skipped, ...Array(4).fill(miss), skippedCandidateHit, ...Array(4).fill(miss), hit,
  hit, hit, hit, miss, miss, hit, miss, miss, miss, hit, miss, miss, hit, miss, miss, miss, hit,
  ...Array(10).fill(miss),
];
const latestDraw = { issue: '2026320', time: '2026-11-16 21:35:00', specialNumber: 4 };
const forecast = { date: '2026-11-17', numbers: [3, 18, 28, 49], ready: true, bought: true };
const manualAlerts = [];
appendBacktestAlert(manualAlerts, 'omissions', '测试', [hit, ...streak], latestDraw, forecast);
appendBacktestAlert(manualAlerts, 'omissions', '测试', [skipped, skippedCandidateHit], latestDraw, forecast);
appendBacktestAlert(manualAlerts, 'omissions', '测试', Array(7).fill(miss), latestDraw, forecast);
assert.deepEqual(manualAlerts, []);
appendBacktestAlert(manualAlerts, 'omissions', '测试', streak, latestDraw, forecast);
assert.deepEqual(manualAlerts, [{
  page: 'omissions', method: '测试', misses: 8, maxMisses: 10, previousMaxMisses: 10, recordStatus: null, missModes: [2, 3], latest: latestDraw, forecast,
}]);

for (const [length, status] of [[9, null], [10, 'tied'], [11, 'exceeded']]) {
  const result = [];
  appendBacktestAlert(result, 'omissions', '测试', [...Array(length).fill(miss), ...streak.slice(10)], latestDraw, forecast);
  assert.equal(result[0].previousMaxMisses, 10);
  assert.equal(result[0].recordStatus, status);
  assert.equal(result[0].maxMisses, Math.max(length, 10));
  assert.deepEqual(result[0].missModes, [2, 3]);
}
const noPriorHit = [];
appendBacktestAlert(noPriorHit, 'omissions', '测试', Array(8).fill(miss), latestDraw, forecast);
assert.equal(noPriorHit[0].previousMaxMisses, null);
assert.equal(noPriorHit[0].recordStatus, null);
assert.deepEqual(noPriorHit[0].missModes, []);

const seed = JSON.parse(fs.readFileSync(new URL('../lib/long-history-seed.json', import.meta.url), 'utf8'));
const cutoff = '2026-11-16 23:59:59';
const long = replayLongHistory(seed, cutoff);
const annual = replayAnnualHistory(seed, cutoff);
const intersection = buildIntersectionHistory(long, annual);
const withStreaks = {
  ...intersection,
  scopes: {
    special: { ...intersection.scopes.special, rows: streak },
    all: { ...intersection.scopes.all, rows: [...Array(7).fill(miss), hit] },
  },
};
const alerts = buildHistoryAlerts(long, annual, withStreaks);
assert.deepEqual(alerts.filter(alert => alert.page === 'intersection-history'), [{
  page: 'intersection-history', method: '特码评分 · 前10码交集跟买',
  misses: 8, maxMisses: 10, previousMaxMisses: 10, recordStatus: null, missModes: [2, 3],
  latest: Object.fromEntries(['issue', 'time', 'specialNumber'].map(key => [key, long.scopes.special.at(-1)[key]])),
  forecast: {
    date: intersection.scopes.special.forecast.forecastFor,
    numbers: intersection.scopes.special.forecast.candidates.map(candidate => candidate.number),
    ready: intersection.scopes.special.forecast.ready,
    bought: intersection.scopes.special.forecast.bought,
  },
}]);
assert.ok(alerts.every(alert => alert.misses >= BACKTEST_ALERT_THRESHOLD));
assert.ok(alerts.filter(alert => alert.page === 'annual-history').every(alert => alert.method.startsWith('2026年')));
assert.ok(buildHistoryAlerts(long, { ...annual, activeYear: '2027' }, intersection)
  .every(alert => alert.page !== 'annual-history'));
const noIntersection = buildHistoryAlerts(long, annual, {
  ...withStreaks,
  scopes: {
    ...withStreaks.scopes,
    special: {
      ...withStreaks.scopes.special,
      forecast: { ...withStreaks.scopes.special.forecast, ready: true, bought: false, candidates: [] },
    },
  },
}).find(alert => alert.page === 'intersection-history');
assert.deepEqual(noIntersection.forecast, { date: '2026-11-17', numbers: [], ready: true, bought: false });

// Exclude the dynamic 10 picks from the fixture's outcome to ensure each strategy alerts.
const alwaysMiss = rows => rows.map(row => {
  const picks = new Set(row.frequencyRanks.map(rank => row.ranking[rank - 1]));
  return { ...row, hit: false, specialNumber: row.ranking.find(number => !picks.has(number)) };
});
const active = annual.years.find(year => year.year === annual.activeYear);
const predicted = buildHistoryAlerts(
  { ...long, scopes: { special: alwaysMiss(long.scopes.special), all: alwaysMiss(long.scopes.all) } },
  { ...annual, years: [{ ...active, scopes: { special: alwaysMiss(active.scopes.special), all: alwaysMiss(active.scopes.all) } }] },
  intersection,
);
for (const [page, forecasts] of [['long-history', long.forecasts], ['annual-history', active.forecasts]]) {
  assert.equal(predicted.filter(alert => alert.page === page).length, 6);
  for (const [scope, label] of [['special', '特码评分'], ['all', '平特码评分']]) {
    for (const count of [4, 6, 10]) {
      const alert = predicted.find(alert => alert.page === page && alert.method.includes(label + ' ·') && alert.method.includes('前' + count + '码'));
      assert.deepEqual(alert.forecast.numbers, forecasts[scope].candidates.slice(0, count).map(candidate => candidate.number));
      assert.equal(alert.forecast.date, forecasts[scope].forecastFor);
    }
  }
}

const homepage = analyze(JSON.parse(fs.readFileSync(new URL('../lib/seed.json', import.meta.url), 'utf8')), cutoff);
const { special, all } = homepage.omissionModes;
const omissionAlerts = buildOmissionAlerts({
  special: { ...special, backtest: { ...special.backtest, rows: alwaysMiss(special.backtest.rows) } },
  all: { ...all, backtest: { ...all.backtest, rows: alwaysMiss(all.backtest.rows) } },
});
assert.equal(omissionAlerts.length, 8);
for (const [label, { strategy, backtest }, performance] of [
  ['特码评分', special, special.backtest.performance],
  ['平特码评分', all, all.backtest.allPerformance],
]) {
  const fixed = omissionAlerts.find(alert => alert.method.startsWith(label + ' · 评分前'));
  assert.deepEqual(fixed.forecast.numbers, strategy.candidates.map(candidate => candidate.number));
  assert.equal(fixed.forecast.date, strategy.forecastFor);
  assert.equal(fixed.latest.issue, backtest.rows[0].issue);
  const peakRanks = [...performance.ranks].sort((a, b) => b.count - a.count || a.rank - b.rank).slice(0, 10);
  for (const alert of omissionAlerts.filter(alert => alert.method.startsWith(label + ' · 频率前'))) {
    assert.deepEqual(alert.forecast.numbers, peakRanks.map(({ rank }) => strategy.ranking[rank - 1].number));
    assert.equal(alert.forecast.date, strategy.forecastFor);
  }
}
console.log('PASS: thresholds, positive gap modes, prior record ties and breaks, and matching forecasts');
