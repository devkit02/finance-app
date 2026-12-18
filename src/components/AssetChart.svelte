<script lang="ts">
  // Графики имущества с общей шкалой месяцев: сверху стоимость целиком и сколько вложено,
  // снизу снижение стоимости моей доли, списанное в этом месяце. Выгода — зелёная отметка под осью. Будущие месяцы бледнее.
  // Если при покупке стоимость сразу упала, слева перед первым месяцем стоит точка с ценой покупки и обрыв вниз.
  // Шкала стоимости начинается не с нуля: так видны и обрыв при покупке, и наклон.

  import { formatMoney, formatMonth } from '../lib/format';

  let {
    months,
    price,
    value,
    invested,
    losses,
    gains,
    nowIndex,
    currency,
  }: {
    months: string[];
    /** Цена целиком при покупке. */
    price: number;
    value: number[];
    invested: number[];
    losses: number[];
    gains: number[];
    nowIndex: number;
    currency: string;
  } = $props();

  const W = 340;
  const H1 = 170;
  const H2 = 110;
  const PAD_L = 40;
  const PAD_R = 6;
  const PAD_T = 10;
  const PAD_B = 20;
  const compact = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });

  function niceScale(max: number, n = 3) {
    const raw = max / n || 1;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
    return { step, top: Math.ceil(max / step) * step || step };
  }

  const len = $derived(months.length);
  // Точка покупки стоит на индексе −1, если стоимость при покупке сразу упала.
  const lead = $derived(price > value[0] ? 1 : 0);
  const x = (i: number) => PAD_L + ((i + lead) / Math.max(1, len - 1 + lead)) * (W - PAD_L - PAD_R);
  const vAt = (i: number) => (i < 0 ? price : value[i]);
  const invAt = (i: number) => invested[Math.max(0, i)];
  const s1 = $derived.by(() => {
    const all = [...value, ...invested, price];
    const hi = Math.max(...all, 1) / 100;
    const lo = Math.min(...all) / 100;
    const step = niceScale(Math.max(hi - lo, 1), 4).step;
    const bottom = Math.max(0, Math.floor(lo / step) * step);
    const top = Math.ceil(hi / step) * step;
    return { step, bottom, top: top > bottom ? top : bottom + step };
  });
  const y1 = (c: number) => PAD_T + (H1 - PAD_T - PAD_B) * (1 - (c / 100 - s1.bottom) / (s1.top - s1.bottom));
  const ticks1 = $derived(Array.from({ length: Math.round((s1.top - s1.bottom) / s1.step) + 1 }, (_, i) => s1.bottom + i * s1.step));
  const dropPct = $derived(lead ? new Intl.NumberFormat('ru', { maximumFractionDigits: 1 }).format((1 - value[0] / price) * 100) : '');
  const s2 = $derived(niceScale(Math.max(...losses, 1) / 100, 2));
  const GAIN_H = 14;
  const y2 = (c: number) => 6 + (H2 - 6 - PAD_B - GAIN_H) * (1 - Math.max(0, c) / 100 / s2.top);
  const ticks = (s: { step: number; top: number }) => Array.from({ length: Math.round(s.top / s.step) + 1 }, (_, i) => i * s.step);

  const cut = $derived(Math.max(0, Math.min(len - 1, nowIndex)));
  function path(at: (i: number) => number, from: number, to: number): string {
    let d = '';
    for (let i = from; i <= to; i++) {
      // Обрыв при покупке — вертикально вниз, а не наклонной линией.
      if (i === 0 && from < 0) d += `V${y1(at(0)).toFixed(1)}`;
      d += `${i === from ? 'M' : 'L'}${x(i).toFixed(1)} ${y1(at(i)).toFixed(1)}`;
    }
    return d;
  }
  const years = $derived(months.map((mo, i) => ({ mo, i })).filter(({ mo }) => mo.endsWith('-01')));
  const bw = $derived(Math.max(2, Math.min(8, ((W - PAD_L - PAD_R) / Math.max(1, len + lead)) * 0.6)));

  let hover = $state<number | null>(null);
  let box = $state<HTMLElement>();
  function move(e: PointerEvent) {
    if (!box || len < 2) return;
    const svg = box.querySelector('svg')!;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    hover = Math.max(-lead, Math.min(len - 1, Math.round(((px - PAD_L) / (W - PAD_L - PAD_R)) * (len - 1 + lead)) - lead));
  }
  const i = $derived(hover ?? cut);
</script>

<div class="readout">
  <span class="muted">{i < 0 ? 'Покупка' : formatMonth(months[i])}{i > cut ? ' · прогноз' : ''}</span>
  <span><i class="sw s1"></i>Стоимость <strong class="num">{formatMoney(vAt(i), currency, { cents: 'never' })}</strong></span>
  <span><i class="sw s2"></i>Вложено <strong class="num">{formatMoney(invAt(i), currency, { cents: 'never' })}</strong></span>
  {#if i >= 0}
    <span><i class="sw s8"></i>Снижение <strong class="num">{formatMoney(-losses[i], currency, { cents: 'never' })}</strong></span>
  {/if}
  {#if i >= 0 && gains[i]}
    <span><i class="sw gain"></i>Выгода <strong class="num">{formatMoney(gains[i], currency, { cents: 'never', plus: true })}</strong></span>
  {/if}
</div>

<div bind:this={box} class="plots" onpointermove={move} onpointerdown={move} onpointerleave={() => (hover = null)} role="presentation">
  <svg viewBox="0 0 {W} {H1}" role="img" aria-label="Стоимость целиком и вложенные деньги по месяцам">
    {#each ticks1 as t (t)}
      <line x1={PAD_L} x2={W} y1={y1(t * 100)} y2={y1(t * 100)} class={t === s1.bottom ? 'base' : 'grid'} />
      <text x={PAD_L - 6} y={y1(t * 100) + 4} class="tick" text-anchor="end">{compact.format(t)}</text>
    {/each}
    {#each years as { mo, i: k } (mo)}
      <text x={x(k)} y={H1 - 5} class="tick" text-anchor="middle">{mo.slice(0, 4)}</text>
    {/each}
    <path d={path(invAt, -lead, cut)} class="ln s2 dash" />
    <path d={path(invAt, cut, len - 1)} class="ln s2 dash future" />
    <path d={path(vAt, -lead, cut)} class="ln s1" />
    <path d={path(vAt, cut, len - 1)} class="ln s1 future" />
    {#if lead}
      <circle cx={x(-1)} cy={y1(price)} r="3" class="buy" />
      <text x={x(-1) + 7} y={y1(price) + 4} class="tick">−{dropPct}%</text>
    {/if}
    {#if hover != null}
      <line x1={x(hover)} x2={x(hover)} y1={PAD_T} y2={H1 - PAD_B} class="cross" />
    {/if}
    <circle cx={x(i)} cy={y1(vAt(i))} r="4.5" class="dot s1" />
    <circle cx={x(i)} cy={y1(invAt(i))} r="4" class="dot s2" />
  </svg>

  <svg viewBox="0 0 {W} {H2}" role="img" aria-label="Снижение стоимости моей доли по месяцам">
    {#each ticks(s2) as t (t)}
      <line x1={PAD_L} x2={W} y1={y2(t * 100)} y2={y2(t * 100)} class={t === 0 ? 'base' : 'grid'} />
      <text x={PAD_L - 6} y={y2(t * 100) + 4} class="tick" text-anchor="end">{compact.format(t)}</text>
    {/each}
    {#each losses as v, k (k)}
      {#if v > 0}
        {@const top = y2(v)}
        {@const b = y2(0)}
        {@const r = Math.min(2, bw / 2, b - top)}
        <path
          class="bar"
          class:future={k > cut}
          class:on={hover === k}
          d="M{x(k) - bw / 2} {b}V{top + r}Q{x(k) - bw / 2} {top} {x(k) - bw / 2 + r} {top}H{x(k) + bw / 2 - r}Q{x(k) + bw / 2} {top} {x(k) + bw / 2} {top + r}V{b}Z" />
      {/if}
    {/each}
    {#each gains as g, k (k)}
      {#if g > 0}
        {@const b = y2(0) + 4}
        <path class="gain" class:future={k > cut} d="M{x(k)} {b}l5 9h-10z" />
      {/if}
    {/each}
    {#each years as { mo, i: k } (mo)}
      <text x={x(k)} y={H2 - 5} class="tick" text-anchor="middle">{mo.slice(0, 4)}</text>
    {/each}
    {#if hover != null}
      <line x1={x(hover)} x2={x(hover)} y1={6} y2={H2 - PAD_B} class="cross" />
    {/if}
  </svg>
</div>

<style>
  .readout {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    align-items: baseline;
    font-size: 13.5px;
    min-height: 40px;
    margin-bottom: 6px;
  }
  .readout > span:first-child {
    flex-basis: 100%;
  }
  .sw {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    margin-right: 5px;
    vertical-align: -1px;
  }
  .sw.s1 {
    background: var(--s1);
  }
  .sw.s2 {
    background: var(--s2);
  }
  .sw.s8 {
    background: var(--s8);
  }
  .plots {
    touch-action: pan-y;
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
  }
  svg + svg {
    margin-top: 6px;
  }
  .grid {
    stroke: var(--grid);
  }
  .base {
    stroke: var(--axis);
  }
  .tick {
    font-size: 10px;
    fill: var(--text-2);
    font-variant-numeric: tabular-nums;
  }
  .ln {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .ln.s1 {
    stroke: var(--s1);
  }
  .ln.s2 {
    stroke: var(--s2);
  }
  .dash {
    stroke-dasharray: 1 4;
    stroke-width: 2.4;
  }
  .future {
    opacity: 0.4;
  }
  .cross {
    stroke: var(--axis);
  }
  .dot {
    stroke: var(--surface);
    stroke-width: 2;
  }
  .dot.s1 {
    fill: var(--s1);
  }
  .dot.s2 {
    fill: var(--s2);
  }
  .bar {
    fill: var(--s8);
  }
  .buy {
    fill: var(--s1);
  }
  .gain,
  .sw.gain {
    fill: var(--pos);
    background: var(--pos);
  }
  .gain.future {
    opacity: 0.4;
  }
  .bar.future {
    opacity: 0.4;
  }
  .bar.on {
    opacity: 1;
  }
</style>
