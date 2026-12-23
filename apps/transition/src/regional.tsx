// C.10.3C: compare two to four countries. Everything shown is published data each country chose to share, calculated by
// Core from the same registered methods. This screen formats and never calculates a national figure; it draws no
// ranking, keeps one fixed country order, and shows an unknown value as "—" with the reason, never as zero.
import { useEffect, useMemo, useState } from 'react';
import { measureDifference, measureText, type IndicatorComparability, type MeasureDef, type MeasureValue } from '@tropos/shared';
import { Badge, Button, Card, ChipSet, DataTable, EmptyState, Field, fmtDate, Notice, replaceAddress, Segmented, Select } from '@tropos/ui-web';
import { barScale, barWidth } from './bars';
import { Country, countryColor } from './identity';
import { COMPARE_MAX, COMPARE_MIN, comparisonHash, comparisonPeriods, completeChoice, countryOrder, DEFAULT_MEASURES, plainReason, readComparison, type ComparisonChoice } from './state';
import { ASSESSMENT_LABEL, Basis, Pending, Status, useLoad, type Client } from './ui';

type Reporting = { kind: 'generation' | 'capacity' | 'ev'; published: boolean; datasets: number; version: number | null; publishedAt: string | null };
type Row = { jurisdiction: string; name: string; included: boolean; reason?: string; synthetic?: boolean; systems?: string[]; methodologyVersions?: string[]; reporting?: Reporting[]; measures?: Record<string, MeasureValue>; compatibility?: { periodBasis: string } };
type RegionalRes = {
  countries: { code: string; name: string; shared: boolean; dashboardAccess: boolean }[]; availablePeriods: { period: string; granularity: string; countries: string[] }[];
  measures: MeasureDef[]; comparability: Record<string, IndicatorComparability>; period: string; jurisdictions: Row[]; compatibility: { boundaryNote: string }; dataBasis: any; note: string;
};
const KIND: Record<MeasureDef['group'], Reporting['kind']> = { electricity: 'generation', emissions: 'generation', capacity: 'capacity', transport: 'ev' };
const KIND_WORD: Record<Reporting['kind'], string> = { generation: 'generation', capacity: 'capacity', ev: 'vehicle' };
const TONE = { comparable: 'ok', comparable_with_caveats: 'info', incomparable: 'warn', insufficient_information: 'neutral' } as const;
const listed = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

export function Regional({ client }: { client: Client }) {
  const [asked, setAsked] = useState<ComparisonChoice>(() => readComparison(location.hash));
  useEffect(() => { const f = () => setAsked(readComparison(location.hash)); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  // What there is to choose from; the comparison itself is asked for exactly the chosen countries and period.
  const all = useLoad<RegionalRes>(() => client.request('GET', '/v1/transition/regional'), [client]);
  if (!all.data) return <Card title="Regional comparison"><Pending s={all} what="the countries that share data" /></Card>;
  if (all.data.countries.filter((c) => c.shared).length < COMPARE_MIN) return <Card title="Regional comparison"><EmptyState title="Nothing to compare yet">A comparison needs published data from at least two countries that chose to share it.</EmptyState></Card>;
  const choice = completeChoice(asked, all.data.countries, all.data.availablePeriods, all.data.measures.map((m) => m.key), all.data.period);
  const change = (p: Partial<ComparisonChoice>) => { const next = { ...choice, ...p }; replaceAddress(comparisonHash(next)); setAsked(next); };
  return <Comparison client={client} all={all.data} choice={choice} change={change} />;
}

function Comparison({ client, all, choice, change }: { client: Client; all: RegionalRes; choice: ComparisonChoice; change: (p: Partial<ComparisonChoice>) => void }) {
  const [view, setView] = useState<'charts' | 'table'>('charts');
  const codes = choice.countries.join(',');
  const d = useLoad<RegionalRes>(() => client.request('GET', `/v1/transition/regional?period=${choice.period}&jurisdictions=${codes}`), [client, choice.period, codes]);
  const names = Object.fromEntries(all.countries.map((c) => [c.code, c.name]));
  const notShared = all.countries.filter((c) => !c.shared);
  const periods = comparisonPeriods(all.availablePeriods, choice.countries);
  const measures = useMemo(() => all.measures.filter((m) => choice.measures.includes(m.key)), [all.measures, choice.measures]);
  const rows = choice.countries.map((c) => d.data?.jurisdictions.find((j) => j.jurisdiction === c)).filter((x): x is Row => !!x);
  return (
    <>
      <Card title="Regional comparison" subtitle="Published energy-transition figures of two to four countries, side by side. Each country decides whether its data is shared here.">
        <div className="tt-choose">
          <div className="tt-choose__wide">
            <span className="tp-field__label">Countries</span>
            <ChipSet label="Countries to compare" min={COMPARE_MIN} max={COMPARE_MAX} value={choice.countries} onChange={(countries) => change({ countries })}
              options={countryOrder(all.countries.filter((c) => c.shared)).map((c) => ({ id: c.code, label: c.name, color: countryColor(c.code) }))} />
            <span className="tp-field__hint">Choose two to four.{notShared.length ? ` Not shown: ${listed(notShared.map((c) => c.name))} (has not opted in to regional sharing).` : ''}</span>
          </div>
          <Field label="Period">{(f) => <Select id={f.id} value={choice.period} onChange={(e) => change({ period: e.target.value })}>{periods.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>}</Field>
          <Field label="Show differences from">{(f) => <Select id={f.id} value={choice.reference} onChange={(e) => change({ reference: e.target.value })}>{choice.countries.map((c) => <option key={c} value={c}>{names[c]}</option>)}</Select>}</Field>
          <details className="tt-choose__wide tt-more"><summary>Indicators: {measures.length} of {all.measures.length} shown</summary>
            <ChipSet label="Indicators to show" min={1} value={choice.measures} onChange={(m) => change({ measures: m })} options={all.measures.map((m) => ({ id: m.key, label: m.name }))} />
            <div className="tt-actions"><Button size="sm" onClick={() => change({ measures: all.measures.map((m) => m.key) })}>Show all</Button><Button size="sm" variant="ghost" onClick={() => change({ measures: DEFAULT_MEASURES })}>Main indicators</Button></div>
          </details>
        </div>
      </Card>
      {!d.data ? <Card><Pending s={d} what={`${choice.period} for ${listed(choice.countries.map((c) => names[c] ?? c))}`} /></Card> : (
        <>
          <Summary d={d.data} rows={rows} measures={measures} />
          <div className="tt-between tt-section"><h2>{choice.period}: {listed(rows.map((r) => r.name))}</h2>
            <Segmented label="View" value={view} onChange={setView} options={[{ id: 'charts', label: 'Charts' }, { id: 'table', label: 'Table' }]} /></div>
          {view === 'charts'
            ? <div className="tt-compare">{measures.map((m) => <MeasureCard key={m.key} m={m} rows={rows} period={choice.period} reference={choice.reference} a={d.data!.comparability[m.key]} />)}</div>
            : <MeasureTable measures={measures} rows={rows} period={choice.period} reference={choice.reference} comparability={d.data.comparability} />}
          <Completeness d={d.data} rows={rows} access={Object.fromEntries(all.countries.map((c) => [c.code, c.dashboardAccess]))} />
          <Card title="What these figures are, and are not">
            <ul className="tt-notes">
              <li>{d.data.note}</li><li>{d.data.compatibility.boundaryNote}</li>
              <li>National climate targets are not placed side by side: each has its own baseline, scope and target year, and countries share generation, capacity and vehicle data here, not targets or projects. Progress is on each country’s own dashboard.</li>
              <li>“Verified inputs” means that the institution which published a figure recorded an independent verification of its inputs. Tropos has not checked that verification, and it does not make a figure an official statistic. For invented data it is only an example.</li>
              <li>No figure is given per person or per unit of GDP: Tropos holds no population or economic data for these countries.</li>
            </ul>
            <Basis b={d.data.dataBasis} />
          </Card>
        </>
      )}
    </>
  );
}

/** Plain words for why a value is missing. */
function why(m: MeasureDef, r: Row, period: string): string {
  if (!r.included) return r.reason ?? 'Not shared.';
  const kind = KIND[m.group];
  if (r.reporting && !r.reporting.find((x) => x.kind === kind)?.published) return `No ${KIND_WORD[kind]} data published for ${period}.`;
  return plainReason(r.measures?.[m.key]?.reason ?? 'not reported');
}
const val = (r: Row, k: string) => (r.included ? r.measures?.[k]?.value ?? null : null);
const PROVENANCE = 'Input provenance differs';
/** The assessment in plain words, with country names instead of codes. */
const inWords = (t: string, rows: Row[]) => (t.startsWith(PROVENANCE) ? 'The inputs differ in quality: measured or verified in some countries, estimated or reported in others.' : t.replace(/\b[A-Z]{2}\b/g, (c) => rows.find((r) => r.jurisdiction === c)?.name ?? c));
const comparable = (a?: IndicatorComparability) => !!a?.comparable;

function Summary({ d, rows, measures }: { d: RegionalRes; rows: Row[]; measures: MeasureDef[] }) {
  const everyone = measures.filter((m) => rows.every((r) => val(r, m.key) != null) && comparable(d.comparability[m.key]));
  const gaps = rows.flatMap((r) => { const missing = measures.filter((m) => val(r, m.key) == null); return missing.length ? [{ r, missing }] : []; });
  const not = measures.filter((m) => d.comparability[m.key]?.assessment === 'incomparable');
  return (
    <div role="note" aria-label="Comparability"><Notice tone={not.length ? 'warn' : 'info'} role={undefined}
      title={`${everyone.length === measures.length ? (measures.length === 1 ? 'This indicator' : `All ${measures.length} indicators`) : everyone.length ? `${everyone.length} of ${measures.length} indicators` : 'None of these indicators'} can be compared across ${rows.length === 2 ? 'both' : `all ${rows.length}`} countries.`}>
      {gaps.length || not.length ? <ul className="tt-notes">
        {gaps.map(({ r, missing }) => <li key={r.jurisdiction}><b>{r.name}</b>: {r.included ? <>{listed(missing.map((m) => m.name))} not available. {[...new Set(missing.map((m) => why(m, r, d.period)))].join(' ')}</> : r.reason}</li>)}
        {not.map((m) => <li key={m.key}><b>{m.name}</b>: not comparable. {d.comparability[m.key]!.reasons.join(' ')}</li>)}
      </ul> : null}
    </Notice></div>
  );
}

/** What "verified" can mean here: the institution that published the figure recorded a verification of its inputs. For
 *  invented data it is an example of one, and is not green. */
const Verified = ({ synthetic }: { synthetic: boolean }) => (synthetic
  ? <Badge tone="warn" title="Invented data: an example of a verification, not a real one">example: verified inputs</Badge>
  : <Badge tone="ok" title="The publishing institution recorded an independent verification of the inputs. Tropos has not checked it.">inputs verified</Badge>);

function MeasureCard({ m, rows, period, reference, a }: { m: MeasureDef; rows: Row[]; period: string; reference: string; a?: IndicatorComparability }) {
  const scale = barScale(m, rows.map((r) => val(r, m.key)));
  const ref = rows.find((r) => r.jurisdiction === reference);
  const base = ref ? val(ref, m.key) : null;
  const differ = comparable(a) && base != null;
  // A bar and a difference mean something only beside another value.
  const several = rows.filter((r) => val(r, m.key) != null).length > 1;
  return (
    <Card title={m.name} subtitle={m.definition} actions={<Badge tone={TONE[a?.assessment ?? 'insufficient_information']} title={[...(a?.reasons ?? []), ...(a?.caveats ?? [])].map((t) => inWords(t, rows)).join(' ')}>{ASSESSMENT_LABEL[a?.assessment ?? 'insufficient_information']}</Badge>}>
      <ul className="tt-bars" aria-label={`${m.name} in ${period}, ${m.unit}`}>
        {rows.map((r) => {
          const v = val(r, m.key), x = r.measures?.[m.key]; const diff = differ && r !== ref ? measureDifference(m, v, base) : null;
          return (
            <li key={r.jurisdiction} title={x && v != null ? `${r.name}: ${measureText(m, v)} ${m.unit} · ${x.inputStatus ?? 'unknown'} inputs · ${x.method}` : undefined}>
              <span className="tt-bars__name"><Country code={r.jurisdiction} name={r.name} /></span>
              {v == null ? <span className="tt-bars__none"><b>—</b> {why(m, r, period)}</span> : (
                <>
                  <span className="tt-bars__value"><b>{measureText(m, v)}</b> {m.unit}</span>
                  {scale ? <span className="tt-bars__track" aria-hidden>{v > 0 ? <span style={{ width: `${barWidth(v, scale)}%`, background: countryColor(r.jurisdiction) }} /> : null}</span> : null}
                  <span className="tt-bars__diff">{!differ || !several ? '' : r === ref ? 'reference' : diff?.text}{x?.verified ? <Verified synthetic={!!r.synthetic} /> : null}</span>
                </>)}
            </li>);
        })}
      </ul>
      {several ? <p className="tt-foot">{[scale?.text ?? 'Every value is 0.', m.kind === 'amount' ? 'An amount follows the size of the country’s electricity system or fleet. It does not say who performs better.' : null].filter(Boolean).join(' ')}</p> : null}
      {a?.assessment === 'incomparable' ? <p className="tt-foot">{a.reasons.join(' ')} Differences are not shown.</p> : a?.caveats.some((c) => /provenance/.test(c)) ? <p className="tt-foot">{inWords(PROVENANCE, rows)}</p> : null}
    </Card>
  );
}

function MeasureTable({ measures, rows, period, reference, comparability }: { measures: MeasureDef[]; rows: Row[]; period: string; reference: string; comparability: Record<string, IndicatorComparability> }) {
  const ref = rows.find((r) => r.jurisdiction === reference);
  return <DataTable rows={measures} rowKey={(m) => m.key} caption={`Indicators by country, ${period}. Differences are from ${ref?.name ?? '—'}.`} columns={[
    { id: 'm', header: 'Indicator', cell: (m) => <><b>{m.name}</b><div className="sub">{m.unit}</div></> },
    ...rows.map((r) => ({ id: r.jurisdiction, header: r.name, cell: (m: MeasureDef) => {
      const v = val(r, m.key), x = r.measures?.[m.key]; const diff = r !== ref && ref && comparable(comparability[m.key]) ? measureDifference(m, v, val(ref, m.key)) : null;
      return v == null ? <><b>—</b><div className="sub">{why(m, r, period)}</div></> : <><b className="tt-num">{measureText(m, v)}</b>{diff ? <div className="sub">{diff.text}</div> : null}<div className="tt-tags">{x!.inputStatus === 'verified' ? <Verified synthetic={!!r.synthetic} /> : <Status s={x!.inputStatus} />}</div></>;
    } })),
    { id: 'c', header: 'Comparable', cell: (m) => { const a = comparability[m.key]; return <>{ASSESSMENT_LABEL[a?.assessment ?? 'insufficient_information']}{a && [...a.reasons, ...a.caveats].length ? <div className="sub">{[...a.reasons, ...a.caveats].map((t) => inWords(t, rows)).join(' ')}</div> : null}</>; } },
    { id: 'd', header: 'Method', cell: (m) => { const x = rows.map((r) => r.measures?.[m.key]?.method).find(Boolean); return x ? <span className="mono">{x}</span> : '—'; } },
  ]} />;
}

function Completeness({ d, rows, access }: { d: RegionalRes; rows: Row[]; access: Record<string, boolean> }) {
  const pub = (r: Row, kind: Reporting['kind']) => { const x = r.reporting?.find((y) => y.kind === kind); return !x?.published ? <><b>—</b><div className="sub">Not published</div></> : <><span className="tt-nowrap">{x.publishedAt ? fmtDate(x.publishedAt) : 'Published'}</span><div className="sub">{x.version != null ? `version ${x.version}` : `${x.datasets} datasets`}</div></>; };
  return (
    <Card title="Reporting completeness and verification" subtitle={`What each country published for ${d.period}. Figures come only from these releases.`}>
      <DataTable rows={rows} rowKey={(r) => r.jurisdiction} caption={`Published data by country, ${d.period}`} columns={[
        { id: 'c', header: 'Country', cell: (r) => <><span className="tt-nowrap"><Country code={r.jurisdiction} name={r.name} /></span>{r.synthetic ? <div className="tt-tags"><Badge tone="warn">synthetic</Badge></div> : null}</> },
        { id: 'g', header: 'Generation', cell: (r) => pub(r, 'generation') }, { id: 'k', header: 'Capacity', cell: (r) => pub(r, 'capacity') }, { id: 'e', header: 'Vehicles', cell: (r) => pub(r, 'ev') },
        { id: 'v', header: 'Independently verified', cell: (r) => { const n = d.measures.filter((m) => r.measures?.[m.key]?.verified).map((m) => m.name.toLowerCase()); return n.length ? <>{listed(n)}{r.synthetic ? <div className="sub">An example of a verification, not a real one</div> : null}</> : r.included ? 'None of these figures' : '—'; } },
        { id: 's', header: 'Covers', cell: (r) => (r.included ? <>{r.systems?.join(', ')}<div className="sub">{r.compatibility?.periodBasis}</div></> : r.reason) },
        { id: 'l', header: 'Country dashboard', cell: (r) => (access[r.jurisdiction] ? <a href={`#/dashboard/${r.jurisdiction}?period=${d.period}`}>Open {r.name}</a> : <span className="sub">Not available to this account</span>) },
      ]} />
    </Card>
  );
}
