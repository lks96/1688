import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyze, cleanDraws, rankWeightedZodiacs, ZODIACS} from '../lib/model.ts';

const raw = JSON.parse(readFileSync(new URL('../lib/seed.json', import.meta.url), 'utf8'));
const cutoff = '2026-10-16 23:59:59';
const {rows} = cleanDraws(raw, cutoff);
const {forecastFor, weightedZodiacs} = analyze(raw, cutoff);
assert.deepEqual(analyze([...raw, ...raw].reverse(), cutoff).weightedZodiacs, weightedZodiacs);
for (const [size, mode] of [[6, 'regular'], [7, 'all']]) {
  const ranked = rankWeightedZodiacs(rows, forecastFor, size);
  assert.deepEqual(ranked.slice(0, 3), weightedZodiacs[mode]);
  assert.equal(new Set(ranked.map(r => r.zodiac)).size, 12);
  assert.equal(new Set(ranked.flatMap(r => r.numbers)).size, 49);
  assert.deepEqual(rankWeightedZodiacs(rows.slice(-90), forecastFor, size), ranked);
  for (const [i, item] of ranked.entries()) {
    assert.ok(item.strategyScore >= 0 && item.strategyScore <= 100);
    if (i) assert.ok(ranked[i - 1].strategyScore >= item.strategyScore);
    const count = rows.slice(-30).filter(r => r.animals.slice(0, size).includes(item.zodiac)).length;
    assert.equal(item.last30, count);
  }
  assert.throws(() => rankWeightedZodiacs(rows, rows.at(-1).time.slice(0, 10), size), /当期/);
  const preYear = rows.filter(r => r.time < '2026-02-16');
  for (const [date, sign] of [['2026-02-16', '蛇'], ['2026-02-17', '马']]) {
    assert.deepEqual(rankWeightedZodiacs(preYear, date, size).find(r => r.zodiac === sign).numbers, [1,13,25,37,49]);
  }
}

// Hold the six regular balls fixed and change only the seventh, with repeated signs.
const sample = last => rows.slice(-90).map(r => {
  const numbers = [1, 13, 25, 2, 3, 4, last];
  return {...r, numbers, animals: numbers.map(n => ZODIACS[(r.offset - n + 121) % 12])};
});
const a = sample(5), b = sample(6);
const rank = (input, size) => rankWeightedZodiacs(input, forecastFor, size);
assert.deepEqual(rank(a, 6), rank(b, 6));
assert.notDeepEqual(rank(a, 7), rank(b, 7));
assert.equal(rank(a, 6).find(r => r.zodiac === '马').last30, 30);
const score = input => rank(input, 7).find(r => r.zodiac === a[0].animals[6]).strategyScore;
assert.ok(score([...b.slice(1), a.at(-1)]) > score([a[0], ...b.slice(1)]));
console.log('PASS: both weighted forecasts, recency, calendar rollover, de-duplication and cutoff');
