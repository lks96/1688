import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyze, cleanDraws, rankWeightedZodiacs, zodiacBacktest} from '../lib/model.ts';
import {settleBacktest, settleDraw, DEFAULT_RANKED_SETTLEMENT_RULES, DEFAULT_SETTLEMENT_RULES} from '../lib/settlement.ts';

const raw = JSON.parse(readFileSync(new URL('../lib/seed.json', import.meta.url), 'utf8'));
const cutoff = '2026-12-12 00:00:00';
const a = analyze(raw, cutoff);
const {rows} = cleanDraws(raw, cutoff);
const original = JSON.stringify(a.performance);
const rotation = zodiacBacktest(a, 'rotation');
assert.deepEqual(rotation.performance, a.variants.rotation.performance);
assert.deepEqual(rotation.metric, a.test.rotation);

const result = zodiacBacktest(a, 'weighted');
assert.deepEqual(result.candidates, a.weightedZodiacs.all);
assert.equal(result.performance.length, a.backtestRange.draws);
const counts = [];
for (const r of result.performance) {
  const date = r.time.slice(0, 10);
  const before = rows.filter(draw => draw.time.slice(0,10) < date);
  const target = rows.find(draw => draw.issue === r.issue);
  assert.equal(r.trainingThroughIssue, before.at(-1).issue);
  assert.deepEqual(r.candidates, rankWeightedZodiacs(before, date).slice(0,3).map(c=>c.zodiac));
  assert.deepEqual(r.actualAnimals, target.animals);
  assert.equal(r.hits, r.candidates.filter(z=>target.animals.includes(z)).length);
  counts.push(r.hits);
}
const stats = result.metric;
assert.equal(stats.meanHits, counts.reduce((n,h)=>n+h,0)/counts.length);
assert.equal(stats.anyHit, counts.filter(h=>h>0).length/counts.length);
assert.equal(stats.allHit, counts.filter(h=>h===3).length/counts.length);
for (const [method,rules] of [['standard',{...DEFAULT_SETTLEMENT_RULES,pairEnabled:true,singleStake:12.5}],['ranked-combination',DEFAULT_RANKED_SETTLEMENT_RULES]]) {
  const ledger = settleBacktest(result.performance,rules,method);
  let cumulative=0;
  for (const row of [...ledger.rows].reverse()) {
    const hit = row.candidates.filter(z=>row.actualAnimals.includes(z));
    assert.deepEqual(row.hitZodiacs, hit);
    assert.equal(row.stakeCents, method==='standard'?43750:150000);
    cumulative += row.returnCents - row.stakeCents;
    assert.equal(row.cumulativeProfitCents,cumulative);
  }
  assert.equal(ledger.summary.profitCents,cumulative);
}
assert.equal(JSON.stringify(a.performance),original);
const sample={issue:'2026120',time:'2026-04-30',candidates:['牛','鼠','羊'],actualAnimals:['鼠','羊','龙','龙','马','鸡','牛']};
const ranked = settleDraw(sample,DEFAULT_RANKED_SETTLEMENT_RULES,'ranked-combination');
assert.equal(ranked.singleReturnCents,160000);
assert.equal(ranked.pairReturnCents,160000);
assert.equal(ranked.tripleReturnCents,300000);
assert.equal(ranked.hitZodiacs.length,3);
for (const date of ['2026-01-02','2026-02-17',a.backtestRange.to]) {
  const prefix = analyze(raw.filter(r=>r.openTime.slice(0,10)<date),cutoff);
  const historical = result.performance.find(r=>r.time.startsWith(date));
  assert.deepEqual(historical.candidates, prefix.weightedZodiacs.all.map(r=>r.zodiac));
}
console.log('PASS:', counts.length, 'weighted forecasts, ordered homepage comparisons, metrics, both ledgers and special-only hit');
