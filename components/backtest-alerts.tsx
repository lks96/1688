'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import {
  BACKTEST_ALERT_PAGES, BACKTEST_ALERT_THRESHOLD, buildOmissionAlerts, type BacktestAlert,
} from '@/lib/backtest-alerts';
import type { Analysis } from '@/lib/model';
import { formatGapModes } from '@/lib/gap-modes';
import styles from './backtest-alerts.module.css';

type AlertPage = BacktestAlert['page'];
type HistoryAlerts = { alerts: BacktestAlert[]; warning: string | null };

function ForecastNumbers({ forecast }: { forecast: BacktestAlert['forecast'] }) {
  if (!forecast) return <span className={styles.forecast}>本期暂无预测号码</span>;
  return (
    <span className={styles.forecast}>
      <span>{forecast.date} · 预测号码</span>
      {forecast.numbers.length > 0
        ? <b>{forecast.numbers.map(number => String(number).padStart(2, '0')).join(' · ')}</b>
        : <b>{forecast.ready ? '暂无预测号码' : '数据积累中'}</b>}
      {!forecast.bought && <span>本期不下注</span>}
    </span>
  );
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
  const omissions = useMemo(() => buildOmissionAlerts(modes), [modes]);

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
          <p>当前连续 {BACKTEST_ALERT_THRESHOLD} 期及以上未中奖，仅统计有下注的回测期。众数只统计两次命中之间已结束且至少未中 1 期的间隔。</p>
          <ul className={styles.list}>
            {alerts.map(alert => (
              <li key={alert.page + alert.method}>
                <button type="button" className={alert.recordStatus ? styles.record : undefined} onClick={() => onOpen(alert.page)}>
                  <span><strong>{BACKTEST_ALERT_PAGES[alert.page]}</strong> · {alert.method}
                    <small>数据截至 {alert.latest.issue}期 · {alert.latest.time.slice(0, 10)}</small>
                  </span>
                  <span className={styles.streak}>
                    <strong className={styles.count}>连续 {alert.misses} 期未中</strong>
                    {alert.recordStatus && <b className={styles.recordLabel}>
                      {alert.recordStatus === 'tied' ? '追平纪录' : '超过纪录'}
                    </b>}
                  </span>
                  <ForecastNumbers forecast={alert.forecast}/>
                  <span className={styles.metrics}>
                    <span>此前最长未中 <b>{alert.previousMaxMisses == null ? '—' : `${alert.previousMaxMisses}期`}</b></span>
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
