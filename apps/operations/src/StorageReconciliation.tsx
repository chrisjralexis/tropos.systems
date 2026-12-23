// C.9.6 §13 / §15.5: platform console for orphaned-object reconciliation, on Design System 2.0 components.
// The four states are kept visibly separate: discovery (dry run, nothing deleted) → review (candidate set saved for two
// hours) → approval by a SECOND platform administrator (with optional exclusions) → one confirmed execution whose
// per-key outcomes (deleted, kept after re-validation, excluded, already absent, ambiguous) are shown with the audit
// trail. C.9.6.1: candidates carry the object's identity (ETag or SHA-256, size); execution is refused on a store that
// cannot delete conditionally; an interrupted execution (lapsed lease) is recovered by inspection only, never resumed.
// Nothing is deleted on a schedule. A daily look that only counts and alerts can be switched on (C.10.6, B29). The console never shows file contents or names, only object keys.
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input, MetricCard, MetricGrid, Notice, Skeleton, fmtDate, type Tone } from '@tropos/ui-web';
import type { ConsoleProps } from './PlatformConsole';

type Candidate = { key: string; lastModified: string; ageHours: number; etag?: string; size?: number };
type Outcome = { key: string; outcome: 'deleted' | 'excluded' | 'kept' | 'already_absent' | 'ambiguous' | 'not_attempted' | 'absent_after_interruption' | 'present_after_interruption'; reason?: string };
type LedgerRow = { key: string; state: string; reason: string | null; updatedAt: string | null };
type Review = { id: string; store: string; minAgeHours: number; status: string; candidateCount: number; excludedKeys: string[]; summary: Record<string, number | boolean>;
  createdBy: string; createdAt: string | null; expiresAt: string | null; approvedBy: string | null; approvedAt: string | null; executedBy: string | null; executedAt: string | null;
  approvable: boolean; resultSummary: Record<string, number> | null; candidates?: Candidate[]; result?: Outcome[] | null;
  recoveredBy?: string | null; recoveredAt?: string | null; leaseUntil?: string | null; ledger?: LedgerRow[] };

type Nightly = { scheduled: boolean; last: { at: string; orphans: number; interruptedUploads: number; scanned: number } | null };
/** What the daily look says. It never deletes, and what it found is not a review. */
export function nightlyText(n: Nightly): string {
  const found = n.last && (n.last.orphans || n.last.interruptedUploads);
  const last = n.last ? ` Last look ${when(n.last.at)}: ${n.last.scanned} files, ${found ? `${n.last.orphans} without a record and ${n.last.interruptedUploads} interrupted upload(s). Run a dry run to see them` : 'each with its record'}.` : n.scheduled ? ' It has not run yet.' : '';
  return `${n.scheduled ? 'A daily look counts files without a record and alerts. It deletes nothing.' : 'The daily look is switched off: files without a record are found only by a dry run.'}${last}`;
}

const STATUS: Record<string, { tone: Tone; label: string }> = {
  open: { tone: 'info', label: 'Awaiting second approval' }, approved: { tone: 'pending', label: 'Approved · not executed' }, executing: { tone: 'pending', label: 'Executing' },
  executed: { tone: 'ok', label: 'Executed' }, cancelled: { tone: 'neutral', label: 'Cancelled' }, expired: { tone: 'neutral', label: 'Expired' }, interrupted: { tone: 'danger', label: 'Interrupted · recovery needed' },
};
const OUTCOME: Record<Outcome['outcome'], { tone: Tone; label: string }> = {
  deleted: { tone: 'ok', label: 'Deleted' }, kept: { tone: 'warn', label: 'Kept' }, excluded: { tone: 'neutral', label: 'Excluded' }, already_absent: { tone: 'info', label: 'Already absent' }, ambiguous: { tone: 'danger', label: 'Ambiguous' },
  not_attempted: { tone: 'neutral', label: 'Not attempted' }, absent_after_interruption: { tone: 'warn', label: 'Absent after interruption' }, present_after_interruption: { tone: 'warn', label: 'Present after interruption' },
};
const LEDGER: Record<string, { tone: Tone; label: string }> = { pending: { tone: 'neutral', label: 'Pending' }, deleting: { tone: 'pending', label: 'Deletion in progress' }, ...OUTCOME };
const when = (s: string | null | undefined) => fmtDate(s ?? null, { time: true, timeZone: 'America/Grenada' });
const err = (e: unknown) => (e as any)?.body?.error?.message ?? (e as any)?.message ?? 'Request failed';

export function StorageReconciliation({ client, toast, userId }: ConsoleProps) {
  const [list, setList] = useState<Review[] | null>(null);
  const [nightly, setNightly] = useState<Nightly | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [sel, setSel] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [minAge, setMinAge] = useState('24');
  const [exclude, setExclude] = useState<Set<string>>(new Set());
  const [confirmRun, setConfirmRun] = useState(false);
  const [confirmRecover, setConfirmRecover] = useState(false);

  const refresh = useCallback(async (keep?: string) => {
    try {
      const r = await client.request<{ data: Review[]; nightly?: Nightly }>('GET', '/v1/admin/storage/orphan-reviews');
      setList(r.data); setNightly(r.nightly ?? null); setLoadErr('');
      const id = keep ?? sel?.id;
      if (id) setSel(await client.request<Review>('GET', `/v1/admin/storage/orphan-reviews/${id}`));
    } catch (e) { setLoadErr(err(e)); }
  }, [client, sel?.id]);
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<unknown>, ok: string, keep?: string) => {
    setBusy(true);
    try { const r = await fn() as { note?: string }; toast(r?.note ?? ok); await refresh(keep); } catch (e) { toast(err(e), 'warn'); } finally { setBusy(false); }
  };
  const dryRun = () => act(async () => {
    const r = await client.request<{ reviewId: string; note: string }>('POST', '/v1/admin/storage/orphans', { minAgeHours: Math.max(1, Number(minAge) || 24) });
    setExclude(new Set()); await refresh(r.reviewId); return r;
  }, 'Dry run complete.');

  if (loadErr && !list) return <Card title="Document storage reconciliation"><ErrorState detail={loadErr} onRetry={() => void refresh()} /></Card>;
  if (!list) return <Card title="Document storage reconciliation"><Skeleton height={18} width="50%" /><div style={{ height: 8 }} /><Skeleton /></Card>;

  const mine = sel ? sel.createdBy === userId : false;
  const open = sel?.status === 'open';
  return (
    <div className="tp-root tp-stack">
      <Card title="Document storage reconciliation" subtitle="Find stored files that no document refers to. Discovery never deletes; a second platform administrator approves a reviewed set before it can be executed once.">
        <div className="tp-stack">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ width: 200 }}><Field label="Minimum age (hours)" hint="24 or more to be approvable.">{(f) => <Input id={f.id} type="number" min={1} value={minAge} onChange={(e) => setMinAge(e.target.value)} />}</Field></div>
            <Button variant="primary" loading={busy} onClick={() => void dryRun()}>Run dry run</Button>
          </div>
          <Notice tone="info">Never candidates: files referenced by any document (including deleted ones kept for audit), files claimed by an upload in progress, files younger than the minimum age, and keys that are not Tropos document keys. Nothing is deleted automatically.</Notice>
          {nightly ? <Notice tone={nightly.last && (nightly.last.orphans || nightly.last.interruptedUploads) ? 'warn' : 'info'}>{nightlyText(nightly)}</Notice> : null}
        </div>
      </Card>

      <Card title="Reviews" subtitle="The 20 most recent. A review expires two hours after discovery.">
        <DataTable rows={list} rowKey={(r) => r.id} caption="Orphan reconciliation reviews" empty={<EmptyState title="No reviews yet">Run a dry run to discover candidates.</EmptyState>}
          onRowClick={(r) => { setExclude(new Set(r.excludedKeys)); void refresh(r.id); }} selected={sel?.id}
          columns={[
            { id: 'created', header: 'Discovered', cell: (r) => when(r.createdAt), sort: (r) => r.createdAt },
            { id: 'status', header: 'Status', cell: (r) => <Badge tone={STATUS[r.status]?.tone ?? 'neutral'}>{STATUS[r.status]?.label ?? r.status}</Badge> },
            { id: 'cand', header: 'Candidates', numeric: true, cell: (r) => r.candidateCount },
            { id: 'age', header: 'Min. age', numeric: true, cell: (r) => `${r.minAgeHours} h` },
            { id: 'res', header: 'Outcome', cell: (r) => r.resultSummary ? Object.entries(r.resultSummary).map(([k, n]) => `${n} ${OUTCOME[k as Outcome['outcome']]?.label.toLowerCase() ?? k}`).join(' · ') : '—' },
          ]} />
      </Card>

      {sel ? (
        <Card title={`Review ${sel.id}`} subtitle={`${sel.store} store · discovered ${when(sel.createdAt)} by ${sel.createdBy === userId ? 'you' : sel.createdBy} · expires ${when(sel.expiresAt)}`}
          actions={<Badge tone={STATUS[sel.status]?.tone ?? 'neutral'}>{STATUS[sel.status]?.label ?? sel.status}</Badge>}>
          <div className="tp-stack">
            <MetricGrid label="Dry-run summary">
              <MetricCard label="Objects scanned" value={Number(sel.summary.scanned ?? 0)} />
              <MetricCard label="Referenced (protected)" value={Number(sel.summary.referenced ?? 0)} />
              <MetricCard label="Upload in progress" value={Number(sel.summary.uploadInProgress ?? 0)} />
              <MetricCard label="Interrupted uploads" value={Number(sel.summary.interruptedUploads ?? 0)} note="Resolve by hand; never deleted here." />
              <MetricCard label="Too recent" value={Number(sel.summary.tooRecent ?? 0)} />
              <MetricCard label="Candidates" value={sel.candidateCount} />
            </MetricGrid>
            {!sel.approvable ? <Notice tone="warn" title="Exploration only.">This dry run used a minimum age under 24 hours, so it cannot be approved. Run it again with 24 hours or more.</Notice> : null}
            {open && mine ? <Notice tone="info" title="Waiting for a second platform administrator.">You discovered this set, so another platform administrator must review and approve it.</Notice> : null}

            {sel.status === 'interrupted' ? <Notice tone="danger" title="This execution was interrupted.">Its lease lapsed before it finished. Recovery inspects each key whose deletion was in progress and records what it finds; it never deletes or resumes. Run a new dry run afterwards for anything that remains.</Notice> : null}
            {sel.recoveredAt ? <Notice tone="warn" title="Recovered after an interruption.">Recorded {when(sel.recoveredAt)} by {sel.recoveredBy}. Objects marked "present after interruption" or "not attempted" were not deleted.</Notice> : null}
            {sel.status === 'executing' || sel.status === 'interrupted' ? (
              <DataTable rows={sel.ledger ?? []} rowKey={(o) => o.key} caption="Ledger: per-key state recorded as the execution runs" pageSize={25}
                columns={[
                  { id: 'key', header: 'Object key', cell: (o) => <code>{o.key}</code>, sort: (o) => o.key },
                  { id: 'st', header: 'State', cell: (o) => <Badge tone={LEDGER[o.state]?.tone ?? 'neutral'}>{LEDGER[o.state]?.label ?? o.state}</Badge>, sort: (o) => o.state },
                  { id: 'why', header: 'Reason', cell: (o) => o.reason ?? '—' },
                ]} />
            ) : sel.result ? (
              <DataTable rows={sel.result} rowKey={(o) => o.key} caption="Execution outcome per object key" pageSize={25}
                columns={[
                  { id: 'key', header: 'Object key', cell: (o) => <code>{o.key}</code>, sort: (o) => o.key },
                  { id: 'out', header: 'Outcome', cell: (o) => <Badge tone={OUTCOME[o.outcome]?.tone ?? 'neutral'}>{OUTCOME[o.outcome]?.label ?? o.outcome}</Badge>, sort: (o) => o.outcome },
                  { id: 'why', header: 'Reason', cell: (o) => o.reason ?? '—' },
                ]} />
            ) : (sel.candidates?.length ? (
              <DataTable rows={sel.candidates} rowKey={(x) => x.key} caption={open && !mine ? 'Candidates — untick a key to exclude it from deletion' : 'Candidates'} pageSize={25}
                columns={[
                  ...(open && !mine ? [{ id: 'inc', header: 'Delete', cell: (x: Candidate) => <input type="checkbox" aria-label={`Include ${x.key}`} checked={!exclude.has(x.key)} onChange={(e) => setExclude((s) => { const n = new Set(s); if (e.target.checked) n.delete(x.key); else n.add(x.key); return n; })} style={{ width: 20, height: 20 }} /> }] : []),
                  { id: 'key', header: 'Object key', cell: (x) => <code>{x.key}</code>, sort: (x) => x.key },
                  { id: 'mod', header: 'Last modified', cell: (x) => when(x.lastModified), sort: (x) => x.lastModified },
                  { id: 'id', header: 'Identity', cell: (x) => x.etag ? <code title={x.etag}>{x.etag.slice(0, 12)}… · {x.size ?? '—'} B</code> : <Badge tone="warn">None · cannot be executed</Badge> },
                  { id: 'age', header: 'Age', numeric: true, cell: (x) => `${x.ageHours} h`, sort: (x) => x.ageHours },
                  ...(sel.excludedKeys.length ? [{ id: 'ex', header: 'Approval', cell: (x: Candidate) => sel.excludedKeys.includes(x.key) ? <Badge tone="neutral">Excluded</Badge> : <Badge tone="warn">Will be deleted</Badge> }] : []),
                ]} />
            ) : <EmptyState title="No candidates">Nothing qualifies as an orphan under these rules.</EmptyState>)}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {open && !mine && sel.approvable && sel.candidateCount > 0 ? <Button variant="primary" loading={busy} onClick={() => void act(() => client.request('POST', `/v1/admin/storage/orphan-reviews/${sel.id}/approve`, { excludeKeys: [...exclude] }), 'Approved.', sel.id)}>
                Approve {sel.candidateCount - exclude.size} for deletion{exclude.size ? ` (${exclude.size} excluded)` : ''}</Button> : null}
              {sel.status === 'approved' ? <Button variant="danger" loading={busy} onClick={() => setConfirmRun(true)}>Execute deletion…</Button> : null}
              {sel.status === 'interrupted' ? <Button variant="primary" loading={busy} onClick={() => setConfirmRecover(true)}>Record recovery…</Button> : null}
              {open || sel.status === 'approved' ? <Button variant="ghost" disabled={busy} onClick={() => void act(() => client.request('POST', `/v1/admin/storage/orphan-reviews/${sel.id}/cancel`), 'Cancelled.', sel.id)}>Cancel review</Button> : null}
            </div>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--tp-color-text-muted)' }}>
              Audit: discovered {when(sel.createdAt)} ({sel.createdBy}){sel.approvedAt ? ` · approved ${when(sel.approvedAt)} (${sel.approvedBy})` : ''}{sel.executedAt ? ` · executed ${when(sel.executedAt)} (${sel.executedBy})` : ''}{sel.recoveredAt ? ` · recovered ${when(sel.recoveredAt)} (${sel.recoveredBy})` : ''}. Every step is recorded in the audit log.
            </p>
          </div>
        </Card>) : null}

      {sel ? <ConfirmDialog open={confirmRun} busy={busy} title="Delete the approved objects?"
        consequence={`${sel.candidateCount - sel.excludedKeys.length} object(s) will be re-checked one by one and deleted only if still unreferenced, unclaimed and unchanged since review (same content identity). Each step is written to the ledger before the store is called. Deletion cannot be undone; restore from the storage backup if needed. The review runs once.`}
        confirmLabel="Execute deletion" onCancel={() => setConfirmRun(false)}
        onConfirm={() => { setConfirmRun(false); void act(() => client.request('POST', `/v1/admin/storage/orphan-reviews/${sel.id}/execute`, { confirm: 'delete-orphans' }), 'Executed.', sel.id); }} /> : null}
      {sel ? <ConfirmDialog open={confirmRecover} busy={busy} title="Record the state of this interrupted execution?"
        consequence="Keys not reached are marked not attempted. Each key whose deletion was in progress is checked in the store and recorded as absent or present. Nothing is deleted and the execution is not resumed; the review is then closed."
        confirmLabel="Record recovery" onCancel={() => setConfirmRecover(false)}
        onConfirm={() => { setConfirmRecover(false); void act(() => client.request('POST', `/v1/admin/storage/orphan-reviews/${sel.id}/recover`, { confirm: 'recover-interrupted' }), 'Recovered.', sel.id); }} /> : null}
    </div>
  );
}
