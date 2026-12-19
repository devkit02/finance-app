<script lang="ts">
  // A two-layer donut chart: category groups inside, their subcategories outside.
  // Tapping a segment highlights it; the centre shows its name, amount and share.

  import type { CatNode } from '../lib/analytics';
  import { colors } from '../lib/colors.svelte';
  import { formatMoney } from '../lib/format';

  let {
    nodes,
    currency,
    selected = $bindable(null),
  }: { nodes: CatNode[]; currency: string; selected?: string | null } = $props();

  const SIZE = 280;
  const C = SIZE / 2;
  const R0 = 66;
  const R1 = 104;
  const R2 = 136;

  interface Seg {
    id: string;
    name: string;
    amount: number;
    a0: number;
    a1: number;
    color: string;
    parent: string | null;
    groupIds: string[];
  }

  // Groups without a palette colour of their own collapse into one «Другое» segment.
  const layout = $derived.by(() => {
    const positive = nodes.filter((n) => n.amount > 0);
    const colored = positive.filter((n) => colors.map.has(n.id));
    const rest = positive.filter((n) => !colors.map.has(n.id));
    const groups: { id: string; name: string; amount: number; color: string; children: { id: string; name: string; amount: number }[]; ids: string[] }[] =
      colored.map((n) => ({
        id: n.id,
        name: n.name,
        amount: n.amount,
        color: colors.of(n.id),
        children: n.children.length ? n.children.filter((c) => c.amount > 0) : [{ id: n.id, name: n.name, amount: n.amount }],
        ids: [n.id],
      }));
    if (rest.length) {
      groups.push({
        id: '__other',
        name: 'Другое',
        amount: rest.reduce((s, n) => s + n.amount, 0),
        color: 'var(--s-other)',
        children: rest.map((n) => ({ id: n.id, name: n.name, amount: n.amount })),
        ids: rest.map((n) => n.id),
      });
    }
    const total = groups.reduce((s, g) => s + g.amount, 0);
    const inner: Seg[] = [];
    const outer: Seg[] = [];
    let a = 0;
    for (const g of groups) {
      const span = total ? (g.amount / total) * Math.PI * 2 : 0;
      inner.push({ id: g.id, name: g.name, amount: g.amount, a0: a, a1: a + span, color: g.color, parent: null, groupIds: g.ids });
      let b = a;
      const childTotal = g.children.reduce((s, c) => s + c.amount, 0);
      g.children.forEach((c, i) => {
        const cs = childTotal ? (c.amount / childTotal) * span : 0;
        const mix = Math.max(38, 88 - i * 14);
        outer.push({
          id: c.id,
          name: c.name,
          amount: c.amount,
          a0: b,
          a1: b + cs,
          color: `color-mix(in srgb, ${g.color} ${mix}%, var(--surface))`,
          parent: g.id,
          groupIds: [c.id],
        });
        b += cs;
      });
      a += span;
    }
    return { inner, outer, total };
  });

  function pt(r: number, a: number): string {
    return `${(C + r * Math.sin(a)).toFixed(2)} ${(C - r * Math.cos(a)).toFixed(2)}`;
  }

  function arc(r0: number, r1: number, a0: number, a1: number): string {
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return `M${pt(r1, a0)}A${r1} ${r1} 0 ${large} 1 ${pt(r1, a1)}L${pt(r0, a1)}A${r0} ${r0} 0 ${large} 0 ${pt(r0, a0)}Z`;
  }

  const active = $derived.by(() => {
    if (!selected) return null;
    return layout.inner.find((s) => s.id === selected) ?? layout.outer.find((s) => s.id === selected) ?? null;
  });

  function dim(s: Seg): boolean {
    if (!active) return false;
    if (active.id === s.id) return false;
    if (s.parent === active.id) return false;
    if (active.parent && s.id === active.parent) return false;
    return true;
  }

  function pick(id: string) {
    selected = selected === id ? null : id;
  }
</script>

<div class="donut">
  <svg viewBox="0 0 {SIZE} {SIZE}" role="img" aria-label="Траты по категориям">
    {#each layout.inner as s (s.id)}
      {#if s.a1 - s.a0 > 0.001}
        <path
          d={arc(R0, R1, s.a0, s.a1)}
          fill={s.color}
          class:dim={dim(s)}
          role="button"
          tabindex="-1"
          aria-label={s.name}
          onclick={() => pick(s.id)}
          onkeydown={() => {}} />
      {/if}
    {/each}
    {#each layout.outer as s (s.parent + s.id)}
      {#if s.a1 - s.a0 > 0.001}
        <path
          d={arc(R1 + 3, R2, s.a0, s.a1)}
          fill={s.color}
          class:dim={dim(s)}
          role="button"
          tabindex="-1"
          aria-label={s.name}
          onclick={() => pick(s.id)}
          onkeydown={() => {}} />
      {/if}
    {/each}
  </svg>
  <button class="center" onclick={() => (selected = null)}>
    {#if active}
      <span class="cname">{active.name}</span>
      <span class="camount num">{formatMoney(active.amount, currency, { cents: 'never' })}</span>
      <span class="cshare">{layout.total ? Math.round((active.amount / layout.total) * 100) : 0}%</span>
    {:else}
      <span class="cname">Всего</span>
      <span class="camount num">{formatMoney(layout.total, currency, { cents: 'never' })}</span>
    {/if}
  </button>
</div>

<style>
  .donut {
    position: relative;
    width: min(100%, 300px);
    margin: 0 auto;
    aspect-ratio: 1;
  }
  svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  path {
    stroke: var(--surface);
    stroke-width: 2;
    stroke-linejoin: round;
    cursor: pointer;
    transition: opacity 0.2s ease;
    outline: none;
  }
  path.dim {
    opacity: 0.28;
  }
  .center {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 40%;
    aspect-ratio: 1;
    border-radius: 50%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .cname {
    font-size: 12px;
    color: var(--text-2);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .camount {
    font-size: 17px;
    font-weight: 750;
    white-space: nowrap;
  }
  .cshare {
    font-size: 12px;
    color: var(--text-2);
  }
</style>
