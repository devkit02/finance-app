// NBU rates by day: rates.json is built at deploy (scripts/fetch-rates.mjs).
// Conversion goes through the hryvnia at the rate of the transaction's day.

interface RatesFile {
  start: string;
  end: string;
  base: string;
  rates: Record<string, (number | null)[]>;
}

class Rates {
  data = $state.raw<RatesFile | null>(null);
  failed = $state(false);

  async load(): Promise<void> {
    try {
      const res = await fetch(import.meta.env.BASE_URL + 'rates.json');
      if (!res.ok) throw new Error(String(res.status));
      this.data = await res.json();
    } catch {
      this.failed = true;
    }
  }

  private dayIndex(date: string): number {
    const d = this.data!;
    const [y, m, dd] = date.split('-').map(Number);
    const [sy, sm, sd] = d.start.split('-').map(Number);
    return Math.round((Date.UTC(y, m - 1, dd) - Date.UTC(sy, sm - 1, sd)) / 86_400_000);
  }

  /** Hryvnias per unit of the currency on a date; null when there is no rate. */
  private uahPer(currency: string, date: string): number | null {
    if (currency === 'UAH') return 1;
    const series = this.data?.rates[currency];
    if (!series?.length) return null;
    const i = Math.min(Math.max(this.dayIndex(date), 0), series.length - 1);
    for (let j = i; j >= 0; j--) if (series[j] != null) return series[j];
    for (let j = i + 1; j < series.length; j++) if (series[j] != null) return series[j];
    return null;
  }

  /** Convert cents from one currency to another at the date's rate. */
  convert(cents: number, from: string, to: string, date: string): number | null {
    if (from === to) return cents;
    const a = this.uahPer(from, date);
    const b = this.uahPer(to, date);
    if (a == null || b == null) return null;
    return Math.round((cents * a) / b);
  }
}

export const rates = new Rates();
