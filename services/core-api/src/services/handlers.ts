// Job handlers run by the engine. Each is idempotent: a retry after a partial failure is safe.
import type { Deps } from '../modules/common';
import type { JobHandler } from './jobs';
import { runMonitor } from './monitor';
import { runEdgeMonitor } from './edge-monitor';
import { retentionSweep } from '../modules/privacy';
import { generateMaintenance, runScheduledReports } from '../modules/maintenance';
import { deliverPush } from '../modules/driver';
import { deliverMessage, purgeExpiredSecrets } from './messages';
import { reconcile } from '../modules/payments';
import { pollConnections } from './energy-connectors';
import { sealAudit } from './security';
import { scanDocument } from '../modules/assets';
import { flagStaleCsmsTransactions, timeOutCommands } from './csms';
import { measureUsage } from '../modules/saas';
import { nightlyStorageLook } from '../modules/storage-reconcile';

export function jobHandlers(deps: Deps, extra: Record<string, JobHandler> = {}): Record<string, JobHandler> {
  return {
    'monitor.check': async () => { await runMonitor(deps); },
    'edge.monitor': async () => { await runEdgeMonitor(deps); },
    'retention.sweep': async () => { await retentionSweep(deps); await purgeExpiredSecrets(deps.db, deps.now()); },
    'maintenance.generate': async () => { await generateMaintenance(deps); },
    'reports.scheduled': async () => { await runScheduledReports(deps); },
    // Reconcile yesterday (UTC) once the provider's settlement report is final; mismatches alert.
    'payments.reconcile': async (payload) => {
      const date = (payload as { date?: string }).date ?? new Date(deps.now().getTime() - 86_400_000).toISOString().slice(0, 10);
      const r = await reconcile(deps, date);
      if (!r.balanced) deps.alerts.alert(`payments.reconcile.${date}`, `Payment reconciliation for ${date} is unbalanced`, { missingAtProvider: r.missingAtProvider.length, missingInTropos: r.missingInTropos.length, amountMismatches: r.amountMismatches.length, refundMismatches: r.refundMismatches.length });
    },
    'energy.poll': async () => { await pollConnections(deps); },
    'storage.look': async () => { await nightlyStorageLook(deps); }, // B29: reports, never deletes
    'audit.seal': async () => { await sealAudit(deps); },
    'saas.usage': async () => { await measureUsage(deps); },
    'commands.timeout': async () => { const n = await timeOutCommands(deps); if (n) deps.alerts.alert('commands.timeout', `${n} charger command(s) timed out without acknowledgement (not retried)`, { count: n }); },
    'csms.stale': async () => { const n = await flagStaleCsmsTransactions(deps); if (n) deps.alerts.alert('csms.stale', `${n} open charger transaction(s) silent for 6 h`, { count: n }); },
    'documents.scan': async (payload) => { const r = await scanDocument(deps, String((payload as { id: string }).id)); if (r.state === 'quarantined') throw new Error('scanner still unavailable'); },
    'notify.push': async (payload) => { await deliverPush(deps, payload); },
    // C.7.3: transactional messages (outbox); payload is only the message id.
    // C.9.0: AI reservations that never settled become `unknown` (still counted) for an administrator to resolve.
    'ai.sweep': async () => { const n = await deps.ai.sweepAbandoned(); if (n) deps.alerts.alert('ai.sweep', `${n} AI request(s) never settled; review them in the platform console`, { count: n }); },
    'message.send': async (payload) => { await deliverMessage(deps, String((payload as { messageId: string }).messageId)); },
    ...extra,
  };
}
