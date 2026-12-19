// Official NBU rates (hryvnias per unit of currency) by day, for converting amounts in analytics.
// Runs at build on GitHub Actions; the result is public/rates.json, not committed to the repository.
// The NBU API has no CORS, so the browser can't ask it directly.
import { writeFileSync } from 'node:fs';

const START = '2021-01-01';
const CODES = ['EUR', 'USD'];

const ymd = (d) => d.toISOString().slice(0, 10);
const today = ymd(new Date());

const out = { start: START, end: today, base: 'UAH', rates: {} };
for (const code of CODES) {
  const url = `https://bank.gov.ua/NBU_Exchange/exchange_site?start=${START.replaceAll('-', '')}&end=${today.replaceAll('-', '')}&valcode=${code.toLowerCase()}&sort=exchangedate&order=asc&json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${code}: HTTP ${res.status}`);
  const rows = await res.json();
  const byDay = new Map(rows.map((r) => {
    const [d, m, y] = r.exchangedate.split('.');
    return [`${y}-${m}-${d}`, r.rate_per_unit];
  }));
  const series = [];
  let last = null;
  for (let d = new Date(START + 'T00:00:00Z'); ymd(d) <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    last = byDay.get(ymd(d)) ?? last;
    series.push(last === null ? null : Math.round(last * 10000) / 10000);
  }
  out.rates[code] = series;
  console.log(code, rows.length, 'days, last', last);
}
writeFileSync(new URL('../public/rates.json', import.meta.url), JSON.stringify(out));
