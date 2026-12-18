// Оси графиков: круглые деления и короткие подписи к ним.

const compact = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });

/** Подпись деления в целых единицах валюты: «800», «1,5 тыс.», «2 млн». */
export const tickLabel = (v: number) => compact.format(v);

/** Круглый шаг делений: наименьшее из 1, 2, 2.5, 5 и 10 × 10ⁿ, которое не меньше raw. */
export function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
}

/** Деления от lo до hi включительно; lo и hi кратны шагу. */
export function ticksBetween(lo: number, hi: number, step: number): number[] {
  return Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
}
