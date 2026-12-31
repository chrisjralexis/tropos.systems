// Shell: chrome, navigation, modals and toasts
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import { useScreen } from '@tropos/ui-web';
import type { V } from './types';
import { FleetOverview } from './views/FleetOverview';
import { Vehicles } from './views/Vehicles';
import { Schedule } from './views/Schedule';
import { Depot } from './views/Depot';
import { Costs } from './views/Costs';
import { OpOverview } from './views/OpOverview';
import { Chargers } from './views/Chargers';
import { Sessions } from './views/Sessions';
import { Tariffs } from './views/Tariffs';
import { Revenue } from './views/Revenue';
import { HostSite } from './views/HostSite';
import { Health } from './views/Health';
import { Portfolio } from './views/Portfolio';
import { Departments } from './views/Departments';
import { Access } from './views/Access';
import { Admin } from './views/Admin';
import { Driver } from './views/Driver';
import { Energy } from './views/Energy';
import { Readiness } from './views/Readiness';
import { FleetAccess } from './views/FleetAccess';
import { Notice } from './views/Notice';
import { Audit } from './views/Audit';
import { ChargerMaintenance, ChargerQuestions, GettingStarted, JobFailures, MessageDelivery, ReportingConsent, SupportCasePanel, WorkQuestions } from './Workflows';
import { AiControls } from './AiControls';
import { PrivacyRequests } from './views/PrivacyRequests';
import { StorageReconciliation } from './StorageReconciliation';
import { CsmsReview, FleetVehicleOnboarding, PaymentReconciliation, PublicChargingContext, PlatformAccounts, PlatformApprovals, PlatformIncidents, PlatformIntegrations, PlatformSubscriptions, PlatformTerritories } from './PlatformConsole';
import { RecoveryPanel } from './Recovery';
import { Disputes } from './views/Disputes';
import { Support } from './views/Support';
import { National } from './views/National';
import { Emissions } from './views/Emissions';
import { Grid } from './views/Grid';

export function Template({ v }: { v: V }) {
  // Tab title, scroll position, focus and the short movement of the content: the same rules as in the other applications (C.10.6).
  useScreen({ title: v.title, product: 'Tropos Operations', screen: v.screenKey ?? null, part: v.pending ? 'waiting' : 'ready', partContent: () => document.querySelector('.ops-content') });
  const roleButtons = (<>
          {v.roleVisible("fleet") ? (
          <button onClick={v.setFleet} aria-pressed={v.pFleet} style={{ "height": "32px", "padding": "0 13px", "border": `1px solid ${v.bFleet}`, "background": `${v.gFleet}`, "color": `${v.cFleet}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
            Fleet manager
          </button>
          ) : null}
          {v.roleVisible("operator") ? (
          <button onClick={v.setOperator} aria-pressed={v.pOperator} style={{ "height": "32px", "padding": "0 13px", "border": `1px solid ${v.bOperator}`, "background": `${v.gOperator}`, "color": `${v.cOperator}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
            Charge operator
          </button>
          ) : null}
          {v.roleVisible("orgrole") ? (
          <button onClick={v.setOrgRole} aria-pressed={v.pOrgRole} style={{ "height": "32px", "padding": "0 13px", "border": `1px solid ${v.bOrgRole}`, "background": `${v.gOrgRole}`, "color": `${v.cOrgRole}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
            Organisation / government
          </button>
          ) : null}
          {v.roleVisible("admin") ? (
          <button onClick={v.setAdmin} aria-pressed={v.pAdmin} style={{ "height": "32px", "padding": "0 13px", "border": `1px solid ${v.bAdmin}`, "background": `${v.gAdmin}`, "color": `${v.cAdmin}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
            Tropos admin
          </button>
          ) : null}
          {v.roleVisible("driver") ? (
          <button onClick={v.setDriver} aria-pressed={v.pDriver} style={{ "height": "32px", "padding": "0 13px", "border": `1px solid ${v.bDriver}`, "background": `${v.gDriver}`, "color": `${v.cDriver}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
            Fleet driver
          </button>
          ) : null}
          {v.roleVisible("ministry") ? (
          <button onClick={v.setMinistry} aria-pressed={v.pMinistry} style={{ "height": "32px", "padding": "0 13px", "border": `1px solid ${v.bMinistry}`, "background": `${v.gMinistry}`, "color": `${v.cMinistry}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
            Ministry / national
          </button>
          ) : null}
          {v.roleVisible("host") ? (
          <button onClick={v.setHost} aria-pressed={v.pHost} style={{ "height": "32px", "padding": "0 13px", "border": `1px solid ${v.bHost}`, "background": `${v.gHost}`, "color": `${v.cHost}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
            Site owner
          </button>
          ) : null}
          {v.roleVisible("energy") ? (
          <button onClick={v.setEnergy} aria-pressed={v.pEnergy} style={{ "height": "32px", "padding": "0 13px", "border": `1px solid ${v.bEnergy}`, "background": `${v.gEnergy}`, "color": `${v.cEnergy}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
            Energy orchestration
          </button>
          ) : null}
  </>);
  return (
    <>
      <div className="ops-root" style={{ "minHeight": "100vh", "display": "flex", "flexDirection": "column", "background": "#EDEBE6" }}>
        <div className="ops-chrome" style={{ "display": "flex", "alignItems": "center", "gap": "10px 14px", "flexWrap": "wrap", "padding": "7px 22px", "background": "#E3E52C", "color": "#174C4F" }}>
          <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".14em" }}>
            {v.bannerTitle}
          </span>
          <span style={{ "font": "500 12.5px Archivo,sans-serif" }}>
            {v.bannerText}
          </span>
          <span style={{ "marginLeft": "auto", "display": "flex", "gap": "8px", "flexWrap": "wrap" }}>
{v.isDemo ? (<>
            <a href="/start.html" style={{ "alignSelf": "center", "font": "600 12px Archivo,sans-serif", "color": "#174C4F", "minHeight": "24px", "display": "inline-flex", "alignItems": "center" }}>Back to the Experience Centre</a>
            {v.tests?.length ? <><button onClick={v.openTests} style={{ "height": "28px", "padding": "0 11px", "border": "1px solid #174C4F", "background": "#174C4F", "color": "#F1F5F3", "borderRadius": "7px", "font": "600 12px Archivo,sans-serif", "cursor": "pointer" }}>
              {"Test script · "}{v.testsDoneCount}{"/"}{v.testsTotal}
            </button>
            <button onClick={v.resetDemo} style={{ "height": "28px", "padding": "0 11px", "border": "1px solid #174C4F", "background": "transparent", "color": "#174C4F", "borderRadius": "7px", "font": "600 12px Archivo,sans-serif", "cursor": "pointer" }}>
              Reset demo
            </button></> : null}
          </>) : (
            <button onClick={v.signOut} style={{ "height": "28px", "padding": "0 11px", "border": "1px solid #174C4F", "background": "transparent", "color": "#174C4F", "borderRadius": "7px", "font": "600 12px Archivo,sans-serif", "cursor": "pointer" }}>Sign out</button>
            )}
          </span>
          {v.isDemo ? (
          <span className="ops-persona" data-nav-row="" role="group" aria-label="Demo persona (sandbox only)" style={{ "display": "flex", "alignItems": "center", "gap": "6px", "flexWrap": "wrap", "flexBasis": "100%" }}>
            <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".12em" }}>VIEW AS</span>
            {roleButtons}
          </span>
          ) : null}
        </div>
        <div className="ops-chrome" style={{ "display": "flex", "alignItems": "center", "gap": "18px", "padding": "14px 22px", "background": "#174C4F", "flexWrap": "wrap" }}>
          <span style={{ "width": "38px", "height": "38px", "flex": "none", "background": "#F1F5F3", "borderRadius": "9px", "display": "flex", "alignItems": "center", "justifyContent": "center" }}>
            <img src="assets/reap-mark.png" alt="REAP" style={{ "width": "28px", "height": "28px", "objectFit": "contain" }} />
          </span>
          <div style={{ "display": "flex", "flexDirection": "column", "gap": "2px" }}>
            <span style={{ "font": "600 12px/1 'JetBrains Mono',monospace", "letterSpacing": ".3em", "color": "#E3E52C" }}>
              TROPOS
            </span>
            <span style={{ "font": "400 11px/1 Archivo,sans-serif", "color": "#A9C6C5" }}>
              Operations Platform
            </span>
          </div>
          <div className="ops-head__line" style={{ "width": "1px", "height": "26px", "background": "#2A6467" }}></div>
          <div className="ops-head__org">
          {(v.tenants?.length ?? 0) > 1 ? (
            <select className="ops-org ops-org--pick" aria-label="Organisation" value={v.tenantId} onChange={(e) => v.pickOrg?.(e.target.value)}>
              {v.tenants!.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          ) : <span className="ops-org" title="Organisation"><span className="tp-sr">Organisation: </span>{v.org || (v.pending ? '' : '—')}</span>}
          </div>
          <div style={{ "marginLeft": "auto", "display": "flex", "alignItems": "center", "gap": "8px", "flexWrap": "wrap", "visibility": v.pending ? "hidden" : "visible" }}>
            {v.toggleCurrency ? <button onClick={v.toggleCurrency} style={{ "height": "34px", "padding": "0 12px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "8px", "font": "600 11.5px 'JetBrains Mono',monospace", "color": "#F1F5F3", "cursor": "pointer" }}>
              {v.currency}
            </button> : <span title="Amounts are shown in the currency they were recorded in" style={{ "height": "34px", "padding": "0 12px", "border": "1px solid #2A6467", "borderRadius": "8px", "display": "inline-flex", "alignItems": "center", "font": "600 11.5px 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>{v.currency}</span>}
            <button onClick={v.toggleAlerts} aria-label={v.bellLabel} aria-expanded={v.alertsExpanded} style={{ "height": "34px", "padding": "0 12px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "8px", "display": "flex", "alignItems": "center", "gap": "7px", "cursor": "pointer" }}>
              <span style={{ "width": "7px", "height": "7px", "borderRadius": "4px", "background": `${v.bellDot}` }}></span>
              <span style={{ "font": "600 11.5px 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                {v.unread}
              </span>
            </button>
            <button onClick={v.toggleUser} aria-label={`${v.userInitials}: account menu for ${v.userName}`} aria-expanded={v.userExpanded} style={{ "width": "34px", "height": "34px", "borderRadius": "17px", "border": "0", "background": "#2A6467", "display": "flex", "alignItems": "center", "justifyContent": "center", "font": "600 12px Archivo,sans-serif", "color": "#F1F5F3", "cursor": "pointer" }}>
              {v.userInitials}
            </button>
          </div>
        </div>
        {/* C.9.5: persona switching in the demo lives in the sandbox banner (above); real multi-role accounts get a
            compact role row; a single-role account sees no switcher. */}
        {!v.isDemo && v.roleCount > 1 ? (
        <div className="ops-chrome" role="group" aria-label="Role" style={{ "display": "flex", "alignItems": "center", "gap": "6px", "padding": "8px 22px", "background": "#fff", "borderBottom": "1px solid #D8D5CF", "flexWrap": "wrap" }}>
          <span style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".14em", "color": "#5F6270", "marginRight": "6px" }}>
            ROLE
          </span>
          {roleButtons}
        </div>
        ) : null}
        <div className="ops-shell" style={{ "display": "flex", "flex": "1", "alignItems": "stretch", "minHeight": "0" }}>
          <nav className="ops-side ops-chrome" data-nav-row="" aria-label={`${v.navTitle} sections`} style={{ "width": "210px", "flex": "none", "background": "#fff", "borderRight": "1px solid #D8D5CF", "padding": "16px 12px", "display": "flex", "flexDirection": "column", "gap": "3px" }}>
            <div className="ops-side-title" style={{ "padding": "0 10px 10px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".14em", "color": "#5F6270" }}>
              {v.navTitle}
            </div>
            {(v.nav ?? []).map((n: any, n$i: number) => (
              <Fragment key={n$i}>
                {/* A real link: it can be opened in another tab, copied and shared. A plain click changes the screen in place. */}
                <a href={n.href} aria-current={n.current} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); n.go(); }}>
                  <span>{n.label}</span>
                  {n.tag ? <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em", "color": `${n.tagColor}` }}>{n.tag}</span> : null}
                </a>
              </Fragment>
            ))}
            <div className="ops-side-foot" style={{ "marginTop": "22px", "padding": "14px 10px 0", "borderTop": "1px solid #EFEDE8" }}>
              <div style={{ "font": "400 11px/1.5 Archivo,sans-serif", "color": "#5F6270" }}>
                {v.navFooter}
              </div>
              <div style={{ "marginTop": "16px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".14em", "color": "#5F6270" }}>
                OPERATED BY
              </div>
              <img src="assets/reap-wordmark.png" alt="Renewable Energy Asset Performance Ltd." style={{ "marginTop": "8px", "width": "100%", "maxWidth": "168px", "height": "auto", "display": "block" }} />
            </div>
          </nav>
          <main className="ops-main" style={{ "flex": "1", "minWidth": "0", "padding": "24px 26px 56px", "overflow": "auto" }}>
            <details className="ops-chrome ops-prov" hidden={!!v.pending} style={{ "margin": "-8px 0 12px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
              <summary style={{ "cursor": "pointer", "minHeight": "28px", "display": "flex", "alignItems": "center", "gap": "8px" }}>
              <span style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".12em" }}>
                EVERY FIGURE SAYS WHERE IT CAME FROM
              </span>
              <span>· what the labels mean</span>
              </summary>
              <div style={{ "display": "flex", "flexWrap": "wrap", "alignItems": "center", "gap": "6px 10px", "padding": "8px 0 4px" }}>
              {(v.provKey ?? []).map((pk: any, pk$i: number) => (
                <Fragment key={pk$i}>
                  <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "5px" }}>
                    <span style={{ "padding": "2px 6px", "borderRadius": "999px", "background": `${pk.bg}`, "color": `${pk.fg}`, "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                      {pk.label}
                    </span>
                    {pk.note}
                  </span>
                </Fragment>
              ))}
              </div>
            </details>
            {v.dataNotice || v.sampleNotice ? (
              <div className="ops-chrome" role="status" data-testid="data-notice" style={{ "margin": "0 0 16px", "display": "flex", "flexWrap": "wrap", "gap": "6px 14px", "padding": "9px 13px", "borderRadius": "9px", "background": `${v.sampleNotice ? '#FDF6E7' : v.dataNoticeBg}`, "font": "500 12px/1.4 Archivo,sans-serif", "color": `${v.sampleNotice ? '#7A4E06' : '#0E3336'}` }}>
                {v.dataNotice ? <span>{v.dataNotice}</span> : null}
                {v.sampleNotice ? <span style={{ "fontWeight": 600 }}>{v.sampleNotice}</span> : null}
              </div>
            ) : null}
            <div style={{ "display": "flex", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "18px", "flexWrap": "wrap", "marginBottom": "20px" }}>
              <div>
                <div style={{ "display": "flex", "alignItems": "center", "gap": "10px" }}>
                  <h1 style={{ "margin": "0", "font": "600 27px/1.1 Archivo,sans-serif", "letterSpacing": "-.022em" }}>
                    {v.title}
                  </h1>
                  {v.phase ? <span style={{ "padding": "4px 8px", "borderRadius": "6px", "background": `${v.phaseBg}`, "color": `${v.phaseColor}`, "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em" }}>
                    {v.phase}
                  </span> : null}
                </div>
                <div style={{ "marginTop": "7px", "font": "400 14px/1.5 Archivo,sans-serif", "color": "#5F6270", "maxWidth": "640px", "textWrap": "pretty" }}>
                  {v.subtitle}
                </div>
              </div>
              <div className="ops-chrome" style={{ "display": v.pending ? "none" : "flex", "gap": "8px" }}>
                <button onClick={v.exportCsv} disabled={!!v.exportDisabledReason} title={v.exportDisabledReason || undefined} aria-describedby={v.exportDisabledReason ? 'export-unavailable' : undefined} style={{ "height": "36px", "padding": "0 13px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "9px", "font": "600 12.5px Archivo,sans-serif", "color": "#14151A", "cursor": v.exportDisabledReason ? "not-allowed" : "pointer", "opacity": v.exportDisabledReason ? 0.55 : 1 }}>
                  Export CSV
                </button>
                <button onClick={v.exportPdf} style={{ "height": "36px", "padding": "0 13px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "9px", "font": "600 12.5px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                  Export PDF
                </button>
                {v.exportDisabledReason ? <span id="export-unavailable" style={{ "position": "absolute", "width": "1px", "height": "1px", "overflow": "hidden", "clip": "rect(0 0 0 0)" }}>{v.exportDisabledReason}</span> : null}
              </div>
            </div>
            <div className="ops-content">
            {v.pending ? v.pending : <>
            {v.vFleetOverview ? <FleetOverview v={v} /> : null}
            {v.vVehicles ? <Vehicles v={v} /> : null}
            {v.vVehicles && v.console && v.canWriteVehicles ? <div style={{ marginTop: '14px' }}><FleetVehicleOnboarding {...v.console} /></div> : null}
            {v.vSchedule ? <Schedule v={v} /> : null}
            {v.vDepot ? <Depot v={v} /> : null}
            {v.vCosts ? <Costs v={v} /> : null}
            {v.vOpOverview ? <OpOverview v={v} /> : null}
            {v.vChargers && v.console ? <div style={{ marginBottom: '14px' }}><ChargerQuestions {...v.console} /></div> : null}
            {v.vChargers ? <Chargers v={v} /> : null}
            {v.vChargers && v.console && v.canWriteWorkOrders ? <div style={{ marginTop: '14px' }}><ChargerMaintenance {...v.console} /></div> : null}
            {v.vSessions ? <Sessions v={v} /> : null}
            {v.vTariffs ? <Tariffs v={v} /> : null}
            {v.vRevenue ? <Revenue v={v} /> : null}
            {v.vHostSite ? <HostSite v={v} /> : null}
            {v.vHealth ? <Health v={v} /> : null}
            {v.vHealth && v.console && v.isPlatformAdmin ? <div style={{ marginTop: '14px' }}><WorkQuestions {...v.console} /></div> : null}
            {v.vHealth && v.console && v.isPlatformAdmin ? <div style={{ marginTop: '14px' }}><JobFailures {...v.console} /></div> : null}
            {v.vHealth && v.console && v.isPlatformAdmin ? <div style={{ marginTop: '14px' }}><MessageDelivery {...v.console} /></div> : null}
            {v.vHealth && v.console && v.isPlatformAdmin ? <div style={{ marginTop: '14px' }}><AiControls {...v.console} /></div> : null}
            {v.vHealth && v.console && v.isPlatformAdmin ? <div style={{ marginTop: '14px' }} id="storage-reconciliation"><StorageReconciliation {...v.console} /></div> : null}
            {v.vPortfolio ? <Portfolio v={v} /> : null}
            {v.vDepartments ? <Departments v={v} /> : null}
            {v.vAccess ? <Access v={v} /> : null}
            {v.vAccess && v.console && v.isOrgAdmin ? <div style={{ marginTop: '14px' }}><GettingStarted {...v.console} /></div> : null}
            {v.vAccess && v.console && v.isOrgAdmin ? <div style={{ marginTop: '14px' }}><ReportingConsent {...v.console} /></div> : null}
            {v.vAdmin ? <Admin v={v} /> : null}
            {v.vDriver ? <Driver v={v} /> : null}
            {v.vEnergy ? <Energy v={v} /> : null}
            {v.vReadiness ? <Readiness v={v} /> : null}
            {v.vFleetAccess ? <FleetAccess v={v} /> : null}
            {v.vNotice ? <Notice v={v} /> : null}
            {v.vAudit ? <Audit v={v} /> : null}
            {v.vPrivacy && v.console ? <PrivacyRequests {...v.console} /> : null}
            {v.vApprovals && v.console ? <PlatformApprovals {...v.console} /> : null}
            {v.vIncidents && v.console ? <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}><RecoveryPanel {...v.console} /><PlatformIncidents {...v.console} /><PlatformAccounts {...v.console} /></div> : null}
            {v.vIntegrations && v.console ? <PlatformIntegrations {...v.console} /> : null}
            {v.vTerritories && v.console ? <PlatformTerritories {...v.console} /> : null}
            {v.vReconciliation && v.console ? <PaymentReconciliation {...v.console} /> : null}
            {v.vSubscriptions && v.console ? <PlatformSubscriptions {...v.console} /> : null}
            {v.vCsmsReview && v.console ? <CsmsReview {...v.console} /> : null}
            {v.vPublicChargers && v.console ? <PublicChargingContext {...v.console} /> : null}
            {(v.vApprovals || v.vIncidents || v.vIntegrations || v.vTerritories || v.vReconciliation || v.vSubscriptions || v.vCsmsReview || v.vPublicChargers || v.vPrivacy) && !v.console ? <div style={{ maxWidth: '860px', padding: '18px', background: '#fff', border: '1px solid #D8D5CF', borderRadius: '12px', font: '400 13px/1.5 Archivo,sans-serif', color: '#5F6270' }}>This screen works only when connected to Tropos Core. Sign in to load live data; it has no design sample.</div> : null}
            {v.vDisputes ? <Disputes v={v} /> : null}
            {v.vSupport ? <Support v={v} /> : null}
            {v.vSupport && v.casePanel ? <SupportCasePanel key={v.casePanel.caseId} {...v.casePanel} /> : null}
            {v.vNational ? <National v={v} /> : null}
            {v.vEmissions ? <Emissions v={v} /> : null}
            {v.vGrid ? <Grid v={v} /> : null}
            </>}
            </div>
          </main>
        </div>
        {v.modalOpen ? (
          <>
            <div className="ops-chrome" style={{ "position": "fixed", "inset": "0", "background": "rgba(16,17,22,.5)", "display": "flex", "alignItems": "center", "justifyContent": "center", "padding": "24px", "zIndex": "900" }}>
              <div role="dialog" aria-modal="true" aria-labelledby="ops-modal-title" style={{ "width": "100%", "maxWidth": "520px", "maxHeight": "calc(100vh - 48px)", "overflow": "auto", "background": "#fff", "borderRadius": "16px", "boxShadow": "0 24px 70px rgba(16,17,22,.35)", "animation": "tpop .2s ease both" }}>
                <div style={{ "padding": "20px 22px", "borderBottom": "1px solid #EFEDE8" }}>
                  <div id="ops-modal-title" style={{ "font": "600 18px Archivo,sans-serif" }}>
                    {v.modalCharger}
                  </div>
                  <div style={{ "marginTop": "5px", "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                    {v.modalSite}{v.modalAbout ?? ""}
                  </div>
                </div>
                <div style={{ "padding": "20px 22px" }}>
                  {v.confirmOpen ? (
                    <>
                      <div style={{ "padding": "15px 16px", "background": "#FDF1EF", "border": "1px solid #EDC8C2", "borderRadius": "11px" }}>
                        <div style={{ "font": "600 14px Archivo,sans-serif", "color": "#8E2B20" }}>
                          {"Send "}{v.confirmAction}{" to "}{v.modalCharger}{"?"}
                        </div>
                        <div style={{ "marginTop": "7px", "font": "400 12.5px/1.5 Archivo,sans-serif", "color": "#8E2B20" }}>
                          This interrupts any active transaction on the connector. The command and your user id are written to the audit log.
                        </div>
                        <div style={{ "marginTop": "14px", "display": "flex", "gap": "9px" }}>
                          <button onClick={v.confirmSend} style={{ "height": "40px", "padding": "0 16px", "border": "0", "borderRadius": "9px", "background": "#C13B2E", "color": "#fff", "font": "600 13px Archivo,sans-serif", "cursor": "pointer", "display": "flex", "alignItems": "center", "gap": "9px" }}>
                            {v.busyCmd ? (
                              <>
                                <span aria-hidden="true" style={{ "width": "14px", "height": "14px", "border": "2px solid rgba(255,255,255,.35)", "borderTopColor": "#fff", "borderRadius": "50%", "animation": "tspin .7s linear infinite" }}></span>
                              </>
                            ) : null}
                            {v.sendLabel}
                          </button>
                          <button onClick={v.cancelConfirm} style={{ "height": "40px", "padding": "0 16px", "border": "1px solid #D8D5CF", "borderRadius": "9px", "background": "#fff", "font": "600 13px Archivo,sans-serif", "cursor": "pointer" }}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    </>
                  ) : null}
                  {v.cmdOpen ? (
                    <>
                      <div role="status" aria-live="polite" style={{ "padding": "15px 16px", "background": `${v.cmdBg}`, "border": `1px solid ${v.cmdBorder}`, "borderRadius": "11px" }}>
                        <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                          {v.cmdTitle}
                        </div>
                        <div style={{ "marginTop": "10px", "display": "flex", "alignItems": "center", "gap": "6px", "flexWrap": "wrap" }}>
                          {(v.cmdSteps ?? []).map((cs: any, cs$i: number) => (
                            <Fragment key={cs$i}>
                              <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px", "padding": "5px 9px", "borderRadius": "999px", "background": `${cs.bg}`, "color": `${cs.fg}`, "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                                <span style={{ "width": "6px", "height": "6px", "borderRadius": "3px", "background": `${cs.dot}`, "animation": `${cs.anim}` }}></span>
                                {cs.label}
                              </span>
                              {cs.arrow ? (
                                <>
                                  <span aria-hidden="true" style={{ "color": "#666A77", "font": "400 12px Archivo,sans-serif" }}>
                                    →
                                  </span>
                                </>
                              ) : null}
                            </Fragment>
                          ))}
                        </div>
                        <div style={{ "marginTop": "10px", "font": "500 13px/1.5 Archivo,sans-serif", "color": `${v.cmdFg}`, "textWrap": "pretty" }}>
                          {v.cmdText}
                        </div>
                      </div>
                    </>
                  ) : null}
                  <div style={{ "marginTop": "16px", "display": "grid", "gridTemplateColumns": "1fr 1fr", "gap": "11px" }}>
                    <div>
                      <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                        STATUS
                      </div>
                      <div style={{ "marginTop": "7px", "font": "600 14px Archivo,sans-serif" }}>
                        {v.modalStatus}
                      </div>
                    </div>
                    <div>
                      <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                        LAST HEARTBEAT
                      </div>
                      <div style={{ "marginTop": "7px", "font": "600 14px 'JetBrains Mono',monospace" }}>
                        {v.modalHeartbeat}
                      </div>
                      <div style={{ "marginTop": "3px", "font": "500 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                        {v.modalFresh}
                      </div>
                    </div>
                    {v.modalMeter ? (
                    <div>
                      <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                        METER
                      </div>
                      <div style={{ "marginTop": "7px", "font": "600 14px 'JetBrains Mono',monospace" }}>
                        {v.modalMeter}
                      </div>
                    </div>
                    ) : null}
                    <div>
                      <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                        UTILISATION 30D
                      </div>
                      <div style={{ "marginTop": "7px", "font": "600 14px 'JetBrains Mono',monospace" }}>
                        {v.modalUtil}
                      </div>
                    </div>
                  </div>
                  <div style={{ "marginTop": "18px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                    REMOTE CONTROLS
                  </div>
                  <div style={{ "marginTop": "10px", "display": "flex", "gap": "9px", "flexWrap": "wrap" }}>
                    {v.askStart ? <button onClick={v.askStart} disabled={Boolean(v.cmdBusy)} style={{ "height": "42px", "padding": "0 16px", "border": "1px solid #D8D5CF", "background": "#fff", "borderRadius": "10px", "font": "600 13px Archivo,sans-serif", "cursor": "pointer" }}>
                      Remote start
                    </button> : null}
                    {v.askStop ? <button onClick={v.askStop} disabled={Boolean(v.cmdBusy)} style={{ "height": "42px", "padding": "0 16px", "border": "1px solid #D8D5CF", "background": "#fff", "borderRadius": "10px", "font": "600 13px Archivo,sans-serif", "cursor": "pointer" }}>
                      Remote stop
                    </button> : null}
                    <button onClick={v.askReset} disabled={Boolean(v.cmdBusy)} style={{ "height": "42px", "padding": "0 16px", "border": "1px solid #EDC8C2", "background": "#FDF1EF", "color": "#8E2B20", "borderRadius": "10px", "font": "600 13px Archivo,sans-serif", "cursor": "pointer" }}>
                      Hard reset
                    </button>
                  </div>
                  {v.askStart ? null : <div style={{ "marginTop": "10px", "font": "400 12.5px/1.5 Archivo,sans-serif", "color": "#5F6270" }}>A charging session is started and stopped in Tropos Driver, not here.</div>}
                </div>
                <div style={{ "padding": "16px 22px", "background": "#FBFAF8", "borderTop": "1px solid #EFEDE8", "display": "flex", "justifyContent": "flex-end" }}>
                  <button onClick={v.closeModal} style={{ "height": "40px", "padding": "0 18px", "border": "0", "borderRadius": "9px", "background": "#101116", "color": "#fff", "font": "600 13px Archivo,sans-serif", "cursor": "pointer" }}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {v.alertsOpen ? (
          <>
            <div className="ops-chrome" role="region" aria-label="Alerts" style={{ "position": "fixed", "top": "104px", "right": "16px", "width": "min(360px,calc(100vw - 32px))", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "13px", "boxShadow": "0 18px 44px rgba(16,17,22,.2)", "zIndex": "910", "overflow": "hidden", "animation": "tpop .18s ease both" }}>
              <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "padding": "13px 15px", "borderBottom": "1px solid #EFEDE8" }}>
                <span style={{ "font": "600 14px Archivo,sans-serif" }}>
                  Alerts across your roles
                </span>
                <button onClick={v.markRead} style={{ "border": "0", "background": "transparent", "font": "600 12px Archivo,sans-serif", "color": "#2B54D8", "cursor": "pointer", "padding": "4px" }}>
                  Mark all read
                </button>
              </div>
              {(v.headerAlerts ?? []).map((ha: any, ha$i: number) => (
                <Fragment key={ha$i}>
                  <button onClick={ha.go} style={{ "display": "flex", "alignItems": "flex-start", "gap": "11px", "width": "100%", "padding": "13px 15px", "border": "0", "borderBottom": "1px solid #F3F1EC", "background": "#fff", "textAlign": "left", "cursor": "pointer" }}>
                    <span style={{ "marginTop": "5px", "width": "8px", "height": "8px", "borderRadius": "4px", "background": `${ha.dot}`, "flex": "none" }}></span>
                    <span style={{ "minWidth": "0" }}>
                      <span style={{ "display": "block", "font": "600 13.5px Archivo,sans-serif", "color": "#14151A" }}>
                        {ha.title}
                      </span>
                      <span style={{ "display": "block", "marginTop": "3px", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>
                        {ha.meta}
                      </span>
                    </span>
                    <span style={{ "marginLeft": "auto", "font": "600 12px Archivo,sans-serif", "color": "#2B54D8", "flex": "none" }}>
                      Open ›
                    </span>
                  </button>
                </Fragment>
              ))}
            </div>
          </>
        ) : null}
        {v.userOpen ? (
          <>
            <div className="ops-chrome" role="menu" aria-label="Account" style={{ "position": "fixed", "top": "104px", "right": "16px", "width": "260px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "13px", "boxShadow": "0 18px 44px rgba(16,17,22,.2)", "zIndex": "910", "overflow": "hidden", "animation": "tpop .18s ease both" }}>
              <div style={{ "padding": "14px 15px", "borderBottom": "1px solid #EFEDE8" }}>
                <div style={{ "font": "600 14px Archivo,sans-serif" }}>
                  {v.userName}
                </div>
                <div style={{ "marginTop": "3px", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>
                  {v.userEmail}{v.isDemo ? ' · test account' : ''}
                </div>
              </div>
              {v.isDemo && v.tests?.length ? (<>
              <button role="menuitem" onClick={v.openTests} style={{ "display": "block", "width": "100%", "padding": "12px 15px", "border": "0", "borderBottom": "1px solid #F3F1EC", "background": "#fff", "textAlign": "left", "font": "500 13.5px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                Test script & known issues
              </button>
              <button role="menuitem" onClick={v.resetDemo} style={{ "display": "block", "width": "100%", "padding": "12px 15px", "border": "0", "borderBottom": "1px solid #F3F1EC", "background": "#fff", "textAlign": "left", "font": "500 13.5px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                Reset demo data
              </button>
              </>) : null}
              <button role="menuitem" onClick={v.signOut} style={{ "display": "block", "width": "100%", "padding": "12px 15px", "border": "0", "background": "#fff", "textAlign": "left", "font": "500 13.5px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                Sign out
              </button>
            </div>
          </>
        ) : null}
        {v.testsOpen ? (
          <>
            <div className="ops-chrome" style={{ "position": "fixed", "inset": "0", "background": "rgba(16,17,22,.28)", "zIndex": "915" }} onClick={v.closePanels}></div>
            <aside className="ops-chrome ops-drawer" role="dialog" aria-modal="true" aria-labelledby="ops-tests-title" style={{ "position": "fixed", "top": "0", "right": "0", "bottom": "0", "width": "420px", "background": "#F6F5F2", "borderLeft": "1px solid #D8D5CF", "zIndex": "920", "display": "flex", "flexDirection": "column", "boxShadow": "-18px 0 44px rgba(16,17,22,.16)", "animation": "tdrawer .22s ease both" }}>
              <div style={{ "padding": "18px 20px 14px", "background": "#fff", "borderBottom": "1px solid #D8D5CF" }}>
                <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px" }}>
                  <div id="ops-tests-title" style={{ "font": "600 18px Archivo,sans-serif" }}>
                    Test script
                  </div>
                  <button onClick={v.closePanels} aria-label="Close test script" style={{ "width": "34px", "height": "34px", "border": "1px solid #D8D5CF", "background": "#fff", "borderRadius": "9px", "font": "400 18px/1 Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                    ×
                  </button>
                </div>
                <div style={{ "marginTop": "6px", "font": "400 13px/1.5 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                  {"Work down the list. "}
                  <strong style={{ "color": "#14151A" }}>
                    Go
                  </strong>
                  {" opens the right role and screen. Ticks stay in this browser. Leave feedback as a comment on the screen it is about."}
                </div>
                <div style={{ "marginTop": "12px", "height": "6px", "background": "#EFEDE8", "borderRadius": "3px", "overflow": "hidden" }}>
                  <div style={{ "width": `${v.testsPct}`, "height": "6px", "background": "#0E8F6E", "transition": "width .3s" }}></div>
                </div>
                <div style={{ "marginTop": "7px", "display": "flex", "justifyContent": "space-between", "alignItems": "center" }}>
                  <span style={{ "font": "500 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                    {v.testsDoneCount}{" OF "}{v.testsTotal}{" DONE"}
                  </span>
                  <span style={{ "display": "flex", "gap": "6px" }}>
                    <button onClick={v.copyResults} style={{ "height": "28px", "padding": "0 10px", "border": "1px solid #D8D5CF", "background": "#fff", "borderRadius": "7px", "font": "600 11.5px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                      Copy results
                    </button>
                    <button onClick={v.clearTests} style={{ "height": "28px", "padding": "0 10px", "border": "1px solid #D8D5CF", "background": "#fff", "borderRadius": "7px", "font": "600 11.5px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                      Clear ticks
                    </button>
                  </span>
                </div>
              </div>
              <div style={{ "flex": "1", "overflow": "auto", "padding": "14px 16px 24px", "display": "flex", "flexDirection": "column", "gap": "7px" }}>
                {(v.tests ?? []).map((t: any, t$i: number) => (
                  <Fragment key={t$i}>
                    {t.first ? (
                      <>
                        <div style={{ "marginTop": "10px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".13em", "color": "#5F6270" }}>
                          {t.group}
                        </div>
                      </>
                    ) : null}
                    <div style={{ "display": "flex", "alignItems": "flex-start", "gap": "10px", "padding": "11px 12px", "background": "#fff", "border": "1px solid #E4E2DD", "borderRadius": "10px" }}>
                      <input type="checkbox" id={t.key} checked={Boolean(t.done)} onChange={t.toggle} style={{ "margin": "2px 0 0", "width": "17px", "height": "17px", "flex": "none", "accentColor": "#0E8F6E", "cursor": "pointer" }} />
                      <label htmlFor={t.key} style={{ "flex": "1", "minWidth": "0", "font": "400 13px/1.45 Archivo,sans-serif", "color": `${t.fg}`, "cursor": "pointer", "textWrap": "pretty" }}>
                        {t.text}
                      </label>
                      <button onClick={t.go} aria-label={`Go to ${t.where}`} style={{ "flex": "none", "height": "28px", "padding": "0 10px", "border": "1px solid #D8D5CF", "background": "#fff", "borderRadius": "7px", "font": "600 11.5px Archivo,sans-serif", "color": "#2B54D8", "cursor": "pointer" }}>
                        Go
                      </button>
                    </div>
                  </Fragment>
                ))}
                <div style={{ "marginTop": "16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".13em", "color": "#5F6270" }}>
                  KNOWN ISSUES IN THIS BUILD
                </div>
                {(v.knownIssues ?? []).map((ki: any, ki$i: number) => (
                  <Fragment key={ki$i}>
                    <div style={{ "display": "flex", "gap": "10px", "padding": "11px 12px", "background": "#FDF6E7", "border": "1px solid #E8D9B0", "borderRadius": "10px" }}>
                      <span style={{ "width": "7px", "height": "7px", "borderRadius": "4px", "background": "#B4700A", "marginTop": "6px", "flex": "none" }}></span>
                      <span style={{ "font": "400 12.5px/1.5 Archivo,sans-serif", "color": "#7A4E06", "textWrap": "pretty" }}>
                        {ki}
                      </span>
                    </div>
                  </Fragment>
                ))}
              </div>
            </aside>
          </>
        ) : null}
        <div className="ops-chrome" role="status" aria-live="polite" style={{ "position": "fixed", "right": "16px", "bottom": "16px", "zIndex": "950", "display": "flex", "flexDirection": "column", "gap": "8px", "alignItems": "flex-end", "pointerEvents": "none", "maxWidth": "calc(100vw - 32px)" }}>
          {(v.toasts ?? []).map((to: any, to$i: number) => (
            <Fragment key={to$i}>
              <div style={{ "pointerEvents": "auto", "display": "flex", "alignItems": "flex-start", "gap": "10px", "maxWidth": "420px", "padding": "12px 15px", "background": "#101116", "color": "#F6F5F2", "borderRadius": "11px", "boxShadow": "0 12px 30px rgba(16,17,22,.3)", "font": "500 13px/1.45 Archivo,sans-serif", "animation": "ttoast .25s ease both" }}>
                <span style={{ "width": "8px", "height": "8px", "borderRadius": "4px", "background": `${to.dot}`, "marginTop": "5px", "flex": "none" }}></span>
                <span style={{ "textWrap": "pretty" }}>
                  {to.msg}
                </span>
              </div>
            </Fragment>
          ))}
        </div>
      </div>
    </>
  );
}
