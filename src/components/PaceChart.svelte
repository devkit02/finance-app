<script lang="ts">
  // Spending through one month: the solid line is what was spent by each day, the dashed one the plan by each day
  // (the budgets, or the usual month when there are no budgets), built up the way past months were spent.
  // A finger or the cursor shows the nearest day; in the current month the line stops today.

  import { PAD_L, axisWidth, niceStep, tickLabel, ticksBetween } from '../lib/chart';
  import { formatMoney } from '../lib/format';

  let {
    month,
    spent,
    plan,
    planLabel,
    currency,
  }: {
    /** YYYY-MM. */
    month: string;
    /** Spent by the end of each day so far, cumulative; shorter than the month while it goes on. */
    spent: number[];
    /** What the month should cost by the end of each day, cumulative, one value per day; the last is the total. */
    plan: number[];
    /** «бюджет» or «обычно». */
    planLabel: string;
    currency: string;
  } = $props();

  const W = 340;
  const H = 170;
  const PAD_T = 12;
  const PAD_B = 22;

  const days = $derived(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate());
  const total = $derived(plan[plan.length - 1] ?? 0);
  const range = $derived.by(() => {
    const hi = Math.max(1, total, ...spent) / 100;
    const step = niceStep(hi / 3);
    return { step, top: Math.ceil((hi * 1.04) / step) * step };
  });
  const ticks = $derived(ticksBetween(0, range.top, range.step));
  const PAD_R = $derived(axisWidth(ticks.map(tickLabel)));
  const plotH = H - PAD_T - PAD_B;
  // Day d (1-based) at its end; day 0 is the start of the month.
  const x = (d: number) => PAD_L + (d / days) * (W - PAD_L - PAD_R);
  const y = (c: number) => PAD_T + plotH - (c / 100 / range.top) * plotH;
  const pace = (d: number) => (d <= 0 ? 0 : (plan[Math.min(d, plan.length) - 1] ?? 0));

  const line = $derived(spent.map((v, k) => `L${x(k + 1).toFixed(1)} ${y(v).toFixed(1)}`).join(''));
  const path = $derived(`M${x(0)} ${y(0)}${line}`);
  const area = $derived(spent.length ? `${path}L${x(spent.length)} ${y(0)}Z` : '');
  const planPath = $derived(`M${x(0)} ${y(0)}` + plan.map((v, k) => `L${x(k + 1).toFixed(1)} ${y(v).toFixed(1)}`).join(''));
  const marks = $derived([1, 8, 15, 22, days]);
  // The plan's label goes under its line when the spent line runs above it at the end of the month.
  const labelBelow = $derived(spent.length > days * 0.6 && spent[spent.length - 1] > total * 0.85);

  let hover = $state<number | null>(null);
  let svg = $state<SVGSVGElement>();
  function move(e: PointerEvent) {
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    hover = Math.max(1, Math.min(days, Math.round(((px - PAD_L) / (W - PAD_L - PAD_R)) * days)));
  }
  const day = $derived(hover ?? Math.max(1, spent.length));
  const at = $derived(day <= spent.length ? spent[day - 1] : null);
  const money = (v: number) => formatMoney(v, currency, { cents: 'never' });
  const monthName = $derived(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, day).toLocaleDateString('ru', { day: 'numeric', month: 'long' }));
</script>

<div class="readout">
  <span class="muted when">{monthName}</span>
  {#if at != null}<span><i class="sw spent"></i>Потрачено <strong class="num">{money(at)}</strong></span>{/if}
  <span><i class="sw pace"></i>По плану <strong class="num">{money(pace(day))}</strong></span>
  {#if at != null && total}
    <span class="diff" class:neg={at > pace(day)} class:pos={at <= pace(day)}>
      {at > pace(day) ? 'больше на' : 'меньше на'} <strong class="num">{money(Math.abs(at - pace(day)))}</strong>
    </span>
  {/if}
</div>
<svg
  bind:this={svg}
  viewBox="0 0 {W} {H}"
  role="img"
  aria-label="Траты за месяц по дням и план"
  onpointermove={move}
  onpointerdown={move}
  onpointerleave={() => (hover = null)}>
  {#each ticks as t (t)}
    <line x1={0} x2={W - PAD_R + 4} y1={y(t * 100)} y2={y(t * 100)} class={t === 0 ? 'base' : 'grid'} />
    <text x={W} y={y(t * 100) + 3.5} class="tick" text-anchor="end">{tickLabel(t)}</text>
  {/each}
  {#each marks as d (d)}
    <text x={x(d - 0.5)} y={H - 6} class="tick" text-anchor="middle">{d}</text>
  {/each}
  <path d={planPath} class="pace" />
  <text x={x(days) - 2} y={y(total) + (labelBelow ? 13 : -6)} class="tick" text-anchor="end">{planLabel} {money(total)}</text>
  <path d={area} class="area" />
  <path d={path} class="spent" />
  {#if hover != null}
    <line x1={x(hover)} x2={x(hover)} y1={PAD_T} y2={H - PAD_B} class="cross" />
  {/if}
  {#if at != null}<circle cx={x(day)} cy={y(at)} r="4.5" class="dot" />{/if}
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
  .when {
    flex-basis: 100%;
  }
  .sw {
    display: inline-block;
    width: 12px;
    height: 2px;
    margin-right: 5px;
    vertical-align: 3px;
  }
  .sw.spent {
    background: var(--s1);
  }
  .sw.pace {
    background: repeating-linear-gradient(90deg, var(--text-2) 0 3px, transparent 3px 5px);
  }
  .diff.neg {
    color: var(--neg);
  }
  .diff.pos {
    color: var(--pos);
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
  .pace {
    fill: none;
    stroke: var(--text-2);
    stroke-width: 1.5;
    stroke-dasharray: 4 4;
  }
  .spent {
    fill: none;
    stroke: var(--s1);
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .area {
    fill: var(--s1);
    opacity: 0.1;
  }
  .cross {
    stroke: var(--axis);
  }
  .dot {
    fill: var(--s1);
    stroke: var(--surface);
    stroke-width: 2;
  }
</style>
