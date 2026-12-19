// Chart axes: round ticks and short labels for them.

const compact = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });

/** Tick label in whole currency units: «800», «1.5 тыс.», «−2 млн». A dot before decimals and a real minus, as in amounts. */
export const tickLabel = (v: number) => compact.format(v).replace(',', '.').replace('-', '−');

/** Round tick step: the smallest of 1, 2, 2.5, 5 and 10 × 10ⁿ that is not less than raw. */
export function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
}

/** Ticks from lo to hi inclusive; lo and hi are multiples of the step. */
export function ticksBetween(lo: number, hi: number, step: number): number[] {
  return Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
}

/** Room between the value axis and the first month: a year label is centred on it. */
export const AXIS_GAP = 12;

/** Room after the last month: for its dot or half a bar. */
export const PAD_END = 8;

/**
 * Width of the value axis on the left, sized by its longest label: the labels are right-aligned against the grid,
 * so a long one is never cut off at the edge.
 */
export function axisWidth(labels: string[]): number {
  return Math.round(Math.max(3, ...labels.map((l) => l.length)) * 5.6 + 6);
}

/**
 * Upper limit for a scale when a few values stand far above the rest, so they don't flatten the others: k times
 * the 90th percentile. The values above it are drawn clipped and labelled. Null when nothing is above it, or
 * when there are too few values to tell. Takes magnitudes.
 */
export function outlierCap(values: number[], k = 1.5): number | null {
  const s = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (s.length < 12) return null;
  const cap = s[Math.floor((s.length - 1) * 0.9)] * k;
  return s[s.length - 1] > cap ? cap : null;
}
