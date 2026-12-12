'use client';
import {useCallback,useEffect,useMemo,useState,type FormEvent} from 'react';
import {ArrowRight,ArrowUpRight,Calendar,Check,ChevronRight,Database,Download,Eye,EyeOff,History,Info,Lock,LogOut,RefreshCw,ShieldCheck,TrendingUp,ChartNoAxesColumnIncreasing} from 'lucide-react';
import type {DashboardState} from '@/lib/data';
import {CandidateDetails,MobileRanking} from '@/components/mobile-results';
import {zodiacOverview, type Analysis, type ZodiacOverview} from '@/lib/model';
import PredictionStatistics from '@/components/prediction-statistics';
import ProfitBacktest, {Comparison} from '@/components/profit-backtest';
import OmissionStatisticsPage from '@/components/omission-statistics';
import LongHistoryBacktest from '@/components/long-history-backtest';
import AnnualHistoryBacktest from '@/components/annual-history-backtest';
import BacktestAlerts from '@/components/backtest-alerts';

const tabs = [
  {id:'overview', label:'动态轮换', short:'轮换', icon:TrendingUp, href:'/'},
  {id:'weighted', label:'平肖加权', short:'加权', icon:ChartNoAxesColumnIncreasing, href:'/weighted'},
  {id:'history', label:'开奖记录', short:'开奖', icon:History, href:'/?tab=history'},
  {id:'backtest', label:'逐期回测', short:'回测', icon:Database, href:'/?tab=backtest'},
  {id:'omissions', label:'遗漏统计', short:'遗漏', icon:Calendar, href:'/?tab=omissions'},
  {id:'long-history', label:'长期回测', short:'长期', icon:TrendingUp, href:'/long-backtest'},
  {id:'annual-history', label:'逐年独立', short:'逐年', icon:History, href:'/annual-backtest'},
] as const;
type Tab = typeof tabs[number]['id'];

function locationTab(): Tab {
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  const query = new URLSearchParams(window.location.search).get('tab');
  const href = path === '/' && query ? '/?tab=' + query : path;
  return tabs.find(t => t.href === href)?.id ?? 'overview';
}

const pct=(v:number,digits=1)=>(v*100).toFixed(digits)+'%';
const date=(value:string)=>value.slice(0,10).replaceAll('-','.');
const num=(n:number)=>String(n).padStart(2,'0');
function Brand(){return <div className="brand"><span className="brand-mark"><i/><i/><i/><i/><i/><i/><i/><i/></span><span>生肖观察<small>ZODIAC OBSERVER</small></span></div>;}
function Balls({numbers,animals,small=false}:{numbers:number[];animals:string[];small?:boolean}){return <div className={'balls '+(small?'small':'')}>{numbers.map((n,i)=><div className={'ball-item '+(i===6?'special':'')} key={i}>{i===6&&<span className="plus">+</span>}<span className="ball">{num(n)}</span><span className="animal-label">{animals[i]}</span></div>)}</div>;}

function CandidateCards({candidates}: {candidates: ZodiacOverview['candidates']}) {
  return <>
    <div className="candidate-grid">
      {candidates.map((item, i) => <article className={'candidate-card ' + (i === 0 ? 'featured' : '')} key={item.zodiac}>
        <div className="candidate-top"><span>{num(i + 1)} <i>/</i> 候选生肖</span><ArrowUpRight size={19}/></div>
        <span className="watermark" aria-hidden="true">{item.zodiac}</span>
        <div className="candidate-main">
          <h3>{item.zodiac}</h3>
          <div><strong>{item.strategyScore.toFixed(1)}分</strong><span className="desktop-probability-label">策略分</span><span className="mobile-probability-label">策略分</span></div>
        </div>
        <div className="candidate-bottom">
          <div><span>对应号码</span><p>{item.numbers.map(n => <b key={n}>{num(n)}</b>)}</p></div>
          <div className="recent-tag">近30期<br/><strong>{item.last30}<small>/30期</small></strong></div>
        </div>
      </article>)}
    </div>
    <CandidateDetails candidates={candidates}/>
  </>;
}

function ForecastPage({analysis, overview, onHistory}: {
  analysis: Analysis; overview: ZodiacOverview; onHistory: () => void;
}) {
  const {latest, forecastFor} = analysis;
  return <>
    <section className="forecast-section" aria-labelledby="forecast-title">
      <div className="section-title">
        <h2 id="forecast-title">{overview.label} · 下一期候选</h2>
        <span className="date-tag"><Calendar size={14}/>{date(forecastFor)}</span>
      </div>
      {overview.mode === 'weighted' && <p className="weighted-note">统计全部7码（含特码），同一期同生肖只计一次。近90期按时间加权，策略分仅用于排序。</p>}
      <CandidateCards candidates={overview.candidates}/>
    </section>
    <CandidateChanges overview={overview} forecastFor={forecastFor}/>
    <section className="panel latest-panel">
      <div className="panel-heading">
        <div><h2>最新一期开奖<span className="subtle-tag">{latest.issue}期</span></h2><p>{latest.time} · 北京时间</p></div>
        <button className="text-button" onClick={onHistory}>查看记录<ChevronRight size={15}/></button>
      </div>
      <Balls numbers={latest.numbers} animals={latest.animals}/>
    </section>
    <PredictionStatistics overview={overview}/>
    <Comparison analysis={analysis} metric={overview.metric}/>
    <Ranking overview={overview} forecastFor={forecastFor}/>
  </>;
}

export default function ZodiacDashboard({initialTab='overview'}:{initialTab?:Tab}){
  const [authenticated,setAuthenticated]=useState<boolean|null>(null),[password,setPassword]=useState(''),[show,setShow]=useState(false),[loginBusy,setLoginBusy]=useState(false),[loginError,setLoginError]=useState('');
  const [historyLimit,setHistoryLimit]=useState(10);
  const [alertRefresh,setAlertRefresh]=useState(0);
  const [state,setState]=useState<DashboardState|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[tab,setTab]=useState<Tab>(initialTab);
  const a = state?.analysis;
  const isForecast = tab === 'overview' || tab === 'weighted';
  const overview = useMemo(() => a && isForecast
    ? zodiacOverview(a, tab === 'weighted' ? 'weighted' : 'rotation')
    : null, [a, isForecast, tab]);

  useEffect(() => {
    const sync = () => setTab(locationTab());
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  function navigate(next: Tab) {
    if (next !== tab) {
      window.history.pushState(null, '', tabs.find(t => t.id === next)!.href);
      setTab(next);
    }
    window.scrollTo({top:0,behavior:'auto'});
  }
  useEffect(()=>{fetch('/api/session',{cache:'no-store'}).then(r=>r.json() as Promise<{authenticated:boolean}>).then(d=>setAuthenticated(d.authenticated===true)).catch(()=>{setAuthenticated(false);setLoginError('连接暂时不可用，请稍后重试。');});},[]);
  const load=useCallback(async(force=false)=>{setLoading(true);setError('');try{const r=await fetch('/api/dashboard'+(force?'?refresh=1':''),{cache:'no-store'});const result=await r.json() as DashboardState & {error?:string};if(r.status===401){setAuthenticated(false);return;}if(!r.ok)throw new Error(result.error||'获取失败，请重试');setState(result);}catch(e){setError(e instanceof Error?e.message:'获取失败');}finally{setLoading(false);}},[]);
  useEffect(()=>{if(!authenticated)return;void load(true);const timer=setInterval(()=>{if(document.visibilityState==='visible')void load(false);},300000);const visible=()=>{if(document.visibilityState==='visible')void load(false);};document.addEventListener('visibilitychange',visible);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visible);};},[authenticated,load]);
  async function login(e:FormEvent){e.preventDefault();setLoginBusy(true);setLoginError('');try{const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});const d=await r.json() as {error?:string};if(!r.ok)throw new Error(d.error||'登录失败');setPassword('');setAuthenticated(true);}catch(e){setLoginError(e instanceof Error?e.message:'登录失败，请重试');}finally{setLoginBusy(false);}}
  async function logout(){await fetch('/api/logout',{method:'POST'});setAuthenticated(false);setState(null);}
  function download() {
    if (!state || !a) return;
    const selectedMethod = overview?.mode ?? 'rotation';
    const analysis = overview?.mode === 'weighted' ? {
      ...overview, model: selectedMethod, latest: a.latest, forecastFor: a.forecastFor,
      audit: a.audit, reference: a.reference, backtestRange: a.backtestRange,
      backtestProtocol: a.backtestProtocol, recentDraws: a.recentDraws, cutoff: a.cutoff,
      weightedWarmup: a.weightedWarmup,
    } : a;
    const url = URL.createObjectURL(new Blob([JSON.stringify({...state, analysis, selectedMethod},null,2)],{type:'application/json;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = '生肖观察_' + selectedMethod + '_' + a.forecastFor + '.json';
    link.click();
    URL.revokeObjectURL(url);
  }
  if(authenticated===null)return <div className="boot"><Brand/><span className="loader"/><p>正在准备你的观察台…</p></div>;
  if(!authenticated)return <main className="login-shell"><header><Brand/><span className="private-pill"><Lock size={13}/>私有访问</span></header><div className="login-content"><div className="login-card"><span className="lock-symbol"><Lock size={25} strokeWidth={1.6}/></span><h2>进入生肖观察</h2><form onSubmit={login}><label htmlFor="password">访问密码</label><div className="password-wrap"><input id="password" type={show?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="请输入访问密码" autoComplete="current-password" inputMode="numeric" enterKeyHint="go" autoCapitalize="none" autoCorrect="off" required maxLength={64}/><button type="button" onClick={()=>setShow(!show)} aria-label={show?'隐藏密码':'显示密码'}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>{loginError&&<p role="alert" className="form-error">{loginError}</p>}<button className="primary login-submit" disabled={loginBusy||!password}>{loginBusy?<RefreshCw className="spin" size={17}/>:<>解锁观察台<ArrowRight size={17}/></>}</button></form></div></div></main>;
  return <div className="app-shell"><header className="topbar"><div className="topbar-inner"><Brand/><div className="top-actions"><span className="private-pill"><ShieldCheck size={13}/>已解锁</span><button className="icon-button" onClick={logout} title="退出访问" aria-label="退出访问"><LogOut size={17}/></button></div></div></header><main className="workspace"><section className="heading-row"><div><h1>{tab==='annual-history'?'逐年独立回测':tab==='long-history'?'2021年至今长期回测':tab==='omissions'?'开奖遗漏统计':'下一期生肖参考'}</h1><p>每日21:35更新 · 北京时间</p></div><button className="primary refresh-button" onClick={()=>{if(isForecast)setAlertRefresh(n=>n+1);void load(true);}} disabled={loading}><RefreshCw size={16} className={loading?'spin':''}/>{loading?'正在同步':'同步最新数据'}</button></section>
  <nav className="tabs dashboard-nav" aria-label="查看内容">
    {tabs.map(t => <button key={t.id} type="button" aria-label={t.label}
      className={tab===t.id?'active':''} aria-current={tab===t.id?'page':undefined}
      onClick={()=>navigate(t.id)}>
      <t.icon size={16} aria-hidden="true"/>
      <span className="tab-full">{t.label}</span><span className="tab-short">{t.short}</span>
    </button>)}
    <span className="auto-refresh"><span className="status-dot"/>页面每5分钟同步</span>
  </nav>
  {(error||state?.error)&&<div className="notice warning" role="alert"><Info size={17}/><div>{error||state?.error}</div><button onClick={()=>load(true)} disabled={loading}>重试<ArrowUpRight size={14}/></button></div>}
  <BacktestAlerts active={isForecast} modes={a?.omissionModes} refreshRevision={alertRefresh}
    onOpen={navigate}/>
  {!a&&tab!=='long-history'&&tab!=='annual-history'?<div className="loading-panel"><span className="loader"/><h2>{error?'暂时无法载入':'正在同步开奖记录'}</h2>{error&&<button className="primary" onClick={()=>load(true)}>重新加载</button>}</div>:<>
  {a&&tab!=='annual-history'&&<div className="data-strip"><div><span className="tiny-icon"><Database size={15}/></span><span>有效历史记录<strong>{a.audit.usableRows}<em>期</em></strong></span></div><div><span className="tiny-icon"><History size={15}/></span><span>最新开奖期号<strong>{a.latest.issue}</strong></span></div><div><span className="tiny-icon"><Calendar size={15}/></span><span>数据截止<strong>{date(a.latest.time)}</strong></span></div><div><span className="tiny-icon"><Check size={15}/></span><span>{state?.source==='live'?'已连接开奖接口':state?.source==='partial'?'部分接口已同步':'已载入有效历史记录'}<strong className="sync-time">{state?.fetchedAt?state.fetchedAt.slice(11)+' 检查':'历史快照'}<em>北京时间</em></strong></span></div></div>}
  {a&&overview&&<ForecastPage key={overview.mode} analysis={a} overview={overview} onHistory={()=>navigate('history')}/>}
  {tab==='long-history'&&<LongHistoryBacktest/>}
  {tab==='annual-history'&&<AnnualHistoryBacktest/>}
  {tab==='omissions'&&<OmissionStatisticsPage statistics={a!.omissions} modes={a!.omissionModes}/>}
  {tab==='history'&&a&&<section className="panel"><div className="panel-heading"><div><h2>近30期开奖</h2></div><span className="subtle-tag">最新在前</span></div><div className="history-list">{a.recentDraws.slice(0,historyLimit).map((r,i)=><div className="history-row" key={r.issue}><div className="history-date"><strong>{r.issue}期{i===0&&<i>最新</i>}</strong><span>{date(r.time)} · {r.time.slice(11,16)}</span></div><Balls numbers={r.numbers} animals={r.animals} small/></div>)}</div>{historyLimit<a.recentDraws.length&&<button className="load-more" onClick={()=>setHistoryLimit(n=>Math.min(n+10,a.recentDraws.length))}>再显示10期<span>已显示 {Math.min(historyLimit,a.recentDraws.length)}/{a.recentDraws.length}期</span></button>}</section>}
  {tab==='backtest'&&<ProfitBacktest analysis={a!}/>}
  <footer className="workspace-footer"><span>生肖观察</span><button onClick={download}><Download size={14}/>导出当前结果</button></footer></>}
  </main></div>;
}

type ForecastProps = {overview: ZodiacOverview; forecastFor: string};

function Ranking({overview, forecastFor}: ForecastProps) {
  return <section className="panel ranking-panel">
    <div className="panel-heading">
      <h2>十二生肖完整排序</h2><span className="subtle-tag">下一期 · {date(forecastFor)}</span>
    </div>
    <MobileRanking ranking={overview.ranking}/>
    <div className="table-scroll desktop-ranking">
      <table>
        <thead><tr><th>排序</th><th>生肖</th><th>{overview.mode === 'weighted' ? '加权' : '轮换'}策略分</th><th>随机开奖理论值</th><th>近30期出现</th><th>近90期出现</th></tr></thead>
        <tbody>{overview.ranking.map((r,i) => <tr key={r.zodiac}>
          <td><span className={'rank-num '+(i<3?'top':'')}>{num(i+1)}</span></td>
          <td className="zodiac-cell">{r.zodiac}{r.selected&&<small className="selected-mark">本期入选</small>}</td>
          <td><div className="probability-cell"><strong>{r.strategyScore.toFixed(1)}分</strong><span><i style={{width:r.strategyScore+'%'}}/></span></div></td>
          <td>{pct(r.base)}</td>
          <td>{r.last30}<span className="dim"> / 30期</span></td>
          <td>{r.last90}<span className="dim"> / 90期</span></td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

function CandidateChanges({overview, forecastFor}: ForecastProps) {
  const rows = [
    {issue:'next', time:forecastFor, candidates:overview.candidates.map(r=>r.zodiac), hits:null},
    ...overview.performance.slice(0,6),
  ];
  return <section className="panel rotation-panel">
    <div className="panel-heading"><h2>{overview.label} · 这一期，换了哪些？</h2></div>
    <div className="rotation-diff">
      <div><span>本期换入</span><strong>{overview.added.join('、') || '无'}</strong></div>
      <div><span>本期换出</span><strong>{overview.removed.join('、') || '无'}</strong></div>
    </div>
    <h3>近几期候选对照</h3>
    <div className="rotation-timeline">{rows.map((r,i) => <div key={r.issue} className={i===0?'next':''}>
      <time>{date(r.time)}<small>{i===0?'下一期':r.issue+'期'}</small></time>
      <div className="candidate-pills">{r.candidates.map(z=><span key={z}>{z}</span>)}</div>
      <span className="rotation-result">{r.hits===null?'待开奖':r.hits+'/3'}</span>
    </div>)}</div>
  </section>;
}
