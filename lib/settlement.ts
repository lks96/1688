import {calendarOffset, ZODIACS} from './model.ts';

export const BET_TYPES = [
  {size:1, label:'单肖', normal:2, special:1.8},
  {size:2, label:'二连肖', normal:4, special:3.5},
  {size:3, label:'三连肖', normal:10, special:8.5},
  {size:4, label:'四连肖', normal:25, special:20},
  {size:5, label:'五连肖', normal:100, special:85},
] as const;

export type BetSize = typeof BET_TYPES[number]['size'];
export type Rule = {size:BetSize; ranks:number[]; stake:number; enabled:boolean};
export type SettlementInput = {issue:string; time:string; ranking:string[]; actualAnimals:string[]};

export function defaultRules(): Rule[] {
  return [
    {size:1, ranks:[1], stake:800, enabled:true},
    {size:2, ranks:[2,3], stake:400, enabled:true},
    {size:3, ranks:[1,2,3], stake:300, enabled:true},
  ];
}

export function specialZodiacForDate(date:string) {
  return ZODIACS[calendarOffset(date.slice(0,10))];
}

export function validateRule(rule:Rule) {
  if (!rule || typeof rule.enabled !== 'boolean' || !BET_TYPES.some(t => t.size === rule.size))
    throw new Error('请选择单肖至五连肖。');
  if (!Array.isArray(rule.ranks) || rule.ranks.length < rule.size)
    throw new Error('请至少选择 ' + rule.size + ' 个名次。');
  if (rule.ranks.some(r => !Number.isInteger(r) || r < 1 || r > 12) ||
      new Set(rule.ranks).size !== rule.ranks.length) throw new Error('名次应在1至12之间，且不能重复。');
  if (!Number.isFinite(rule.stake) || rule.stake < 0 || rule.stake > 1000000 ||
      Math.abs(rule.stake*100 - Math.round(rule.stake*100)) > 1e-7)
    throw new Error('请输入0至100万元之间的金额，最多两位小数。');
}

// Migrate the previous three amounts and enabled flags, never stored multipliers.
export function restoreRules(value:unknown): Rule[] {
  if (!value || typeof value !== 'object') throw new Error('回测设置无效');
  let rules: Rule[];
  if (Array.isArray(value)) {
    rules = value;
  } else {
    const old = value as Record<string, unknown>;
    rules = defaultRules().map((rule, i) => {
      const prefix = ['single','pair','triple'][i];
      return {...rule, stake:old[prefix+'Stake'] as number, enabled:old[prefix+'Enabled'] as boolean};
    });
  }
  return rules.map(rule => {
    validateRule(rule);
    const {size, ranks, stake, enabled} = rule;
    return {size, ranks:[...ranks].sort((a,b)=>a-b), stake, enabled};
  });
}

// A pool of n selected ranks produces C(n,k) distinct unordered tickets.
export function ticketCount(n:number, k:number) {
  if (n < k) return 0;
  let count = 1;
  for (let i=1; i<=k; i++) count = count*(n-i+1)/i;
  return count;
}

export function ruleCost(rule:Rule) {
  const tickets = rule.enabled && rule.stake > 0 ? ticketCount(rule.ranks.length, rule.size) : 0;
  return {tickets, stakeCents:tickets * Math.round(rule.stake * 100)};
}

export function planCost(rules:Rule[]) {
  return rules.reduce((total,rule) => {
    const {tickets,stakeCents}=ruleCost(rule);
    return {tickets:total.tickets + tickets, stakeCents:total.stakeCents + stakeCents};
  }, {tickets:0,stakeCents:0});
}

// Enumerate only on request for UI detail. Bulk settlement uses counts instead.
export function ticketDetails(rule:Rule, ranking:string[], special:string, actual?:string[]) {
  const odds = BET_TYPES[rule.size-1];
  const tickets:{animals:string[]; multiplier:number; hit?:boolean}[] = [];
  const pool = rule.ranks.map(rank=>ranking[rank-1]);
  function visit(start:number, animals:string[]) {
    if (animals.length === rule.size) {
      tickets.push({animals, multiplier:animals.includes(special)?odds.special:odds.normal,
        hit:actual && animals.every(z=>actual.includes(z))});
      return;
    }
    for (let i=start; i<=pool.length-(rule.size-animals.length); i++) visit(i+1,[...animals,pool[i]]);
  }
  visit(0,[]);
  return tickets;
}

function settleRule(rule:Rule, ranking:string[], actual:Set<string>, special:string) {
  const {tickets,stakeCents} = ruleCost(rule);
  const animals = rule.ranks.map(rank=>ranking[rank-1]);
  const matched = animals.filter(z=>actual.has(z));
  // A special ticket must contain the year's zodiac AND k-1 other chosen hits.
  const hits = tickets ? ticketCount(matched.length,rule.size) : 0;
  const specialHits = hits && matched.includes(special) ? ticketCount(matched.length-1,rule.size-1) : 0;
  const normalHits = hits-specialHits;
  const {normal,special:reduced} = BET_TYPES[rule.size-1];
  const cents = Math.round(rule.stake*100);
  const payout = (multiple:number) => Math.round(cents*Math.round(multiple*10)/10);
  const returnCents = normalHits*payout(normal) + specialHits*payout(reduced);
  return {animals, matched, tickets, hits, normalHits, specialHits, stakeCents, returnCents,
    profitCents:returnCents-stakeCents};
}

type Totals = {tickets:number; hits:number; stakeCents:number; returnCents:number; profitCents:number};
const zero = ():Totals=>({tickets:0,hits:0,stakeCents:0,returnCents:0,profitCents:0});
function add(total:Totals, row:Totals) {
  total.tickets += row.tickets;
  total.hits += row.hits;
  total.stakeCents += row.stakeCents;
  total.returnCents += row.returnCents;
  total.profitCents += row.profitCents;
  return total;
}

function settleValidated(row:SettlementInput, rules:Rule[]) {
  const {ranking,actualAnimals} = row;
  if (ranking.length!==12 || new Set(ranking).size!==12 || ranking.some(z=>!ZODIACS.includes(z)) ||
      actualAnimals.length!==7 || actualAnimals.some(z=>!ZODIACS.includes(z)))
    throw new Error(row.issue+'期排名或开奖记录不完整');
  const specialZodiac = specialZodiacForDate(row.time);
  const actual = new Set(actualAnimals);
  const lines = rules.map(rule=>settleRule(rule,ranking,actual,specialZodiac));
  return {specialZodiac, lines, ...lines.reduce(add,zero())};
}

export function settleDraw(row:SettlementInput, rules:Rule[]=defaultRules()) {
  rules.forEach(validateRule);
  return settleValidated(row,rules);
}

export function settleBacktest(input:readonly SettlementInput[], rules:Rule[]=defaultRules()) {
  rules.forEach(validateRule);
  const chronological = input.filter(row=>row.time.slice(0,10)>='2026-01-01')
    .sort((a,b)=>a.time.localeCompare(b.time)||a.issue.localeCompare(b.issue));
  if (new Set(chronological.map(row=>row.issue)).size!==chronological.length)
    throw new Error('结算包含重复期号');
  const totals = zero();
  const perRule = rules.map(zero);
  let hitDraws = 0;
  const rows = chronological.map(row=>{
    const result = settleValidated(row,rules);
    add(totals,result);
    result.lines.forEach((line,i)=>add(perRule[i],line));
    if (result.hits>0) hitDraws++;
    return {...row,...result,cumulativeProfitCents:totals.profitCents};
  });
  const summary = {...totals, perRule, hitDraws, draws:rows.length,
    from:chronological[0]?.time.slice(0,10)??'', to:chronological.at(-1)?.time.slice(0,10)??'',
    roi:totals.stakeCents ? totals.profitCents/totals.stakeCents : 0};
  return {summary,rows:rows.reverse()};
}
export type SettledPerformance = ReturnType<typeof settleBacktest>['rows'][number];
