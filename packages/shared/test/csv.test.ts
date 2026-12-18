import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from '../src/csv';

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
