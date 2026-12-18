<script lang="ts">
  // Капитал по месяцам: факт сплошной линией, прогноз пунктиром от месяца сборки, вариант без роста зарплаты — точками.
  // Палец или курсор показывает значения ближайшего месяца.

  import { formatMoney, formatMonth } from '../lib/format';

  let {
    months,
    actual,
    plan,
    flat,
    currency,
  }: { months: string[]; actual: (number | null)[]; plan: (number | null)[]; flat: (number | null)[]; currency: string } = $props();

  const W = 340;
  const H = 200;
  const PAD_L = 44;
  const PAD_R = 6;
  const PAD_B = 22;
  const PAD_T = 10;
  const compact = new Intl.NumberFormat('ru', { notation: 'compact', maximumFractionDigits: 1 });

  const range = $derived.by(() => {
    const vals = [...actual, ...plan, ...flat].filter((v): v is number => v != null).map((v) => v / 100);
    let lo = Math.min(0, ...vals);
    let hi = Math.max(1, ...vals);
    const raw = (hi - lo) / 4;
    const pow = 10 ** Math.floor(Math.log10(raw || 1));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    return { lo, hi, step };
  });
  const ticks = $derived(Array.from({ length: Math.round((range.hi - range.lo) / range.step) + 1 }, (_, i) => range.lo + i * range.step));

  const plotH = H - PAD_B - PAD_T;
  const x = (i: number) => PAD_L + (months.length > 1 ? (i / (months.length - 1)) * (W - PAD_L - PAD_R) : 0);
  const y = (c: number) => PAD_T + plotH - ((c / 100 - range.lo) / (range.hi - range.lo || 1)) * plotH;

  function path(vals: (number | null)[]): string {
    let d = '';
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  }

  let hover = $state<number | null>(null);
  let svg = $state<SVGSVGElement>();
  function move(e: PointerEvent) {
    if (!svg || !months.length) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    hover = Math.max(0, Math.min(months.length - 1, Math.round(((px - PAD_L) / (W - PAD_L - PAD_R)) * (months.length - 1))));
  }
  const i = $derived(hover ?? months.length - 1);
  // Подписи годов: если лет много, через один.
  const years = $derived.by(() => {
    const list = months.map((mo, k) => ({ mo, k })).filter(({ mo }) => mo.endsWith('-01'));
    const stepY = list.length > 7 ? 2 : 1;
    return list.filter((_, n) => n % stepY === 0);
  });
  const money = (v: number) => formatMoney(v, currency, { cents: 'never' });
</script>

{#if months.length}
  <div class="readout">
    <span class="muted when">{formatMonth(months[i])}</span>
    {#if actual[i] != null}<span><i class="sw fact"></i>Факт <strong class="num">{money(actual[i]!)}</strong></span>{/if}
    {#if plan[i] != null}<span><i class="sw plan"></i>Прогноз <strong class="num">{money(plan[i]!)}</strong></span>{/if}
    {#if flat[i] != null && i > 0 && plan[i - 1] != null}
      <span><i class="sw flat"></i>Без роста зарплаты <strong class="num">{money(flat[i]!)}</strong></span>
    {/if}
  </div>
{/if}
<svg
  bind:this={svg}
  viewBox="0 0 {W} {H}"
  role="img"
  aria-label="Капитал: факт и прогноз по месяцам"
  onpointermove={move}
  onpointerdown={move}
  onpointerleave={() => (hover = null)}>
  {#each ticks as t (t)}
    <line x1={PAD_L} x2={W} y1={y(t * 100)} y2={y(t * 100)} class={t === 0 ? 'base' : 'grid'} />
    <text x={PAD_L - 6} y={y(t * 100) + 4} class="tick" text-anchor="end">{compact.format(t)}</text>
  {/each}
  {#each years as { mo, k } (mo)}
    <text x={x(k)} y={H - 6} class="tick" text-anchor="middle">{mo.slice(0, 4)}</text>
  {/each}
  <path d={path(flat)} class="flat" />
  <path d={path(plan)} class="plan" />
  <path d={path(actual)} class="fact" />
  {#if hover != null}
    <line x1={x(hover)} x2={x(hover)} y1={PAD_T} y2={H - PAD_B} class="cross" />
  {/if}
  {#each [flat[i], plan[i], actual[i]] as v, n (n)}
    {#if v != null && (n > 0 || (i > 0 && plan[i - 1] != null))}
      <circle cx={x(i)} cy={y(v)} r={n === 2 ? 4.5 : 3.5} class="dot" class:muteddot={n === 0} />
    {/if}
  {/each}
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
    width: 14px;
    height: 0;
    margin-right: 5px;
    vertical-align: 3px;
    border-top: 2px solid var(--s1);
  }
  .sw.plan {
    border-top-style: dashed;
  }
  .sw.flat {
    border-top: 2px dotted var(--text-3);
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
  .fact,
  .plan,
  .flat {
    fill: none;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .fact {
    stroke: var(--s1);
    stroke-width: 2;
  }
  .plan {
    stroke: var(--s1);
    stroke-width: 2;
    stroke-dasharray: 5 4;
  }
  .flat {
    stroke: var(--text-3);
    stroke-width: 1.5;
    stroke-dasharray: 1.5 3.5;
  }
  .cross {
    stroke: var(--axis);
  }
  .dot {
    fill: var(--s1);
    stroke: var(--surface);
    stroke-width: 2;
  }
  .muteddot {
    fill: var(--text-3);
  }
</style>
