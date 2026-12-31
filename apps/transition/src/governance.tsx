// C.9.6.1 (package E): governance workspace views (periods, approvals, quality, register, NDC, submissions, review,
// methodology, reports), moved unchanged out of TransitionApp.tsx.
import { useEffect, useState } from 'react';
import { TroposApiError } from '@tropos/api-client';
import { endOfList, PERIOD_QUESTIONS, technologyLabel, todayHere } from '@tropos/shared';
import { AskEvidence, chooseAgain, fileText, fmtDate, useAsk, type EvidenceAnswer } from '@tropos/ui-web';
import { PERIOD_RE, toGo } from './state';
import { ROWS_AT_ONCE, submissionColumns } from './submission-rows';
import { API, errText, n, useLoad, Pending, type Client, Status, Coverage, MethodLink, Basis } from './ui';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function ReportingPeriods({ client, code, notify, canRecord }: { client: Client; code: string; notify: (m: string, t?: 'ok' | 'warn') => void; canRecord: boolean }) {
  const c = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/reporting-convention`), [code]);
  const fy = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/fiscal-years?metric=generation_mwh`), [code]);
  const [f, setF] = useState({ start: 4, rule: 'span', ref: '', note: '', confirm: false });
  if (!c.data) return <section className="card"><Pending s={c} what="reporting periods" /></section>;
  const cur = c.data.current;
  const record = async () => {
    try {
      const r: any = await client.request('POST', `/v1/transition/jurisdictions/${code}/reporting-convention`, { fiscalYearStartMonth: f.start, labelRule: f.start === 1 ? 'start_year' : f.rule, authorityReference: f.ref, note: f.note || undefined, confirm: true });
      notify(r.unchanged ? 'That is already the convention in force; nothing changed.' : `Recorded as version ${r.version}. Published releases are unchanged.`);
      c.reload(); fy.reload(); setF({ ...f, confirm: false });
    } catch (e) { notify(errText(e), 'warn'); }
  };
  const v = (x: number | null) => (x == null ? '—' : x.toLocaleString('en-GB', { maximumFractionDigits: 1 }));
  return (
    <section className="card" aria-label="Reporting periods"><h2>Reporting periods</h2>
      <p className="sub">{cur.source === 'default_calendar'
        ? 'Calendar years (January to December). This is the default: no fiscal-year convention has been recorded for this jurisdiction.'
        : <>Fiscal year starting in {MONTHS[cur.fiscalYearStartMonth - 1]} (version {cur.version}), recorded under “{cur.authorityReference}”.</>} {c.data.rule}</p>
      {c.data.history.length > 1 ? <p className="sub">Earlier conventions: {c.data.history.filter((h: any) => h.status === 'superseded').map((h: any) => `v${h.version} (${MONTHS[h.fiscalYearStartMonth - 1]} start)`).join(', ')}.</p> : null}
      {fy.data ? (
        <div className="table-scroll" tabIndex={0}><table><caption className="sub">Electricity generation (MWh) by {cur.source === 'default_calendar' ? 'calendar' : 'fiscal'} year, derived from published monthly data</caption>
          <thead><tr><th>Year</th><th>Months</th><th>Technology totals</th><th>Change on previous year</th></tr></thead>
          <tbody>{fy.data.fiscalYears.length ? fy.data.fiscalYears.map((y: any) => (
            <tr key={y.label}><td>{y.label}{y.complete ? null : <> <span className="pill warn">{y.monthsInProgress ? 'IN PROGRESS' : 'PARTIAL'}</span></>}</td>
              <td className="sub">{y.from} to {y.to}{y.partialReason ? <div>{y.partialReason}</div> : null}</td>
              <td><dl className="tech-list">{y.byTechnology.map((t: any) => <div key={t.technology}><dt>{technologyLabel(t.technology)} <span className="mono sub" title="Identifier in data files and exports">{t.technology}</span></dt>
                <dd>{t.value == null ? <span className="sub">— ({t.monthsComplete} of 12 months reported)</span> : <span className="mono">{v(t.value)}</span>}</dd></div>)}</dl></td>
              <td>{y.byTechnology.some((t: any) => t.previous.comparable)
                ? y.byTechnology.map((t: any) => <div key={t.technology}>{technologyLabel(t.technology)}: {t.previous.comparable ? <span className="mono">{`${t.previous.change > 0 ? '+' : ''}${v(t.previous.change)}`} vs {t.previous.label}</span> : <span className="sub">not comparable</span>}</div>)
                : <span className="sub">Not comparable: {y.byTechnology.length ? 'neither year has complete data for any technology' : 'no data'}. Changes are shown only between complete years.</span>}</td></tr>
          )) : <tr><td colSpan={4} className="sub">No published monthly data yet.</td></tr>}</tbody></table></div>
      ) : <Pending s={fy} what="fiscal-year view" />}
      {canRecord ? (
        <details style={{ marginTop: 10 }}><summary>Record this institution's reporting convention</summary>
          <p className="sub">Record only a convention the institution has actually adopted, with its reference. Tropos does not choose one. Each change is kept as a new version; published releases are never edited.</p>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label>Year starts in<select value={f.start} onChange={(e) => setF({ ...f, start: Number(e.target.value) })}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
            {f.start !== 1 ? <label>Named by<select value={f.rule} onChange={(e) => setF({ ...f, rule: e.target.value })}><option value="span">Both years (FY2026/27)</option><option value="start_year">Starting year (FY2026)</option><option value="end_year">Ending year (FY2027)</option></select></label> : null}
            <label>Authority reference<input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} placeholder="e.g. decision or circular number" /></label>
            <label>Note<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
            <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.checked })} /> The institution has adopted this convention</label>
            <button onClick={record} disabled={f.ref.trim().length < 5 || !f.confirm}>Record convention</button>
          </div>
        </details>) : null}
    </section>
  );
}

export function Approvals({ client, code, notify }: { client: Client; code: string; notify: (m: string, t?: 'ok' | 'warn') => void }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/methods`), [code]);
  const [f, setF] = useState({ key: 're_supply_share@1.0', institution: '', reference: '', evidenceRef: '', decidedOn: '', effectiveFrom: '' });
  if (!d.data) return <section className="card"><Pending s={d} what="approvals" /></section>;
  const x = d.data;
  const propose = async () => {
    const sub = x.subjects.find((s: any) => `${s.subject}@${s.version}` === f.key);
    try { const r: any = await client.request('POST', `/v1/transition/jurisdictions/${code}/method-decisions`, { subjectKind: sub.kind, subject: sub.subject, version: sub.version, decision: 'approved',
      institution: f.institution, reference: f.reference, evidenceRef: f.evidenceRef || undefined, decidedOn: f.decidedOn, effectiveFrom: f.effectiveFrom });
      notify(`Recorded as decision ${r.id}; it takes effect only when another publisher confirms it.`); d.reload(); } catch (e) { notify(errText(e), 'warn'); }
  };
  const confirm = async (id: number) => { try { await client.request('POST', `/v1/transition/method-decisions/${id}/confirm`); notify(`Decision ${id} confirmed.`); d.reload(); } catch (e) { notify(errText(e), 'warn'); } };
  return (
    <section className="card"><h2>Approvals in this jurisdiction</h2>
      <p className="sub">{x.note}{x.demonstration ? ' This is a demonstration jurisdiction: every decision here is SYNTHETIC.' : ''}</p>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Definition or factor</th><th>Global status</th><th>Here ({x.period})</th></tr></thead>
        <tbody>{x.subjects.filter((s: any) => s.globalStatus !== 'retired').map((s: any) => <tr key={`${s.subject}@${s.version}`}><td className="mono">{s.subject}@{s.version}</td><td>{s.globalStatus}</td>
          <td>{s.approval.status === 'approved' ? <><span className="pill ok">APPROVED</span> {s.approval.institution} · {s.approval.reference} · {s.approval.decidedOn}{s.approval.synthetic ? <> <span className="pill warn">SYNTHETIC</span></> : null}</> : <span className="pill">{s.approval.status.replace('_', ' ').toUpperCase()}</span>}</td></tr>)}</tbody></table></div>
      <h3 style={{ fontSize: 14 }}>Decision record (append-only)</h3>
      {x.decisions.length === 0 ? <p className="sub">No decisions recorded.</p> : (
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>#</th><th>Subject</th><th>Decision</th><th>Institution · reference</th><th>Effective</th><th>State</th></tr></thead>
          <tbody>{x.decisions.map((r: any) => <tr key={r.id}><td>{r.id}</td><td className="mono">{r.subject}@{r.version}</td><td>{r.decision}{r.synthetic ? ' (synthetic)' : ''}</td><td>{r.institution} · {r.reference}{r.evidenceRef ? <div className="sub">{r.evidenceRef}</div> : null}</td>
            <td>{r.effectiveFrom}{r.effectiveTo ? ` to ${r.effectiveTo}` : ' onwards'}</td>
            <td>{r.state === 'confirmed' ? 'confirmed' : x.canConfirm && !r.proposedByYou ? <button onClick={() => confirm(r.id)}>Confirm</button> : 'awaiting confirmation by another publisher'}</td></tr>)}</tbody></table></div>
      )}
      {x.canPropose ? (
        <details style={{ marginTop: 10 }}><summary>Record an institution's approval</summary>
          <p className="sub">Record only a decision the institution has actually taken, with its reference. It takes effect when a different publisher confirms it.</p>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label>Definition<select value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })}>{x.subjects.filter((s: any) => s.globalStatus !== 'retired').map((s: any) => <option key={`${s.subject}@${s.version}`}>{s.subject}@{s.version}</option>)}</select></label>
            <label>Institution<input value={f.institution} onChange={(e) => setF({ ...f, institution: e.target.value })} /></label>
            <label>Reference<input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></label>
            <label>Evidence<input value={f.evidenceRef} onChange={(e) => setF({ ...f, evidenceRef: e.target.value })} /></label>
            <label>Decided on<input type="date" value={f.decidedOn} onChange={(e) => setF({ ...f, decidedOn: e.target.value })} /></label>
            <label>Effective from<input value={f.effectiveFrom} onChange={(e) => setF({ ...f, effectiveFrom: e.target.value })} placeholder="YYYY" size={6} /></label>
            <button onClick={propose} disabled={f.institution.length < 3 || f.reference.length < 2 || !f.decidedOn || !PERIOD_RE.test(f.effectiveFrom)}>Record</button>
          </div>
        </details>) : null}
    </section>
  );
}

export function Quality({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/quality`), [code]);
  if (!d.data) return <section className="card"><Pending s={d} what="data quality" /></section>;
  const x = d.data, s = x.summary;
  const overdue = x.datasets.filter((r: any) => r.overdue);
  return (
    <>
      <section className="card"><h2>National data quality · as of {x.asOf}</h2><Basis b={x.dataBasis} />
        <div className="grid" style={{ marginTop: 10 }}>
          {[['Overdue datasets', s.overdue], ['Awaiting review', s.awaitingReview], ['Coverage gaps', s.coverageGaps], ['Revisions', s.revisions], ['Definitions approved here', `${s.methodsApproved} of ${s.methodsTotal}`]].map(([l, v]) => (
            <div key={l as string} className="card tile"><div className="l">{l}</div><div className="v">{v}</div></div>))}
        </div>
        <p className="sub">{x.deadlinesNote}</p>
      </section>
      <AskEvidence key={code} level={2} title="What is incomplete, and what can be compared?" intro="From the data shown on this page. No figure is given, and no other country is read." questions={PERIOD_QUESTIONS} failed={errText}
        ask={(question) => client.request<EvidenceAnswer>('POST', `/v1/intelligence/evidence/transition.periods:${code}/ask`, { question })} />
      <section className="card"><h2>Expected datasets</h2>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Dataset</th><th>Period</th><th>Due by</th><th>State</th></tr></thead>
          <tbody>{[...overdue, ...x.datasets.filter((r: any) => !r.overdue && r.state !== 'published').slice(0, 10)].map((r: any) => <tr key={`${r.kind}${r.period}`}><td>{r.kind}</td><td>{r.period}</td><td>{r.dueBy}</td><td>{r.overdue ? <span className="pill warn">OVERDUE</span> : null} {r.state}</td></tr>)}</tbody></table></div>
        <p className="sub">{x.datasets.filter((r: any) => r.state === 'published').length} expected dataset(s) are published.</p>
      </section>
      <section className="card"><h2>Coverage gaps and unavailable indicators</h2>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Period</th><th>Indicator</th><th>Coverage</th><th>Why</th></tr></thead>
          <tbody>{x.coverageGaps.map((g: any, i: number) => <tr key={i}><td>{g.period}</td><td className="mono">{g.indicator}</td><td><Coverage c={g.level} /></td><td className="sub">{g.reason}</td></tr>)}</tbody></table></div>
        {x.unavailableIndicators.period ? <p className="sub">Latest complete year {x.unavailableIndicators.period}: {x.unavailableIndicators.indicators.length ? x.unavailableIndicators.indicators.map((i: any) => i.indicator).join(', ') + ' unavailable' : 'every indicator available'}.</p> : null}
      </section>
      <section className="card"><h2>Awaiting review, revisions and stated uncertainty</h2>
        <p className="sub">{x.awaitingReview.length ? `${x.awaitingReview.length} dataset(s) awaiting review: ${x.awaitingReview.map((r: any) => r.title).join('; ')}` : 'Nothing awaiting review that your role can see.'}</p>
        <p className="sub">{x.revisions.length} revision(s): {x.revisions.map((r: any) => `${r.kind} ${r.period} v${r.version} (${r.state})`).join(', ') || 'none'}.</p>
        <p className="sub">Latest month {x.uncertainty.period ?? '—'}: {x.uncertainty.withStatedUncertainty} of {x.uncertainty.values} values have stated uncertainty; {x.uncertainty.withConfidence} state a confidence; {x.uncertainty.verified} are third-party verified.</p>
      </section>
    </>
  );
}

export function Register({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/register`), [code]);
  if (!d.data) return <Pending s={d} what="this section" />;
  const t = d.data.totals;
  return (
    <section className="card">
      <h2>National renewable energy register</h2><Basis b={d.data.dataBasis} />
      <div className="grid" style={{ margin: '12px 0' }}>
        <div className="card tile"><div className="l">Commissioned (operational)</div><div className="v">{n(t.commissioned.acMw, 'MW AC')}</div><div className="sub">{n(t.commissioned.dcMwp, 'MWp DC')} · storage {n(t.commissioned.storageMw, 'MW')} / {n(t.commissioned.storageMwh, 'MWh')}</div></div>
        <div className="card tile"><div className="l">Pipeline (planned, under construction)</div><div className="v">{n(t.pipeline.acMw, 'MW AC')}</div><div className="sub">{n(t.pipeline.dcMwp, 'MWp DC')} · storage {n(t.pipeline.storageMw, 'MW')} / {n(t.pipeline.storageMwh, 'MWh')}</div></div>
      </div>
      <p className="sub">{t.note}{t.commissioned.withoutAcMw || t.pipeline.withoutAcMw ? ` The MW AC are of the projects that state them: ${t.commissioned.withoutAcMw} commissioned and ${t.pipeline.withoutAcMw} in the pipeline do not, and are not counted as zero.` : ''}</p>
      <h3 style={{ fontSize: 14 }}>By stage</h3>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Stage</th><th className="num">Projects</th><th className="num">MW AC</th><th className="num">MWp DC</th><th className="num">Storage MW / MWh</th></tr></thead>
        <tbody>{d.data.stages.map((x: any) => <tr key={x.stage}><td>{x.stage.replace(/_/g, ' ')}</td><td className="num">{x.projects}</td><td className="num">{n(x.acMw)}</td><td className="num">{n(x.dcMwp)}</td><td className="num">{x.storageMw == null ? '—' : `${x.storageMw} / ${n(x.storageMwh)}`}</td></tr>)}</tbody></table></div>
      {d.data.pipelineScenario?.baseline ? (
        <div className="card" style={{ margin: '12px 0', borderStyle: 'dashed' }} role="note" aria-label="Pipeline scenario">
          <b>{d.data.pipelineScenario.label}</b>
          <div className="sub">Baseline {d.data.pipelineScenario.baseline.period}: renewable capacity share {d.data.pipelineScenario.baseline.share} % ({n(d.data.pipelineScenario.baseline.reMw)} of {n(d.data.pipelineScenario.baseline.totalMw)} MW AC, operational).{d.data.pipelineScenario.target ? ` Target ${d.data.pipelineScenario.target.code}: ${d.data.pipelineScenario.target.value} ${d.data.pipelineScenario.target.unit} by ${d.data.pipelineScenario.target.year}.` : ''}</div>
          <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Year</th><th className="num">Renewable MW added (cumulative, if built as planned)</th><th className="num">Projected renewable capacity share</th></tr></thead>
            <tbody>{d.data.pipelineScenario.steps.map((x: any) => <tr key={x.year}><td>{x.year}</td><td className="num">{x.addedReMw}</td><td className="num">{x.projectedReCapacityShare} % <span className="pill warn">PROJECTION</span></td></tr>)}</tbody></table></div>
          <ul className="sub">{d.data.pipelineScenario.assumptions.map((a: string) => <li key={a}>{a}</li>)}</ul>
        </div>) : null}
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Project</th><th>System</th><th>Technology</th><th>Segment</th><th>Status</th><th className="num">MW AC</th><th className="num">MWp DC</th><th className="num">Storage MW / MWh</th><th>Year</th><th>Data</th></tr></thead>
        <tbody>{d.data.projects.map((p: any, i: number) => <tr key={i}><td>{p.name}</td><td>{p.systemId}</td><td>{p.technology}</td><td>{p.segment.replace(/_/g, ' ')}</td><td>{p.status.replace(/_/g, ' ')}{p.plannedCommissioning ? <div className="sub">planned {p.plannedCommissioning}</div> : null}{p.responsibleOrg ? <div className="sub">{p.responsibleOrg}</div> : null}{p.milestones?.length ? <div className="sub">{p.milestones.map((m: any) => `${m.name} ${m.period} (${m.status})`).join('; ')}</div> : null}</td><td className="num">{n(p.acMw)}</td><td className="num">{n(p.dcMwp)}</td><td className="num">{p.storageMw == null ? '—' : `${p.storageMw} / ${n(p.storageMwh)}`}</td><td>{p.commissionedYear ?? '—'}</td><td><Status s={p.dataStatus} /></td></tr>)}</tbody></table></div>
    </section>
  );
}

export function Ndc({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/ndc`), [code]);
  if (!d.data) return <Pending s={d} what="this section" />;
  return (
    <section className="card">
      <h2>NDC tracker</h2><Basis b={d.data.dataBasis} />
      <p className="sub">Energy-sector indicators are shown against energy targets only. Economy-wide progress requires the national greenhouse-gas inventory and is never inferred here.</p>
      <div className="table-scroll" tabIndex={0}><table className="wide"><thead><tr><th>Code</th><th>Target</th><th>Scope</th><th>Baseline → target</th><th>Latest comparable value (calculated)</th><th>Gap · progress</th><th>Implementation (declared by the institution)</th></tr></thead>
        <tbody>{d.data.targets.map((t: any) => (
          <tr key={t.code}><td className="mono">{t.code}</td><td>{t.description}<div className="sub">{t.ndcVersion} · {t.conditionality} · {t.responsibleAgency ?? '—'}{t.evidenceRef ? ` · evidence: ${t.evidenceRef}` : ''}</div></td><td>{t.scope.replace(/_/g, ' ')}</td>
            <td>{t.baselineYear ?? '—'}{t.baselineValue != null ? ` (${n(t.baselineValue)}${t.target?.unit === '%' ? ' %' : ''})` : ''} → {t.targetYear}{t.target ? `: ${n(t.target.value)} ${t.target.unit}` : ''}{t.direction ? <div className="sub">{t.direction}</div> : null}</td>
            <td>{t.progress.assessed ? <><b>{n(t.progress.value)} {t.progress.unit}</b> <span className="sub">({t.progress.period})</span> <Status s={t.progress.inputStatus} /> <Coverage c={t.progress.coverage} /><div><MethodLink m={t.progress.method} /></div>
              {t.progress.laterUnavailable ? <div className="sub">{t.progress.laterUnavailable.period}: unavailable ({t.progress.laterUnavailable.reason})</div> : null}</> : <span className="sub">{t.progress.reason ?? t.progress.note}</span>}</td>
            <td>{t.progress.gap != null ? <>{toGo(t.progress)}{t.progress.progressPct != null ? <div className="sub">{n(t.progress.progressPct)} % of the way from the {t.progress.baseline?.source === "observed" ? "observed" : "declared"} baseline{t.progress.baseline?.note ? ` (${t.progress.baseline.note})` : ""}</div> : null}</> : '—'}</td>
            <td>{t.implementationStatus.replace(/_/g, ' ')}<div className="sub">declared, not calculated</div>
              {t.actions?.length ? <div className="sub">Actions: {t.actions.map((a: any) => `${a.title} (${a.status.replace(/_/g, ' ')}, declared)`).join('; ')}</div> : null}</td></tr>))}</tbody></table></div>
      <h3 style={{ fontSize: 14 }}>Trajectories, interim milestones and projections</h3>
      <div className="table-scroll" tabIndex={0}><table className="wide"><thead><tr><th>Target</th><th>Observed (complete years)</th><th>Year to date (not comparable)</th><th>Interim milestones (declared)</th><th>Projections (scenarios, not observations)</th><th>Contributions</th></tr></thead>
        <tbody>{d.data.targets.filter((t: any) => t.group === 'energy_and_transport').map((t: any) => { const tr = t.progress?.trajectory ?? [];
          return <tr key={t.code}><td className="mono">{t.code}</td>
            <td>{tr.filter((x: any) => x.kind === 'observed_complete_year').map((x: any) => `${x.period}: ${n(x.value)}`).join(' · ') || '—'}</td>
            <td>{tr.filter((x: any) => x.kind === 'observed_year_to_date').map((x: any) => `${x.period}: ${n(x.value)}`).join(' · ') || '—'}</td>
            <td>{(t.milestones ?? []).map((m: any) => `${m.period}: ${n(m.value)} ${m.unit}`).join(' · ') || '—'}</td>
            <td>{(t.projections ?? []).map((m: any) => `${m.period}: ${n(m.value)} ${m.unit} (${m.scenario})`).join(' · ') || '—'}</td>
            <td>{(t.contributions ?? []).map((m: any) => `${m.title}: ${n(m.value)} ${m.unit ?? ''} (${m.status.replace(/_/g, ' ')})`).join(' · ') || '—'}</td></tr>; })}</tbody></table></div>
      <p className="sub">Economy-wide and other-sector commitments are listed above but tracked separately: they need the national greenhouse-gas inventory.</p>
      {d.data.policy ? (<>
        <h3 style={{ fontSize: 14 }}>Policies, deadlines and actions {d.data.policy.dataset.synthetic ? <span className="pill warn">SYNTHETIC</span> : null}</h3>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Type</th><th>Title</th><th>Version or date</th><th>Status (declared)</th><th>Responsible</th></tr></thead>
          <tbody>{[...d.data.policy.policies, ...d.data.policy.deadlines, ...d.data.policy.actions].map((x: any) => <tr key={`${x.type}${x.ref}`}><td>{x.type}</td><td>{x.title}</td><td>{[x.policyVersion ? `v${x.policyVersion}` : '', x.date ? fmtDate(x.date, { timeZone: 'UTC' }) : ''].filter(Boolean).join(', ')}</td>
            <td>{x.status.replace(/_/g, ' ')}{x.overdue ? <> <span className="pill warn">OVERDUE</span></> : null}</td><td>{x.responsible ?? '—'}</td></tr>)}</tbody></table></div>
        <p className="sub">Observations are {d.data.policy.distinctions.observations}; projections are {d.data.policy.distinctions.projections}; {d.data.policy.distinctions.declaredStatus}.</p>
      </>) : null}
    </section>
  );
}


export const SCOPES: [string, string, string][] = [['generation', 'generation', 'Generation by technology + diesel fuel'], ['imports_exports', 'generation', 'Imports and exports (generation dataset)'],
  ['capacity', 'capacity', 'Installed capacity and storage'], ['ev', 'ev', 'Electric vehicle registrations'], ['projects', 'projects', 'Renewable project register'], ['ndc', 'ndc', 'NDC targets'],
  ['policy', 'policy', 'Policy workspace: milestones, actions, deadlines, policies, projections']];

/** Somebody still has to decide about it. */
const WAITING = ['validated', 'reviewed', 'approved'];

/** Guided submission (Phase 6.2 §8): choose → template → file → check (nothing stored) → submit. */
export function Submissions({ client, j, canSubmit, notify }: { client: Client; j: { code: string; agencyId: string; agency: string }; canSubmit: boolean; notify: (m: string, t?: 'ok' | 'warn') => void }) {
  const list = useLoad<any>(() => client.request('GET', `/v1/transition/submissions?jurisdiction=${j.code}`), [j.code]), all: any[] = list.data?.data ?? [];
  const [scope, setScope] = useState('generation');
  const kind = SCOPES.find((x) => x[0] === scope)![1];
  const [f, setF] = useState({ period: String(Number(todayHere().slice(0, 4)) - 1), title: '', sourceStatement: '', csv: '', synthetic: true });
  const [issues, setIssues] = useState<{ line: number; message: string; guidance?: string | null }[] | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const change = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setPreview(null); setIssues(null); };
  const template = async () => {
    try {
      const text: any = await client.request('GET', `/v1/transition/jurisdictions/${j.code}/templates/${scope}?period=${f.period}`);
      const url = URL.createObjectURL(new Blob([String(text)], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = `tropos-${j.code}-${scope}-${f.period}-template.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (!f.csv) change({ csv: String(text) });
    } catch (e) { notify(errText(e), 'warn'); }
  };
  const upload = async (file: File | undefined) => { if (file) change({ csv: await fileText(file) }); };
  const check = async () => {
    setBusy(true);
    try { const r: any = await client.request('POST', '/v1/transition/submissions/preview', { jurisdiction: j.code, kind, period: f.period, csv: f.csv, synthetic: f.synthetic }); setPreview(r); setIssues(r.issues.length ? r.issues : null); }
    catch (e) { notify(errText(e), 'warn'); } finally { setBusy(false); }
  };
  const submit = async () => {
    setBusy(true); setIssues(null);
    try { const r: any = await client.request('POST', '/v1/transition/submissions', { ...f, kind, jurisdiction: j.code, agencyId: j.agencyId }); notify(`Submitted and validated (version ${r.version}, ${r.rows} rows). It now waits for review.`); setPreview(null); list.reload(); }
    catch (e) { if (e instanceof TroposApiError && (e.details as any)?.issues) setIssues((e.details as any).issues); else notify(errText(e), 'warn'); }
    finally { setBusy(false); }
  };
  const step = (n: number, t: string) => <h3 style={{ fontSize: 14, margin: '14px 0 6px' }}><span className="pill">{n}</span> {t}</h3>;
  return (
    <>
      {canSubmit ? (
        <section className="card" aria-labelledby="sub-h">
          <h2 id="sub-h">New submission · {j.agency}</h2>
          <p className="sub">Nothing is stored until step 5. Declare every row: a value, <span className="mono">0</span> for a confirmed zero, <span className="mono">unavailable</span> (with a reason if you can), or coverage <span className="mono">not_applicable</span> where the technology does not exist in that system. Missing data is never zero, and nothing is marked not applicable for you.</p>
          {step(1, 'Choose the dataset and period')}
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label>Dataset<select value={scope} onChange={(e) => { setScope(e.target.value); change({ csv: '' }); }}>{SCOPES.map(([k, , l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Period (YYYY or YYYY-MM)<input value={f.period} onChange={(e) => change({ period: e.target.value })} size={8} aria-invalid={!PERIOD_RE.test(f.period)} /></label>
          </div>
          {step(2, 'Get the template for this country\'s electricity systems')}
          <button onClick={template} disabled={!PERIOD_RE.test(f.period)}>Download template</button> <span className="sub">Lists every system and technology; values and statuses are blank for you to complete.</span>
          {step(3, 'Fill it in and paste or upload it')}
          <label>Upload a file<input type="file" {...chooseAgain} accept=".csv,text/csv" onChange={(e) => upload(e.target.files?.[0])} /></label>
          <label style={{ marginTop: 8 }}>CSV<textarea className="mono" rows={8} value={f.csv} onChange={(e) => change({ csv: e.target.value })} /></label>
          {step(4, 'Check the file (nothing is stored)')}
          <button onClick={check} disabled={busy || f.csv.length < 10 || !PERIOD_RE.test(f.period)}>Check file</button>
          {preview ? (
            <div role="status" style={{ marginTop: 8 }}>
              <b>{preview.ok ? 'Ready to submit.' : `Not ready: ${preview.issues.length} issue(s)${preview.provenance ? '; ' + preview.provenance : ''}.`}</b>
              <div className="sub">This would be version {preview.wouldCreate.version}{preview.wouldCreate.supersedesOnPublication ? `, superseding published version ${preview.wouldCreate.supersedesOnPublication.version} only if it is approved and published` : ''}. {preview.note}</div>
              {preview.indicatorPreview.length ? <ul className="sub">{preview.indicatorPreview.map((i: any) => <li key={i.indicator}><span className="mono">{i.indicator}</span>: {i.status === 'calculated' ? 'would be calculated' : `${i.status} — ${i.reason}`}</li>)}</ul> : null}
            </div>) : null}
          {issues ? <div role="alert" style={{ marginTop: 10 }}><b>Not stored: {issues.length} issue(s)</b>
            <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Line</th><th>Problem</th><th>How to fix it</th></tr></thead><tbody>{issues.slice(0, 50).map((i, k) => <tr key={k}><td>{i.line}</td><td>{i.message}</td><td className="sub">{i.guidance ?? ''}</td></tr>)}</tbody></table></div></div> : null}
          {step(5, 'Describe and submit')}
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label style={{ flex: 1, minWidth: 220 }}>Title<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          </div>
          <label style={{ marginTop: 10 }}>Source of the data (who produced it, how)<input value={f.sourceStatement} onChange={(e) => setF({ ...f, sourceStatement: e.target.value })} /></label>
          <label style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.synthetic} onChange={(e) => change({ synthetic: e.target.checked })} /> This is synthetic test data</label>
          <div className="row" style={{ marginTop: 10 }}><button className="primary" disabled={busy || f.title.length < 5 || f.sourceStatement.length < 10 || !PERIOD_RE.test(f.period) || f.csv.length < 10} onClick={submit}>{busy ? 'Validating…' : 'Validate and submit'}</button></div>
        </section>
      ) : null}
      <DatasetTable client={client} rows={all} more={endOfList(list.data, all.length, all.filter((d: any) => WAITING.includes(d.state)).length)} title="Datasets" loading={list.loading} error={list.error} />
    </>
  );
}

/** C.10.9: the rows as they were submitted, with the contributor's notes. Whoever decides on a dataset can read it here. */
function SubmittedRows({ kind, title, rows }: { kind: string; title: string; rows: Record<string, unknown>[] }) {
  const [shown, setShown] = useState(ROWS_AT_ONCE);
  const cols = submissionColumns(kind);
  return (<>
    <b>Submitted rows</b>
    <div className="table-scroll" tabIndex={0} role="region" aria-label={`Rows of ${title}`} style={{ maxHeight: 420, overflowY: 'auto', margin: '6px 0' }}>
      <table><thead><tr>{cols.map((c) => <th key={c.header} className={c.numeric ? 'num' : undefined}>{c.header}</th>)}</tr></thead>
        <tbody>{rows.slice(0, shown).map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.header} className={c.numeric ? 'num' : undefined}>{c.cell(r)}</td>)}</tr>)}</tbody></table>
    </div>
    <p className="sub" aria-live="polite">{rows.length > shown ? <>{shown.toLocaleString('en-GB')} of {rows.length.toLocaleString('en-GB')} rows. <button onClick={() => setShown(rows.length)}>Show all rows</button></> : `${rows.length.toLocaleString('en-GB')} row${rows.length === 1 ? '' : 's'}.`} “—” means that nothing was given; it is never zero.</p>
  </>);
}

export function DatasetTable({ client, rows, more, title, actions, loading, error }: { client: Client; rows: any[]; /** When the list is not complete. */ more?: string | null; title: string; actions?: (d: any) => React.ReactNode; loading?: boolean; error?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const detail = useLoad<any>(open ? () => client.request('GET', `/v1/transition/submissions/${open}`) : null, [open]);
  return (
    <section className="card"><h2>{title}</h2>
      {error || (loading && rows.length === 0) ? <Pending s={{ error }} what={title.toLowerCase()} /> : rows.length === 0 ? <p className="sub">Nothing here.</p> : (
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Dataset</th><th>Kind</th><th>Year</th><th>Version</th><th>State</th><th>Data</th><th /></tr></thead>
          <tbody>{rows.map((d) => (
            <tr key={d.id}><td>{d.title}<div className="sub">{d.source}</div></td><td>{d.kind}</td><td>{d.period}</td><td>{d.version}</td><td><span className={`pill ${d.state === 'published' ? 'ok' : ''}`}>{d.state}</span></td>
              <td>{d.synthetic ? <span className="pill warn">SYNTHETIC</span> : 'submitted'}</td>
              <td className="row" style={{ border: 0 }}><button onClick={() => setOpen(open === d.id ? null : d.id)} aria-expanded={open === d.id} aria-label={`${open === d.id ? 'Hide' : 'Rows and history of'} ${d.title}, version ${d.version}`}>{open === d.id ? 'Hide' : 'Rows and history'}</button>{actions?.(d)}</td></tr>))}</tbody></table></div>
      )}
      {more ? <p className="sub">{more}</p> : null}
      {open && detail.data?.id !== open ? <Pending s={detail} what="this dataset" /> : null}
      {open && detail.data?.id === open ? (
        <div style={{ marginTop: 12 }}>
          <SubmittedRows key={open} kind={detail.data.kind} title={detail.data.title} rows={detail.data.rows} />
          <b>Decision history</b>
          <ol className="sub">{detail.data.history.map((h: any, i: number) => <li key={i}>{h.to} · {h.role}{h.actorIsYou ? ' (you)' : ''} · {new Date(h.at).toLocaleString('en-GB')}{h.note ? ` — ${h.note}` : ''}</li>)}</ol>
          <div className="sub">{detail.data.rows.length} row(s) · version {detail.data.version} · methodology register {detail.data.methodologyVersion}{detail.data.supersedesId ? ` · supersedes ${detail.data.supersedesId}` : ''}</div>
        </div>
      ) : null}
    </section>
  );
}

export function Review({ client, code, roles, notify }: { client: Client; code: string; roles: Set<string>; notify: (m: string, t?: 'ok' | 'warn') => void }) {
  const list = useLoad<any>(() => client.request('GET', `/v1/transition/submissions?jurisdiction=${code}`), [code]);
  const queue = (list.data?.data ?? []).filter((d: any) => WAITING.includes(d.state));
  const [ask, question] = useAsk();
  const act = async (d: any, action: string) => {
    let note: string | undefined;
    if (action === 'return') {
      const given = await ask({ title: `Return “${d.title}” to the contributor?`, consequence: 'The contributor sees your reason and can submit a corrected version.', confirmLabel: 'Return dataset', reason: { label: 'Reason for returning it' } });
      if (given == null) return;
      note = given;
    }
    if (action === 'publish' && await ask({ title: `Publish “${d.title}”?`, consequence: 'Published data cannot be changed; a later correction supersedes it.', confirmLabel: 'Publish dataset' }) == null) return;
    try {
      const r: any = await client.request('POST', `/v1/transition/submissions/${d.id}/decision`, { action, note });
      notify(`${d.title}: ${action === 'publish' ? `published (state ${r.state}); release manifest ${String(r.manifestSha256 ?? '').slice(0, 12)}… recorded` : `${action} recorded (state ${r.state})`}.`);
    } catch (e) { notify(errText(e), 'warn'); }
    list.reload(); // refresh either way: another officer may have acted first
  };
  return (
    <>
      {question}
      <p className="sub" style={{ margin: 0 }}>Separation of duties: you cannot decide on a dataset you submitted, and the reviewer of a dataset cannot also approve it. Reviewers review or return; publishers approve, publish or return. Publishing writes an immutable release manifest.</p>
      <DatasetTable client={client} rows={queue} more={queue.length === list.data?.data.length ? endOfList(list.data, queue.length, queue.length) : null} title="Review queue" loading={list.loading} error={list.error} actions={(d) => (
        <>
          {roles.has('reviewer') && d.state === 'validated' ? <button onClick={() => act(d, 'review')}>Mark reviewed</button> : null}
          {roles.has('publisher') && d.state === 'reviewed' ? <button onClick={() => act(d, 'approve')}>Approve</button> : null}
          {roles.has('publisher') && d.state === 'approved' ? <button className="primary" onClick={() => act(d, 'publish')}>Publish</button> : null}
          {d.state !== 'approved' ? <button onClick={() => act(d, 'return')}>Return</button> : null}
        </>
      )} />
    </>
  );
}

export function Methodology({ methods, factors }: { methods: any[]; factors?: any[] }) {
  const focus = new URLSearchParams(location.hash.split('?')[1] ?? '').get('m');
  useEffect(() => { if (focus) document.getElementById(`m-${focus}`)?.scrollIntoView({ block: 'center' }); }, [focus]);
  return (
    <section className="card"><h2>Indicator and methodology register</h2>
      <p className="sub">Every figure cites one of these definitions and its version. No definition is approved by a national authority: "draft" means proposed by Tropos; "retired" versions stay listed so that releases issued with them remain reproducible.</p>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Indicator</th><th>Numerator</th><th>Denominator</th><th>Boundary, coverage and exclusions</th><th>Status</th></tr></thead>
        <tbody>{methods.map((m) => { const id = `${m.indicator}@${m.version}`; return (
          <tr key={id} id={`m-${id}`} aria-current={focus === id ? 'true' : undefined} style={focus === id ? { outline: '2px solid var(--accent, #00b894)' } : undefined}>
            <td><b>{m.name}</b><div className="mono">{id} · {m.unit}{m.quantity ? ` · ${m.quantity.replace(/_/g, ' ')}` : ''}</div>{m.supersededBy ? <div className="sub">Replaced by {m.supersededBy}</div> : null}</td>
            <td>{m.numerator}</td><td>{m.denominator ?? '—'}</td>
            <td>{m.boundary}{m.coverage ? <div className="sub"><b>Coverage:</b> {m.coverage}</div> : null}<ul className="sub">{m.exclusions.map((x: string) => <li key={x}>{x}</li>)}</ul>{m.factor ? <div className="sub">Factor: {m.factor}</div> : null}</td>
            <td><span className="pill warn">{m.status}</span></td></tr>); })}</tbody></table></div>
      {factors?.length ? (<>
        <h3 style={{ fontSize: 14 }}>Emission factors</h3>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Factor</th><th className="num">Value</th><th>Source and applicability</th><th>Status</th></tr></thead>
          <tbody>{factors.map((f) => <tr key={f.id}><td className="mono">{f.id}</td><td className="num">{f.value} {f.unit}</td><td>{f.source}<div className="sub">{f.applicability}</div></td><td><span className="pill warn">{f.status}</span></td></tr>)}</tbody></table></div>
      </>) : null}
    </section>
  );
}

export function Reports({ client, code, bearer }: { client: Client; code: string; bearer: () => Promise<string | null> }) {
  const [period, setPeriod] = useState('2025');
  const [msg, setMsg] = useState<string | null>(null);
  const valid = PERIOD_RE.test(period);
  const r = useLoad<any>(valid ? () => client.request('GET', `/v1/transition/jurisdictions/${code}/report?period=${period}`) : null, [code, period]);
  const hist = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/releases`), [code]);
  const save = async (path: string, name: string) => {
    setMsg(null);
    const res = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${(await bearer()) ?? ''}` } });
    if (!res.ok) { setMsg(`Download failed (${res.status}).`); return; }
    const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const base = `/v1/transition/jurisdictions/${code}`;
  const year = period.slice(0, 4);
  return (<>
    <section className="card report-print"><h2>Energy report card</h2>
      <div className="row no-print" style={{ alignItems: 'flex-end' }}><label>Period (YYYY or YYYY-MM)<input value={period} onChange={(e) => setPeriod(e.target.value)} size={8} aria-invalid={!valid} /></label>
        <button onClick={() => save(`${base}/report?period=${period}&format=csv`, `tropos-transition-${code}-${period}.csv`)} disabled={!valid}>Download CSV</button>
        <button onClick={() => window.print()} disabled={!valid || !r.data}>Print</button></div>
      <p className="print-only sub">Tropos Transition · {code} · {period} · printed {new Date().toISOString().slice(0, 10)}. Not official statistics.</p>
      {!valid ? <p className="sub" role="alert">Enter a year (2025) or a month (2025-06).</p> : r.data ? (
        <>
          <Basis b={r.data.dataBasis} />
          {r.data.periodNotes?.length ? <ul className="sub">{r.data.periodNotes.map((t: string) => <li key={t}>{t}</li>)}</ul> : null}
          <div className="table-scroll" tabIndex={0}><table style={{ marginTop: 10 }}><thead><tr><th>Indicator</th><th className="num">Value</th><th>Input</th><th>Coverage</th><th>Method</th></tr></thead>
            <tbody>{r.data.indicators.map((i: any) => <tr key={i.indicator}><td>{i.name}{i.reason ? <div className="sub">{i.status === 'partial' ? 'Partial' : 'Unavailable'}: {i.reason}</div> : null}</td><td className="num">{i.value == null ? '—' : `${i.value.toLocaleString('en-GB')} ${i.unit}`}</td><td><Status s={i.inputStatus} /></td><td><Coverage c={i.coverage?.level} /></td><td><MethodLink m={i.method} /></td></tr>)}</tbody></table></div>
          <h3 style={{ fontSize: 14 }}>Datasets and approvals (evidence package)</h3>
          <ul className="sub">{r.data.datasets.map((d: any) => <li key={d.id}>{d.title} · v{d.version} · {d.source} · {d.approvals.map((a: any) => `${a.step} by ${a.role}`).join(', ')}{d.release?.manifestSha256 ? <> · release manifest <span className="mono">{d.release.manifestSha256.slice(0, 12)}…</span></> : ' · no release manifest (published before manifests were recorded)'}</li>)}</ul>
          <p className="sub print-only">{r.data.disclaimer}</p>
        </>
      ) : <Pending s={r} what="this report" />}
    </section>
    <section className="card no-print" aria-label="Report downloads"><h2>Reports and exports</h2>
      <p className="sub">Each download is limited to this jurisdiction, is recorded in the audit log and ends with its data basis and disclaimer. Unknown values are left empty, never 0.</p>
      <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Report</th><th>Contents</th><th></th></tr></thead><tbody>
        <tr><td>Monthly national report</td><td className="sub">Every month of {year}: indicators with coverage, method and source datasets; missing months are marked as gaps.</td><td><button onClick={() => save(`${base}/series?granularity=monthly&from=${year}-01&to=${year}-12&format=csv`, `tropos-transition-${code}-${year}-monthly.csv`)}>Monthly CSV</button></td></tr>
        <tr><td>Annual series</td><td className="sub">Each year with its basis (annual dataset, twelve months, or year to date).</td><td><button onClick={() => save(`${base}/series?granularity=annual&format=csv`, `tropos-transition-${code}-annual.csv`)}>Annual CSV</button></td></tr>
        <tr><td>Data-quality report</td><td className="sub">Expected datasets and illustrative deadlines, coverage gaps, method approvals, revisions, unavailable indicators.</td><td><button onClick={() => save(`${base}/quality?format=csv`, `tropos-transition-${code}-data-quality.csv`)}>Quality CSV</button></td></tr>
        <tr><td>Project pipeline report</td><td className="sub">Projects by stage; installed and pipeline listed separately; the scenario is labelled as such.</td><td><button onClick={() => save(`${base}/register?format=csv`, `tropos-transition-${code}-pipeline.csv`)}>Pipeline CSV</button></td></tr>
        <tr><td>Methodology and evidence package</td><td className="sub">The {period} report with the method register, factors, recorded approvals and the full release manifests.</td><td><button disabled={!valid} onClick={() => save(`${base}/report?period=${period}&format=evidence`, `tropos-transition-${code}-${period}-evidence.json`)}>Evidence JSON</button></td></tr>
      </tbody></table></div>
      {msg ? <p className="sub" role="alert">{msg}</p> : null}
    </section>
    <section className="card no-print" aria-label="Release history"><h2>Release history</h2>
      <p className="sub">{hist.data?.note ?? ''}</p>
      {hist.data ? <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Period</th><th>Dataset</th><th>Version</th><th>State</th><th>Manifest</th><th></th></tr></thead>
        <tbody>{hist.data.releases.map((x: any) => <tr key={x.datasetId}><td>{x.period}</td><td>{x.title}{x.synthetic ? <> <span className="pill warn">SYNTHETIC</span></> : null}</td><td>v{x.version}</td><td>{x.state}</td>
          <td>{x.legacy ? <span className="sub">Legacy: no manifest</span> : <><span className="mono">{x.manifestSha256.slice(0, 12)}…</span> {x.verified ? <span className="pill ok">verified</span> : <span className="pill warn">hash mismatch</span>}</>}</td>
          <td>{x.legacy ? null : <button onClick={() => save(`/v1/transition/releases/${x.datasetId}`, `tropos-release-${x.datasetId}.json`)}>Manifest</button>}</td></tr>)}</tbody></table></div> : <Pending s={hist} what="the release history" />}
    </section>
    <section className="card no-print" aria-label="Public release page"><h2>Public release page <span className="pill">disabled</span></h2>
      <p className="sub">Design only. A public page would show the published indicators, their data basis, method versions and release hashes, with no row-level data and no names. It stays disabled until the jurisdiction's institutions decide to publish, agree what appears and where it is hosted (docs/72-transition-reporting.md).</p>
      <button disabled title="Disabled until an institution decides to publish">Publish public page</button>
    </section>
  </>);
}

