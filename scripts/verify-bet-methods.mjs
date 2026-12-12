import assert from 'node:assert/strict';
import fs from 'node:fs';
import {analyze,zodiacBacktest} from '../lib/model.ts';
import {settleDraw,settleBacktest,DEFAULT_RANKED_SETTLEMENT_RULES as defaults,validateSettlementRules,specialZodiacForDate,restoreSettlementRules} from '../lib/settlement.ts';

assert.deepEqual(defaults, {
  singleEnabled:true, pairEnabled:true, tripleEnabled:true,
  singleStake:800, pairStake:400, tripleStake:300,
});
assert.throws(()=>validateSettlementRules({...defaults,pairEnabled:1}),/开关/);
assert.throws(()=>validateSettlementRules({...defaults,pairStake:4.001}),/无效/);
const analysis=analyze(JSON.parse(fs.readFileSync('lib/seed.json','utf8')));
let checks=0;
for (const mode of ['rotation','weighted']) {
  const {performance}=zodiacBacktest(analysis,mode);
  for(let mask=0;mask<8;mask++){
    const rules={...defaults,singleEnabled:!!(mask&1),pairEnabled:!!(mask&2),tripleEnabled:!!(mask&4),singleStake:17.25,pairStake:12.5,tripleStake:8};
    const result=settleBacktest(performance,rules);
    let total=0;
    for(const r of [...result.rows].reverse()){
      const [first,second,third]=r.candidates;
      const has=z=>r.actualAnimals.includes(z);
      const special=specialZodiacForDate(r.time);
      const stake=(rules.singleEnabled?1725:0)+(rules.pairEnabled?1250:0)+(rules.tripleEnabled?800:0);
      const single=rules.singleEnabled&&has(first)?(first===special?3105:3450):0;
      const pair=rules.pairEnabled&&has(second)&&has(third)?([second,third].includes(special)?4375:5000):0;
      const triple=rules.tripleEnabled&&r.candidates.every(has)?(r.candidates.includes(special)?6800:8000):0;
      assert.deepEqual(r.pairBets.map(p=>p.zodiacs),rules.pairEnabled?[[second,third]]:[]);
      assert.equal(r.stakeCents,stake);
      assert.equal(r.returnCents,single+pair+triple);
      total+=single+pair+triple-stake;
      assert.equal(r.cumulativeProfitCents,total);
      checks++;
    }
    assert.equal(result.summary.profitCents,total);
    assert.equal(result.summary.singleProfitCents+result.summary.pairProfitCents+result.summary.tripleProfitCents,total);
  }
}

assert.equal(specialZodiacForDate('2026-02-16'),'蛇');
assert.equal(specialZodiacForDate('2026-02-17'),'马');
assert.equal(specialZodiacForDate('2027-02-05'),'马');
assert.equal(specialZodiacForDate('2027-02-06'),'羊');
const row={issue:'2026100',time:'2026-04-10',candidates:['牛','羊','马'],actualAnimals:['牛','羊','马','虎','兔','龙','蛇']};
const custom={...defaults,singleStake:23};
const saved={...custom,singleMultiplier:999,horseSingleMultiplier:999,tripleMultiplier:999};
assert.deepEqual(restoreSettlementRules(saved),custom);
assert.equal(settleDraw(row,saved).returnCents,settleDraw(row,custom).returnCents);
assert.equal(settleDraw(row,{...defaults,pairStake:0.01}).pairReturnCents,4);
console.log(JSON.stringify({passed:true,settlementChecks:checks,algorithms:2,combinations:8}));
