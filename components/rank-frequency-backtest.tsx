'use client';
import {useState} from 'react';
import {backtestOmissionRankStep,OMISSION_RANK_METHOD,type OmissionBet} from '@/lib/omission-backtest';
import {omissionNumberMark} from '@/lib/omission-markers';
import {ProfitTrend} from '@/components/statistics-charts';
const money=(cents:number)=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(cents/100);
const signed=(cents:number)=>(cents>0?'+':cents<0?'−':'')+money(Math.abs(cents));
const tone=(cents:number)=>cents>0?'profit-gain':cents<0?'profit-loss':'profit-even';
const num=(n:number)=>String(n).padStart(2,'0');

export default function RankFrequencyBacktest({rows}:{rows:OmissionBet[]}){
 const [limit,setLimit]=useState(10);
 const ledger=backtestOmissionRankStep(rows),s=ledger.summary;
 return <section className="panel rank-frequency-ledger" aria-label={OMISSION_RANK_METHOD}>
  <div className="panel-heading"><div><h2>{OMISSION_RANK_METHOD}</h2><p>{s.from?`${s.from} 至 ${s.to} · ${s.draws}期收益记录`:`频率积累 ${s.warmupDraws}/100期`}</p></div><span className="subtle-tag">频率前十名次</span></div>
  <p className="stats-small-note">前100个历史期积累频率，第101期开始回测。每期按此前频率动态选出十个名次，按特码结算。每码10元起，连续未中累计3期后恢复下注，再未中则每期每码加10元，候选命中后重置。</p>
  <div className="ledger-summary"><div><span>累计盈亏</span><strong className={tone(s.profitCents)}>{signed(s.profitCents)}<small>元</small></strong></div><dl><div><dt>累计投入</dt><dd>{money(s.stakeCents)}元</dd></div><div><dt>累计返还</dt><dd>{money(s.returnCents)}元</dd></div><div><dt>命中期数</dt><dd>{s.hits}/{s.betDraws}个购买期</dd></div><div><dt>下注名次次数</dt><dd>{s.betCount}次</dd></div><div><dt>盈亏率</dt><dd className={tone(s.profitCents)}>{(s.roi*100).toFixed(2)}%</dd></div></dl></div>
  <div className="rank-current"><span>最高单期总下注 <strong>{money(s.maxStakeCents)}元</strong></span><span>对应期号 <strong>{s.maxStakeIssue?`${s.maxStakeIssue}期 · ${s.maxStakeTime?.slice(0,10)}`:'尚未下注'}</strong></span></div>
  <ProfitTrend rows={ledger.rows} title="动态评分名次跟买累计盈亏曲线"/>
  <div className="omission-hit-legend"><span className="special-key">特码命中</span><span className="regular-key">平码命中（前6码）</span><span className="special-zodiac-key">特码同生肖</span><span className="regular-zodiac-key">平码同生肖</span></div>
  <details className="omission-ledger-details"><summary>查看逐期盈利明细<small>共{s.draws}期 · 最新在前</small></summary>
   <div className="omission-ledger-rows">{ledger.rows.slice(0,limit).map(row=><article key={row.issue}>
    <header><div><strong>{row.issue}期</strong><time>{row.time.slice(0,10)}</time></div><span className={row.hit?'omission-ledger-hit':'omission-ledger-miss'}>{row.bought?(row.hit?'本期命中':'本期未中'):row.signalHit?'未买 · 动态号码命中':'本期未购买'}</span></header>
    <div className="omission-ledger-numbers" aria-label="频率前十名次本期对应号码">{row.candidates.map(candidate=>{
     const mark=omissionNumberMark(candidate.number,row);
     return <span key={candidate.rank} className={mark.className}><b>{num(candidate.number)}</b><small>{mark.zodiac}{mark.badge?' · '+mark.badge:''}</small><small>第{candidate.rank}名 · {candidate.bought?`买${money(candidate.stakeCents)}元`:'未买'}</small></span>;
    })}</div>
    <div className="omission-ledger-boundary">特码{num(row.specialNumber)} · 按历史评分名次逐期对应号码</div>
    <dl><div><dt>投入 / 返还</dt><dd>{money(row.stakeCents)} / {money(row.returnCents)}元</dd></div><div><dt>当期盈亏</dt><dd className={tone(row.profitCents)}>{signed(row.profitCents)}元</dd></div><div><dt>累计盈亏</dt><dd className={tone(row.cumulativeProfitCents)}>{signed(row.cumulativeProfitCents)}元</dd></div></dl>
   </article>)}</div>
   {limit<ledger.rows.length&&<button type="button" className="load-more" onClick={()=>setLimit(n=>Math.min(n+10,ledger.rows.length))}>再显示10期<span>已显示{Math.min(limit,ledger.rows.length)}/{ledger.rows.length}期</span></button>}
   {ledger.rows.length>10&&<button type="button" className="show-all-records" onClick={()=>setLimit(limit<ledger.rows.length?ledger.rows.length:10)}>{limit<ledger.rows.length?`显示全部${ledger.rows.length}期`:`收起，仅显示最近10期`}</button>}
  </details>
 </section>;
}
