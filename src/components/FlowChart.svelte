<script lang="ts">
  // Доходы и расходы по месяцам. Широкий столбик — доходы, узкий перед ним — расходы.
  // Если доходы больше, над расходами видна зелёная часть, если меньше — красная часть сверху. Разница — примерно столько
  // прибавилось к капиталу: точно не совпадает из-за курсов, оплаты наперёд (капитал падает в день оплаты, расход идёт помесячно)
  // и начальных остатков.
  // Линия — разница по месяцам; ниже нуля — месяц, когда расходы больше доходов.
  // Шкала месяцев та же, что у LineChart: столбики стоят под точками графика капитала.

  import type { MonthPoint } from '../lib/analytics';
  import { formatMoney, formatMonth } from '../lib/format';

  let { points, currency }: { points: MonthPoint[]; currency: string } = $props();

  const W = 340;
  const H = 150;
  const PAD_L = 44;
  const PAD_R = 6;
  const PAD_B = 22;
  const PAD_T = 8;
  const compact = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });

  const net = $derived(points.map((p) => p.income - p.expense));
  const scale = $derived.by(() => {
    const max = Math.max(1, ...points.map((p) => Math.max(p.income, p.expense) / 100));
    const min = Math.min(0, ...net.map((v) => v / 100));
    const raw = (max - min) / 4;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
    return { step, top: Math.ceil(max / step) * step, bottom: Math.floor(min / step) * step };
  });
  const ticks = $derived(
    Array.from({ length: Math.round((scale.top - scale.bottom) / scale.step) + 1 }, (_, i) => scale.bottom + i * scale.step),
  );

  const plotH = H - PAD_B - PAD_T;
  const x = (i: number) => PAD_L + (points.length > 1 ? (i / (points.length - 1)) * (W - PAD_L - PAD_R) : 0);
  const y = (c: number) => PAD_T + plotH - ((c / 100 - scale.bottom) / (scale.top - scale.bottom)) * plotH;
  const netLine = $derived(net.map((v, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join(''));
  const slot = $derived((W - PAD_L - PAD_R) / Math.max(1, points.length - 1));
  const wIn = $derived(Math.max(2, Math.min(9, slot * 0.8)));
  const wOut = $derived(Math.max(1.5, wIn * 0.5));

  function bar(i: number, c: number, w: number): string {
    const top = y(c);
    const b = y(0);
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
  aria-label="Доходы и расходы по месяцам"
  onpointermove={move}
  onpointerdown={move}
  onpointerleave={() => (hover = null)}>
  {#each ticks as t (t)}
    <line x1={PAD_L} x2={W} y1={y(t * 100)} y2={y(t * 100)} class={t === 0 ? 'base' : 'grid'} />
    <text x={PAD_L - 6} y={y(t * 100) + 4} class="tick" text-anchor="end">{compact.format(t)}</text>
  {/each}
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
    <line x1={x(hover)} x2={x(hover)} y1={PAD_T} y2={H - PAD_B} class="cross" />
  {/if}
  <path d={netLine} class="net" />
  <circle cx={x(i)} cy={y(net[i])} r="3.5" class="dot" />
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
