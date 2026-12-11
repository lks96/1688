import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BACKTEST_ALERT_THRESHOLD, buildHistoryAlerts, appendBacktestAlert } from '../lib/backtest-alerts.ts';
import { replayLongHistory } from '../lib/long-history.ts';
import { replayAnnualHistory } from '../lib/annual-history.ts';
import { buildIntersectionHistory } from '../lib/intersection-history.ts';

const miss = { stakeCents: 1000, hit: false };
const hit = { stakeCents: 1000, hit: true };
const skipped = { stakeCents: 0, hit: false };
const skippedCandidateHit = { stakeCents: 0, hit: false, signalHit: true };
const streak = [
  skipped, ...Array(4).fill(miss), skippedCandidateHit, ...Array(4).fill(miss), hit,
  miss, miss, hit, miss, miss, miss, hit, miss, miss, hit, miss, miss, miss, hit,
  ...Array(10).fill(miss),
];
const latestDraw = { issue: '2026320', time: '2026-11-16 21:35:00', specialNumber: 4 };
const manualAlerts = [];
appendBacktestAlert(manualAlerts, 'omissions', '测试', [hit, ...streak], latestDraw);
appendBacktestAlert(manualAlerts, 'omissions', '测试', [skipped, skippedCandidateHit], latestDraw);
appendBacktestAlert(manualAlerts, 'omissions', '测试', Array(7).fill(miss), latestDraw);
assert.deepEqual(manualAlerts, []);
appendBacktestAlert(manualAlerts, 'omissions', '测试', streak, latestDraw);
assert.deepEqual(manualAlerts, [{
  page: 'omissions', method: '测试', misses: 8, maxMisses: 10, missModes: [2, 3], latest: latestDraw,
}]);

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
  misses: 8, maxMisses: 10, missModes: [2, 3],
  latest: Object.fromEntries(['issue', 'time', 'specialNumber'].map(key => [key, long.scopes.special.at(-1)[key]])),
}]);
assert.ok(alerts.every(alert => alert.misses >= BACKTEST_ALERT_THRESHOLD));
assert.ok(alerts.filter(alert => alert.page === 'annual-history').every(alert => alert.method.startsWith('2026年')));
assert.ok(buildHistoryAlerts(long, { ...annual, activeYear: '2027' }, intersection)
  .every(alert => alert.page !== 'annual-history'));
console.log('PASS: threshold, skipped rounds, longest streak, tied modes, latest draw, and yearly boundaries');
