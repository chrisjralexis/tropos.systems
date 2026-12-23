// C.10.3C (B46): the design prototype's figures, names and texts must never reach a live screen.
//
// designVals() (OpsApp.tsx) produces everything the prototype showed: the state of the screen (navigation, colours,
// form fields) and SAMPLE values (vehicles, prices, revenue, cases). Until C.10.3C a live screen started from all of it
// and replaced what Tropos Core supplied, so any value nobody replaced stayed on screen and looked real. Now the samples
// are removed first. What Tropos Core does not supply is then empty or "—".
//
// Every key belongs to exactly one list. tests/no-samples-live.test.ts fails when a new key is in neither, and when a
// sample value appears on any live screen.

/** Values that hold sample data. `text`: shown as "—". `list`: becomes empty. `tiles`: keep their labels, value "—".
 *  `none`: null, so that the screen shows its own "not available" text or leaves the element out. */
export const SAMPLES: Record<string, 'text' | 'list' | 'tiles' | 'none' | 'record'> = {
  // people and organisation
  org: 'text', userName: 'text', userEmail: 'text', userInitials: 'text',
  // fleet
  fleetKpis: 'tiles', readyKpis: 'tiles', costKpis: 'tiles', fleetBoard: 'list', fleetSub: 'none', fleetCost: 'none', alerts: 'list', vehicles: 'list', vehCountLabel: 'none',
  fleetVehicles: 'list', fv: 'none', fvEditTitle: 'text', fvChoices: 'list', staleBanner: 'none', readyScope: 'none', scopeNotes: 'list', monitorRows: 'list', fleetRoleCols: 'list', fleetAccessRows: 'list',
  hours: 'list', schedule: 'list', schedTitle: 'none', schedSub: 'none', costRows: 'list', costRowsTitle: 'none',
  bays: 'list', depotTitle: 'none', depotLoad: 'text', depotCap: 'none', depotLoadW: 'none', depotHeadroom: 'none', depotEnergyLabel: 'none', depotEnergy: 'text', depotCostLabel: 'none', depotCost: 'text',
  depotAvailLabel: 'none', depotAvail: 'text', depotFaultsLabel: 'none', depotFaults: 'text',
  // charging operator
  opKpis: 'tiles', opAlerts: 'list', revSeries: 'none', chargers: 'list', opSessions: 'list', cases: 'list', sel: 'record', disputeKpis: 'tiles', disputePolicy: 'none', refundAmount: 'text', refundWarning: 'none', refundDoneText: 'none',
  supportRows: 'list', supportHeading: 'none', supportCommitments: 'none', replyTarget: 'text', tariffSiteName: 'none', tariffRows: 'list', tariffAssign: 'list', tariffExample: 'none',
  waterfall: 'list', settlementsDue: 'text', failedPayments: 'text', refunds: 'text', periodLabel: 'none', modalAbout: 'none', modalMeter: 'none',
  // organisation, site owner, administrator
  portKpis: 'tiles', portfolio: 'list', portCount: 'none', departments: 'list', orgUsers: 'list',
  hostKpis: 'tiles', hostShare: 'list', hostEvents: 'none', hostSites: 'list', hostSiteName: 'none', hostHeading: 'none', hostSub: 'none', hostBadge: 'none',
  orgs: 'list', services: 'list', healthChecked: 'none', auditRows: 'list', auditCount: 'none', auditPolicy: 'none',
  // ministry
  natKpis: 'tiles', natTarget: 'none', natMonths: 'none', natCoverageNote: 'none', natNetworks: 'list', natPeriodShort: 'none', natPeriodNote: 'none', parishes: 'list', ratioNote: 'none', periodTitle: 'none',
  emissionRows: 'list', emissionMethod: 'none', reports: 'list', gridKpis: 'tiles', gridSub: 'none', gridNarrative: 'none', loadHours: 'list', feeders: 'list',
  // fleet driver, energy
  noticeTag: 'none', noticeVehicle: 'text', noticeStates: 'list', noticeNever: 'none', noticeRetention: 'list', offDuty: 'none', ackLabel: 'text',
  drvClock: 'none', drvState: 'text', drvName: 'text', drvMeta: 'none', drvSoc: 'text', drvRange: 'text', drvDeparts: 'text', drvBay: 'text', drvNextLabel: 'none', drvNext: 'text',
  energyTiles: 'tiles', energyFlow: 'list', energySiteName: 'none', energyLive: 'none',
  // header
  headerAlerts: 'list', unread: 'text', bellLabel: 'text',
  // the prototype's own test script: its tasks name sample vehicles and cases that do not exist in live data
  tests: 'list', knownIssues: 'list',
};

/** Actions the prototype only pretended to perform (a message, no request). Live screens refuse them unless
 *  applyLive() connects them to Tropos Core. */
export const PRETENDED_ACTIONS = ['commitRefund', 'askDriver', 'confirmSend', 'ackNotice', 'fvAccept', 'fvPrioritise', 'fvPause', 'toggleManual', 'toggleOptimise', 'generateReport', 'downloadWorkings', 'openStatement', 'markRead'] as const;

/** State of the screen: navigation, colours, open panels, form fields, and texts that are true in every mode. */
export const SCREEN_STATE = new Set([
  'currency', 'toggleCurrency', 'tenants', 'tenantId', 'pickOrg', 'nav', 'navTitle', 'navFooter', 'title', 'subtitle', 'phase', 'phaseBg', 'phaseColor', 'provKey', 'calculatedFromSynthetic',
  'setFleet', 'setOperator', 'setOrgRole', 'setAdmin', 'setDriver', 'setEnergy', 'setHost', 'setMinistry',
  ...['Fleet', 'Operator', 'OrgRole', 'Admin', 'Driver', 'Energy', 'Host', 'Ministry'].flatMap((r) => ['b', 'g', 'c', 'p'].map((k) => k + r)),
  'vFleetOverview', 'vVehicles', 'vSchedule', 'vDepot', 'vCosts', 'vOpOverview', 'vChargers', 'vSessions', 'vTariffs', 'vRevenue', 'vAdmin', 'vDriver', 'vEnergy', 'vPortfolio', 'vDepartments', 'vAccess', 'vHostSite', 'vHealth',
  'vDisputes', 'vSupport', 'vReadiness', 'vFleetAccess', 'vNotice', 'vAudit', 'vPrivacy', 'vApprovals', 'vIncidents', 'vIntegrations', 'vTerritories', 'vReconciliation', 'vSubscriptions', 'vCsmsReview', 'vPublicChargers', 'vNational', 'vEmissions', 'vGrid',
  'toasts', 'closePanels', 'bellDot', 'alertsOpen', 'alertsExpanded', 'toggleAlerts', 'userOpen', 'userExpanded', 'toggleUser', 'signOut', 'resetDemo',
  'testsOpen', 'openTests', 'testsTotal', 'testsDoneCount', 'testsPct', 'clearTests', 'copyResults', 'exportCsv', 'exportPdf',
  'vehChips', 'vehNone', 'vehClear', 'manual', 'manualPressed', 'manLabel', 'manBg', 'manFg', 'manBorder', 'optimise', 'optLabel', 'optBg', 'optFg', 'optBorder',
  'fvAcceptLabel', 'fvPrioLabel', 'fvPauseLabel', 'fvEditDeparts', 'fvEditNeeds', 'fvDepartsOpen', 'fvNeedsOpen', 'fvEditing',
  'noticeGets', 'driverHidden', 'ackBg', 'ackFg', 'fullNotice', 'fullNoticeExpanded', 'fullNoticeLabel', 'toggleFullNotice', 'auditChips',
  'openRefund', 'openPartial', 'openDecline', 'cancelRefund', 'refundOpen', 'refundLabel', 'refundDone', 'caseClosed', 'isDecline', 'declineReason', 'setDeclineReason', 'commitDisabled', 'commitLabel', 'replies',
  'frameworks', 'periods', 'busyReport', 'reportLabel', 'statementLabel',
  'modalOpen', 'modalCharger', 'modalSite', 'modalStatus', 'modalHeartbeat', 'modalUtil', 'modalFresh', 'closeModal', 'confirmOpen', 'confirmAction', 'sentOpen', 'busyCmd', 'sendLabel', 'askStart', 'askStop', 'askReset', 'cancelConfirm',
  'cmdOpen', 'cmdBusy', 'cmdTitle', 'cmdSteps', 'cmdText', 'cmdBg', 'cmdBorder', 'cmdFg',
]);

/** The prototype's values with every sample removed: what a live screen starts from. */
export function withoutSamples<T extends Record<string, unknown>>(vals: T, unavailable: () => void): T {
  const o: Record<string, unknown> = { ...vals };
  for (const [k, kind] of Object.entries(SAMPLES)) {
    if (!(k in o)) continue;
    if (kind === 'none') o[k] = null;
    else if (kind === 'list') o[k] = [];
    else if (kind === 'text') o[k] = '—';
    else if (kind === 'tiles') o[k] = (o[k] as Record<string, unknown>[]).map((t) => ({ label: t.label, value: '—', note: '', color: '#5F6270' }));
    else o[k] = Object.fromEntries(Object.keys(o[k] as object).map((f) => [f, '—']));
  }
  for (const k of PRETENDED_ACTIONS) if (typeof o[k] === 'function') o[k] = unavailable;
  return o as T;
}
