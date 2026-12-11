import { ANNUAL_BET_WARMUP, type AnnualHistoryResult } from './annual-history.ts';
import type { IntersectionHistoryResult } from './intersection-history.ts';
import type { LongHistoryResult } from './long-history.ts';
import type { Analysis } from './model.ts';
import { backtestFrequentRankNumbers, FREQUENT_RANK_PLANS, RANK_STEP_MODES } from './omission-backtest.ts';
import { topFrequencyRankNumbers } from './omission-performance.ts';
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
type AlertForecast = {
  date: string;
  numbers: number[];
  ready: boolean;
  bought: boolean;
};

export type BacktestAlert = {
  page: AlertPage;
  method: string;
  misses: number;
  maxMisses: number;
  previousMaxMisses: number | null;
  recordStatus: 'tied' | 'exceeded' | null;
  missModes: number[];
  latest: LatestDraw;
  forecast: AlertForecast | null;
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
  forecast: AlertForecast | null,
) {
  if (!latest) return;
  // The ledgers are newest first. Ignore rounds where the strategy did not buy.
  const purchasedHits = rows.filter(row => row.stakeCents > 0).map(row => row.hit);
  const lastHit = purchasedHits.indexOf(true);
  const misses = lastHit < 0 ? purchasedHits.length : lastHit;
  if (misses < BACKTEST_ALERT_THRESHOLD) return;

  // Keep the active streak out of the record it is compared against.
  const previous = lastHit < 0 ? null
    : summarizePresence(purchasedHits.slice(lastHit).reverse(), { includeZeroInMode: false });
  const previousMaxMisses = previous?.maxAbsent ?? null;
  let recordStatus: BacktestAlert['recordStatus'] = null;
  if (previousMaxMisses !== null && misses >= previousMaxMisses) {
    recordStatus = misses === previousMaxMisses ? 'tied' : 'exceeded';
  }

  const { issue, time, specialNumber } = latest;
  alerts.push({
    page, method, misses, previousMaxMisses, recordStatus,
    maxMisses: Math.max(misses, previousMaxMisses ?? 0),
    missModes: previous?.gapModes ?? [],
    latest: { issue, time, specialNumber }, forecast,
  });
}

export function buildOmissionAlerts(modes: Analysis['omissionModes'] | undefined): BacktestAlert[] {
  if (!modes) return [];
  const alerts: BacktestAlert[] = [];
  for (const [scope, label] of SCORING_SOURCES) {
    const { strategy, backtest } = modes[scope];
    const forecast = {
      date: strategy.forecastFor,
      numbers: strategy.candidates.map(candidate => candidate.number),
      ready: true,
      bought: true,
    };
    appendBacktestAlert(alerts, 'omissions', `${label} · 评分前10码 · 每期固定10元`, backtest.rows, backtest.rows[0], forecast);

    // Use the same observed rank frequencies and tie order as the omissions page.
    const performance = scope === 'all' ? backtest.allPerformance : backtest.performance;
    const numbers = topFrequencyRankNumbers(performance.ranks).map(rank => strategy.ranking[rank - 1].number);
    for (const [plan, name] of FREQUENT_RANK_PLANS) {
      const ledger = backtestFrequentRankNumbers(backtest.rows, plan);
      appendBacktestAlert(alerts, 'omissions', `${label} · 频率前10名次 · ${name}`, ledger.rows, backtest.rows[0], {
        date: forecast.date, numbers, ready: ledger.next.ready, bought: ledger.next.bought,
      });
    }
  }
  return alerts;
}

function selectRankForecast(
  forecast: LongHistoryResult['forecasts']['special'] | undefined,
  count: number,
  next: { ready: boolean; bought: boolean },
): AlertForecast | null {
  if (!forecast) return null;
  return {
    date: forecast.forecastFor,
    numbers: forecast.candidates.slice(0, count).map(candidate => candidate.number),
    ready: next.ready,
    bought: next.bought,
  };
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
      appendBacktestAlert(alerts, 'long-history', method, ledger.rows, latest,
        selectRankForecast(long.forecasts[scope], mode.count, ledger.next));
      if (activeYear) {
        const yearly = backtestFrequentRankNumbers(activeYear.scopes[scope], 'miss-streak-step', ANNUAL_BET_WARMUP, mode.count);
        appendBacktestAlert(alerts, 'annual-history', `${activeYear.year}年 · ${method}`, yearly.rows, yearlyLatest,
          selectRankForecast(activeYear.forecasts?.[scope], mode.count, yearly.next));
      }
    }
    const intersectionLedger = intersection.scopes[scope];
    const { forecast } = intersectionLedger;
    appendBacktestAlert(alerts, 'intersection-history', `${label} · 前10码交集跟买`, intersectionLedger.rows, latest, {
      date: forecast.forecastFor,
      numbers: forecast.candidates.map(candidate => candidate.number),
      ready: forecast.ready,
      bought: forecast.bought,
    });
  }
  return alerts;
}
