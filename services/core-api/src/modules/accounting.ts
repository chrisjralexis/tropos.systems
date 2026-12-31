// Accounting export: a balanced double-entry journal of one organisation's money movements, for import into
// REAP's accounting system. Account codes are placeholders to be mapped to REAP's chart of accounts by its
// accountant; the journal is evidence for bookkeeping, not a tax filing. Prices are VAT-inclusive; VAT is the
// amount split out per session at the tariff version's rate (treatment to be confirmed by the accountant).
import { csvCell, DEFAULT_TIMEZONE, localDate } from '@tropos/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { audit, iso, num, queryParams, requireAuth, localStart } from './common';
import { ctxWhole, wholeOrg } from '../auth/principal';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;

export const ACCOUNTS = {
  '1100': 'Payment provider clearing',
  '1200': 'Fleet account receivables',
  '2100': 'Customer wallet balances (liability)',
  '2200': 'VAT payable',
  '4000': 'Charging revenue (net of VAT)',
  '6100': 'Chargeback losses',
} as const;
type Account = keyof typeof ACCOUNTS;

export interface JournalLine { date: string; ref: string; account: Account; accountName: string; debitMinor: number; creditMinor: number; currency: string; memo: string }

/** `date` is a day already: the local one, see buildJournal. */
const line = (date: string, ref: string, account: Account, debitMinor: number, creditMinor: number, currency: string, memo: string): JournalLine =>
  ({ date, ref, account, accountName: ACCOUNTS[account], debitMinor, creditMinor, currency, memo });

/** At the end of the memo of every line whose VAT is not known. */
export const VAT_UNKNOWN = ' [VAT NOT RECORDED: to be split by the accountant]';
const unsplit = (out: JournalLine[], sessionId: unknown) => { for (const l of out) if (l.memo === `Charging session ${sessionId}`) l.memo += VAT_UNKNOWN; };

/** Split a VAT-inclusive refund into net and tax in the same proportion as the original sale (rounding to tax). */
export function splitLike(amount: number, gross: number, tax: number): { net: number; tax: number } {
  if (gross <= 0) return { net: amount, tax: 0 };
  const t = Math.round((amount * tax) / gross);
  return { net: amount - t, tax: t };
}

/** `zone`: the time zone of the organisation. The day of a line is the local one, as on the receipt; in UTC a sale after 20:00 in Grenada had the date of the next day, and on the last evening of a month that of the next month. */
export async function buildJournal(deps: Deps, ctx: Parameters<Deps['db']['tx']>[0], tenantId: string, from: Date, to: Date, zone: string = DEFAULT_TIMEZONE): Promise<JournalLine[]> {
  const day = (at: unknown) => localDate(new Date(iso(at)!), zone);
  return deps.db.tx(ctx, async (q) => {
    const out: JournalLine[] = [];
    const pays = (await q.query<Row>(`SELECT p.*, s.gross_minor, s.net_minor, s.tax_minor FROM payments p LEFT JOIN charging_sessions s ON s.id=p.session_id
      WHERE p.tenant_id=$1 AND p.status IN ('captured','refunded','partially_refunded') AND p.created_at >= $2 AND p.created_at < $3 ORDER BY p.created_at, p.id`, [tenantId, from.toISOString(), to.toISOString()])).rows;
    for (const p of pays) {
      const ref = String(p.receipt_number ?? p.id), cur = String(p.currency), at = day(p.created_at), amt = num(p.amount_minor);
      const source: Account = p.provider === 'wallet' ? '2100' : p.provider === 'fleet_invoice' ? '1200' : '1100';
      if (!p.session_id) {
        out.push(line(at, ref, '1100', amt, 0, cur, 'Wallet top-up received'), line(at, ref, '2100', 0, amt, cur, 'Wallet top-up received'));
      } else {
        const gross = num(p.gross_minor ?? amt), tax = num(p.tax_minor), net = gross - tax;
        out.push(line(at, ref, source, gross, 0, cur, `Charging session ${p.session_id}`), line(at, ref, '4000', 0, net, cur, `Charging session ${p.session_id}`));
        if (tax) out.push(line(at, ref, '2200', 0, tax, cur, `VAT on session ${p.session_id}`));
        // The tax was never recorded: the whole amount stands as revenue and VAT payable is short of it. A rate that nobody recorded is not guessed; the lines say so.
        if (p.tax_minor == null) unsplit(out, p.session_id);
      }
    }
    const refunds = (await q.query<Row>(`SELECT r.*, p.provider, p.currency, p.session_id, p.receipt_number, s.gross_minor, s.tax_minor FROM refunds r JOIN payments p ON p.id=r.payment_id LEFT JOIN charging_sessions s ON s.id=p.session_id
      WHERE r.tenant_id=$1 AND r.state IN ('approved','processed') AND r.created_at >= $2 AND r.created_at < $3 ORDER BY r.created_at, r.id`, [tenantId, from.toISOString(), to.toISOString()])).rows;
    for (const r of refunds) {
      const ref = String(r.id), cur = String(r.currency), at = day(r.created_at), amt = num(r.amount_minor);
      const dest: Account = r.provider === 'wallet' ? '2100' : r.provider === 'fleet_invoice' ? '1200' : '1100';
      if (!r.session_id) { out.push(line(at, ref, '2100', amt, 0, cur, 'Top-up refunded'), line(at, ref, '1100', 0, amt, cur, 'Top-up refunded')); continue; }
      const sp = splitLike(amt, num(r.gross_minor), num(r.tax_minor)), first = out.length;
      out.push(line(at, ref, '4000', sp.net, 0, cur, `Refund of ${r.receipt_number ?? r.payment_id}`));
      if (sp.tax) out.push(line(at, ref, '2200', sp.tax, 0, cur, `VAT on refund of ${r.receipt_number ?? r.payment_id}`));
      out.push(line(at, ref, dest, 0, amt, cur, `Refund of ${r.receipt_number ?? r.payment_id}`));
      if (r.tax_minor == null) for (const l of out.slice(first)) l.memo += VAT_UNKNOWN;
    }
    const lost = (await q.query<Row>(`SELECT * FROM payment_disputes WHERE tenant_id=$1 AND state='lost' AND closed_at >= $2 AND closed_at < $3 ORDER BY closed_at, id`, [tenantId, from.toISOString(), to.toISOString()])).rows;
    for (const d of lost) {
      const at = day(d.closed_at), amt = num(d.amount_minor), cur = String(d.currency);
      out.push(line(at, String(d.id), '6100', amt, 0, cur, `Chargeback lost on ${d.payment_id}`), line(at, String(d.id), '1100', 0, amt, cur, `Chargeback lost on ${d.payment_id}`));
    }
    return out;
  });
}

export function balance(lines: JournalLine[]) {
  const by: Record<string, { debit: number; credit: number }> = {};
  for (const l of lines) { const b = (by[l.currency] ??= { debit: 0, credit: 0 }); b.debit += l.debitMinor; b.credit += l.creditMinor; }
  return { byCurrency: by, balanced: Object.values(by).every((b) => b.debit === b.credit) };
}

const Q = z.object({ tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), from: z.iso.date(), to: z.iso.date(), format: z.enum(['json', 'csv']).default('json') });

export function registerAccounting(app: Hono<Env>, deps: Deps) {
  app.get('/v1/accounting/journal', async (c) => {
    const p = requireAuth(c);
    const q = queryParams(c, Q);
    if (!wholeOrg(p, 'payments.refund', q.tenantId)) throw new ApiError('forbidden', 'payments.refund required for this organisation');
    const zone = (await deps.db.sys((x) => x.query<{ timezone: string | null }>('SELECT timezone FROM tenants WHERE id=$1', [q.tenantId]))).rows[0]?.timezone ?? DEFAULT_TIMEZONE;
    const from = localStart(q.from, zone), to = localStart(q.to, zone);
    if (!(from < to) || to.getTime() - from.getTime() > 400 * 86_400_000) throw new ApiError('bad_request', 'invalid period (max 400 days)');
    const lines = await buildJournal(deps, ctxWhole(p, 'payments.refund'), q.tenantId, from, to, zone);
    const b = balance(lines);
    if (!b.balanced) deps.alerts.alert(`accounting.unbalanced.${q.tenantId}`, `Journal for ${q.tenantId} ${q.from}..${q.to} does not balance`, b.byCurrency);
    await deps.db.sys((qq) => audit(qq, c, { tenantId: q.tenantId, action: `accounting.journal.${q.format}`, category: 'money', targetType: 'tenant', targetId: q.tenantId, detail: { from: q.from, to: q.to, lines: lines.length } }));
    if (q.format === 'csv') {
      const esc = csvCell; // shared formula-safe encoder (Phase 6.6)
      const rows = [['date', 'reference', 'account', 'account_name', 'debit', 'credit', 'currency', 'memo'], ...lines.map((l) => [l.date, l.ref, l.account, l.accountName, (l.debitMinor / 100).toFixed(2), (l.creditMinor / 100).toFixed(2), l.currency, l.memo])];
      return c.body('﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n', 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="journal-${q.tenantId}-${q.from}_${q.to}.csv"` });
    }
    return c.json({ tenantId: q.tenantId, period: { from: q.from, to: q.to }, accounts: ACCOUNTS, lines, totals: b.byCurrency, balanced: b.balanced, vatNotRecorded: [...new Set(lines.filter((l) => l.memo.endsWith(VAT_UNKNOWN)).map((l) => l.ref))],
      note: 'Account codes are placeholders for mapping to REAP\'s chart of accounts. VAT treatment and invoicing rules to be confirmed by REAP\'s accountant. Provider fees are not included until a provider settlement report is available.' });
  });
}
