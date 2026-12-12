import assert from 'node:assert/strict';
import fs from 'node:fs';
import {analyze,forecastFromHistory,ZODIACS} from '../lib/model.ts';
import {defaultRules,settleDraw,settleBacktest,restoreRules,specialZodiacForDate} from '../lib/settlement.ts';
const order = first => [...first, ...ZODIACS.filter(z=>!first.includes(z))];
const row={issue:'2026100',time:'2026-04-10 21:35:00',ranking:order(['牛','羊','鼠']),actualAnimals:['牛','羊','鼠','虎','兔','龙','蛇']};
const full=settleDraw(row);
assert.equal(full.stakeCents,150000);
assert.equal(full.lines[0].returnCents,160000);
assert.equal(full.lines[1].returnCents,160000);
assert.equal(full.lines[2].returnCents,300000);
assert.equal(full.profitCents,470000);
assert.deepEqual([full.lines[1].animals],[['羊','鼠']]);
// Only the first animal is a single; the other two must both appear to pay the pair.
assert.equal(settleDraw({...row,actualAnimals:['羊','羊','虎','兔','龙','蛇','鸡']}).returnCents,0);
assert.equal(settleDraw({...row,actualAnimals:['牛','牛','虎','兔','龙','蛇','鸡']}).returnCents,160000);
assert.equal(settleDraw({...row,actualAnimals:['羊','鼠','虎','兔','龙','蛇','鸡']}).returnCents,160000);
assert.equal(settleDraw({...row,ranking:order(['羊','牛','鼠']),actualAnimals:['羊','羊','虎','兔','龙','蛇','鸡']}).returnCents,160000);
let checks=0;
for(const time of ['2026-02-16','2026-02-17','2027-02-05','2027-02-06']){
 const special=specialZodiacForDate(time),normal=ZODIACS.filter(z=>z!==special);
 for(let specialPosition=-1;specialPosition<3;specialPosition++){
  const candidates=normal.slice(0,3);if(specialPosition>=0)candidates[specialPosition]=special;
  const filler=ZODIACS.find(z=>!candidates.includes(z));
  for(let hitMask=0;hitMask<8;hitMask++)for(let enabled=0;enabled<8;enabled++){
   const hits=candidates.filter((_,i)=>hitMask&(1<<i));
   const actualAnimals=[...hits,...Array(7-hits.length).fill(filler)];
   const rules=restoreRules({singleEnabled:!!(enabled&1),pairEnabled:!!(enabled&2),tripleEnabled:!!(enabled&4),singleStake:12.35,pairStake:40.25,tripleStake:7.5});
   const r=settleDraw({...row,time,ranking:order(candidates),actualAnimals},rules);
   const single=(enabled&1)&&(hitMask&1)?Math.round(1235*(specialPosition===0?1.8:2)):0;
   const pair=(enabled&2)&&(hitMask&6)===6?Math.round(4025*(specialPosition>0?3.5:4)):0;
   const triple=(enabled&4)&&hitMask===7?Math.round(750*(specialPosition>=0?8.5:10)):0;
   const stake=((enabled&1)?1235:0)+((enabled&2)?4025:0)+((enabled&4)?750:0);
   assert.equal(r.lines[0].returnCents,single);assert.equal(r.lines[1].returnCents,pair);assert.equal(r.lines[2].returnCents,triple);
   assert.equal(r.stakeCents,stake);assert.equal(r.profitCents,single+pair+triple-stake);checks++;
  }
 }
}
const zero=defaultRules().map(rule=>({...rule,stake:0}));
assert.equal(settleDraw(row,zero).profitCents,0);
assert.throws(()=>settleDraw(row,[{...zero[0],stake:-1}]),/金额/);
assert.throws(()=>settleDraw(row,[{...zero[0],stake:1.001}]),/金额/);
assert.throws(()=>settleBacktest([row,row]),/重复/);
const seed=JSON.parse(fs.readFileSync(new URL('../lib/seed.json',import.meta.url),'utf8'));
const analysis=analyze(seed);
const replay=settleBacktest(analysis.performance);
let cumulative=0;
for(const r of [...replay.rows].reverse()){
 const s=settleDraw(r);cumulative+=s.profitCents;
 assert.equal(r.cumulativeProfitCents,cumulative);assert.equal(r.stakeCents,150000);
 assert.deepEqual(r.lines[1].animals,r.candidates.slice(1));
 assert.ok(r.trainingThroughTime<r.time);
}
assert.equal(replay.summary.profitCents,cumulative);
assert.equal(replay.summary.stakeCents,replay.rows.length*150000);
assert.equal(replay.summary.perRule.reduce((n,line)=>n+line.profitCents,0),cumulative);
// A prefix-only homepage must reproduce historical candidate order, not just its set.
for(const target of ['2026-01-02','2026-02-17',analysis.backtestRange.to]){
 const prefix=seed.filter(r=>r.openTime.slice(0,10)<target);
 const firstPage=analyze(prefix);
 const historical=analysis.performance.find(r=>r.time.startsWith(target));
 assert.deepEqual(firstPage.candidates.map(r=>r.zodiac),historical.candidates);
 assert.deepEqual(forecastFromHistory(prefix,target).methods.rotation.candidates,historical.candidates);
 assert.deepEqual(settleDraw({...historical,ranking:firstPage.ranking.map(r=>r.zodiac)}),settleDraw(historical));
}
console.log(JSON.stringify({passed:true,manualCases:checks,historicalDraws:replay.rows.length,orderedPrefixChecks:3,defaultStakeYuan:1500}));
