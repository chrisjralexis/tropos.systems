// One CSV writer for every Tropos export and one reader for every import (Operations, Energy, Transition, Core reports).
//
// Formula injection: a spreadsheet runs a cell that starts with = + - @ (or a tab or carriage return) as a formula,
// even inside quotes. Exports contain text that other people typed (issue descriptions, names, notes), so such a
// cell is prefixed with an apostrophe, which shows the text as text. Genuine numbers (including negatives such as
// -12.50) are left unchanged. Commas, quotes and line breaks are quoted per RFC 4180.
export function csvCell(v: unknown): string {
  if (v == null) return '';
  const s = String(v);
  const numeric = typeof v === 'number' || /^-?\d+(\.\d+)?$/.test(s);
  const t = !numeric && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** Rows to CSV text (CRLF line endings, no BOM; add '﻿' for spreadsheet UTF-8 detection where needed). */
export const toCsv = (rows: readonly (readonly unknown[])[]): string => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

// ── Reading ──
// C.10.8A, from the independent assessment of C.10.8. A file that people send holds measurements, vehicles or national figures: what cannot be read
// with certainty is refused with its line, never repaired. The lenient readers before this one stored `1,5` as 1 and `1"2"` as 12, and an opening
// quote that nobody closed swallowed every row after it.

/** The file is not CSV from this line on; nothing after it can be trusted. */
export class CsvParseError extends Error {
  readonly line: number;
  constructor(line: number, message: string) { super(message); this.line = line; }
}
export interface CsvRecord { /** Physical line in the file on which the record starts. */ line: number; cells: string[] }

/** The records of a file. Blank lines are left out, but counted: `line` is the line that an editor shows. Throws CsvParseError. */
export function parseCsvRecords(text: string): CsvRecord[] {
  const out: CsvRecord[] = [];
  let cells: string[] = [], cell = '', quoted = false, closed = false, line = 1, start = 1;
  const endCell = () => { cells.push(cell); cell = ''; closed = false; };
  const endRecord = () => { endCell(); if (cells.some((x) => x.trim() !== '')) out.push({ cells, line: start }); cells = []; };
  const t = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (quoted && ch === '"') {
      if (t[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; closed = true; }
    } else if (ch === '\n' || ch === '\r') {
      const newline = ch === '\r' && t[i + 1] === '\n' ? (i++, '\r\n') : ch;
      if (quoted) cell += newline; else endRecord();
      line++; if (!quoted) start = line;
    } else if (quoted) cell += ch;
    else if (ch === ',') endCell();
    else if (closed) { if (ch !== ' ' && ch !== '\t') throw new CsvParseError(line, 'unexpected text after a closing CSV quote; write a quotation mark inside a text twice ("")'); } // a space between the quote and the comma means nothing
    else if (ch === '"') {
      if (cell.trim()) throw new CsvParseError(line, 'a CSV quote inside a cell; put the whole cell in quotes and write a quotation mark in it twice ("")');
      cell = ''; quoted = true;
    } else cell += ch;
  }
  if (quoted) throw new CsvParseError(start, 'unclosed CSV quote: a cell in this line starts with a quotation mark that is never closed');
  if (cell.length || cells.length || closed) endRecord();
  return out;
}

export interface CsvRow extends CsvRecord { /** Why this row cannot be trusted; null when it can. */ problem: string | null }
/**
 * A file with a header. A row may end early: spreadsheets leave out the commas of empty cells at the end of a line, and a cell that is not there is
 * an empty one. A row with MORE cells than the header is refused, also when the last ones are empty: `08:00,1,5,` is a decimal comma as often as a
 * comma too many, and the two readings are different numbers. So is a last line that ends early without a line break: the file was cut off.
 * `needed`: how many columns every row of this format must have, when it has optional ones at the end; without it, all of them.
 * `names`: the cells are names and remarks that will be shown again, so a character that could not be read is refused. Excel's plain "CSV" is not
 * UTF-8: "Citroën" arrives as "Citro\uFFFDn".
 */
export function readCsvTable(text: string, { needed, names = false }: { needed?: number; names?: boolean } = {}): { header: string[]; headerLine: number; rows: CsvRow[] } {
  const [head, ...rows] = parseCsvRecords(text);
  if (!head) return { header: [], headerLine: 1, rows: [] };
  const named = head.cells.reduce((n, h, i) => (h.trim() ? i + 1 : n), 0), ended = /[\r\n]\s*$/.test(text);
  const problem = ({ cells }: CsvRecord, last: boolean) => {
    const filled = cells.reduce((n, x, i) => (x.trim() ? i + 1 : n), 0);
    if (names && cells.some((x) => x.includes('\uFFFD'))) return 'a letter in this row could not be read: save the file as "CSV UTF-8 (Comma delimited)", not as plain CSV';
    if (cells.length > head.cells.length || filled > named) return `expected ${named} CSV columns, found ${Math.max(filled, cells.length)}: is there a comma inside a number or a text? Use a point for decimals, and quotes around a text with a comma`;
    return last && !ended && cells.length < Math.min(needed ?? named, named) ? `expected ${needed ?? named} CSV columns, found ${cells.length}, and the file ends here without a line break: was it cut off?` : null;
  };
  return { header: head.cells, headerLine: head.line, rows: rows.map((r, i) => ({ ...r, problem: problem(r, i === rows.length - 1) })) };
}

/** A decimal number with a point: `Number()` alone also takes "0x40", "" and " ". Null when it is not one, or too large to be held. */
export function decimal(cell: string): number | null {
  const v = cell.trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v)) return null;
  const n = Number(v); return Number.isFinite(n) ? n : null;
}
