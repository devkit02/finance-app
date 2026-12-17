// Курсы НБУ по дням: файл rates.json собирается при деплое (scripts/fetch-rates.mjs).
// Пересчёт идёт через гривну по курсу дня операции.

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

  /** Гривен за единицу валюты на дату; null — курса нет. */
  private uahPer(currency: string, date: string): number | null {
    if (currency === 'UAH') return 1;
    const series = this.data?.rates[currency];
    if (!series?.length) return null;
    const i = Math.min(Math.max(this.dayIndex(date), 0), series.length - 1);
    for (let j = i; j >= 0; j--) if (series[j] != null) return series[j];
    for (let j = i + 1; j < series.length; j++) if (series[j] != null) return series[j];
    return null;
  }

  /** Пересчитать копейки из одной валюты в другую по курсу даты. */
  convert(cents: number, from: string, to: string, date: string): number | null {
    if (from === to) return cents;
    const a = this.uahPer(from, date);
    const b = this.uahPer(to, date);
    if (a == null || b == null) return null;
    return Math.round((cents * a) / b);
  }
}

export const rates = new Rates();
