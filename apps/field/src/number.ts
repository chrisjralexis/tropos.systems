// Reading a number a person typed on a phone. The text is kept as typed and read once, when it is saved: converting it on
// every key press loses the decimal point ("12." becomes 12, so 12.5 was stored as 125).

export const NUMBER_HINT = 'Enter a number, for example 1234.5, without thousands separators';
/**
 * The number, or null when the text is not one plain number. A decimal comma is accepted (many phone keyboards offer only
 * that key), but a comma before exactly three digits could also be a thousands separator ("1,234"), so it is not guessed.
 */
export function readNumber(text: string): number | null {
  const t = text.trim().replace(/^[\u2212\u2013]/, '-'); // the minus sign and dash some keyboards insert
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(t) || /^[+-]?0*[1-9]\d*,\d{3}$/.test(t)) return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
/** The keypad iPhones show for decimals has no minus key, so the sign has its own button. */
export const flipSign = (text: string) => { const t = text.trimStart(); return /^[-\u2212\u2013]/.test(t) ? t.slice(1) : `-${t.replace(/^\+/, '')}`; };
