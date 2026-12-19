<script lang="ts">
  // Income and expenses by month. The wide bar is income, the narrow one in front of it is expenses.
  // If income is larger, a green part shows above the expenses; if smaller, a red part sticks out on top.
  // Under the bars is a separate panel with the difference by month: below zero is a month when expenses exceeded income.
  // The difference is roughly what was added to net worth: not exactly, because of rates, payments spread over several
  // months (net worth drops on the payment day, the expense goes month by month) and opening balances.
  // The month scale is the same as in LineChart: the bars stand under the points of the net worth chart.
  // One or two months far above the rest are clipped at the top of the scale and labelled with their value.

  import type { MonthPoint } from '../lib/analytics';
  import { PAD_L, axisWidth, niceStep, outlierCap, tickLabel, ticksBetween } from '../lib/chart';
  import { formatMoney, formatMonth } from '../lib/format';

  let { points, currency }: { points: MonthPoint[]; currency: string } = $props();

  const W = 340;
  // The bar panel and the difference panel under it, years at the bottom.
  const BAR_TOP = 16;
  const BAR_H = 104;
  const NET_TOP = BAR_TOP + BAR_H + 18;
  const NET_H = 66;
  const H = NET_TOP + NET_H + 22;

  /** Round ticks from min to max (in whole currency units), about n steps. */
  function niceScale(min: number, max: number, n: number) {
    const step = niceStep(Math.max(1, max - min) / n);
    const top = Math.ceil(max / step) * step;
    const bottom = Math.floor(min / step) * step;
    return { top, bottom, ticks: ticksBetween(bottom, top, step) };
  }

  const net = $derived(points.map((p) => p.income - p.expense));
  const heights = $derived(points.map((p) => Math.max(p.income, p.expense) / 100));
  const barCap = $derived(outlierCap(heights));
  const bars = $derived(niceScale(0, Math.max(1, ...heights.map((v) => Math.min(v, barCap ?? v))), 3));
  // Difference: the scale follows the data with a small margin, ticks are only round values inside it.
  const diff = $derived.by(() => {
    const vals = net.map((v) => v / 100);
    const cap = outlierCap(vals.map(Math.abs)) ?? Infinity;
    const lo = Math.min(0, ...vals.map((v) => Math.max(v, -cap)));
    const hi = Math.max(0, ...vals.map((v) => Math.min(v, cap)));
    const pad = Math.max(1, hi - lo) * 0.08;
    const bottom = lo < 0 ? lo - pad : 0;
    const top = hi > 0 ? hi + pad : 0;
    const step = niceStep(Math.max(1, top - bottom) / 4);
    const ticks: number[] = [];
    for (let t = Math.ceil(bottom / step) * step; t <= top; t += step) ticks.push(t + 0);
    return { top: top === bottom ? top + 1 : top, bottom, ticks };
  });
  const PAD_R = $derived(axisWidth([...bars.ticks, ...diff.ticks].map(tickLabel)));

  const x = (i: number) => PAD_L + (points.length > 1 ? (i / (points.length - 1)) * (W - PAD_L - PAD_R) : 0);
  const yBar = (c: number) => BAR_TOP + BAR_H - ((Math.min(c / 100, bars.top) - bars.bottom) / (bars.top - bars.bottom)) * BAR_H;
  const netClipped = (c: number) => c / 100 > diff.top || c / 100 < diff.bottom;
  const yNet = (c: number) =>
    NET_TOP + NET_H - ((Math.max(diff.bottom, Math.min(diff.top, c / 100)) - diff.bottom) / (diff.top - diff.bottom)) * NET_H;
  const netLine = $derived(net.map((v, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${yNet(v).toFixed(1)}`).join(''));
  const slot = $derived((W - PAD_L - PAD_R) / Math.max(1, points.length - 1));
  const wIn = $derived(Math.max(2, Math.min(9, slot * 0.8)));
  const wOut = $derived(Math.max(1.5, wIn * 0.5));
  // Months whose bars run past the top of the scale.
  const clipped = $derived(points.map((p, k) => ({ p, k })).filter(({ p }) => Math.max(p.income, p.expense) / 100 > bars.top));

  function bar(i: number, c: number, w: number): string {
    const top = yBar(c);
    const b = yBar(0);
    const r = Math.min(1.5, w / 2, b - top);
    const l = x(i) - w / 2;
    return `M${l} ${b}V${top + r}Q${l} ${top} ${l + r} ${top}H${l + w - r}Q${l + w} ${top} ${l + w} ${top + r}V${b}Z`;
  }
  /** Keeps a label centred on x inside the plot. */
  const labelX = (cx: number, half: number) => Math.max(half, Math.min(W - PAD_R - half, cx));
  const short = (c: number) => tickLabel(Math.round(c / 100));

  let hover = $state<number | null>(null);
  let svg = $state<SVGSVGElement>();
  function move(e: PointerEvent) {
    if (!svg || !points.length) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    hover = Math.max(0, Math.min(points.length - 1, Math.round(((px - PAD_L) / (W - PAD_L - PAD_R)) * (points.length - 1))));
  }
  const i = $derived(hover ?? points.length - 1);
  const cur = $derived(points[i]);
  const yearMarks = $derived(points.map((p, k) => ({ p, k })).filter(({ p }) => p.month.endsWith('-01')));
</script>

{#if cur}
  <div class="readout">
    <span class="muted when">{formatMonth(cur.month)}</span>
    <span><i class="sw in"></i>Доходы <strong class="num">{formatMoney(cur.income, currency, { cents: 'never' })}</strong></span>
    <span><i class="sw out"></i>Расходы <strong class="num">{formatMoney(cur.expense, currency, { cents: 'never' })}</strong></span>
    <span class="diff">
      <i class="sw ln"></i>Разница
      <strong class="num" class:pos={cur.income > cur.expense} class:neg={cur.income < cur.expense}>
        {formatMoney(cur.income - cur.expense, currency, { cents: 'never', plus: true })}
      </strong>
    </span>
  </div>
{/if}
<svg
  bind:this={svg}
  viewBox="0 0 {W} {H}"
  role="img"
  aria-label="Доходы и расходы по месяцам и разница между ними"
  onpointermove={move}
  onpointerdown={move}
  onpointerleave={() => (hover = null)}>
  {#each bars.ticks as t (t)}
    <line x1={0} x2={W - PAD_R + 4} y1={yBar(t * 100)} y2={yBar(t * 100)} class={t === 0 ? 'base' : 'grid'} />
    <text x={W} y={yBar(t * 100) + 3.5} class="tick" text-anchor="end">{tickLabel(t)}</text>
  {/each}
  {#each diff.ticks as t (t)}
    <line x1={0} x2={W - PAD_R + 4} y1={yNet(t * 100)} y2={yNet(t * 100)} class={t === 0 ? 'base' : 'grid'} />
    <text x={W} y={yNet(t * 100) + 3.5} class="tick" text-anchor="end">{tickLabel(t)}</text>
  {/each}
  <text x={PAD_L - 10} y={NET_TOP - 6} class="tick">Разница</text>
  {#each yearMarks as { p, k } (p.month)}
    <text x={x(k)} y={H - 6} class="tick" text-anchor="middle">{p.month.slice(0, 4)}</text>
  {/each}
  {#each points as p, k (p.month)}
    <g class:dim={hover != null && hover !== k}>
      {#if p.income > 0}<path class="in" d={bar(k, p.income, wIn)} />{/if}
      {#if p.expense > 0}<path class="out" d={bar(k, p.expense, wOut)} />{/if}
    </g>
  {/each}
  {#each clipped as { p, k } (p.month)}
    {@const c = Math.max(p.income, p.expense)}
    <path class="cut" d="M{x(k) - 6} {BAR_TOP + 9}l12 -4M{x(k) - 6} {BAR_TOP + 13}l12 -4" />
    <text x={labelX(x(k), 16)} y={BAR_TOP - 5} class="tick strong" text-anchor="middle">{short(c)}</text>
  {/each}
  {#if hover != null}
    <line x1={x(hover)} x2={x(hover)} y1={BAR_TOP} y2={NET_TOP + NET_H} class="cross" />
  {/if}
  <path d={netLine} class="net" />
  {#each net as v, k (k)}
    {#if netClipped(v)}
      {@const right = x(k) < W - PAD_R - 50}
      <text x={x(k) + (right ? 6 : -6)} y={yNet(v) + (v < 0 ? -2 : 9)} class="tick strong" text-anchor={right ? 'start' : 'end'}>
        {v > 0 ? '+' : ''}{short(v)}
      </text>
    {/if}
  {/each}
  <circle cx={x(i)} cy={yNet(net[i])} r="3.5" class="dot" />
</svg>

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
  .when,
  .diff {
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
  .sw.in {
    background: var(--pos);
  }
  .sw.out {
    background: var(--neg);
  }
  .sw.ln {
    height: 2px;
    vertical-align: 3px;
    background: var(--s1);
  }
  .net {
    fill: none;
    stroke: var(--s1);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .dot {
    fill: var(--s1);
    stroke: var(--surface);
    stroke-width: 2;
  }
  .cross {
    stroke: var(--axis);
  }
  svg {
    width: 100%;
    height: auto;
    display: block;
    touch-action: pan-y;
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
  .in {
    fill: var(--pos);
  }
  .out {
    fill: var(--neg);
    stroke: var(--surface);
    stroke-width: 1;
    paint-order: stroke;
  }
  .dim {
    opacity: 0.35;
  }
  .cut {
    fill: none;
    stroke: var(--surface);
    stroke-width: 2;
  }
  .strong {
    fill: var(--text);
    font-weight: 600;
  }
</style>
