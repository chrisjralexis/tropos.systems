import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain JavaScript program
import { parseCsv as pilotCsv } from '../../../scripts/pilot-reconcile.mjs';
import { csvCell, CsvParseError, decimal, parseCsvRecords, readCsvTable, toCsv } from '../src/csv';

describe('csvCell (Phase 6.6)', () => {
  it('neutralises formulas typed by users, inside or outside quotes', () => {
    expect(csvCell('=HYPERLINK("http://x","click")')).toBe(`"'=HYPERLINK(""http://x"",""click"")"`);
    expect(csvCell('+1+1')).toBe("'+1+1");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\t=1')).toBe("'\t=1");
  });
  it('keeps genuine numbers, empty values and ordinary text', () => {
    expect(csvCell(-12.5)).toBe('-12.5');
    expect(csvCell('-12.50')).toBe('-12.50');
    expect(csvCell(0)).toBe('0');
    expect(csvCell(null)).toBe('');
    expect(csvCell('—')).toBe('—');
    expect(csvCell('Grand Anse, St. George')).toBe('"Grand Anse, St. George"');
    expect(toCsv([['a', 'b'], [1, '=x']])).toBe("a,b\r\n1,'=x");
  });
});

describe('readCsvTable (C.10.8A): what cannot be read with certainty is refused with its line', () => {
  const table = (text: string) => { try { const t = readCsvTable(text); return t.rows.map((r) => r.problem ?? r.cells); } catch (e) { if (e instanceof CsvParseError) return `line ${e.line}: ${e.message}`; throw e; } };
  it('one value more than the header has columns: a decimal comma, also when the row ends with an empty cell', () => {
    for (const row of ['08:00,1,5', '08:00,1,5,', '08:00,1,', '08:00,1,5,,,']) expect(String(table(`t,kwh\n${row}\n`)), row).toMatch(/expected 2 CSV columns, found \d: is there a comma inside a number/);
    // The header of a sheet that is wider than its table ends with empty cells. A value there belongs to no column.
    expect(table('t,kwh,,\n08:00,1.5,,\n')).toEqual([['08:00', '1.5', '', '']]);
    expect(String(table('t,kwh,,\n08:00,1,5,\n'))).toMatch(/expected 2 CSV columns, found 4/);
    // A column in front without a name (an index that a program has written) is not a problem.
    expect(table(',t,kwh\n0,08:00,1.5\n')).toEqual([['0', '08:00', '1.5']]);
  });
  it('a row that ends early has empty cells, as spreadsheets write them; the last line without a line break was cut off', () => {
    expect(table('t,kwh,note\r\n08:00,1.5\r\n08:15,,late\r\n08:30\r\n')).toEqual([['08:00', '1.5'], ['08:15', '', 'late'], ['08:30']]);
    expect(String(table('t,kwh,note\n08:00,1.5,\n08:15,1.'))).toMatch(/found 2, and the file ends here without a line break: was it cut off\?/);
    expect(table('t,kwh,note\n08:00,1.5,ok')).toEqual([['08:00', '1.5', 'ok']]); // complete: a last line needs no line break
    expect(readCsvTable('t,kwh,note\n08:00,1.5', { needed: 2 }).rows[0]!.problem).toBeNull(); // a format with optional columns at the end
  });
  it('a quote that does not belong there never changes a number or swallows a row', () => {
    expect(table('t,kwh\n08:00,1"2"\n')).toMatch(/^line 2: a CSV quote inside a cell/);
    expect(table('t,kwh\n08:00,"1"2\n')).toMatch(/^line 2: unexpected text after a closing CSV quote/);
    expect(table('t,note\n08:00,"late\n08:15,ok\n08:30,ok\n')).toMatch(/^line 2: unclosed CSV quote/);
    expect(table('t , note\n "08:00" , "a, ""b""\r\nc" \n')).toEqual([['08:00', 'a, "b"\r\nc']]); // spaces around the quotes mean nothing
  });
  it('gives the line that an editor shows, across blank lines and texts of more than one line', () => {
    expect(parseCsvRecords('\uFEFFt,note\r\n\r\n1,"a\r\nb"\r\n,\r\n2,c\r3,d').map((r) => r.line)).toEqual([1, 3, 6, 7]);
    expect(parseCsvRecords('')).toEqual([]); expect(readCsvTable(' \n\n')).toEqual({ header: [], headerLine: 1, rows: [] });
  });
  it('a name with a letter that could not be read is refused where names are kept, and only there', () => {
    const excel = new TextDecoder().decode(Uint8Array.from('plate,make\nGD 1,Citro\u00EBn\n', (c) => c.charCodeAt(0))); // plain "CSV" of Excel: one byte for each letter
    expect(readCsvTable(excel, { names: true }).rows[0]!.problem).toMatch(/could not be read: save the file as "CSV UTF-8/); expect(readCsvTable(excel).rows[0]!.problem).toBeNull();
    expect(readCsvTable('plate,make\nGD 1,Citroën\n', { names: true }).rows[0]!.problem).toBeNull();
  });
  it('a decimal number has a point and nothing else', () => {
    expect(['1', '-1.5', '.5', '1.', ' 2 ', '1e3'].map(decimal)).toEqual([1, -1.5, 0.5, 1, 2, 1000]);
    for (const x of ['', ' ', '0x40', '1,5', '60 kWh', 'NaN', 'Infinity', '1e999']) expect(decimal(x), x).toBeNull();
  });
  it('the fourteen-day comparison, which runs without this package, reads every file in the same way', () => {
    for (const body of ['2026-11-02,1,5\n', '2026-11-02,1,5,\n', '2026-11-02,1"2"\n', '2026-11-02,"1\n2026-11-03,2\n', '2026-11-02', '2026-11-02\n', '2026-11-02,1.5', '\n2026-11-02 , "1.5" \r\n\r\n2026-11-03,\n', '2026-11-02,"1"2\n']) {
      const text = `local_date,kwh\n${body}`, own = table(text), refused = typeof own === 'string' || own.some((x) => typeof x === 'string');
      if (refused) expect(() => pilotCsv(text), body).toThrow(/CSV/);
      else expect(pilotCsv(text).map((r: Record<string, string>) => [r.local_date, r.kwh]), body).toEqual((own as string[][]).map((r) => [r[0]!.trim(), (r[1] ?? '').trim()]));
    }
  });
});
