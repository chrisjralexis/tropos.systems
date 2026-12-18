// Tropos Transition demonstration data — ENTIRELY SYNTHETIC (Phase 6 WS8).
// Grenada's records here are invented for demonstration: they are not GRENLEC, PURC, ministry or statistics-office
// data, and the "NDC" rows are an illustrative example, not Grenada's NDC. The comparison jurisdictions XA and XB use
// ISO 3166 user-assigned codes so that no real country's figures are implied.
import type { DatasetKind } from '../domain/transition';

export const TRANSITION_JURISDICTIONS = [
  { code: 'GD', name: 'Grenada', hostingNote: 'Demo hosting. A production deployment needs a hosting and retention decision by the Government of Grenada.' },
  { code: 'XA', name: 'Synthetic Island A (fictional)', hostingNote: 'Fictional jurisdiction for demonstrations.' },
  { code: 'XB', name: 'Synthetic Island B (fictional)', hostingNote: 'Fictional jurisdiction for demonstrations.' },
] as const;
/** XA has opted in to regional sharing; XB has not, so its data must not appear in regional views. */
export const TRANSITION_OPT_IN = ['GD', 'XA'] as const;

export const TRANSITION_SYSTEMS = [
  { id: 'GD-MAIN', jurisdiction: 'GD', name: 'Grenada main grid', boundaryNote: 'Synthetic boundary: mainland Grenada interconnected system. To be confirmed with the utility and regulator.' },
  { id: 'GD-CARRIACOU', jurisdiction: 'GD', name: 'Carriacou', boundaryNote: 'Synthetic boundary: Carriacou system. To be confirmed.' },
  { id: 'GD-PM', jurisdiction: 'GD', name: 'Petite Martinique', boundaryNote: 'Synthetic boundary: Petite Martinique supply. To be confirmed.' },
  { id: 'XA-MAIN', jurisdiction: 'XA', name: 'Island A grid', boundaryNote: 'Fictional.' },
  { id: 'XB-MAIN', jurisdiction: 'XB', name: 'Island B grid', boundaryNote: 'Fictional.' },
] as const;

export const TRANSITION_AGENCIES = [
  { id: 'tag_gd_ministry', jurisdiction: 'GD', name: 'Ministry responsible for energy (synthetic account)', kind: 'ministry' },
  { id: 'tag_gd_utility', jurisdiction: 'GD', name: 'Electricity utility (synthetic account)', kind: 'utility' },
  { id: 'tag_gd_regulator', jurisdiction: 'GD', name: 'Utilities regulator (synthetic account)', kind: 'regulator' },
  { id: 'tag_gd_stats', jurisdiction: 'GD', name: 'Statistics office (synthetic account)', kind: 'statistics' },
  { id: 'tag_xa_ministry', jurisdiction: 'XA', name: 'Island A energy office (fictional)', kind: 'ministry' },
  { id: 'tag_xb_ministry', jurisdiction: 'XB', name: 'Island B energy office (fictional)', kind: 'ministry' },
  { id: 'tag_regional', jurisdiction: null, name: 'Regional energy institution (synthetic account)', kind: 'regional' },
] as const;

export const TRANSITION_USERS = [
  { id: 'usr_tr_contrib', email: 'transition.contributor@example.invalid', displayName: 'Utility data officer (synthetic)', jurisdiction: 'GD', agency: 'tag_gd_utility', roles: ['contributor'] },
  // One contributor per submitting agency: a dataset is always submitted by a contributor of its own agency.
  { id: 'usr_tr_contrib_reg', email: 'transition.regulator-data@example.invalid', displayName: 'Regulator data officer (synthetic)', jurisdiction: 'GD', agency: 'tag_gd_regulator', roles: ['contributor'] },
  { id: 'usr_tr_contrib_stats', email: 'transition.stats-data@example.invalid', displayName: 'Statistics data officer (synthetic)', jurisdiction: 'GD', agency: 'tag_gd_stats', roles: ['contributor'] },
  { id: 'usr_tr_contrib_min', email: 'transition.ministry-data@example.invalid', displayName: 'Ministry data officer (synthetic)', jurisdiction: 'GD', agency: 'tag_gd_ministry', roles: ['contributor'] },
  { id: 'usr_tr_review', email: 'transition.reviewer@example.invalid', displayName: 'Regulator analyst (synthetic)', jurisdiction: 'GD', agency: 'tag_gd_regulator', roles: ['reviewer'] },
  { id: 'usr_tr_publish', email: 'transition.publisher@example.invalid', displayName: 'Ministry energy director (synthetic)', jurisdiction: 'GD', agency: 'tag_gd_ministry', roles: ['publisher'] },
  { id: 'usr_tr_viewer', email: 'transition.viewer@example.invalid', displayName: 'Statistics officer (synthetic)', jurisdiction: 'GD', agency: 'tag_gd_stats', roles: ['viewer'] },
  { id: 'usr_tr_xa', email: 'transition.islanda@example.invalid', displayName: 'Island A energy officer (fictional)', jurisdiction: 'XA', agency: 'tag_xa_ministry', roles: ['contributor', 'reviewer', 'publisher'] },
  { id: 'usr_tr_xb', email: 'transition.islandb@example.invalid', displayName: 'Island B energy officer (fictional)', jurisdiction: 'XB', agency: 'tag_xb_ministry', roles: ['contributor', 'reviewer', 'publisher'] },
  { id: 'usr_tr_regional', email: 'transition.regional@example.invalid', displayName: 'Regional analyst (synthetic)', jurisdiction: null, agency: 'tag_regional', roles: [] },
] as const;

const G = 'system_id,period,metric,technology,value,data_status,note,coverage,lower,upper,uncertainty_pct,confidence,estimation_method,source_reliability,verification,missing_reason,coverage_pct';
/** Technologies that do not exist in these (synthetic) systems are DECLARED not applicable, so that coverage is
 *  explicit: a missing declaration makes national indicators unavailable (Phase 6.1 coverage rules). */
const NA_GEN = ['wind', 'geothermal', 'hydro', 'other_renewable', 'hfo', 'other_fossil'];
const na = (sys: string, y: string, metric: string, techs: string[]) => techs.map((t) => `${sys},${y},${metric},${t},,reported,,not_applicable`);
const gen = (sys: string, y: string, d: number, su: number, sd: number, sci: number, litres: number, battery = 0) =>
  [`${sys},${y},generation_mwh,diesel,${d},reported,`, `${sys},${y},generation_mwh,solar_utility,${su},measured,`, `${sys},${y},generation_mwh,solar_distributed,${sd},estimated,metered export + estimated self-use`,
    `${sys},${y},generation_mwh,solar_ci,${sci},reported,`, ...na(sys, y, 'generation_mwh', NA_GEN), ...(battery ? [`${sys},${y},generation_mwh,battery,${battery},measured,discharge (excluded from generation)`] : []),
    `${sys},${y},diesel_litres,diesel,${litres},reported,`, ...na(sys, y, 'imports_mwh', ['all']), ...na(sys, y, 'exports_mwh', ['all'])].join('\n');
const cap = (sys: string, y: string, d: number, su: number, sd: number, sci: number, bMw = 0, bMwh = 0) =>
  [`${sys},${y},capacity_mw_ac,diesel,${d},reported,`, `${sys},${y},capacity_mw_ac,solar_utility,${su},reported,`, `${sys},${y},capacity_mw_ac,solar_distributed,${sd},estimated,`, `${sys},${y},capacity_mw_ac,solar_ci,${sci},reported,`,
    ...na(sys, y, 'capacity_mw_ac', NA_GEN),
    ...(bMw ? [`${sys},${y},storage_mw,battery,${bMw},reported,`, `${sys},${y},storage_mwh,battery,${bMwh},reported,`] : na(sys, y, 'storage_mw', ['battery']).concat(na(sys, y, 'storage_mwh', ['battery'])))].join('\n');

export interface TransitionDatasetFixture {
  id: string; jurisdiction: string; agency: string; kind: DatasetKind; title: string; period: string; version: number;
  state: 'validated' | 'published' | 'superseded'; submittedBy: string; csv: string;
}
/** Synthetic datasets. Published ones carry a full review history in the seed (contributor → reviewer → publisher). */
export const TRANSITION_DATASETS: TransitionDatasetFixture[] = [
  // Deliberately INCOMPLETE (published): Petite Martinique did not report and Carriacou's distributed solar is not
  // declared, so national 2023 generation indicators are unavailable rather than understated.
  { id: 'tds_gd_gen_2023', jurisdiction: 'GD', agency: 'tag_gd_utility', kind: 'generation', title: 'Electricity generation 2023 (synthetic, incomplete)', period: '2023', version: 1, state: 'published', submittedBy: 'usr_tr_contrib',
    csv: `${G}\n${gen('GD-MAIN', '2023', 207000, 2600, 4300, 2100, 49000000)}\n${gen('GD-CARRIACOU', '2023', 10100, 300, 0, 0, 2450000).split('\n').filter((l) => !l.includes('solar_distributed')).join('\n')}` },
  { id: 'tds_gd_gen_2024', jurisdiction: 'GD', agency: 'tag_gd_utility', kind: 'generation', title: 'Electricity generation 2024 (synthetic)', period: '2024', version: 1, state: 'published', submittedBy: 'usr_tr_contrib',
    csv: `${G}\n${gen('GD-MAIN', '2024', 205000, 3100, 5200, 2600, 48500000)}\n${gen('GD-CARRIACOU', '2024', 9800, 450, 300, 0, 2400000)}\n${gen('GD-PM', '2024', 1300, 0, 60, 0, 330000)}` },
  { id: 'tds_gd_gen_2025', jurisdiction: 'GD', agency: 'tag_gd_utility', kind: 'generation', title: 'Electricity generation 2025 (synthetic)', period: '2025', version: 1, state: 'published', submittedBy: 'usr_tr_contrib',
    csv: `${G}\n${gen('GD-MAIN', '2025', 199000, 6400, 7900, 3500, 47000000, 1800)}\n${gen('GD-CARRIACOU', '2025', 9300, 900, 420, 0, 2280000, 150)}\n${gen('GD-PM', '2025', 1250, 0, 90, 0, 316000)}` },
  { id: 'tds_gd_cap_2025', jurisdiction: 'GD', agency: 'tag_gd_regulator', kind: 'capacity', title: 'Installed capacity at end of 2025 (synthetic)', period: '2025', version: 1, state: 'published', submittedBy: 'usr_tr_contrib_reg',
    csv: `${G}\n${cap('GD-MAIN', '2025', 52, 4.5, 6.8, 2.9, 2, 4)}\n${cap('GD-CARRIACOU', '2025', 3.2, 0.7, 0.35, 0, 0.5, 1)}\n${cap('GD-PM', '2025', 0.6, 0, 0.08, 0)}` },
  { id: 'tds_gd_ev_2025', jurisdiction: 'GD', agency: 'tag_gd_stats', kind: 'ev', title: 'Electric vehicles registered, end of 2025 (synthetic)', period: '2025', version: 1, state: 'published', submittedBy: 'usr_tr_contrib_stats',
    csv: `${G}\nGD-MAIN,2025,ev_stock,ev_bev,212,reported,\nGD-MAIN,2025,ev_stock,ev_phev,48,reported,\nGD-CARRIACOU,2025,ev_stock,ev_bev,6,reported,\nGD-PM,2025,ev_stock,ev_bev,0,reported,` },
  { id: 'tds_gd_proj_2025', jurisdiction: 'GD', agency: 'tag_gd_regulator', kind: 'projects', title: 'Renewable energy project register 2025 (synthetic)', period: '2025', version: 1, state: 'published', submittedBy: 'usr_tr_contrib_reg',
    csv: `system_id,name,technology,segment,status,ac_mw,dc_mwp,storage_mw,storage_mwh,commissioned_year,data_status,responsible_org,planned_commissioning,milestones
GD-MAIN,Synthetic utility PV 1,solar_utility,utility_scale,operational,2.5,3.0,,,2023,reported,Utility (synthetic),,
GD-MAIN,Synthetic utility PV 2,solar_utility,utility_scale,operational,2.0,2.4,,,2025,reported,Utility (synthetic),,
GD-MAIN,Distributed rooftop solar (aggregate),solar_distributed,residential_distributed,operational,6.8,7.6,,,2025,estimated,,,
GD-MAIN,Commercial rooftops (aggregate),solar_ci,commercial_industrial,operational,2.9,3.3,,,2025,reported,,,
GD-MAIN,Synthetic grid battery,battery,utility_scale,operational,,,2,4,2025,reported,Utility (synthetic),,
GD-MAIN,Synthetic solar park (pipeline),solar_utility,utility_scale,approved,10,12,,,,projected,Independent power producer (synthetic),2028,EIA approved@2026-03@completed;Financial close@2027-03@scheduled;Commissioning@2028-06@scheduled
GD-MAIN,Synthetic geothermal exploration,geothermal,utility_scale,feasibility,15,,,,,projected,Ministry (synthetic),2031,Exploration drilling@2027-12@scheduled
GD-MAIN,Synthetic wind study,wind,utility_scale,proposed,4,,,,,projected,Developer (synthetic),,
GD-MAIN,Synthetic grid battery 2,battery,utility_scale,procurement,,,4,8,,projected,Utility (synthetic),2027,Tender award@2026-09@delayed
GD-CARRIACOU,Synthetic hybrid PV + BESS,solar_utility,utility_scale,under_construction,1.2,1.4,,,,reported,Utility (synthetic),2027,Civil works@2026-06@completed;Energisation@2027-02@scheduled` },
  { id: 'tds_gd_ndc_2025', jurisdiction: 'GD', agency: 'tag_gd_ministry', kind: 'ndc', title: 'NDC tracker (illustrative example — not Grenada\'s NDC)', period: '2025', version: 1, state: 'published', submittedBy: 'usr_tr_contrib_min',
    csv: `ndc_version,code,scope,description,conditionality,baseline_year,target_year,indicator,target_value,unit,responsible_agency,implementation_status,evidence_ref,baseline_value,target_direction
Illustrative example (synthetic),E-1,electricity,Raise renewable electricity generation share,conditional,2010,2030,re_generation_share,50,%,Ministry responsible for energy,in_progress,synthetic,2,increase
Illustrative example (synthetic),E-2,electricity,Raise renewable installed capacity share,unconditional,2010,2030,re_capacity_share,60,%,Ministry responsible for energy,in_progress,synthetic,3,increase
Illustrative example (synthetic),T-1,transport,Electric vehicles in use,conditional,2020,2030,ev_stock,2000,vehicles,Transport authority,in_progress,synthetic,20,increase
Illustrative example (synthetic),X-1,economy_wide,Economy-wide greenhouse gas reduction against baseline,conditional,2010,2030,,40,% below baseline,Ministry responsible for climate,unknown,synthetic,,decrease` },
  // Policy workspace (Phase 6.2 §5): SYNTHETIC milestones, actions, a reporting deadline, versioned policies, a
  // scenario projection and contributions. Not Grenada's policy, NDC or reporting calendar.
  { id: 'tds_gd_policy_2025', jurisdiction: 'GD', agency: 'tag_gd_ministry', kind: 'policy', title: 'Energy policy workspace (illustrative example — synthetic)', period: '2025', version: 1, state: 'published', submittedBy: 'usr_tr_contrib_min',
    csv: `record_type,ref,target_code,title,date,period,value,unit,status,responsible,evidence_ref,conditionality,policy_version,scenario,note
milestone,M-E1-2027,E-1,Interim milestone for renewable generation share,,2027,20,%,declared,Ministry responsible for energy,synthetic,conditional,,,illustrative
milestone,M-E2-2028,E-2,Interim milestone for renewable capacity share,,2028,35,%,declared,Ministry responsible for energy,synthetic,unconditional,,,illustrative
milestone,M-T1-2027,T-1,Interim milestone for electric vehicles,,2027,600,vehicles,declared,Transport authority,synthetic,conditional,,,illustrative
action,A-01,E-2,Utility-scale solar procurement programme,,,,,in_progress,Ministry responsible for energy,synthetic,,,,declared status
action,A-02,T-1,Duty concession for electric vehicles,,,,,implemented,Ministry of finance (synthetic),synthetic,,,,declared status
action,A-03,E-1,Net-metering reform,,,,,planned,Regulator (synthetic),synthetic,,,,declared status
deadline,D-BTR-1,,Transparency report submission (illustrative date only),2026-12-31,,,,upcoming,Ministry responsible for climate,synthetic,,,,not a real reporting calendar
policy,P-NEP,,National energy policy (synthetic),2011-01-01,,,,superseded,Ministry responsible for energy,synthetic,,1.0,,illustrative
policy,P-NEP-2,,National energy policy (synthetic),2025-07-01,,,,draft,Ministry responsible for energy,synthetic,,2.0,,illustrative
projection,PR-E1-2030,E-1,Renewable generation share if the pipeline is built,,2030,38,%,scenario,Ministry responsible for energy,synthetic,,,Planned pipeline (synthetic),a scenario not an observation
contribution,C-01,E-2,Synthetic solar park (pipeline),,,10,MW,planned,Independent power producer (synthetic),synthetic,,,,MW AC once commissioned
contribution,C-02,E-2,Synthetic hybrid PV + BESS,,,1.2,MW,in_progress,Utility (synthetic),synthetic,,,,MW AC once commissioned` },
  // Awaiting review: must never be visible to viewers, other countries or regional views.
  { id: 'tds_gd_gen_2025_v2', jurisdiction: 'GD', agency: 'tag_gd_utility', kind: 'generation', title: 'Electricity generation 2025, revised (synthetic, awaiting review)', period: '2025', version: 2, state: 'validated', submittedBy: 'usr_tr_contrib',
    csv: `${G}\n${gen('GD-MAIN', '2025', 199500, 6400, 8100, 3500, 47100000, 1800)}\n${gen('GD-CARRIACOU', '2025', 9300, 900, 420, 0, 2280000, 150)}\n${gen('GD-PM', '2025', 1250, 0, 90, 0, 316000)}` },
  { id: 'tds_xa_gen_2025', jurisdiction: 'XA', agency: 'tag_xa_ministry', kind: 'generation', title: 'Island A generation 2025 (fictional)', period: '2025', version: 1, state: 'published', submittedBy: 'usr_tr_xa',
    csv: `${G}\n${gen('XA-MAIN', '2025', 120000, 21000, 9000, 4000, 28500000)}` },
  { id: 'tds_xa_cap_2025', jurisdiction: 'XA', agency: 'tag_xa_ministry', kind: 'capacity', title: 'Island A capacity 2025 (fictional)', period: '2025', version: 1, state: 'published', submittedBy: 'usr_tr_xa',
    csv: `${G}\n${cap('XA-MAIN', '2025', 34, 14, 7, 3)}` },
  { id: 'tds_xb_gen_2025', jurisdiction: 'XB', agency: 'tag_xb_ministry', kind: 'generation', title: 'Island B generation 2025 (fictional)', period: '2025', version: 1, state: 'published', submittedBy: 'usr_tr_xb',
    csv: `${G}\n${gen('XB-MAIN', '2025', 80000, 2000, 1500, 500, 19000000)}` },
];

// ── Monthly series (Phase 6.2): SYNTHETIC. 2025 months sum exactly to the published 2025 annual figures; 2026 runs
// January–October with October deliberately INCOMPLETE (Petite Martinique did not report), so the latest month is a
// gap and year-to-date figures stop at September. Capacity is a stock: reported at quarter ends only (other months
// are gaps, never carried forward).
const SOLAR_W = [0.075, 0.082, 0.093, 0.092, 0.088, 0.080, 0.083, 0.084, 0.077, 0.079, 0.081, 0.086];
const LOAD_W = [0.080, 0.075, 0.083, 0.082, 0.086, 0.085, 0.088, 0.089, 0.084, 0.085, 0.082, 0.081];
const split = (total: number, w: number[]) => { const t = w.reduce((a, b) => a + b, 0); const v = w.map((x) => Math.round((total * x) / t)); v[11]! += total - v.reduce((a, b) => a + b, 0); return v; };
type Annual = { d: number; su: number; sd: number; sci: number; l: number; b: number };
const SYS_2025: Record<string, Annual> = {
  'GD-MAIN': { d: 199000, su: 6400, sd: 7900, sci: 3500, l: 47000000, b: 1800 }, 'GD-CARRIACOU': { d: 9300, su: 900, sd: 420, sci: 0, l: 2280000, b: 150 }, 'GD-PM': { d: 1250, su: 0, sd: 90, sci: 0, l: 316000, b: 0 },
};
const grow = (a: Annual): Annual => ({ d: Math.round(a.d * 0.97), su: Math.round(a.su * 1.3), sd: Math.round(a.sd * 1.2), sci: Math.round(a.sci * 1.15), l: Math.round(a.l * 0.97), b: Math.round(a.b * 1.1) });
const mm = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, '0')}`;
function monthlyGeneration(y: number, months: number, missing: { month: number; system: string } | null): TransitionDatasetFixture[] {
  const out: TransitionDatasetFixture[] = [];
  const per = Object.fromEntries(Object.entries(SYS_2025).map(([k, a]) => { const x = y === 2025 ? a : grow(a); return [k, { d: split(x.d, LOAD_W), su: split(x.su, SOLAR_W), sd: split(x.sd, SOLAR_W), sci: split(x.sci, SOLAR_W), l: split(x.l, LOAD_W), b: split(x.b, LOAD_W) }]; }));
  for (let m = 0; m < months; m++) {
    const p = mm(y, m);
    const rows = Object.entries(per).filter(([k]) => !(missing && missing.month === m && missing.system === k)).map(([k, v]) => gen(k, p, v.d[m]!, v.su[m]!, v.sd[m]!, v.sci[m]!, v.l[m]!, v.b[m]!));
    // 2026 months carry STATED measurement uncertainty (synthetic): metered diesel ±1 %, utility solar ±2 %, C&I ±5 %,
    // distributed solar ±15 % (export metered, self-use modelled). Confirmed zeros are exact; N/A rows carry none.
    const U: Record<string, string> = { 'generation_mwh,diesel': '1,high,,metered,self_checked', 'generation_mwh,solar_utility': '2,high,,metered,self_checked', 'generation_mwh,solar_ci': '5,medium,,billing,unverified',
      'generation_mwh,solar_distributed': '15,low,metered export + modelled self-consumption,model,unverified', 'generation_mwh,battery': '2,high,,metered,self_checked', 'diesel_litres,diesel': '1,high,,billing,self_checked' };
    const withU = (csv: string) => (y < 2026 ? csv : csv.split('\n').map((l) => { const f = l.split(','); const u = U[`${f[2]},${f[3]}`]; return u && f.length === 7 && f[4] !== '0' ? `${l},,,,${u.split(',')[0]},${u.split(',').slice(1).join(',')}` : l; }).join('\n'));
    out.push({ id: `tds_gd_gen_m_${p.replace('-', '_')}`, jurisdiction: 'GD', agency: 'tag_gd_utility', kind: 'generation', title: `Electricity generation ${p} (synthetic, monthly${missing && missing.month === m ? ', incomplete' : ''})`,
      period: p, version: 1, state: 'published', submittedBy: 'usr_tr_contrib', csv: withU(`${G}\n${rows.join('\n')}`) });
  }
  return out;
}
const quarterCapacity = (p: string, suMain: number, bMw: number, bMwh: number): TransitionDatasetFixture => ({
  id: `tds_gd_cap_m_${p.replace('-', '_')}`, jurisdiction: 'GD', agency: 'tag_gd_regulator', kind: 'capacity', title: `Installed capacity at end of ${p} (synthetic, quarterly)`, period: p, version: 1, state: 'published', submittedBy: 'usr_tr_contrib_reg',
  csv: `${G}\n${cap('GD-MAIN', p, 52, suMain, 6.8, 2.9, bMw, bMwh)}\n${cap('GD-CARRIACOU', p, 3.2, 0.7, 0.35, 0, 0.5, 1)}\n${cap('GD-PM', p, 0.6, 0, 0.08, 0)}` });
export const TRANSITION_MONTHLY_DATASETS: TransitionDatasetFixture[] = [
  ...monthlyGeneration(2025, 12, null), ...monthlyGeneration(2026, 10, { month: 9, system: 'GD-PM' }),
  quarterCapacity('2025-12', 4.5, 2, 4), quarterCapacity('2026-03', 4.5, 2, 4), quarterCapacity('2026-06', 6.0, 2, 4), quarterCapacity('2026-09', 6.0, 4, 8),
];
