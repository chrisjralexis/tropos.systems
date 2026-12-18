// Phase 6.6: one CSV cell encoder for every Tropos export (Operations, Energy, Transition, Core reports).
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
