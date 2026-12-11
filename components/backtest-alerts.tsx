'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import {
  BACKTEST_ALERT_PAGES, BACKTEST_ALERT_THRESHOLD, appendBacktestAlert,
  SCORING_SOURCES, type BacktestAlert,
} from '@/lib/backtest-alerts';
import { backtestFrequentRankNumbers, FREQUENT_RANK_PLANS } from '@/lib/omission-backtest';
import type { Analysis } from '@/lib/model';
import { formatGapModes } from '@/lib/gap-modes';
import styles from './backtest-alerts.module.css';

type AlertPage = BacktestAlert['page'];
type HistoryAlerts = { alerts: BacktestAlert[]; warning: string | null };

function omissionAlerts(modes: Analysis['omissionModes'] | undefined): BacktestAlert[] {
  if (!modes) return [];
  const alerts: BacktestAlert[] = [];
  for (const [scope, label] of SCORING_SOURCES) {
    const backtest = modes[scope].backtest;
    const methods = [
      { name: '评分前10码 · 每期固定10元', rows: backtest.rows },
      ...FREQUENT_RANK_PLANS.map(([id, name]) => ({
        name: `频率前10名次 · ${name}`,
        rows: backtestFrequentRankNumbers(backtest.rows, id).rows,
      })),
    ];
    for (const { name, rows } of methods) {
      appendBacktestAlert(alerts, 'omissions', `${label} · ${name}`, rows, backtest.rows[0]);
    }
  }
  return alerts;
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
          <p>当前连续 {BACKTEST_ALERT_THRESHOLD} 期及以上未中奖，仅统计有下注的回测期。众数取两次命中之间已结束的未中段，并列值一并显示，无重复值显示「—」。</p>
          <ul className={styles.list}>
            {alerts.map(alert => (
              <li key={alert.page + alert.method}>
                <button type="button" onClick={() => onOpen(alert.page)}>
                  <span><strong>{BACKTEST_ALERT_PAGES[alert.page]}</strong> · {alert.method}
                    <small>{alert.latest.issue}期 · {alert.latest.time.slice(0, 10)} · 开奖特码 <b>{String(alert.latest.specialNumber).padStart(2, '0')}</b></small>
                  </span>
                  <strong className={styles.count}>连续 {alert.misses} 期未中</strong>
                  <span className={styles.metrics}>
                    <span>历史最长未中 <b>{alert.maxMisses}期</b></span>
                    <span>未中期数众数 <b>{formatGapModes(alert.missModes)}</b></span>
                  </span>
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
