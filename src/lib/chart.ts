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

/** Left padding of a plot: room for the first year label, which is centred on the first month. */
export const PAD_L = 12;

/**
 * Width of the value axis on the right, as in Stocks on iPhone: the grid lines stop short of it and the labels
 * are right-aligned to the edge, so a long label is never cut off. Sized by the longest label.
 */
export function axisWidth(labels: string[]): number {
  return Math.round(Math.max(3, ...labels.map((l) => l.length)) * 5.6 + 8);
}

/**
 * Upper limit for a scale when one or two values stand far above the rest, so they don't flatten the others;
 * the values above it are drawn clipped and labelled. Null when nothing needs clipping. Takes magnitudes.
 */
export function outlierCap(values: number[]): number | null {
  const s = values.filter((v) => v > 0).sort((a, b) => b - a);
  if (s.length < 6) return null;
  for (let k = 1; k <= 2; k++) if (s[k - 1] > 1.6 * s[k]) return s[k] * 1.15;
  return null;
}
