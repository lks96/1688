import assert from 'node:assert/strict';
import fs from 'node:fs';
import {analyze, zodiacBacktest, ZODIACS} from '../lib/model.ts';
import {defaultRules, planCost, restoreRules, settleDraw, settleBacktest, ticketDetails, validateRule} from '../lib/settlement.ts';

const ranking=[...'牛羊鼠虎兔龙蛇马猴鸡狗猪'];
const normal={issue:'2026001',time:'2026-01-01 21:35:00',ranking,actualAnimals:[...'牛羊鼠虎兔龙蛇']};
assert.deepEqual(settleDraw(normal),settleDraw(normal,defaultRules()));
assert.equal(settleDraw(normal).profitCents,470000);
assert.equal(settleDraw({...normal,actualAnimals:[...'牛牛牛虎兔龙蛇']}).returnCents,160000);
assert.equal(settleDraw({...normal,actualAnimals:[...'牛羊虎虎兔龙蛇']}).profitCents,10000);
const horse={...normal,time:'2026-02-17 21:35:00',ranking:[...'马牛羊鼠虎兔龙蛇猴鸡狗猪'],actualAnimals:[...'马牛羊虎兔龙蛇']};
assert.equal(settleDraw(horse).lines[0].returnCents,144000);
assert.equal(settleDraw(horse).lines[2].returnCents,255000);
assert.equal(settleDraw(horse).profitCents,409000);
assert.equal(settleDraw({...horse,actualAnimals:[...'马马虎虎兔龙蛇']}).profitCents,-6000);
assert.equal(settleDraw(normal,defaultRules().map(r=>({...r,stake:0.01}))).returnCents,16);
assert.throws(()=>settleDraw({...normal,ranking:[...ranking.slice(1),'羊']}),/不完整/);
assert.throws(()=>settleBacktest([normal,normal]),/重复期号/);
const miss={...normal,issue:'2026002',time:'2026-01-02 21:35:00',actualAnimals:[...'虎虎兔兔龙龙蛇']};
const sequence=settleBacktest([miss,normal]);
assert.equal(sequence.rows[0].cumulativeProfitCents,320000);
assert.equal(sequence.rows[1].cumulativeProfitCents,470000);
assert.equal(sequence.summary.stakeCents,300000);
assert.equal(settleBacktest([normal],[]).summary.roi,0);
assert.equal(settleBacktest([]).summary.profitCents,0);
assert.equal(settleBacktest([{...normal,time:'2025-12-31 21:35:00'}]).summary.draws,0);

const bet=(size,ranks,stake=100)=>({size,ranks,stake,enabled:true});
for (const invalid of [bet(1,[0]),bet(1,[13]),bet(2,[1,1]),bet(4,[1,2,3]),bet(6,[1,2,3,4,5,6]),bet(1,[1],NaN),bet(2,[2,5],-1),bet(2,[1,2],0.001)]) {
  assert.throws(()=>validateRule(invalid));
}
assert.deepEqual(restoreRules([{...bet(2,[8,2]),normal:99}]),[bet(2,[2,8])]);
assert.deepEqual(restoreRules([]),[]);
assert.deepEqual(planCost([bet(2,[1,3,5],12.5),bet(5,[1,2,5,9,11,12],12.5)]),{tickets:9,stakeCents:11250});
const allRanks=Array.from({length:12},(_,i)=>i+1);
const counts=[12,66,220,495,792];
const normalRates=[2,4,10,25,100], specialRates=[1.8,3.5,8.5,20,85];
for (let size=1;size<=5;size++) {
  const rule=bet(size,allRanks.slice(0,size));
  const plain=settleDraw(normal,[rule]);
  const reduced=settleDraw({...horse,actualAnimals:horse.ranking.slice(0,7)},[rule]);
  assert.equal(plain.returnCents,normalRates[size-1]*10000);
  assert.equal(reduced.returnCents,specialRates[size-1]*10000);
  assert.equal(settleDraw(horse,[{...rule,enabled:false}]).stakeCents,0);
  assert.equal(planCost([bet(size,allRanks)]).tickets,counts[size-1]);
}
// One ticket excludes the special sign, five include it. A repeated animal counts once.
const mixed={...horse,actualAnimals:[...'马牛羊鼠虎兔马']};
const five=bet(5,[1,2,3,4,5,6],12.5);
const line=settleDraw(mixed,[five]).lines[0];
assert.equal(line.specialHits,5);
assert.equal(line.normalHits,1);
assert.equal(line.returnCents,1250*(5*85+100));
assert.equal(settleDraw(mixed,[five,five]).returnCents,2*line.returnCents);
assert.equal(settleDraw({...mixed,actualAnimals:[...'牛羊鼠虎兔兔兔']},[five]).returnCents,125000);

// Independent enumeration of tickets and payouts for every period and both models.
const raw=JSON.parse(fs.readFileSync(new URL('../lib/seed.json',import.meta.url),'utf8'));
const analysis=analyze(raw);
const rules=[bet(1,[1,8,12],14.01),bet(2,[5,11],10),bet(3,[1,5,7,9,12],10.25),bet(4,[1,2,5,6,9,12],25),bet(5,allRanks,0.5)];
let tested=0;
for (const mode of ['rotation','weighted']) {
  const data=zodiacBacktest(analysis,mode);
  const ledger=settleBacktest(data.performance,rules);
  let cumulative=0;
  for (const r of [...ledger.rows].reverse()) {
    assert.deepEqual(r.ranking.slice(0,3),r.candidates);
    assert.deepEqual([...r.ranking].sort(),[...ZODIACS].sort());
    assert.ok(r.trainingThroughTime<r.time);
    for (const [i,rule] of rules.entries()) {
      const tickets=ticketDetails(rule,r.ranking,r.specialZodiac,r.actualAnimals);
      const wins=tickets.filter(t=>t.hit);
      assert.equal(tickets.length,r.lines[i].tickets);
      assert.equal(wins.length,r.lines[i].hits);
      assert.equal(wins.reduce((sum,t)=>sum+Math.round(Math.round(rule.stake*100)*t.multiplier),0),r.lines[i].returnCents);
      tested+=tickets.length;
    }
    cumulative+=r.returnCents-r.stakeCents;
    assert.equal(cumulative,r.cumulativeProfitCents);
  }
  assert.equal(ledger.summary.profitCents,cumulative);
  assert.equal(ledger.summary.stakeCents,planCost(rules).stakeCents*ledger.rows.length);
  assert.equal(ledger.summary.perRule.reduce((n,l)=>n+l.profitCents,0),cumulative);
  assert.equal(ledger.summary.hitDraws,ledger.rows.filter(r=>r.hits>0).length);
  // Mutating the current result must not move any of the 12 forecast positions.
  const target=data.performance[10];
  const changed=raw.map(r=>String(r.expect)!==target.issue?r:{...r,openCode:'1,2,3,4,5,6,7',zodiac:'马,蛇,龙,兔,虎,牛,鼠'});
  const updated=zodiacBacktest(analyze(changed),mode).performance.find(r=>r.issue===target.issue);
  assert.deepEqual(updated.ranking,target.ranking);
}
console.log('PASS: both full rankings, five pairs of odds, date boundaries, migration, plan totals and',tested,'ticket checks');
