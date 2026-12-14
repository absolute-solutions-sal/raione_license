import { readFile, stat } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';

/**
 * Minimal, read-only .xlsx reader for the import script.
 * Unzips in memory only (nothing is ever written to disk), refuses oversized
 * files and entries (zip bombs), and reads just the first worksheet's values.
 */

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_ENTRY_BYTES = 60 * 1024 * 1024;

export type Cell = string | number | boolean | null;
export interface Worksheet {
  name: string;
  rows: Cell[][];
  date1904: boolean;
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decodeXml(s: string): string {
  return s
    .replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      }
      return ENTITIES[e] ?? '';
    })
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function attr(attrs: string, name: string): string | undefined {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs);
  return m ? decodeXml(m[1]!) : undefined;
}

/** Concatenates every <t> run in a string item, skipping phonetic hints. */
function richText(xml: string): string {
  const clean = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let out = '';
  for (const m of clean.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += decodeXml(m[1]!);
  return out;
}

function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? '';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function readFirstWorksheet(filePath: string): Promise<Worksheet> {
  const info = await stat(filePath);
  if (info.size > MAX_FILE_BYTES) throw new Error(`File is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB`);
  const zip = await readFile(filePath);

  const files = unzipSync(zip, {
    filter: (f) => {
      const wanted =
        f.name === 'xl/workbook.xml' ||
        f.name === 'xl/_rels/workbook.xml.rels' ||
        f.name === 'xl/sharedStrings.xml' ||
        /^xl\/worksheets\/[^/]+\.xml$/.test(f.name);
      if (wanted && f.originalSize > MAX_ENTRY_BYTES) throw new Error(`Workbook part ${f.name} is too large`);
      return wanted;
    },
  });
  const text = (name: string) => (files[name] ? strFromU8(files[name]) : undefined);

  const workbook = text('xl/workbook.xml');
  const rels = text('xl/_rels/workbook.xml.rels');
  if (!workbook || !rels) throw new Error('Not a valid .xlsx workbook');

  const date1904 = /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(workbook);
  const firstSheet = /<sheet\b([^>]*)\/?>/.exec(workbook);
  if (!firstSheet) throw new Error('Workbook has no sheets');
  const sheetName = attr(firstSheet[1]!, 'name') ?? 'Sheet1';
  const relId = attr(firstSheet[1]!, 'r:id');

  let target: string | undefined;
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    if (attr(m[1]!, 'Id') === relId) target = attr(m[1]!, 'Target');
  }
  if (!target) throw new Error('Could not locate the first worksheet');
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const sheet = text(sheetPath);
  if (!sheet) throw new Error(`Worksheet part ${sheetPath} is missing`);

  const shared: string[] = [];
  const sst = text('xl/sharedStrings.xml');
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(richText(m[1]!));

  const rows: Cell[][] = [];
  for (const rowMatch of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNum = Number(attr(rowMatch[1]!, 'r') ?? rows.length + 1);
    const row: Cell[] = [];
    let next = 0;
    for (const c of (rowMatch[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]!;
      const body = c[2] ?? '';
      const ref = attr(attrs, 'r');
      const col = ref ? columnIndex(ref) : next;
      next = col + 1;
      const type = attr(attrs, 't') ?? 'n';
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];

      let value: Cell = null;
      if (type === 's') value = raw !== undefined ? (shared[Number(raw)] ?? null) : null;
      else if (type === 'inlineStr') value = richText(/<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? '');
      else if (type === 'str' || type === 'd') value = raw !== undefined ? decodeXml(raw) : null;
      else if (type === 'b') value = raw === '1';
      else if (type === 'e') value = null;
      else if (raw !== undefined && raw !== '') value = Number(raw);

      row[col] = value;
    }
    rows[rowNum - 1] = Array.from(row, (v) => v ?? null);
  }

  return { name: sheetName, rows: Array.from(rows, (r) => r ?? []), date1904 };
}

/** Converts an Excel date serial number to YYYY-MM-DD. */
export function excelSerialToIso(serial: number, date1904: boolean): string | null {
  if (!Number.isFinite(serial) || serial <= 0) return null;
  const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const d = new Date(base + Math.floor(serial) * 86_400_000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
