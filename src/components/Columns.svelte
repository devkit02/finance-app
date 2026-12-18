<script lang="ts">
  // Столбики по периодам (месяцам или годам). Входящие в выбранный период — насыщенные, остальные приглушены.
  // Пунктир — среднее. Нажатие на столбик выбирает период.

  import { formatMoney } from '../lib/format';

  interface Item {
    key: string;
    label: string;
    value: number;
  }
  let {
    items,
    currency,
    selected,
    average,
    onselect,
  }: {
    items: Item[];
    currency: string;
    selected?: (key: string) => boolean;
    average?: number | null;
    onselect?: (key: string) => void;
  } = $props();

  const sel = (key: string) => selected?.(key) ?? false;

  const W = 340;
  const H = 170;
  const PAD_L = 40;
  const PAD_B = 22;
  const PAD_T = 18;

  const compact = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });

  const scale = $derived.by(() => {
    const max = Math.max(1, ...items.map((i) => i.value), average ?? 0);
    // «Круглый» шаг сетки: 1, 2, 2.5, 5 × 10^n
    const raw = max / 100 / 3;
    const pow = 10 ** Math.floor(Math.log10(raw || 1));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
    const top = Math.ceil(max / 100 / step) * step;
    return { step, top: top || 1 };
  });

  const plotH = H - PAD_B - PAD_T;
  const y = (cents: number) => PAD_T + plotH - (cents / 100 / scale.top) * plotH;
  const slot = $derived((W - PAD_L) / Math.max(1, items.length));
  const bw = $derived(Math.min(24, slot * 0.62));

  function bar(i: number, v: number): string {
    const x0 = PAD_L + i * slot + (slot - bw) / 2;
    const x1 = x0 + bw;
    const b = y(0);
    const t = Math.min(y(Math.max(0, v)), b);
    const r = Math.min(4, bw / 2, b - t);
    return `M${x0} ${b}V${t + r}Q${x0} ${t} ${x0 + r} ${t}H${x1 - r}Q${x1} ${t} ${x1} ${t + r}V${b}Z`;
  }

  let hover = $state<number | null>(null);
  const ticks = $derived(Array.from({ length: Math.round(scale.top / scale.step) + 1 }, (_, i) => i * scale.step));
  const labelEvery = $derived(items.length > 14 ? 3 : items.length > 8 ? 2 : 1);
  const selItems = $derived(items.filter((i) => sel(i.key)));
  const info = $derived(hover != null ? items[hover] : selItems.length === 1 ? selItems[0] : null);
</script>

<div class="wrap">
  <div class="readout">
    {#if info}
      <span class="muted">{info.label}</span>
      <strong class="num">{formatMoney(info.value, currency, { cents: 'never' })}</strong>
    {/if}
    {#if average != null}
      <span class="avg muted">среднее {formatMoney(Math.round(average), currency, { cents: 'never' })}</span>
    {/if}
  </div>
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="Суммы по периодам" onpointerleave={() => (hover = null)}>
    {#each ticks as t (t)}
      <line x1={PAD_L} x2={W} y1={y(t * 100)} y2={y(t * 100)} class={t === 0 ? 'base' : 'grid'} />
      <text x={PAD_L - 6} y={y(t * 100) + 4} class="tick" text-anchor="end">{compact.format(t)}</text>
    {/each}
    {#each items as it, i (it.key)}
      <path d={bar(i, it.value)} class="bar" class:sel={sel(it.key)} class:hov={hover === i} />
      {#if i % labelEvery === 0 || (selItems.length === 1 && sel(it.key))}
        <text x={PAD_L + i * slot + slot / 2} y={H - 6} class="xl" class:selx={sel(it.key)} text-anchor="middle">{it.label}</text>
      {/if}
      <rect
        x={PAD_L + i * slot}
        y={PAD_T}
        width={slot}
        height={plotH + PAD_B}
        fill="transparent"
        role="button"
        tabindex="-1"
        aria-label={it.label}
        onpointerenter={() => (hover = i)}
        onclick={() => onselect?.(it.key)}
        onkeydown={() => {}} />
    {/each}
    {#if average != null && average > 0}
      <line x1={PAD_L} x2={W} y1={y(average)} y2={y(average)} class="avgline" />
    {/if}
  </svg>
</div>

<style>
  .wrap {
    width: 100%;
  }
  .readout {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-height: 22px;
    font-size: 14px;
    margin-bottom: 4px;
  }
  .avg {
    margin-left: auto;
    font-size: 12px;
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
  .tick,
  .xl {
    font-size: 10px;
    fill: var(--text-2);
    font-variant-numeric: tabular-nums;
  }
  .selx {
    fill: var(--text);
    font-weight: 700;
  }
  .bar {
    fill: color-mix(in srgb, var(--s1) 42%, var(--surface));
    transition: fill 0.15s ease;
  }
  .bar.sel,
  .bar.hov {
    fill: var(--s1);
  }
  .avgline {
    stroke: var(--text-2);
    stroke-width: 1.5;
    stroke-dasharray: 6 4;
  }
  rect {
    cursor: pointer;
    outline: none;
  }
</style>
