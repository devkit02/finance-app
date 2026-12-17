<script lang="ts">
  // Линия по месяцам с перекрестием: палец или курсор показывает значение ближайшей точки.

  import { formatMoney, formatMonth } from '../lib/format';

  let { points, currency }: { points: { month: string; value: number }[]; currency: string } = $props();

  const W = 340;
  const H = 160;
  const PAD_L = 44;
  const PAD_B = 22;
  const PAD_T = 14;
  const compact = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });

  const range = $derived.by(() => {
    const vals = points.map((p) => p.value / 100);
    let lo = Math.min(0, ...vals);
    let hi = Math.max(1, ...vals);
    const raw = (hi - lo) / 3;
    const pow = 10 ** Math.floor(Math.log10(raw || 1));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    return { lo, hi, step };
  });

  const plotH = H - PAD_B - PAD_T;
  const x = (i: number) => PAD_L + (points.length > 1 ? (i / (points.length - 1)) * (W - PAD_L - 6) : 0);
  const y = (v: number) => PAD_T + plotH - ((v - range.lo) / (range.hi - range.lo || 1)) * plotH;

  const line = $derived(points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value / 100).toFixed(1)}`).join(''));
  const area = $derived(points.length ? `${line}L${x(points.length - 1)} ${y(Math.max(range.lo, 0))}L${x(0)} ${y(Math.max(range.lo, 0))}Z` : '');
  const ticks = $derived(
    Array.from({ length: Math.round((range.hi - range.lo) / range.step) + 1 }, (_, i) => range.lo + i * range.step),
  );

  let hover = $state<number | null>(null);
  let svg = $state<SVGSVGElement>();

  function move(e: PointerEvent) {
    if (!svg || !points.length) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - PAD_L) / (W - PAD_L - 6)) * (points.length - 1));
    hover = Math.max(0, Math.min(points.length - 1, i));
  }

  const cur = $derived(hover != null ? points[hover] : points[points.length - 1]);
  const yearMarks = $derived(points.map((p, i) => ({ p, i })).filter(({ p }) => p.month.endsWith('-01')));
</script>

<div class="readout">
  {#if cur}
    <span class="muted">{formatMonth(cur.month)}</span>
    <strong class="num">{formatMoney(cur.value, currency, { cents: 'never' })}</strong>
  {/if}
</div>
<svg
  bind:this={svg}
  viewBox="0 0 {W} {H}"
  role="img"
  aria-label="Капитал по месяцам"
  onpointermove={move}
  onpointerdown={move}
  onpointerleave={() => (hover = null)}>
  {#each ticks as t (t)}
    <line x1={PAD_L} x2={W} y1={y(t)} y2={y(t)} class={t === 0 ? 'base' : 'grid'} />
    <text x={PAD_L - 6} y={y(t) + 4} class="tick" text-anchor="end">{compact.format(t)}</text>
  {/each}
  {#each yearMarks as { p, i } (p.month)}
    <text x={x(i)} y={H - 6} class="tick" text-anchor="middle">{p.month.slice(0, 4)}</text>
  {/each}
  <path d={area} class="area" />
  <path d={line} class="line" />
  {#if hover != null}
    <line x1={x(hover)} x2={x(hover)} y1={PAD_T} y2={H - PAD_B} class="cross" />
  {/if}
  {#if cur}
    {@const i = hover ?? points.length - 1}
    <circle cx={x(i)} cy={y(cur.value / 100)} r="4.5" class="dot" />
  {/if}
</svg>

<style>
  .readout {
    display: flex;
    gap: 8px;
    align-items: baseline;
    font-size: 14px;
    min-height: 22px;
    margin-bottom: 4px;
  }
  svg {
    width: 100%;
    height: auto;
    display: block;
    touch-action: pan-y;
  }
  .grid {
    stroke: var(--grid);
    stroke-width: 1;
  }
  .base {
    stroke: var(--axis);
    stroke-width: 1;
  }
  .tick {
    font-size: 10px;
    fill: var(--text-2);
    font-variant-numeric: tabular-nums;
  }
  .line {
    fill: none;
    stroke: var(--s1);
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .area {
    fill: var(--s1);
    opacity: 0.1;
  }
  .cross {
    stroke: var(--axis);
    stroke-width: 1;
  }
  .dot {
    fill: var(--s1);
    stroke: var(--surface);
    stroke-width: 2;
  }
</style>
