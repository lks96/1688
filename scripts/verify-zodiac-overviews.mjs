import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  analyze, baseProbabilities, calendarOffset, cleanDraws, rankWeightedZodiacs,
  zodiacOverview, ZODIACS,
} from '../lib/model.ts';
import {buildPredictionStatistics} from '../lib/prediction-statistics.ts';

const raw = JSON.parse(readFileSync(new URL('../lib/seed.json', import.meta.url), 'utf8'));
const cutoff = '2026-12-12 00:00:00';
const {rows} = cleanDraws(raw, cutoff);
const analysis = analyze(raw, cutoff);
const rotation = zodiacOverview(analysis, 'rotation');
const weighted = zodiacOverview(analysis, 'weighted');
assert.deepEqual(rotation.ranking, analysis.ranking);
assert.deepEqual(rotation.performance, analysis.performance);
assert.deepEqual(rotation.metric, analysis.test.rotation);
assert.deepEqual(rotation.added, analysis.rotationPolicy.added);
assert.deepEqual(rotation.removed, analysis.rotationPolicy.removed);
assert.deepEqual(weighted.candidates, analysis.weightedZodiacs.all);
assert.deepEqual(weighted.ranking.map(r => r.zodiac),
  rankWeightedZodiacs(rows, analysis.forecastFor).map(r => r.zodiac));

const base = baseProbabilities(calendarOffset(analysis.forecastFor));
for (const page of [rotation, weighted]) {
  assert.equal(new Set(page.ranking.map(r => r.zodiac)).size, 12);
  assert.deepEqual(page.ranking.filter(r => r.selected).map(r => r.zodiac), page.candidates.map(r => r.zodiac));
  for (const item of page.ranking) {
    const appearances = n => rows.slice(-n).filter(draw => draw.animals.includes(item.zodiac)).length;
    assert.equal(item.last30, appearances(30));
    assert.equal(item.last90, appearances(90));
    assert.equal(item.base, base[ZODIACS.indexOf(item.zodiac)]);
  }
  const stats = buildPredictionStatistics(page.performance);
  const counts = page.performance.map(r => r.ranking.slice(0, 3).filter(z => r.actualAnimals.includes(z)).length);
  assert.deepEqual(stats.series.map(r => r.hits).reverse(), counts);
  assert.equal(stats.allThree.count, counts.filter(n => n === 3).length);
  assert.equal(stats.exactTwo.count, counts.filter(n => n === 2).length);
  assert.equal(stats.allThree.missing, counts.indexOf(3));
  assert.equal(stats.exactTwo.missing, counts.indexOf(2));
  assert.equal(stats.allThree.rate, page.metric.allHit);
  assert.equal(stats.recentMean, counts.slice(0,30).reduce((s,n)=>s+n,0)/30);
  assert.deepEqual(stats.distribution.map(r => r.count), [0,1,2,3].map(k => counts.filter(n => n === k).length));
  const next = page.candidates.map(r => r.zodiac);
  const prev = page.performance[0].candidates;
  assert.deepEqual(page.added, next.filter(z => !prev.includes(z)));
  assert.deepEqual(page.removed, prev.filter(z => !next.includes(z)));
  console.log(page.label, stats.draws, 'draws, hit distribution', stats.distribution.map(r=>r.count));
}

// Reordering the same three signs is not a substitution. Recreate that forecast
// with no access to the target draw and compare it to the later replay.
const reordered = weighted.performance.find(({candidates}, i, records) => {
  const prev = records[i + 1]?.candidates;
  return prev && candidates.every(z => prev.includes(z)) && candidates.some((z,j) => z !== prev[j]);
});
assert.ok(reordered);
const prefix = zodiacOverview(analyze(raw.filter(r => r.openTime < reordered.time), cutoff), 'weighted');
assert.deepEqual(prefix.candidates.map(r=>r.zodiac), reordered.candidates);
assert.deepEqual(prefix.added, []);
assert.deepEqual(prefix.removed, []);
assert.deepEqual(zodiacOverview(analysis, 'rotation'), rotation);
console.log('PASS: both overview pages, 7-ball frequency windows, ranking, changes, statistics and chronological replay');
