import assert from 'node:assert/strict';
import fs from 'node:fs';
import {analyze,zodiacBacktest} from '../lib/model.ts';
import {settleDraw,settleBacktest,defaultRules,validateRule,specialZodiacForDate,restoreRules} from '../lib/settlement.ts';

const savedDefaults={
  singleEnabled:true, pairEnabled:true, tripleEnabled:true,
  singleStake:800, pairStake:400, tripleStake:300,
};
assert.deepEqual(restoreRules(savedDefaults),defaultRules());
assert.throws(()=>restoreRules({...savedDefaults,pairEnabled:1}),/选择/);
assert.throws(()=>validateRule({...defaultRules()[1],stake:4.001}),/金额/);
const analysis=analyze(JSON.parse(fs.readFileSync('lib/seed.json','utf8')));
let checks=0;
for (const mode of ['rotation','weighted']) {
  const {performance}=zodiacBacktest(analysis,mode);
  for(let mask=0;mask<8;mask++){
    const legacy={...savedDefaults,singleEnabled:!!(mask&1),pairEnabled:!!(mask&2),tripleEnabled:!!(mask&4),singleStake:17.25,pairStake:12.5,tripleStake:8};
    const result=settleBacktest(performance,restoreRules(legacy));
    let total=0;
    for(const r of [...result.rows].reverse()){
      const [first,second,third]=r.candidates;
      const has=z=>r.actualAnimals.includes(z);
      const special=specialZodiacForDate(r.time);
      const stake=(legacy.singleEnabled?1725:0)+(legacy.pairEnabled?1250:0)+(legacy.tripleEnabled?800:0);
      const single=legacy.singleEnabled&&has(first)?(first===special?3105:3450):0;
      const pair=legacy.pairEnabled&&has(second)&&has(third)?([second,third].includes(special)?4375:5000):0;
      const triple=legacy.tripleEnabled&&r.candidates.every(has)?(r.candidates.includes(special)?6800:8000):0;
      assert.deepEqual(r.lines[1].tickets?[r.lines[1].animals]:[],legacy.pairEnabled?[[second,third]]:[]);
      assert.equal(r.stakeCents,stake);
      assert.equal(r.returnCents,single+pair+triple);
      total+=single+pair+triple-stake;
      assert.equal(r.cumulativeProfitCents,total);
      checks++;
    }
    assert.equal(result.summary.profitCents,total);
    assert.equal(result.summary.perRule.reduce((sum,line)=>sum+line.profitCents,0),total);
  }
}

assert.equal(specialZodiacForDate('2026-02-16'),'蛇');
assert.equal(specialZodiacForDate('2026-02-17'),'马');
assert.equal(specialZodiacForDate('2027-02-05'),'马');
assert.equal(specialZodiacForDate('2027-02-06'),'羊');
const row={issue:'2026100',time:'2026-04-10',ranking:[...'牛羊马鼠虎兔龙蛇猴鸡狗猪'],actualAnimals:['牛','羊','马','虎','兔','龙','蛇']};
const custom={...savedDefaults,singleStake:23};
const saved={...custom,singleMultiplier:999,horseSingleMultiplier:999,tripleMultiplier:999};
assert.deepEqual(restoreRules(saved),restoreRules(custom));
assert.equal(settleDraw(row,restoreRules(saved)).returnCents,settleDraw(row,restoreRules(custom)).returnCents);
assert.equal(settleDraw(row,restoreRules({...savedDefaults,pairStake:0.01})).lines[1].returnCents,4);
console.log(JSON.stringify({passed:true,settlementChecks:checks,algorithms:2,combinations:8}));
