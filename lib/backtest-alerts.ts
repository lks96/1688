import { ANNUAL_BET_WARMUP, type AnnualHistoryResult } from './annual-history.ts';
import type { IntersectionHistoryResult } from './intersection-history.ts';
import type { LongHistoryResult } from './long-history.ts';
import { backtestFrequentRankNumbers, RANK_STEP_MODES } from './omission-backtest.ts';

export const BACKTEST_ALERT_THRESHOLD = 8;
export const BACKTEST_ALERT_PAGES = {
  omissions: '遗漏统计',
  'long-history': '长期回测',
  'annual-history': '逐年独立',
  'intersection-history': '交集回测',
} as const;

type AlertPage = keyof typeof BACKTEST_ALERT_PAGES;
export type BacktestAlert = {
  page: AlertPage;
  method: string;
  misses: number;
  through: string;
};

export const SCORING_SOURCES = [
  ['special', '特码评分'],
  ['all', '平特码评分'],
] as const;

type SettlementRow = { stakeCents: number; hit: boolean };

// The ledgers are ordered newest first. Only purchases can extend or end a streak.
export function currentPurchasedMisses(rows: readonly SettlementRow[]) {
  let misses = 0;
  for (const row of rows) {
    if (row.stakeCents <= 0) continue;
    if (row.hit) break;
    misses++;
  }
  return misses;
}

export function buildHistoryAlerts(
  long: LongHistoryResult,
  annual: AnnualHistoryResult,
  intersection: IntersectionHistoryResult,
): BacktestAlert[] {
  const activeYear = annual.years.find(year => year.year === annual.activeYear);
  const alerts: BacktestAlert[] = [];
  for (const [scope, label] of SCORING_SOURCES) {
    for (const mode of RANK_STEP_MODES) {
      const method = `${label} · ${mode.label}阶梯跟买`;
      const ledger = backtestFrequentRankNumbers(long.scopes[scope], 'miss-streak-step', undefined, mode.count);
      alerts.push({
        page: 'long-history', method,
        misses: currentPurchasedMisses(ledger.rows),
        through: long.audit.to,
      });
      if (activeYear) {
        const yearly = backtestFrequentRankNumbers(activeYear.scopes[scope], 'miss-streak-step', ANNUAL_BET_WARMUP, mode.count);
        alerts.push({
          page: 'annual-history', method: `${activeYear.year}年 · ${method}`,
          misses: currentPurchasedMisses(yearly.rows),
          through: activeYear.to ?? '',
        });
      }
    }
    alerts.push({
      page: 'intersection-history', method: `${label} · 前10码交集跟买`,
      misses: currentPurchasedMisses(intersection.scopes[scope].rows),
      through: intersection.audit.to,
    });
  }
  return alerts.filter(alert => alert.misses >= BACKTEST_ALERT_THRESHOLD);
}
