// Tropos Driver as a source of evidence (services/evidence.ts, docs/120): what explains one session of the driver who asks, and what is still open.
//
// Only the driver whose session it is gets it: not the operator, who has pages of their own, and not a colleague of the same fleet. It names no amount:
// the amount stands on the page, and a sentence about money that did not come from the price calculation would be a second, unproven one. It says of a
// payment only what is recorded, also when that is "nobody knows whether it was taken". Nothing here pays, repeats or gives back anything.
import { SESSION_QUESTIONS, type EvidenceRef } from '@tropos/shared';
import type { Deps } from '../modules/common';
import { only, type Draft, type Item, type Source } from './evidence';
import { between, many, moment } from './evidence-words';
import { effectivePaymentStatusSql } from './payments';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string, ms = (t: unknown) => (t == null ? null : new Date(t as string).getTime());
/** Below a tenth of a kWh the figure is given in Wh: 40 Wh are little, and not "0.0 kWh". */
const kwh = (wh: number) => (wh !== 0 && Math.abs(wh) < 100 ? `${wh} Wh` : `${(wh / 1000).toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kWh`);
/** Said of a payment, by its recorded status. `open`: something about it is still to be settled. `free`: the amount of the session is known to be zero. */
function payment(status: string | null, method: string, free: boolean): { text: string; open: string | null } {
  if (status === 'captured') return { text: method === 'fleet_account' ? 'It was put on the account of an organisation. Nothing was taken from your wallet or your card.' : method === 'wallet' ? 'The payment was taken from your Tropos wallet.' : 'The provider confirmed the payment by card.', open: null };
  if (status === 'authorised') return { text: 'The provider did not confirm the payment. Whether it was taken is not known, and Tropos does not try it a second time.', open: 'The payment: the provider has not said whether it was taken. A person has to settle that with the provider.' };
  if (status === 'under_review') return { text: 'The provider sent two reports about the payment that contradict each other, so it is under review.', open: 'The payment: a person has to settle which of the two reports of the provider is right.' };
  if (status === 'declined') return { text: 'The provider declined the payment by card, so it was not taken.', open: 'The payment: it was declined, and none has been taken since.' };
  if (status === 'failed') return { text: `The payment could not be taken${method === 'wallet' ? ' from your wallet' : ''}.`, open: 'The payment: it could not be taken, and none has been taken since.' };
  if (method === 'fleet_account' && (status === 'refunded' || status === 'partially_refunded')) return { text: `It was put on the account of an organisation, and ${status === 'refunded' ? 'all' : 'a part'} of it was credited to that account again. Nothing was taken from your wallet or your card.`, open: null };
  if (status === 'refunded') return { text: 'The payment was taken, and all of it was given back.', open: null };
  if (status === 'partially_refunded') return { text: 'The payment was taken, and a part of it was given back.', open: null };
  return { text: 'No payment is recorded for it.', open: free ? null : 'The payment: the session is completed, and none is recorded for it. A person at the operator has to settle why.' };
}
/** What happened, from the recorded state. The reason that a charger gave is not repeated: it is text of somebody else. */
function course(v: Row, on: (t: unknown) => string, now: number): { text: string; ended: string | null; open: string | null } {
  const state = s(v.state), from = ms(v.started_at), to = ms(v.ended_at), asked = v.stop_requested_at != null, live = freshMs(v, now);
  if (state === 'completed') return { text: from != null && to != null && to < from ? `The session was completed. Its recorded end, ${on(to)}, is before its recorded start, ${on(from)}, so how long it took is not known.` : from != null && to != null ? `You charged from ${on(from)} to ${on(to)}, ${between(from, to)}.` : 'The session was completed.', open: null,
    ended: asked ? `A stop was requested in Tropos on ${on(v.stop_requested_at)}, and the charger ended the session.` : v.stop_reason != null && STOPPED[s(v.stop_reason)] ? `The charger reported why it ended: ${STOPPED[s(v.stop_reason)]}.` : 'No stop that the charger accepted from Tropos is recorded. What ended the session is not recorded either: the car may have been full, the cable pulled out, or the charger stopped or restarted.' };
  if (state === 'failed') return v.failure_reason === 'cancelled by driver' ? { text: `The session was cancelled${to != null ? ` on ${on(to)}` : ''} before charging began.`, ended: null, open: null }
    : s(v.failure_reason)?.startsWith('start not confirmed') ? { text: `The charger did not confirm the start that was requested on ${on(v.requested_at)}, so Tropos gave the session up. It did not send the request a second time.`, ended: null, open: 'The start: whether the charger began to charge without confirming it is not known. If it did, the operator settles it from the records of the charger.' }
      : { text: `The session did not begin to charge. It was requested on ${on(v.requested_at)}, and ${/^connector occupied/i.test(s(v.failure_reason) ?? '') ? 'Tropos did not send it to the charger, because another session was in progress on the connector' : 'the start was not accepted'}.`, ended: null, open: null };
  if (state === 'interrupted') return { text: `The session began on ${on(from ?? v.requested_at)}, and then the charger lost its connection to Tropos. How it ended is not known yet.`, ended: null, open: 'How the session ended: the charger has to report it. Until then the energy is not final and there is no amount.' };
  if (state === 'finishing') return { text: `The charging ended${to != null ? ` on ${on(to)}` : ''}, and the session is being completed.`, ended: null, open: 'The amount and the payment: they follow when the session has been completed.' };
  if (from == null) return { text: `The session was requested on ${on(v.requested_at)}, and charging has not begun yet.`, ended: null, open: 'The start: the charger has not confirmed it yet.' };
  return { text: `The session is in progress since ${on(from)}.${live ? '' : ' The last reading of the meter is older than it should be, so whether it still charges is not known.'}`, ended: null, open: 'The session itself: the energy and the amount are final only when it has ended.' };
}
/** The reasons of the OCPP protocol that say something to a driver. The word that the charger sent is never shown. */
const STOPPED: Record<string, string> = { EVDisconnected: 'the cable was taken out of the car', EVDeparted: 'the car left', EmergencyStop: 'the emergency stop was pressed', Local: 'it was stopped at the charger', StoppedByEV: 'the car ended the charging', EnergyLimitReached: 'the agreed amount of energy was reached', TimeLimitReached: 'the agreed time was over',
  DeAuthorized: 'the permission to charge was withdrawn', PowerLoss: 'the charger lost its power', HardReset: 'the charger was restarted', SoftReset: 'the charger was restarted', ImmediateReset: 'the charger was restarted', Reboot: 'the charger was restarted', GroundFault: 'the charger found an electrical fault', OvercurrentFault: 'the charger found an electrical fault', PowerQuality: 'the charger found a fault of the supply', UnlockCommand: 'the connector was unlocked', Remote: 'the charger was told to stop' };
const freshMs = (v: Row, now: number) => { const at = ms(v.last_meter_at); return at != null && now - at <= 5 * 60_000; };

export function sessionSource(deps: Deps): Source<true> {
  return { product: 'driver', kind: 'session', capability: 'charging',
    // The question of a person about their own session: no organisation pays for it, and none reads in its log that it was asked, also not the employer
    // that paid for the charging.
    asks: { feature: 'driver.session', budget: () => null, questions: {
      [SESSION_QUESTIONS[0]]: { offer: only(['value:session', 'value:energy', 'value:payment'], /^value:(ended|receipt|reported)$/) },
      [SESSION_QUESTIONS[1]]: { offer: only(/^(open:|value:settled)/, /^(check:|value:(receipt|reported))/) } } },
    async authorise(p, id) {
      // Through the rules of the database for this person alone, without any organisation: a session of somebody else is not even found.
      const v = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT user_id FROM charging_sessions WHERE id=$1', [id]))).rows[0];
      return v && v.user_id != null && v.user_id === p.userId ? true : null;
    },
    async read(p, id) {
      // Privileged, because payments and repayments belong to the operator: bounded to this session of this person.
      const now = deps.now(), r = await deps.db.sys(async (q) => {
        const v = (await q.query<Row>(`SELECT s.*, te.timezone, pay.id AS payment_id, pay.receipt_number, ${effectivePaymentStatusSql('pay')} AS payment_status, (SELECT x.stop_reason FROM csms_transactions x WHERE x.session_id=s.id AND x.stop_reason IS NOT NULL ORDER BY x.ended_at DESC NULLS LAST LIMIT 1) AS stop_reason FROM charging_sessions s JOIN sites st ON st.id=s.site_id LEFT JOIN territories te ON te.code=st.territory
          LEFT JOIN LATERAL (SELECT id, receipt_number, status, under_review_since FROM payments WHERE session_id=s.id ORDER BY created_at DESC LIMIT 1) pay ON true WHERE s.id=$1 AND s.user_id=$2`, [id, p.userId])).rows[0]; if (!v) return null;
        const back = (await q.query<{ asked: number; under: number; stuck: number }>(`SELECT count(*) FILTER (WHERE r.state='requested')::int AS asked, count(*) FILTER (WHERE r.state='approved' AND NOT x.stuck)::int AS under, count(*) FILTER (WHERE r.state='approved' AND x.stuck)::int AS stuck
          FROM refunds r, LATERAL (SELECT EXISTS (SELECT 1 FROM payment_operations o WHERE o.refund_id=r.id AND o.state='failed') AS stuck) x WHERE r.payment_id=$1`, [v.payment_id])).rows[0]!;
        const cases = (await q.query<{ open: number; done: number }>(`SELECT count(*) FILTER (WHERE state NOT IN ('resolved','closed'))::int AS open, count(*) FILTER (WHERE state IN ('resolved','closed'))::int AS done FROM support_cases WHERE session_id=$1 AND reporter_user_id=$2`, [id, p.userId])).rows[0]!;
        return { v, back, cases };
      });
      if (!r) return null;
      const { v, back, cases } = r, ref = `driver.session:${id}`, evidence = [ref], zone = s(v.timezone) ?? 'UTC', on = (t: unknown) => moment(t, zone), state = s(v.state), done = state === 'completed', c = course(v, on, now.getTime()), pay = payment((v.payment_status as string) ?? null, s(v.payment_method), v.gross_minor != null && Number(v.gross_minor) === 0);
      const statements: Draft[] = [], say = (slug: string, kind: Draft['kind'], text: string, source: string, uncertainty: string) => statements.push({ slug, kind, text, evidence, source, uncertainty });
      const RECORD = 'The record of your session.', METER = 'The meter of the charger, as it reported to Tropos.', PAID = 'What the wallet or the payment provider reported to Tropos.';
      say('value:session', 'observation', `${c.text}${v.simulated ? ' It is a simulated session: no car was charged, and no real money moved.' : ''}`, RECORD, 'Times are on the clock of the place.');
      const from = ms(v.started_at), start = v.meter_start_wh == null ? null : Number(v.meter_start_wh), last = v.meter_stop_wh ?? v.last_meter_wh, used = start == null || last == null ? null : Number(last) - start, final = v.meter_stop_wh != null;
      say('value:energy', 'observation', used == null ? state === 'failed' && from == null && !s(v.failure_reason)?.startsWith('start not confirmed') ? 'Charging did not begin, so no energy was counted for it.' : `How much energy went into the car is not known: ${state === 'failed' ? 'the charger reported no reading of its meter for this session' : 'the charger has not reported a reading of its meter yet'}. That is not the same as none.`
        : `The meter of the charger counted ${kwh(used)}${final ? ' from the start to the end' : ` up to its last reading, of ${on(v.last_meter_at)}. That is not the final figure`}.${done ? ' The amount on this page was worked out from it, with the terms that applied when the session began.' : ''}`, METER, 'What the car shows can differ: a part of the energy is lost between the charger and the battery.');
      if (c.ended) say('value:ended', 'observation', c.ended, RECORD, 'The charger reports that a session ended, and not always why.');
      say('value:payment', 'observation', done ? pay.text : state === 'failed' ? (v.payment_status == null ? 'No payment is recorded for it.' : pay.text) : 'No payment has been taken for it. That happens when the session has been completed.', PAID, 'Tropos knows what was reported to it, and not what a bank shows.');
      if (done) say('value:receipt', 'observation', v.receipt_number && v.payment_status !== 'under_review' ? 'There is a receipt for it, because the payment is confirmed.' : v.payment_status === 'captured' ? 'The payment is confirmed, but no receipt is recorded for it.' : 'There is no receipt for it, because a receipt says that a payment was taken, and that is not confirmed.', PAID, 'A receipt is issued only for a confirmed payment.');
      if (cases.open + cases.done) say('value:reported', 'observation', `You reported ${many(cases.open + cases.done, 'problem')} with this session: ${cases.open ? `${cases.open} still open${cases.done ? `, ${cases.done} closed` : ''}` : 'closed'}.`, 'Your own reports.', 'What the operator does with it is shown with the report.');

      if (c.open) say('open:session', 'observation', `Still open. ${c.open}`, RECORD, 'Nothing more is recorded.');
      if (done && pay.open) say('open:payment', 'observation', `Still open. ${pay.open}`, PAID, 'Nothing more is recorded.');
      if (back.asked) say('open:refund:asked', 'observation', 'Still open. A repayment was asked for, and nobody has decided about it yet.', PAID, 'Nothing more is recorded.');
      if (back.under) say('open:refund', 'observation', 'Still open. A repayment was approved, and the provider has not confirmed it yet.', PAID, 'Nothing more is recorded.');
      if (back.stuck) say('open:refund:stuck', 'observation', 'Still open. A repayment was approved, but Tropos could not get it carried out and does not try it again by itself. A person at the operator has to settle it.', PAID, 'Nothing more is recorded.');
      if (cases.open) say('open:reported', 'observation', `Still open. ${many(cases.open, 'report')} of yours about this session ${cases.open === 1 ? 'has' : 'have'} not been settled.`, 'Your own reports.', 'Nothing more is recorded.');
      const settled = !statements.some((x) => x.slug.startsWith('open:'));
      if (settled) say('value:settled', 'observation', done ? 'Nothing is open: the session is completed, and the state of its payment is settled.' : 'Nothing is open: the session is over, and no payment is recorded for it.', RECORD, 'Nothing more is recorded.');
      else if (!cases.open) say('check:report', 'check', 'If something here does not agree with what you saw, you can report it with "Report issue". The operator then looks at the records of the charger.', 'What a driver can do.', 'A suggestion. Nothing was sent.');

      const unknown = [...(done && !v.stop_requested_at && !STOPPED[s(v.stop_reason) ?? ''] ? ['Why the session ended.'] : []), 'What the car recorded: Tropos has only the meter of the charger.'];
      const about: EvidenceRef = { ref, product: 'driver', kind: 'session', entity: { kind: 'charging_session', id }, period: null, source: 'Your session, the meter of the charger, and what was reported about the payment.',
        freshness: { state: ['completed', 'failed'].includes(state) || freshMs(v, now.getTime()) || v.started_at == null ? 'current' : 'behind', asOf: now.toISOString(), text: `Read now. Times are on the clock of the place (${zone}).` }, validity: done ? 'valid' : 'not_proven', coverage: null, methodology: null,
        limitations: ['It explains what is recorded. It is no decision about the payment.'], link: null };
      return { about, statements, unknown, dataClass: 'customer' } satisfies Item;
    } };
}
