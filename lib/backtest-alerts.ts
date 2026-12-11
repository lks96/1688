import { ANNUAL_BET_WARMUP, type AnnualHistoryResult } from './annual-history.ts';
import type { IntersectionHistoryResult } from './intersection-history.ts';
import type { LongHistoryResult } from './long-history.ts';
import { backtestFrequentRankNumbers, RANK_STEP_MODES } from './omission-backtest.ts';
import { summarizePresence } from './rank-step.ts';

export const BACKTEST_ALERT_THRESHOLD = 8;
export const BACKTEST_ALERT_PAGES = {
  omissions: '遗漏统计',
  'long-history': '长期回测',
  'annual-history': '逐年独立',
  'intersection-history': '交集回测',
} as const;

type AlertPage = keyof typeof BACKTEST_ALERT_PAGES;
type LatestDraw = { issue: string; time: string; specialNumber: number };

export type BacktestAlert = {
  page: AlertPage;
  method: string;
  misses: number;
  maxMisses: number;
  missModes: number[];
  latest: LatestDraw;
};

export const SCORING_SOURCES = [
  ['special', '特码评分'],
  ['all', '平特码评分'],
] as const;

type SettlementRow = { stakeCents: number; hit: boolean };

export function appendBacktestAlert(
  alerts: BacktestAlert[],
  page: AlertPage,
  method: string,
  rows: readonly SettlementRow[],
  latest: LatestDraw | undefined,
) {
  if (!latest) return;
  // The ledgers are newest first. Ignore rounds where the strategy did not buy.
  const purchasedHits = rows.filter(row => row.stakeCents > 0).map(row => row.hit);
  const { currentAbsent, maxAbsent, gapModes } = summarizePresence(purchasedHits.reverse());
  if (currentAbsent < BACKTEST_ALERT_THRESHOLD) return;

  const { issue, time, specialNumber } = latest;
  alerts.push({
    page, method, misses: currentAbsent, maxMisses: maxAbsent, missModes: gapModes,
    latest: { issue, time, specialNumber },
  });
}

export function buildHistoryAlerts(
  long: LongHistoryResult,
  annual: AnnualHistoryResult,
  intersection: IntersectionHistoryResult,
): BacktestAlert[] {
  const activeYear = annual.years.find(year => year.year === annual.activeYear);
  const latest = long.scopes.special.at(-1);
  const yearlyLatest = activeYear?.scopes.special.at(-1);
  const alerts: BacktestAlert[] = [];

  for (const [scope, label] of SCORING_SOURCES) {
    for (const mode of RANK_STEP_MODES) {
      const method = `${label} · ${mode.label}阶梯跟买`;
      const ledger = backtestFrequentRankNumbers(long.scopes[scope], 'miss-streak-step', undefined, mode.count);
      appendBacktestAlert(alerts, 'long-history', method, ledger.rows, latest);
      if (activeYear) {
        const yearly = backtestFrequentRankNumbers(activeYear.scopes[scope], 'miss-streak-step', ANNUAL_BET_WARMUP, mode.count);
        appendBacktestAlert(alerts, 'annual-history', `${activeYear.year}年 · ${method}`, yearly.rows, yearlyLatest);
      }
    }
    appendBacktestAlert(alerts, 'intersection-history', `${label} · 前10码交集跟买`, intersection.scopes[scope].rows, latest);
  }
  return alerts;
}
