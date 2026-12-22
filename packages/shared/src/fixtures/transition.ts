// Tropos Transition demonstration data — ENTIRELY SYNTHETIC (Phase 6 WS8; four countries since C.10.3C).
// The records of Grenada, Barbados, Saint Lucia and Jamaica are INVENTED for demonstration. They are not data of any
// government, utility, regulator or statistics office, no institution has adopted, endorsed or supplied anything, and the
// "NDC" rows are an illustrative example, not any country's NDC. XA and XB are fictional jurisdictions (ISO 3166
// user-assigned codes): XB shares nothing regionally and shows that such a country stays out of every comparison.
import type { DatasetKind } from '../domain/transition';

export const TRANSITION_JURISDICTIONS = [
  { code: 'GD', name: 'Grenada', hostingNote: 'Demo hosting. A production deployment needs a hosting and retention decision by the Government of Grenada.' },
  { code: 'BB', name: 'Barbados', hostingNote: 'Demo hosting. No institution of Barbados has adopted Tropos or supplied data.' },
  { code: 'LC', name: 'Saint Lucia', hostingNote: 'Demo hosting. No institution of Saint Lucia has adopted Tropos or supplied data.' },
  { code: 'JM', name: 'Jamaica', hostingNote: 'Demo hosting. No institution of Jamaica has adopted Tropos or supplied data.' },
  { code: 'XA', name: 'Synthetic Island A (fictional)', hostingNote: 'Fictional jurisdiction for demonstrations.' },
  { code: 'XB', name: 'Synthetic Island B (fictional)', hostingNote: 'Fictional jurisdiction for demonstrations.' },
] as const;
/** Synthetic sharing decisions: XB has not opted in, so its data must not appear in regional views. */
export const TRANSITION_OPT_IN = ['GD', 'BB', 'LC', 'JM', 'XA'] as const;

export const TRANSITION_SYSTEMS = [
  { id: 'GD-MAIN', jurisdiction: 'GD', name: 'Grenada main grid', boundaryNote: 'Synthetic boundary: mainland Grenada interconnected system. To be confirmed with the utility and regulator.' },
  { id: 'GD-CARRIACOU', jurisdiction: 'GD', name: 'Carriacou', boundaryNote: 'Synthetic boundary: Carriacou system. To be confirmed.' },
  { id: 'GD-PM', jurisdiction: 'GD', name: 'Petite Martinique', boundaryNote: 'Synthetic boundary: Petite Martinique supply. To be confirmed.' },
  { id: 'BB-MAIN', jurisdiction: 'BB', name: 'Barbados grid', boundaryNote: 'Synthetic boundary: one national system. Not confirmed with any institution.' },
  { id: 'LC-MAIN', jurisdiction: 'LC', name: 'Saint Lucia grid', boundaryNote: 'Synthetic boundary: one national system. Not confirmed with any institution.' },
  { id: 'JM-MAIN', jurisdiction: 'JM', name: 'Jamaica grid', boundaryNote: 'Synthetic boundary: one national system. Not confirmed with any institution.' },
  { id: 'XA-MAIN', jurisdiction: 'XA', name: 'Island A grid', boundaryNote: 'Fictional.' },
  { id: 'XB-MAIN', jurisdiction: 'XB', name: 'Island B grid', boundaryNote: 'Fictional.' },
] as const;

export const TRANSITION_AGENCIES = [
  { id: 'tag_gd_ministry', jurisdiction: 'GD', name: 'Ministry responsible for energy (synthetic account)', kind: 'ministry' },
  { id: 'tag_gd_utility', jurisdiction: 'GD', name: 'Electricity utility (synthetic account)', kind: 'utility' },
  { id: 'tag_gd_regulator', jurisdiction: 'GD', name: 'Utilities regulator (synthetic account)', kind: 'regulator' },
  { id: 'tag_gd_stats', jurisdiction: 'GD', name: 'Statistics office (synthetic account)', kind: 'statistics' },
  { id: 'tag_bb_ministry', jurisdiction: 'BB', name: 'Energy ministry of Barbados (synthetic account)', kind: 'ministry' },
  { id: 'tag_bb_regulator', jurisdiction: 'BB', name: 'Utilities regulator of Barbados (synthetic account)', kind: 'regulator' },
  { id: 'tag_lc_ministry', jurisdiction: 'LC', name: 'Energy ministry of Saint Lucia (synthetic account)', kind: 'ministry' },
  { id: 'tag_lc_regulator', jurisdiction: 'LC', name: 'Utilities regulator of Saint Lucia (synthetic account)', kind: 'regulator' },
  { id: 'tag_jm_ministry', jurisdiction: 'JM', name: 'Energy ministry of Jamaica (synthetic account)', kind: 'ministry' },
  { id: 'tag_jm_regulator', jurisdiction: 'JM', name: 'Utilities regulator of Jamaica (synthetic account)', kind: 'regulator' },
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
  { id: 'usr_tr_bb_data', email: 'transition.barbados-data@example.invalid', displayName: 'Barbados data officer (synthetic)', jurisdiction: 'BB', agency: 'tag_bb_ministry', roles: ['contributor'] },
  { id: 'usr_tr_bb_review', email: 'transition.barbados-reviewer@example.invalid', displayName: 'Barbados regulator analyst (synthetic)', jurisdiction: 'BB', agency: 'tag_bb_regulator', roles: ['reviewer'] },
  { id: 'usr_tr_bb_publish', email: 'transition.barbados@example.invalid', displayName: 'Barbados energy director (synthetic)', jurisdiction: 'BB', agency: 'tag_bb_ministry', roles: ['publisher'] },
  { id: 'usr_tr_lc_data', email: 'transition.saintlucia-data@example.invalid', displayName: 'Saint Lucia data officer (synthetic)', jurisdiction: 'LC', agency: 'tag_lc_ministry', roles: ['contributor'] },
  { id: 'usr_tr_lc_review', email: 'transition.saintlucia-reviewer@example.invalid', displayName: 'Saint Lucia regulator analyst (synthetic)', jurisdiction: 'LC', agency: 'tag_lc_regulator', roles: ['reviewer'] },
  { id: 'usr_tr_lc_publish', email: 'transition.saintlucia@example.invalid', displayName: 'Saint Lucia energy director (synthetic)', jurisdiction: 'LC', agency: 'tag_lc_ministry', roles: ['publisher'] },
  { id: 'usr_tr_jm_data', email: 'transition.jamaica-data@example.invalid', displayName: 'Jamaica data officer (synthetic)', jurisdiction: 'JM', agency: 'tag_jm_ministry', roles: ['contributor'] },
  { id: 'usr_tr_jm_review', email: 'transition.jamaica-reviewer@example.invalid', displayName: 'Jamaica regulator analyst (synthetic)', jurisdiction: 'JM', agency: 'tag_jm_regulator', roles: ['reviewer'] },
  { id: 'usr_tr_jm_publish', email: 'transition.jamaica@example.invalid', displayName: 'Jamaica energy director (synthetic)', jurisdiction: 'JM', agency: 'tag_jm_ministry', roles: ['publisher'] },
  { id: 'usr_tr_xa', email: 'transition.islanda@example.invalid', displayName: 'Island A energy officer (fictional)', jurisdiction: 'XA', agency: 'tag_xa_ministry', roles: ['contributor', 'reviewer', 'publisher'] },
  { id: 'usr_tr_xb', email: 'transition.islandb@example.invalid', displayName: 'Island B energy officer (fictional)', jurisdiction: 'XB', agency: 'tag_xb_ministry', roles: ['contributor', 'reviewer', 'publisher'] },
  { id: 'usr_tr_regional', email: 'transition.regional@example.invalid', displayName: 'Regional analyst (synthetic)', jurisdiction: null, agency: 'tag_regional', roles: [] },
] as const;
/** One person who was granted read access by each of the four countries separately (an ordinary viewer membership per
 *  country: published data only, no regional role, no right to submit, review or publish). */
export const TRANSITION_GUEST = { id: 'usr_tr_four', email: 'transition.fourcountries@example.invalid', displayName: 'Programme officer, four countries (synthetic)',
  memberships: [{ jurisdiction: 'GD', agency: 'tag_gd_ministry' }, { jurisdiction: 'BB', agency: 'tag_bb_ministry' }, { jurisdiction: 'LC', agency: 'tag_lc_ministry' }, { jurisdiction: 'JM', agency: 'tag_jm_ministry' }] } as const;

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

// ── Barbados, Saint Lucia, Jamaica (C.10.3C): invented figures, one national system each, annual datasets ──
type Tech = Partial<Record<'solar_utility' | 'solar_distributed' | 'solar_ci' | 'wind' | 'hydro' | 'diesel' | 'hfo', number>>;
const ALL_GEN = ['solar_utility', 'solar_distributed', 'solar_ci', 'wind', 'geothermal', 'hydro', 'other_renewable', 'diesel', 'hfo', 'other_fossil'];
const st = (t: string, verified: boolean) => (verified ? 'verified' : t === 'solar_distributed' ? 'estimated' : t === 'solar_utility' || t === 'wind' || t === 'hydro' ? 'measured' : 'reported');
/** Every technology is declared: a value, or "not applicable" because the synthetic system does not have it. */
const rowsOf = (sys: string, y: string, metric: string, v: Tech, verified: boolean) =>
  ALL_GEN.map((t) => { const x = v[t as keyof Tech]; return x == null ? `${sys},${y},${metric},${t},,reported,,not_applicable` : `${sys},${y},${metric},${t},${x},${st(t, verified)},`; });
const genC = (sys: string, y: string, v: Tech, litres: number, battery = 0) => [...rowsOf(sys, y, 'generation_mwh', v, false), `${sys},${y},diesel_litres,diesel,${litres},reported,`,
  ...(battery ? [`${sys},${y},generation_mwh,battery,${battery},measured,discharge (excluded from generation)`] : []), ...na(sys, y, 'imports_mwh', ['all']), ...na(sys, y, 'exports_mwh', ['all'])].join('\n');
const capC = (sys: string, y: string, v: Tech, mw = 0, mwh = 0, verified = false) => [...rowsOf(sys, y, 'capacity_mw_ac', v, verified),
  ...(mw ? [`${sys},${y},storage_mw,battery,${mw},${verified ? 'verified' : 'reported'},`, `${sys},${y},storage_mwh,battery,${mwh},${verified ? 'verified' : 'reported'},`] : [...na(sys, y, 'storage_mw', ['battery']), ...na(sys, y, 'storage_mwh', ['battery'])])].join('\n');
const NDC_H = 'ndc_version,code,scope,description,conditionality,baseline_year,target_year,indicator,target_value,unit,responsible_agency,implementation_status,evidence_ref,baseline_value,target_direction';
const NDC_V = 'Illustrative example (synthetic)';
const PROJ_H = 'system_id,name,technology,segment,status,ac_mw,dc_mwp,storage_mw,storage_mwh,commissioned_year,data_status,responsible_org,planned_commissioning,milestones';

export interface TransitionDatasetFixture {
  id: string; jurisdiction: string; agency: string; kind: DatasetKind; title: string; period: string; version: number;
  state: 'validated' | 'published' | 'superseded'; submittedBy: string; csv: string;
}
const countrySet = (code: string, name: string): ((kind: DatasetKind, period: string, what: string, csv: string, more?: { version?: number; state?: 'validated' | 'published' }) => TransitionDatasetFixture) => {
  const k = code.toLowerCase();
  return (kind, period, what, csv, more = {}) => ({ id: `tds_${k}_${{ generation: 'gen', capacity: 'cap', projects: 'proj', ndc: 'ndc', ev: 'ev', policy: 'policy' }[kind]}_${period}${more.version && more.version > 1 ? `_v${more.version}` : ''}`,
    jurisdiction: code, agency: `tag_${k}_ministry`, kind, title: `${what} (synthetic)`.replace('{name}', name), period, version: more.version ?? 1, state: more.state ?? 'published', submittedBy: `usr_tr_${k}_data`, csv });
};
const BB = countrySet('BB', 'Barbados'), LC = countrySet('LC', 'Saint Lucia'), JM = countrySet('JM', 'Jamaica');
/**
 * The three countries differ on purpose, so that a comparison shows what is not known as clearly as what is:
 *  - Barbados: every kind published; end-of-2025 capacity independently verified (synthetic verification).
 *  - Saint Lucia: the vehicle registry was submitted and is NOT published, and there is no policy workspace.
 *  - Jamaica: starts in 2024 and burns heavy fuel oil, for which Tropos holds no emission factor: CO₂ is unavailable.
 */
const COUNTRY_DATASETS: TransitionDatasetFixture[] = [
  BB('generation', '2023', 'Electricity generation 2023', `${G}\n${genC('BB-MAIN', '2023', { diesel: 821000, solar_utility: 47000, solar_distributed: 66000, solar_ci: 19000 }, 187600000)}`),
  BB('generation', '2024', 'Electricity generation 2024', `${G}\n${genC('BB-MAIN', '2024', { diesel: 797000, solar_utility: 58000, solar_distributed: 77000, solar_ci: 24000 }, 181300000, 2600)}`),
  BB('generation', '2025', 'Electricity generation 2025', `${G}\n${genC('BB-MAIN', '2025', { diesel: 763000, solar_utility: 79000, solar_distributed: 91000, solar_ci: 30000 }, 172400000, 7400)}`),
  // Submitted and awaiting review: must never be visible to viewers, other countries or regional views.
  BB('generation', '2025', 'Electricity generation 2025, revised, awaiting review', `${G}\n${genC('BB-MAIN', '2025', { diesel: 700000, solar_utility: 140000, solar_distributed: 95000, solar_ci: 31000 }, 158000000, 7400)}`, { version: 2, state: 'validated' }),
  BB('capacity', '2024', 'Installed capacity at end of 2024', `${G}\n${capC('BB-MAIN', '2024', { diesel: 236, solar_utility: 31, solar_distributed: 47, solar_ci: 14 }, 5, 20)}`),
  BB('capacity', '2025', 'Installed capacity at end of 2025', `${G}\n${capC('BB-MAIN', '2025', { diesel: 236, solar_utility: 43, solar_distributed: 56, solar_ci: 18 }, 15, 60, true)}`),
  BB('ev', '2024', 'Electric vehicles registered, end of 2024', `${G}\n,2024,ev_stock,ev_bev,1430,reported,\n,2024,ev_stock,ev_phev,310,reported,`),
  BB('ev', '2025', 'Electric vehicles registered, end of 2025', `${G}\n,2025,ev_stock,ev_bev,2360,reported,\n,2025,ev_stock,ev_phev,490,reported,`),
  BB('projects', '2025', 'Renewable energy project register 2025', `${PROJ_H}
BB-MAIN,Synthetic solar farm A,solar_utility,utility_scale,operational,25,30,,,2023,reported,Independent power producer (synthetic),,
BB-MAIN,Synthetic solar farm B,solar_utility,utility_scale,operational,18,22,,,2025,reported,Independent power producer (synthetic),,
BB-MAIN,Distributed rooftop solar (aggregate),solar_distributed,residential_distributed,operational,56,63,,,2025,estimated,,,
BB-MAIN,Synthetic grid battery,battery,utility_scale,operational,,,15,60,2025,reported,Utility (synthetic),,
BB-MAIN,Synthetic solar farm C,solar_utility,utility_scale,under_construction,30,36,,,,reported,Independent power producer (synthetic),2026,Civil works@2026-03@completed;Commissioning@2026-12@scheduled
BB-MAIN,Synthetic onshore wind (pipeline),wind,utility_scale,feasibility,30,,,,,projected,Ministry (synthetic),2029,Wind measurement@2027-06@scheduled`),
  BB('ndc', '2025', "NDC tracker (illustrative example, not {name}'s NDC)", `${NDC_H}
${NDC_V},E-1,electricity,Raise renewable electricity generation share,conditional,2015,2030,re_generation_share,60,%,Energy ministry (synthetic),in_progress,synthetic,3,increase
${NDC_V},E-2,electricity,Raise renewable installed capacity share,unconditional,2015,2030,re_capacity_share,65,%,Energy ministry (synthetic),in_progress,synthetic,5,increase
${NDC_V},T-1,transport,Electric vehicles in use,conditional,2020,2030,ev_stock,12000,vehicles,Transport authority (synthetic),in_progress,synthetic,350,increase
${NDC_V},X-1,economy_wide,Economy-wide greenhouse gas reduction against baseline,conditional,2015,2030,,30,% below baseline,Climate ministry (synthetic),unknown,synthetic,,decrease`),
  BB('policy', '2025', 'Energy policy workspace (illustrative example)', `record_type,ref,target_code,title,date,period,value,unit,status,responsible,evidence_ref,conditionality,policy_version,scenario,note
milestone,M-E1-2027,E-1,Interim milestone for renewable generation share,,2027,35,%,declared,Energy ministry (synthetic),synthetic,conditional,,,illustrative
action,A-01,E-1,Storage procurement round,,,,,in_progress,Energy ministry (synthetic),synthetic,,,,declared status
action,A-02,T-1,Public fleet replacement programme,,,,,in_progress,Transport authority (synthetic),synthetic,,,,declared status`),

  LC('generation', '2023', 'Electricity generation 2023', `${G}\n${genC('LC-MAIN', '2023', { diesel: 391000, solar_utility: 5100, solar_distributed: 3800, solar_ci: 2500 }, 90800000)}`),
  LC('generation', '2024', 'Electricity generation 2024', `${G}\n${genC('LC-MAIN', '2024', { diesel: 389000, solar_utility: 5200, solar_distributed: 4900, solar_ci: 3400 }, 90100000)}`),
  LC('generation', '2025', 'Electricity generation 2025', `${G}\n${genC('LC-MAIN', '2025', { diesel: 383000, solar_utility: 11800, solar_distributed: 6400, solar_ci: 4300 }, 88500000)}`),
  LC('capacity', '2024', 'Installed capacity at end of 2024', `${G}\n${capC('LC-MAIN', '2024', { diesel: 87, solar_utility: 3, solar_distributed: 3.7, solar_ci: 2.2 })}`),
  LC('capacity', '2025', 'Installed capacity at end of 2025', `${G}\n${capC('LC-MAIN', '2025', { diesel: 87, solar_utility: 13, solar_distributed: 4.9, solar_ci: 2.9 })}`),
  LC('ev', '2025', 'Electric vehicles registered, end of 2025, awaiting review', `${G}\n,2025,ev_stock,ev_bev,431,reported,\n,2025,ev_stock,ev_phev,77,reported,`, { state: 'validated' }),
  LC('projects', '2025', 'Renewable energy project register 2025', `${PROJ_H}
LC-MAIN,Synthetic solar farm 1,solar_utility,utility_scale,operational,3,3.6,,,2018,reported,Utility (synthetic),,
LC-MAIN,Synthetic solar farm 2,solar_utility,utility_scale,operational,10,12,,,2025,reported,Independent power producer (synthetic),,
LC-MAIN,Synthetic solar and storage (pipeline),solar_utility,utility_scale,procurement,12,14.5,,,,projected,Independent power producer (synthetic),2027,Tender award@2026-10@delayed
LC-MAIN,Synthetic geothermal study,geothermal,utility_scale,feasibility,20,,,,,projected,Ministry (synthetic),2032,Exploration drilling@2028-06@scheduled`),
  LC('ndc', '2025', "NDC tracker (illustrative example, not {name}'s NDC)", `${NDC_H}
${NDC_V},E-1,electricity,Raise renewable electricity generation share,conditional,2015,2030,re_generation_share,35,%,Energy ministry (synthetic),in_progress,synthetic,1,increase
${NDC_V},E-2,electricity,Raise renewable installed capacity share,unconditional,2015,2030,re_capacity_share,40,%,Energy ministry (synthetic),in_progress,synthetic,1,increase
${NDC_V},T-1,transport,Electric vehicles in use,conditional,2020,2030,ev_stock,4000,vehicles,Transport authority (synthetic),in_progress,synthetic,40,increase`),

  JM('generation', '2024', 'Electricity generation 2024', `${G}\n${genC('JM-MAIN', '2024', { hfo: 2470000, diesel: 742000, wind: 231000, hydro: 148000, solar_utility: 126000, solar_distributed: 57000, solar_ci: 43000 }, 171900000)}`),
  JM('generation', '2025', 'Electricity generation 2025', `${G}\n${genC('JM-MAIN', '2025', { hfo: 2390000, diesel: 718000, wind: 238000, hydro: 152000, solar_utility: 171000, solar_distributed: 74000, solar_ci: 54000 }, 166100000, 9100)}`),
  JM('capacity', '2025', 'Installed capacity at end of 2025', `${G}\n${capC('JM-MAIN', '2025', { hfo: 510, diesel: 215, wind: 88, hydro: 25, solar_utility: 83, solar_distributed: 41, solar_ci: 28 }, 20, 20)}`),
  JM('ev', '2025', 'Electric vehicles registered, end of 2025', `${G}\n,2025,ev_stock,ev_bev,1180,estimated,registry sample\n,2025,ev_stock,ev_phev,260,estimated,registry sample`),
  JM('projects', '2025', 'Renewable energy project register 2025', `${PROJ_H}
JM-MAIN,Synthetic wind farm 1,wind,utility_scale,operational,52,,,,2016,reported,Independent power producer (synthetic),,
JM-MAIN,Synthetic wind farm 2,wind,utility_scale,operational,36,,,,2019,reported,Independent power producer (synthetic),,
JM-MAIN,Synthetic run-of-river hydro (aggregate),hydro,utility_scale,operational,25,,,,1998,reported,Utility (synthetic),,
JM-MAIN,Synthetic solar farm 1,solar_utility,utility_scale,operational,83,100,,,2025,reported,Independent power producer (synthetic),,
JM-MAIN,Synthetic solar round (pipeline),solar_utility,utility_scale,approved,90,108,,,,projected,Independent power producer (synthetic),2028,Financial close@2027-02@scheduled;Commissioning@2028-09@scheduled
JM-MAIN,Synthetic wind extension,wind,utility_scale,proposed,40,,,,,projected,Developer (synthetic),,`),
  JM('ndc', '2025', "NDC tracker (illustrative example, not {name}'s NDC)", `${NDC_H}
${NDC_V},E-1,electricity,Raise renewable electricity generation share,conditional,2015,2030,re_generation_share,45,%,Energy ministry (synthetic),in_progress,synthetic,8,increase
${NDC_V},E-2,electricity,Raise renewable installed capacity share,unconditional,2015,2030,re_capacity_share,50,%,Energy ministry (synthetic),in_progress,synthetic,11,increase
${NDC_V},X-1,economy_wide,Economy-wide greenhouse gas reduction against baseline,conditional,2015,2030,,25,% below baseline,Climate ministry (synthetic),unknown,synthetic,,decrease`),
];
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
  ...COUNTRY_DATASETS,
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
