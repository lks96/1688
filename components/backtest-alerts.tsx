'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import {
  BACKTEST_ALERT_PAGES, BACKTEST_ALERT_THRESHOLD, currentPurchasedMisses,
  SCORING_SOURCES, type BacktestAlert,
} from '@/lib/backtest-alerts';
import { backtestFrequentRankNumbers, FREQUENT_RANK_PLANS } from '@/lib/omission-backtest';
import type { Analysis } from '@/lib/model';
import styles from './backtest-alerts.module.css';

type AlertPage = BacktestAlert['page'];
type HistoryAlerts = { alerts: BacktestAlert[]; warning: string | null };

function omissionAlerts(modes: Analysis['omissionModes'] | undefined): BacktestAlert[] {
  if (!modes) return [];
  return SCORING_SOURCES.flatMap(([scope, label]) => {
    const backtest = modes[scope].backtest;
    const methods = [
      { name: '评分前10码 · 每期固定10元', rows: backtest.rows },
      ...FREQUENT_RANK_PLANS.map(([id, name]) => ({
        name: `频率前10名次 · ${name}`,
        rows: backtestFrequentRankNumbers(backtest.rows, id).rows,
      })),
    ];
    return methods.map(({ name, rows }) => ({
      page: 'omissions' as const,
      method: `${label} · ${name}`,
      misses: currentPurchasedMisses(rows),
      through: backtest.summary.to,
    }));
  }).filter(alert => alert.misses >= BACKTEST_ALERT_THRESHOLD);
}

export default function BacktestAlerts({
  active, modes, onOpen, refreshRevision,
}: {
  active: boolean;
  modes: Analysis['omissionModes'] | undefined;
  onOpen: (page: AlertPage) => void;
  refreshRevision: number;
}) {
  const [history, setHistory] = useState<HistoryAlerts | null>(null);
  const [failed, setFailed] = useState(false);
  const lastRefresh = useRef(0);
  const omissions = useMemo(() => omissionAlerts(modes), [modes]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let inFlight = false;
    async function load(force = false) {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch('/api/backtest-alerts' + (force ? '?refresh=1' : ''), {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('回测提示读取失败');
        const data = await response.json() as HistoryAlerts;
        if (controller.signal.aborted) return;
        setHistory(data);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        inFlight = false;
      }
    }

    const force = refreshRevision !== lastRefresh.current;
    lastRefresh.current = refreshRevision;
    void load(force);
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const timer = setInterval(refreshVisible, 300000);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [active, refreshRevision]);

  const alerts = [...omissions, ...(history?.alerts ?? [])].sort((a, b) => b.misses - a.misses);
  const warning = failed ? '历年回测的连败提示暂时无法更新。' : history?.warning;

  if (!active || (!alerts.length && !warning)) return null;
  return (
    <section className={styles.panel} aria-labelledby="backtest-alerts-title">
      <h2 id="backtest-alerts-title"><Info size={18} aria-hidden="true" /> 回测连败提示</h2>
      {alerts.length > 0 && (
        <>
          <p>当前连续 {BACKTEST_ALERT_THRESHOLD} 期及以上未中奖，仅统计实际下注期。</p>
          <ul className={styles.list}>
            {alerts.map(alert => (
              <li key={alert.page + alert.method}>
                <button type="button" onClick={() => onOpen(alert.page)}>
                  <span><strong>{BACKTEST_ALERT_PAGES[alert.page]}</strong> · {alert.method}
                    <small>数据截至 {alert.through.slice(0, 10)}</small>
                  </span>
                  <strong className={styles.count}>连续 {alert.misses} 期未中</strong>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {warning && <p role="status">{warning}</p>}
    </section>
  );
}
