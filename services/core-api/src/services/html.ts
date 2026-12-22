// The one HTML escaper of Tropos Core (reports, receipts, e-mail). C.10.4: it existed five times; a correction to one
// copy would have left the others open.
const ENTITY: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Text for an HTML document or a quoted attribute. A missing value is written as `missing` ("—" where a person reads it). */
export const escapeHtml = (v: unknown, missing = '—'): string => String(v ?? missing).replace(/[&<>"']/g, (c) => ENTITY[c]!);
