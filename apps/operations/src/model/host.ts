// Site-owner page view model (C.10.1), from GET /v1/reports/host-statement.
//
// Core withholds sessions, energy and utilisation when a site had only a few sessions (one driver's habits could be read
// from them), and gives no amount when a site was billed in more than one currency. Both used to be shown as 0 or "null".
import { kwhS, pct } from './format';

type Amount = { amountMinor: number; currency?: string } | null;
export type HostSite = {
  name: string; agreementRef: string | null; hostSharePct: number; sessions: number | null; energyKwh: number | null; utilisation: number | null;
  missing?: { energy: number; price: number; duration: number } | null; /** false: a session has no price and is in no amount. */ amountsComplete?: boolean;
  suppressed?: boolean; suppressionThreshold?: number; currency: string | null; mixedCurrency?: boolean; gross: Amount; net: Amount; tax: Amount; hostShare: Amount;
};
type Fmt = { money: (v: number, dp?: number) => string; symbol: (currency: string) => string; fallbackSymbol: string };

const BOLD = '600 14px Archivo,sans-serif', LIGHT = '500 13.5px Archivo,sans-serif';
const VALUE = "500 14px 'JetBrains Mono',monospace", VALUE_BOLD = "600 15px 'JetBrains Mono',monospace";

export function hostView(sites: HostSite[], f: Fmt) {
  const plain = (a: Amount) => (a ? f.money(a.amountMinor / 100, 2) : '—');
  const amount = (s: HostSite, a: Amount, sign = '') => (a ? `${sign}${s.currency ? f.symbol(s.currency) : f.fallbackSymbol} ${f.money(a.amountMinor / 100)}` : '—');
  const mixed = (s: HostSite) => (s.mixedCurrency ? ' · billed in more than one currency, so not totalled' : s.amountsComplete === false ? ' · a session has no price, and is not in the amounts' : '');
  const row = { bg: 'transparent', font: '600 13.5px Archivo,sans-serif' };
  const rows = sites.map((s) => ({ name: s.name, meta: `${s.agreementRef ?? '—'} · ${s.hostSharePct}% of net${mixed(s)}`, util: pct(s.utilisation), net: plain(s.net), vat: plain(s.tax), gross: plain(s.gross), ...row }));
  // A total only when every site has an amount in the same currency.
  const addable = sites.every((s) => s.gross && s.net && s.tax) && new Set(sites.map((s) => s.currency)).size === 1;
  const sum = (k: 'gross' | 'net' | 'tax') => plain(addable ? { amountMinor: sites.reduce((a, s) => a + s[k]!.amountMinor, 0) } : null);
  if (sites.length > 1) rows.push({ name: 'All hosted sites', meta: addable ? 'Period total' : 'Not totalled: a site has no single-currency amount, or currencies differ', util: '—', net: sum('net'), vat: sum('tax'), gross: sum('gross'), bg: '#FBFAF8', font: BOLD });

  const s = sites[0];
  const withheld = s?.suppressed ? `withheld: fewer than ${s.suppressionThreshold ?? 'the minimum'} sessions` : null;
  return {
    heading: sites.length === 1 ? s!.name : sites.length ? `${sites.length} hosted sites` : 'No hosted site',
    sub: sites.length === 1 ? `Agreement ${s!.agreementRef ?? '—'} · ${s!.hostSharePct}% of net revenue` : sites.length ? 'The figures below are for the first site; the table lists every site' : 'No site agreement is recorded for your organisation',
    rows,
    kpis: !s ? [] : [
      { label: 'ENERGY DELIVERED', value: kwhS(s.energyKwh), note: withheld ?? (s.missing?.energy ? `without ${s.missing.energy} session${s.missing.energy === 1 ? '' : 's'} that ha${s.missing.energy === 1 ? 's' : 've'} no meter reading` : 'this period, this site') },
      { label: 'SESSIONS', value: s.sessions == null ? '—' : String(s.sessions), note: withheld ?? s.name },
      { label: 'UTILISATION', value: pct(s.utilisation), note: withheld ?? (s.utilisation == null ? (s.missing?.duration ? 'no session has a start and an end' : 'no connector recorded') : 'connector-hours in use') },
      { label: 'UPTIME', value: '—', note: 'not reported to site owners yet' },
      { label: 'YOUR SHARE', value: amount(s, s.hostShare), note: `${s.hostSharePct}% of net revenue${mixed(s)}` },
    ],
    share: !s ? [] : [
      { label: 'Gross charging revenue', note: `All sessions at this site, VAT-inclusive${mixed(s)}`, value: amount(s, s.gross), color: '#0E2E30', font: BOLD, valueFont: VALUE_BOLD },
      { label: 'VAT', note: 'Collected for the Inland Revenue Division', value: amount(s, s.tax, '− '), color: '#D8D5CF', font: LIGHT, valueFont: VALUE },
      { label: 'Net charging revenue', note: 'Ex-VAT', value: amount(s, s.net), color: '#D8D5CF', font: LIGHT, valueFont: VALUE },
      { label: `Host share · ${s.hostSharePct}% of net`, note: `Per agreement ${s.agreementRef ?? '—'}`, value: amount(s, s.hostShare), color: '#0A6E55', font: BOLD, valueFont: "600 16px 'JetBrains Mono',monospace" },
    ],
  };
}
