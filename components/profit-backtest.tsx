'use client';

import {useEffect, useMemo, useRef, useState, type FormEvent} from 'react';
import {Check, ChevronDown, Pencil, Plus, Trash2, X} from 'lucide-react';
import {zodiacBacktest, type Analysis, type HitMetrics, type ZodiacBacktestMode} from '@/lib/model';
import {
  BET_TYPES, defaultRules, planCost, restoreRules, ruleCost, ruleSelection, settleBacktest, specialZodiacForDate,
  ticketCount, ticketDetails, validateRule, type Rule, type SettledPerformance,
} from '@/lib/settlement';

const formatter = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const amount = (cents:number) => formatter.format(cents/100);
const signed = (cents:number) => (cents>0?'+':cents<0?'−':'')+amount(Math.abs(cents));
const tone = (cents:number) => cents>0?'profit-gain':cents<0?'profit-loss':'profit-even';
const date = (value:string) => value.slice(0,10).replaceAll('-','.');
const pct = (v:number) => (v*100).toFixed(1)+'%';
const ranksText = (rule:Rule) => '第'+rule.ranks.join('、')+'名';
const ruleLabel = (rule:Rule) => BET_TYPES[rule.size-1].label+' · '+ranksText(rule);
const rulesKey = 'zodiac-rank-rules-v2';
const replaceKey = 'zodiac-replace-special-v1';
const algorithms = [
  {id:'rotation', label:'动态轮换'},
  {id:'weighted', label:'平肖加权'},
] as const;

export function Comparison({analysis:a,metric,topThree=false}:{analysis:Analysis;metric:HitMetrics;topThree?:boolean}){
  const stats = [
    {name:'每期平均命中',model:metric.meanHits.toFixed(2)+'个',base:a.reference.meanHits.toFixed(2)+'个'},
    {name:'至少命中1个',model:pct(metric.anyHit),base:pct(a.reference.anyHit)},
    {name:'3个全部出现',model:pct(metric.allHit),base:pct(a.reference.allHit)},
  ];
  return <section className="panel comparison-panel">
    <div className="panel-heading"><div><h2>回测统计{topThree?' · 算法前3名':''}</h2>
      <p>{metric.draws}期历史逐期模拟 · {date(a.backtestRange.from)} 至 {date(a.backtestRange.to)}</p>
    </div></div>
    <div className="comparison-table">
      <div className="comparison-head"><span>回测指标</span><span>当前算法</span><span>随机基准</span></div>
      {stats.map(r=><div className="comparison-row" key={r.name}><span>{r.name}</span><strong>{r.model}</strong><span>{r.base}</span></div>)}
    </div>
  </section>;
}

type Forecast = {ranking:string[]; special:string; replaceSpecial:boolean};

function ReplacementNote({special,last,replaced,retained}:{
  special:string;last:string;replaced:number;retained:number;
}) {
  if (!replaced && !retained) return null;
  return <p className="zb-replacement">
    {replaced>0&&<b>{replaced} 注将{special}换为{last}（第12名）</b>}
    {retained>0&&<span>{retained} 注保留{special}（{last===special?'本命生肖排在末位':'已含'+last}）</span>}
  </p>;
}
type EditorProps = Forecast & {
  initial?:Rule; others:Rule[]; close:()=>void; save:(rule:Rule)=>void;
};

function RuleEditor({initial, others, close, save, ranking, special, replaceSpecial}:EditorProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState<Rule['size']>(initial?.size ?? 1);
  const [ranks,setRanks] = useState(initial?.ranks ?? []);
  const [stake,setStake] = useState(initial ? String(initial.stake) : '');
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  const rule = {size,ranks,stake:stake.trim()?Number(stake):NaN,enabled:initial?.enabled??true};
  const odds = BET_TYPES[size-1];
  let error='';
  try { validateRule(rule); } catch(e) { error=(e as Error).message; }
  const tickets=ticketCount(ranks.length,size);
  const total=error ? null : planCost([...others,rule]);
  function submit(event:FormEvent) {
    event.preventDefault();
    if (!error) save(rule);
  }
  function toggleRank(rank:number) {
    setRanks(prev=>prev.includes(rank)?prev.filter(n=>n!==rank):[...prev,rank].sort((a,b)=>a-b));
  }
  return <dialog className="zb-editor" ref={dialog} aria-labelledby="rule-title" onCancel={close}>
    <form onSubmit={submit}>
      <div className="zb-row"><h2 id="rule-title">{initial?'编辑':'新增'}下注规则</h2>
        <button type="button" className="zb-icon" aria-label="关闭" onClick={close}><X size={20}/></button>
      </div>
      <fieldset><legend>购买方式</legend>
        <div className="zb-kinds">{BET_TYPES.map(t=><button type="button" key={t.size}
          aria-pressed={t.size===size} onClick={()=>setSize(t.size)}>{t.label}</button>)}</div>
        <p className="zb-help">普通 {odds.normal} 倍 · 含本命生肖 {odds.special} 倍（含本金）</p>
      </fieldset>
      <div className="zb-row"><strong>勾选名次</strong>
        <div><button type="button" className="zb-link" onClick={()=>setRanks(ranking.map((_,i)=>i+1))}>全选</button>
          <button type="button" className="zb-link" onClick={()=>setRanks([])}>清空</button></div>
      </div>
      <div className="zb-ranks" role="group" aria-label="选择排序名次">
        {ranking.map((animal,i)=><label key={i}>
          <input type="checkbox" checked={ranks.includes(i+1)} onChange={()=>toggleRank(i+1)}/>
          <span>第{i+1}名<b>{animal}</b>{ranks.includes(i+1)&&<Check size={14}/>}</span>
        </label>)}
      </div>
      <p className="zb-help">上方显示下一期生肖，本命生肖为{special}。回测按每期排名选取生肖。{size===1?'每选一个名次计一注。':'勾选超过'+size+'个名次时，每种'+odds.label+'组合各计一注。'}</p>
      {replaceSpecial && tickets>0 && rule.enabled && rule.stake>0 &&
        <ReplacementNote special={special} {...ruleSelection(rule,ranking,special,replaceSpecial)}/>}
      <label className="zb-stake">每注金额（元）
        <input type="number" min="0" max="1000000" step="0.01" inputMode="decimal" required placeholder="输入金额"
          value={stake} onChange={e=>setStake(e.target.value)}/>
      </label>
      <div className="zb-preview" aria-live="polite">
        <strong>{tickets} 注{!error && ' × '+amount(Math.round(rule.stake*100))+' 元 = '+amount(tickets*Math.round(rule.stake*100))+' 元'}</strong>
        {error?<span>{!stake && ranks.length>=size?'请输入每注金额':error}</span>:
          <span>{!rule.enabled?'本条已暂停 · ':rule.stake===0?'零金额不计入回测 · ':''}保存后每期共 {total!.tickets} 注，{amount(total!.stakeCents)} 元</span>}
      </div>
      <div className="zb-actions"><button className="zb-link" type="button" onClick={close}>取消</button>
        <button type="submit" className="primary" disabled={!!error}>保存并回测</button></div>
    </form>
  </dialog>;
}

function Tickets({rule,ranking,special,actual,replaceSpecial}:{rule:Rule; actual?:string[]} & Forecast) {
  const [count,setCount]=useState(0);
  if (!ruleCost(rule).tickets) return null;
  const tickets=count?ticketDetails(rule,ranking,special,actual,replaceSpecial):[];
  return <div className="zb-ticket-list">
    <button type="button" className="zb-link" aria-expanded={!!count} onClick={()=>setCount(count?0:12)}>
      {count?'收起组合':'查看各注'}<ChevronDown size={14}/>
    </button>
    {tickets.slice(0,count).map((ticket,i)=><p key={i}>
      {ticket.animals.join('＋')} · {ticket.multiplier}倍
      {ticket.replaced?' · '+special+'换为'+ranking[11]:
        replaceSpecial&&ticket.animals.includes(special)?' · 保留'+special:''}
      {actual && (ticket.hit?' · 命中':' · 未中')}
    </p>)}
    {count<tickets.length&&<button type="button" className="zb-link" onClick={()=>setCount(count+24)}>再显示24注</button>}
  </div>;
}

type SettingsProps = Forecast & {rules:Rule[]; update:(rules:Rule[])=>void; forecastFor:string};
function RuleSettings({rules,update,ranking,special,forecastFor,replaceSpecial}:SettingsProps) {
  const [editing,setEditing]=useState<number|null>(null);
  const [undo,setUndo]=useState<Rule[]|null>(null);
  const apply=(next:Rule[])=>{setUndo(rules);update(next);setEditing(null);};
  function replace(index:number, rule:Rule) {
    const next=[...rules];
    next[index]=rule;
    apply(next);
  }
  return <section className="panel zb-settings">
    <div className="zb-row">
      <h2>下注规则</h2>
      <button className="primary" type="button" onClick={()=>setEditing(rules.length)}><Plus size={17}/>新增规则</button>
    </div>
    <p className="zb-help">下一期 {date(forecastFor)} · 本命生肖 {special}。各条规则独立结算，重复组合分别计费。</p>
    {replaceSpecial&&<p className="zb-help">替换已开启 · 下一期第12名为{ranking[11]}。下方保留原始排名，各条规则显示替换后的组合。</p>}
    <div className="zb-order" aria-label="下一期十二生肖排序">{ranking.map((z,i)=>
      <span key={z} className={z===special?'is-special':''}><small>{i+1}</small>{z}</span>)}
    </div>
    {rules.length===0&&<p className="zb-help">还没有规则，点击“新增规则”开始设置。</p>}
    {rules.map((rule,i)=>{
      const cost=ruleCost(rule);
      const selection=ruleSelection(rule,ranking,special,replaceSpecial);
      const {animals}=selection;
      const odds=BET_TYPES[rule.size-1];
      return <div className="zb-rule" key={i}>
        <div className="zb-rule-main">
          <label><input type="checkbox" checked={rule.enabled} aria-label={'启用'+ruleLabel(rule)}
            onChange={()=>replace(i,{...rule,enabled:!rule.enabled})}/>{ruleLabel(rule)}</label>
          <p>{animals.join('、')} · {!animals.includes(special) ? odds.normal+'倍' :
            rule.ranks.length===rule.size ? odds.special+'倍' :
            '普通'+odds.normal+'倍 / 含'+special+odds.special+'倍'}</p>
          <ReplacementNote special={special} {...selection}/>
        </div>
        <div className="zb-rule-price"><strong>{rule.enabled?amount(cost.stakeCents)+' 元':'已暂停'}</strong>
          <p>{ticketCount(rule.ranks.length,rule.size)} 注 × {amount(Math.round(rule.stake*100))} 元</p></div>
        <div className="zb-rule-actions">
          <button type="button" className="zb-link" onClick={()=>setEditing(i)}><Pencil size={15}/>编辑</button>
          <button type="button" className="zb-icon" aria-label={'删除'+ruleLabel(rule)} title="删除" onClick={()=>apply(rules.filter((_,index)=>index!==i))}><Trash2 size={17}/></button>
        </div>
        {cost.tickets>1&&<Tickets rule={rule} ranking={ranking} special={special} replaceSpecial={replaceSpecial}/>}
      </div>;
    })}
    <div className="zb-row zb-settings-footer">
      <details><summary>固定倍数（含本金）</summary>
        <div className="zb-rates"><b>玩法</b><b>普通</b><b>含本命生肖</b>
          {BET_TYPES.map(t=><div key={t.size}><span>{t.label}</span><span>{t.normal}倍</span><span>{t.special}倍</span></div>)}
        </div>
        <p className="zb-help">每注按当期 01 号对应的生肖确定倍数，农历换年后自动切换。</p>
      </details>
      <div>{undo&&<button type="button" className="zb-link" onClick={()=>{update(undo);setUndo(null);}}>撤销上次修改</button>}
        <button type="button" className="zb-link" onClick={()=>apply(defaultRules())}>恢复默认规则</button></div>
    </div>
    {editing!==null&&<RuleEditor initial={rules[editing]} others={rules.filter((_,i)=>i!==editing)}
      ranking={ranking} special={special} replaceSpecial={replaceSpecial} close={()=>setEditing(null)} save={rule=>replace(editing,rule)}/>}
  </section>;
}

type Summary=ReturnType<typeof settleBacktest>['summary'];
function Overview({summary,rules,label}:{summary:Summary;rules:Rule[];label:string}) {
  const cost=planCost(rules);
  return <>
    <div className="zb-row zb-earnings">
      <div><h2>{label} · 回测盈亏</h2>
        <p className="zb-help">{date(summary.from)} 至 {date(summary.to)} · 共{summary.draws}期</p></div>
      <strong>每期 {cost.tickets} 注 · {amount(cost.stakeCents)} 元</strong>
    </div>
    <div className="ledger-summary" aria-live="polite">
      <div><span>累计盈亏</span><strong className={tone(summary.profitCents)}>{signed(summary.profitCents)}<small>元</small></strong></div>
      <dl>
        <div><dt>累计投入</dt><dd>{amount(summary.stakeCents)} 元</dd></div>
        <div><dt>累计返还</dt><dd>{amount(summary.returnCents)} 元</dd></div>
        <div><dt>盈亏率</dt><dd className={tone(summary.profitCents)}>{(summary.roi*100).toFixed(2)}%</dd></div>
        <div><dt>至少中一注</dt><dd>{summary.hitDraws} 期</dd></div>
      </dl>
    </div>
    <div className="table-scroll">
      <table className="zb-summary">
        <thead><tr><th>购买方式与名次</th><th>命中 / 注数</th><th>投入</th><th>返还</th><th>盈亏</th></tr></thead>
        <tbody>{summary.perRule.map((line,i)=><tr key={i}>
          <td>{ruleLabel(rules[i])}{!rules[i].enabled&&'（暂停）'}</td>
          <td>{line.hits} / {line.tickets}</td>
          <td>{amount(line.stakeCents)}</td><td>{amount(line.returnCents)}</td>
          <td className={tone(line.profitCents)}>{signed(line.profitCents)}</td>
        </tr>)}</tbody>
        <tfoot><tr><td>合计</td><td>{summary.hits} / {summary.tickets}</td><td>{amount(summary.stakeCents)}</td>
          <td>{amount(summary.returnCents)}</td><td className={tone(summary.profitCents)}>{signed(summary.profitCents)}</td></tr></tfoot>
      </table>
    </div>
  </>;
}

function Period({row,rules,replaceSpecial}:{row:SettledPerformance;rules:Rule[];replaceSpecial:boolean}) {
  const [open,setOpen]=useState(false);
  return <details className="zb-period" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>
      <span><strong>{row.issue}期</strong><small>{date(row.time)}</small></span>
      <span>命中 {row.hits} / {row.tickets} 注<small>返还 {amount(row.returnCents)} 元</small></span>
      <span>当期盈亏<strong className={tone(row.profitCents)}>{signed(row.profitCents)} 元</strong></span>
      <span>累计盈亏<strong className={tone(row.cumulativeProfitCents)}>{signed(row.cumulativeProfitCents)} 元</strong></span>
      <ChevronDown size={16}/>
    </summary>
    {open&&<div className="zb-expanded">
      <p>开奖生肖　{row.actualAnimals.slice(0,6).join('、')} ＋ {row.actualAnimals[6]}（特）</p>
      <p>当期本命生肖 {row.specialZodiac} · 投入 {amount(row.stakeCents)} 元</p>
      <div className="zb-order" aria-label="当期预测排序">{row.ranking.map((z,i)=>
        <span key={z} className={row.actualAnimals.includes(z)?'is-hit':''}><small>{i+1}</small>{z}</span>)}</div>
      {row.lines.map((line,i)=>{
        if (!line.tickets) return null;
        const rule=rules[i], odds=BET_TYPES[rule.size-1];
        return <div className="zb-result" key={i}>
          <div><strong>{ruleLabel(rule)}</strong>
            <p>{line.animals.map((z,j)=><span key={j} className={line.matched.includes(z)?'is-hit':''}>{z}</span>)}</p>
            <ReplacementNote special={row.specialZodiac} last={row.ranking[11]} replaced={line.replaced} retained={line.retained}/>
          </div>
          <div>命中 {line.hits} / {line.tickets} 注
            <p>{line.normalHits} 注 × {odds.normal} 倍 · {line.specialHits} 注 × {odds.special} 倍</p></div>
          <div>投入 {amount(line.stakeCents)} 元 · 返还 {amount(line.returnCents)} 元
            <p className={tone(line.profitCents)}>盈亏 {signed(line.profitCents)} 元</p></div>
          <Tickets rule={rule} ranking={row.ranking} special={row.specialZodiac} actual={row.actualAnimals} replaceSpecial={replaceSpecial}/>
        </div>;
      })}
    </div>}
  </details>;
}

export default function ProfitBacktest({analysis}:{analysis:Analysis}){
  const [selected,setSelected]=useState<ZodiacBacktestMode>('rotation');
  const [rules,setRules]=useState<Rule[]>(defaultRules);
  const [replaceSpecial,setReplaceSpecial]=useState(false);
  const [notice,setNotice]=useState('');
  const [limit,setLimit]=useState(10);
  const label=algorithms.find(option=>option.id===selected)!.label;
  const backtest=useMemo(()=>zodiacBacktest(analysis,selected),[analysis,selected]);
  const {summary,rows}=useMemo(()=>settleBacktest(backtest.performance,rules,replaceSpecial),[backtest,rules,replaceSpecial]);
  useEffect(()=>{
    try {
      const saved=localStorage.getItem(rulesKey) ?? localStorage.getItem('zodiac-ranked-settlement-v1');
      if(saved!==null) setRules(restoreRules(JSON.parse(saved)));
      setReplaceSpecial(localStorage.getItem(replaceKey)==='true');
      localStorage.removeItem('zodiac-settlement-method-v1');
      localStorage.removeItem('zodiac-settlement-v2');
    } catch {setNotice('无法读取本机的回测规则，已使用默认设置。');}
  },[]);
  function toggleReplacement(checked:boolean) {
    setReplaceSpecial(checked);
    try {
      localStorage.setItem(replaceKey,String(checked));
      setNotice('');
    } catch {setNotice('替换选项已应用，但未能保存在本机。');}
  }
  function update(next:Rule[]) {
    setRules(next);
    try {
      localStorage.setItem(rulesKey,JSON.stringify(next));
      setNotice('');
    } catch {setNotice('规则已应用，但未能保存在本机。');}
  }
  return <>
    <section className="panel profit-panel zb-overview" aria-label={label+'盈亏'}>
      <div className="backtest-selector">
        <h3>预测算法</h3>
        <div className="chart-periods" role="group" aria-label="选择回测算法">
          {algorithms.map(option=><button type="button" key={option.id} aria-pressed={selected===option.id}
            className={selected===option.id?'active':''} onClick={()=>{setSelected(option.id);setLimit(10);}}>
            {option.label}
          </button>)}
        </div>
        <p>{selected==='weighted'?'每期用此前90期加权排序。':'动态轮换的前三名按首页候选顺序排列，其余按策略分排序。'}按全部7码（含特码）结算，同肖只计一次。</p>
      </div>
      <div className="zb-swap">
        <label><input type="checkbox" checked={replaceSpecial} onChange={e=>toggleReplacement(e.target.checked)}/>
          将本命生肖替换为当期第12名</label>
        {replaceSpecial&&<>
          <p>逐注替换，按替换后的生肖结算。若第12名是本命生肖或已在该注中，则保留原组合。替换后相同的注单仍分别计费。</p>
          <p role="status">已替换 {summary.replaced} 注 · 保留本命生肖 {summary.retained} 注 · 算法原始排名不变</p>
        </>}
      </div>
      <Overview summary={summary} rules={rules} label={label}/>
    </section>
    <Comparison analysis={analysis} metric={backtest.metric} topThree/>
    {notice&&<p className="notice warning" role="status">{notice}</p>}
    <RuleSettings rules={rules} update={update} ranking={backtest.ranking} replaceSpecial={replaceSpecial}
      special={specialZodiacForDate(analysis.forecastFor)} forecastFor={analysis.forecastFor}/>
    <section className="panel zb-history">
      <div className="zb-row"><h2>{label} · 逐期明细</h2><span>共{rows.length}期 · 最新在前</span></div>
      <p className="zb-help">展开查看当期预测排名、开奖生肖和每条规则的返还。</p>
      {rows.slice(0,limit).map(row=><Period key={row.issue} row={row} rules={rules} replaceSpecial={replaceSpecial}/>)}
      {limit<rows.length&&<button className="load-more" onClick={()=>setLimit(n=>Math.min(n+10,rows.length))}>
        再显示10期<span>已显示 {limit}/{rows.length} 期</span></button>}
      {rows.length>10&&<button className="show-all-records" onClick={()=>setLimit(limit<rows.length?rows.length:10)}>
        {limit<rows.length?'显示全部'+rows.length+'期明细':'收起，仅显示最近10期'}</button>}
    </section>
  </>;
}
