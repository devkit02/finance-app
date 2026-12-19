// CSV by the data README's rules: comma, LF, quotes only where needed, a quote inside is doubled.
// Records are parsed with their offsets in the source text, so an edit changes one row
// and leaves the rest of the file byte for byte.

export interface CsvRecord {
  fields: string[];
  /** Offset of the record's start in the text. */
  start: number;
  /** Offset right after the record's line break (or the end of the text). */
  end: number;
}

export function parseCsv(text: string): CsvRecord[] {
  const out: CsvRecord[] = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const start = i;
    const fields: string[] = [];
    for (;;) {
      let field = '';
      if (text[i] === '"') {
        i++;
        for (;;) {
          const q = text.indexOf('"', i);
          if (q < 0) {
            field += text.slice(i);
            i = n;
            break;
          }
          field += text.slice(i, q);
          if (text[q + 1] === '"') {
            field += '"';
            i = q + 2;
          } else {
            i = q + 1;
            break;
          }
        }
      }
      let j = i;
      while (j < n) {
        const c = text.charCodeAt(j);
        if (c === 44 || c === 10 || c === 13) break; // , \n \r
        j++;
      }
      field += text.slice(i, j);
      i = j;
      fields.push(field);
      if (i >= n) break;
      if (text[i] === ',') {
        i++;
        continue;
      }
      if (text[i] === '\r') i++;
      if (text[i] === '\n') i++;
      break;
    }
    if (!(fields.length === 1 && fields[0] === '')) out.push({ fields, start, end: i });
  }
  return out;
}

export function csvField(v: string): string {
  return /[",\r\n]/.test(v) ? '"' + v.replaceAll('"', '""') + '"' : v;
}

export function csvLine(values: string[]): string {
  return values.map(csvField).join(',');
}

export type Row = Record<string, string>;

export interface TableRow {
  values: Row;
  start: number;
  end: number;
}

export interface Table {
  header: string[];
  rows: TableRow[];
  /** Where data starts: right after the header line. */
  bodyStart: number;
}

export function readTable(text: string): Table {
  const recs = parseCsv(text);
  if (recs.length === 0) return { header: [], rows: [], bodyStart: text.length };
  const header = recs[0].fields;
  const rows: TableRow[] = [];
  for (let r = 1; r < recs.length; r++) {
    const rec = recs[r];
    const values: Row = {};
    for (let c = 0; c < header.length; c++) values[header[c]] = rec.fields[c] ?? '';
    rows.push({ values, start: rec.start, end: rec.end });
  }
  return { header, rows, bodyStart: recs[0].end };
}

export function rowLine(header: string[], row: Row): string {
  return csvLine(header.map((h) => row[h] ?? ''));
}

/** Insert a line at offset. A line break after it is always added. */
export function insertLine(text: string, offset: number, line: string): string {
  let head = text.slice(0, offset);
  if (head.length > 0 && !head.endsWith('\n')) head += '\n';
  return head + line + '\n' + text.slice(offset);
}

export function replaceRange(text: string, start: number, end: number, line: string): string {
  return text.slice(0, start) + line + '\n' + text.slice(end);
}

export function removeRange(text: string, start: number, end: number): string {
  return text.slice(0, start) + text.slice(end);
}
