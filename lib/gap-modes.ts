export function findGapModes(values: readonly number[]): number[] {
  const frequencies = new Map<number, number>();
  let highestFrequency = 1;
  for (const value of values) {
    const count = (frequencies.get(value) ?? 0) + 1;
    frequencies.set(value, count);
    highestFrequency = Math.max(highestFrequency, count);
  }
  if (highestFrequency === 1) return [];
  return [...frequencies]
    .filter(([, count]) => count === highestFrequency)
    .map(([value]) => value)
    .sort((a, b) => a - b);
}

export function formatGapModes(values: readonly number[]): string {
  return values.length ? values.map(value => `${value}期`).join('、') : '—';
}
