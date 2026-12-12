import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyze, cleanDraws, rankWeightedZodiacs, zodiacBacktest, ZODIACS} from '../lib/model.ts';
import {settleBacktest, settleDraw, defaultRules} from '../lib/settlement.ts';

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
assert.deepEqual(result.ranking, rankWeightedZodiacs(rows,a.forecastFor).map(item=>item.zodiac));
assert.deepEqual(rotation.ranking, a.ranking.map(item=>item.zodiac));
assert.equal(result.performance.length, a.backtestRange.draws);
const counts = [];
for (const r of result.performance) {
  const date = r.time.slice(0, 10);
  const before = rows.filter(draw => draw.time.slice(0,10) < date);
  const target = rows.find(draw => draw.issue === r.issue);
  assert.equal(r.trainingThroughIssue, before.at(-1).issue);
  assert.deepEqual(r.ranking, rankWeightedZodiacs(before, date).map(c=>c.zodiac));
  assert.deepEqual(r.candidates, r.ranking.slice(0,3));
  assert.deepEqual(r.actualAnimals, target.animals);
  assert.equal(r.hits, r.candidates.filter(z=>target.animals.includes(z)).length);
  counts.push(r.hits);
}
const stats = result.metric;
assert.equal(stats.meanHits, counts.reduce((n,h)=>n+h,0)/counts.length);
assert.equal(stats.anyHit, counts.filter(h=>h>0).length/counts.length);
assert.equal(stats.allHit, counts.filter(h=>h===3).length/counts.length);
const custom=defaultRules();
custom[0].stake=12.5;
custom[1].enabled=false;
for (const rules of [defaultRules(), custom]) {
  const ledger = settleBacktest(result.performance,rules);
  let cumulative=0;
  for (const row of [...ledger.rows].reverse()) {
    const hit = row.ranking.slice(0,3).filter(z=>row.actualAnimals.includes(z));
    assert.deepEqual(row.lines[2].matched, hit);
    assert.equal(row.stakeCents, rules[1].enabled ? 150000 : 31250);
    cumulative += row.returnCents - row.stakeCents;
    assert.equal(row.cumulativeProfitCents,cumulative);
  }
  assert.equal(ledger.summary.profitCents,cumulative);
}
assert.equal(JSON.stringify(a.performance),original);
const sample={issue:'2026120',time:'2026-04-30',ranking:['牛','鼠','羊',...ZODIACS.filter(z=>!'牛鼠羊'.includes(z))],actualAnimals:['鼠','羊','龙','龙','马','鸡','牛']};
const ranked = settleDraw(sample);
assert.equal(ranked.lines[0].returnCents,160000);
assert.equal(ranked.lines[1].returnCents,160000);
assert.equal(ranked.lines[2].returnCents,300000);
assert.equal(ranked.hits,3);
for (const date of ['2026-01-02','2026-02-17',a.backtestRange.to]) {
  const prefix = analyze(raw.filter(r=>r.openTime.slice(0,10)<date),cutoff);
  const historical = result.performance.find(r=>r.time.startsWith(date));
  assert.deepEqual(historical.candidates, prefix.weightedZodiacs.all.map(r=>r.zodiac));
  assert.deepEqual(historical.ranking,zodiacBacktest(prefix,'weighted').ranking);
  assert.deepEqual(rotation.performance.find(r=>r.time.startsWith(date)).ranking,prefix.ranking.map(r=>r.zodiac));
}
console.log('PASS:', counts.length, 'weighted forecasts, ordered homepage comparisons, metrics, default and custom amounts and special-only hit');
