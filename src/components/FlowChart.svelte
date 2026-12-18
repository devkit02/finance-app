<script lang="ts">
  // Доходы и расходы по месяцам. Широкий столбик — доходы, узкий перед ним — расходы.
  // Если доходы больше, над расходами видна зелёная часть, если меньше — красная часть сверху.
  // Под столбиками — своя панель с разницей по месяцам: ниже нуля — месяц, когда расходы больше доходов.
  // Разница — примерно столько прибавилось к капиталу: точно не совпадает из-за курсов, оплаты наперёд
  // (капитал падает в день оплаты, расход идёт помесячно) и начальных остатков.
  // Шкала месяцев та же, что у LineChart: столбики стоят под точками графика капитала.

  import type { MonthPoint } from '../lib/analytics';
  import { formatMoney, formatMonth } from '../lib/format';

  let { points, currency }: { points: MonthPoint[]; currency: string } = $props();

  const W = 340;
  const PAD_L = 44;
  const PAD_R = 6;
  // Панель столбиков и панель разницы под ней, внизу — годы.
  const BAR_TOP = 8;
  const BAR_H = 104;
  const NET_TOP = BAR_TOP + BAR_H + 18;
  const NET_H = 66;
  const H = NET_TOP + NET_H + 22;
  const compact = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });

  /** Круглые деления от min до max (в целых единицах валюты), примерно n шагов. */
  function niceScale(min: number, max: number, n: number) {
    const raw = Math.max(1, max - min) / n;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((v) => v >= raw) ?? raw;
    const top = Math.ceil(max / step) * step;
    const bottom = Math.floor(min / step) * step;
    const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => bottom + i * step);
    return { top, bottom, ticks };
  }

  const net = $derived(points.map((p) => p.income - p.expense));
  const bars = $derived(niceScale(0, Math.max(1, ...points.map((p) => Math.max(p.income, p.expense) / 100)), 3));
  // Разница: шкала по самим данным с небольшим запасом, деления — только круглые значения внутри неё.
  const diff = $derived.by(() => {
    const lo = Math.min(0, ...net.map((v) => v / 100));
    const hi = Math.max(0, ...net.map((v) => v / 100));
    const pad = Math.max(1, hi - lo) * 0.08;
    const bottom = lo < 0 ? lo - pad : 0;
    const top = hi > 0 ? hi + pad : 0;
    const raw = Math.max(1, top - bottom) / 3;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((v) => v >= raw) ?? raw;
    const ticks: number[] = [];
    for (let t = Math.ceil(bottom / step) * step; t <= top; t += step) ticks.push(t);
    return { top: top === bottom ? top + 1 : top, bottom, ticks };
  });

  const x = (i: number) => PAD_L + (points.length > 1 ? (i / (points.length - 1)) * (W - PAD_L - PAD_R) : 0);
  const yBar = (c: number) => BAR_TOP + BAR_H - ((c / 100 - bars.bottom) / (bars.top - bars.bottom)) * BAR_H;
  const yNet = (c: number) => NET_TOP + NET_H - ((c / 100 - diff.bottom) / (diff.top - diff.bottom)) * NET_H;
  const netLine = $derived(net.map((v, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${yNet(v).toFixed(1)}`).join(''));
  const slot = $derived((W - PAD_L - PAD_R) / Math.max(1, points.length - 1));
  const wIn = $derived(Math.max(2, Math.min(9, slot * 0.8)));
  const wOut = $derived(Math.max(1.5, wIn * 0.5));

  function bar(i: number, c: number, w: number): string {
    const top = yBar(c);
    const b = yBar(0);
    const r = Math.min(1.5, w / 2, b - top);
    const l = x(i) - w / 2;
    return `M${l} ${b}V${top + r}Q${l} ${top} ${l + r} ${top}H${l + w - r}Q${l + w} ${top} ${l + w} ${top + r}V${b}Z`;
  }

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
    <line x1={PAD_L} x2={W} y1={yBar(t * 100)} y2={yBar(t * 100)} class={t === 0 ? 'base' : 'grid'} />
    <text x={PAD_L - 6} y={yBar(t * 100) + 4} class="tick" text-anchor="end">{compact.format(t)}</text>
  {/each}
  {#each diff.ticks as t (t)}
    <line x1={PAD_L} x2={W} y1={yNet(t * 100)} y2={yNet(t * 100)} class={t === 0 ? 'base' : 'grid'} />
    <text x={PAD_L - 6} y={yNet(t * 100) + 4} class="tick" text-anchor="end">{compact.format(t)}</text>
  {/each}
  <text x={PAD_L + 2} y={NET_TOP - 6} class="tick">Разница</text>
  {#each yearMarks as { p, k } (p.month)}
    <text x={x(k)} y={H - 6} class="tick" text-anchor="middle">{p.month.slice(0, 4)}</text>
  {/each}
  {#each points as p, k (p.month)}
    <g class:dim={hover != null && hover !== k}>
      {#if p.income > 0}<path class="in" d={bar(k, p.income, wIn)} />{/if}
      {#if p.expense > 0}<path class="out" d={bar(k, p.expense, wOut)} />{/if}
    </g>
  {/each}
  {#if hover != null}
    <line x1={x(hover)} x2={x(hover)} y1={BAR_TOP} y2={NET_TOP + NET_H} class="cross" />
  {/if}
  <path d={netLine} class="net" />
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
</style>
