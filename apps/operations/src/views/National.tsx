// View: National
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function National({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(168px,1fr))", "gap": "10px" }}>
        {(v.natKpis ?? []).map((k: any, k$i: number) => (
          <Fragment key={k$i}>
            <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "15px" }}>
              <div style={{ "display": "flex", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "8px" }}>
                <span style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                  {k.label}
                </span>
                <span title={k.srcTitle} style={{ "flex": "none", "padding": "2px 6px", "borderRadius": "999px", "background": `${k.pBg}`, "color": `${k.pFg}`, "font": "600 8.5px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                  {k.src}
                </span>
              </div>
              <div style={{ "marginTop": "11px", "font": "600 26px/1 'JetBrains Mono',monospace", "color": `${k.color}` }}>
                {k.value}
              </div>
              <div style={{ "marginTop": "7px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                {k.note}
              </div>
            </div>
          </Fragment>
        ))}
      </div>
      <div style={{ "marginTop": "22px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(380px,1fr))", "gap": "14px" }}>
        <div style={{ "background": "#174C4F", "borderRadius": "12px", "padding": "20px" }}>
          <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px", "flexWrap": "wrap" }}>
            <div style={{ "font": "600 16px Archivo,sans-serif", "color": "#F1F5F3" }}>
              {v.natTargetTitle ?? "National target · 20% EV share of new registrations by 2030"}
            </div>
            <span style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#A9C6C5" }}>
              NDC TRANSPORT
            </span>
          </div>
          <div style={{ "marginTop": "20px", "display": "flex", "alignItems": "flex-end", "gap": "10px" }}>
            <div style={{ "font": "600 42px/1 'JetBrains Mono',monospace", "color": "#E3E52C" }}>
              {v.natShare ?? "4.1"}
              <span style={{ "fontSize": "19px", "color": "#A9C6C5" }}>
                %
              </span>
            </div>
            <div style={{ "paddingBottom": "6px", "font": "400 12.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
              of new registrations, year to date
            </div>
          </div>
          <div style={{ "marginTop": "16px", "height": "8px", "background": "#0F3B3E", "borderRadius": "4px", "overflow": "hidden" }}>
            <div style={{ "width": "20.5%", "height": "8px", "background": "#E3E52C" }}></div>
          </div>
          <div style={{ "marginTop": "9px", "display": "flex", "justifyContent": "space-between", "font": "400 11.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
            <span>
              {v.natShareLabel ?? "2026 · 4.1%"}
            </span>
            <span>
              {v.natTargetLabel ?? "2030 target · 20%"}
            </span>
          </div>
          <div style={{ "marginTop": "18px", "paddingTop": "16px", "borderTop": "1px solid #2A6467", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(120px,1fr))", "gap": "14px" }}>
            <div>
              <div style={{ "font": "600 18px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                {v.natEvs ?? "386"}
              </div>
              <div style={{ "marginTop": "5px", "font": "400 11px Archivo,sans-serif", "color": "#A9C6C5" }}>
                EVs registered
              </div>
            </div>
            <div>
              <div style={{ "font": "600 18px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                {v.natEvsDelta ?? "+64"}
              </div>
              <div style={{ "marginTop": "5px", "font": "400 11px Archivo,sans-serif", "color": "#A9C6C5" }}>
                This quarter
              </div>
            </div>
            <div>
              <div style={{ "font": "600 18px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                {v.natRatio ?? "1 : 6.7"}
              </div>
              <div style={{ "marginTop": "5px", "font": "400 11px Archivo,sans-serif", "color": "#A9C6C5" }}>
                Public connector per EV
              </div>
            </div>
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Charging energy by month
          </div>
          <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
            All operators reporting to Tropos · MWh delivered nationally
          </div>
          <div style={{ "marginTop": "20px", "display": "flex", "alignItems": "flex-end", "gap": "8px", "height": "150px" }}>
            {(v.natMonths ?? []).map((m: any, m$i: number) => (
              <Fragment key={m$i}>
                <div style={{ "flex": "1", "display": "flex", "flexDirection": "column", "alignItems": "center", "gap": "8px", "height": "100%", "justifyContent": "flex-end" }}>
                  <div style={{ "font": "500 10px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                    {m.value}
                  </div>
                  <div style={{ "width": "100%", "flex": "none", "height": `${m.h}`, "background": `${m.c}`, "borderRadius": "4px 4px 0 0", "minHeight": "3px" }}></div>
                  <div style={{ "font": "500 9.5px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": "#5F6270" }}>
                    {m.label}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      </div>
      <div style={{ "marginTop": "22px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div style={{ "padding": "16px 18px", "borderBottom": "1px solid #EFEDE8", "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px", "flexWrap": "wrap" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Coverage by parish
          </div>
          <div style={{ "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
            Six parishes and dependency · sites operated by four licensed operators
          </div>
        </div>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "760px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 18px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  PARISH
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SITES
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CONNECTORS
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  EVS
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  EVS / CONNECTOR
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  COVERAGE
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SESSIONS MTD
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 18px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ENERGY MTD
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.parishes ?? []).map((p: any, p$i: number) => (
                <Fragment key={p$i}>
                  <tr>
                    <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC", "font": "600 13.5px Archivo,sans-serif", "whiteSpace": "nowrap" }}>
                      {p.name}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace" }}>
                      {p.sites}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace" }}>
                      {p.connectors}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace" }}>
                      {p.evs}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {p.perEv}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <div style={{ "display": "flex", "alignItems": "center", "gap": "10px" }}>
                        <div style={{ "width": "72px", "height": "6px", "background": "#EFEDE8", "borderRadius": "3px", "overflow": "hidden" }}>
                          <div style={{ "width": `${p.w}`, "height": "6px", "background": `${p.c}` }}></div>
                        </div>
                        <span style={{ "font": "500 11.5px 'JetBrains Mono',monospace", "color": `${p.c}` }}>
                          {p.label}
                        </span>
                      </div>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap", "color": `${p.supFg}` }}>
                      {p.sessionsLabel}
                    </td>
                    <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap", "color": `${p.supFg}` }}>
                      {p.energyLabel}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ "padding": "14px 18px", "background": "#FBFAF8", "borderTop": "1px solid #EFEDE8", "font": "400 12.5px/1.5 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
          {v.ratioNote}
        </div>
      </div>
      <div style={{ "marginTop": "14px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div style={{ "padding": "16px 18px", "borderBottom": "1px solid #EFEDE8", "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px", "flexWrap": "wrap" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Activity by network
          </div>
          <div style={{ "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
            {v.natPeriodNote ?? "September · groups under 5 sessions are suppressed"}
          </div>
        </div>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "520px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 18px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  NETWORK
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SESSIONS
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 18px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ENERGY
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.natNetworks ?? []).map((nn: any, nn$i: number) => (
                <Fragment key={nn$i}>
                  <tr>
                    <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC", "font": "600 13.5px Archivo,sans-serif" }}>
                      {nn.name}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "color": `${nn.supFg}`, "whiteSpace": "nowrap" }}>
                      {nn.sessionsLabel}
                    </td>
                    <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "color": `${nn.supFg}`, "whiteSpace": "nowrap" }}>
                      {nn.energyLabel}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ "marginTop": "14px", "padding": "13px 16px", "background": "#FBFAF8", "border": "1px dashed #D8D5CF", "borderRadius": "11px", "font": "500 12.5px/1.5 Archivo,sans-serif", "color": "#54576A", "textWrap": "pretty" }}>
        Tropos-connected chargers only. No personal data. Emission factor gd-grid-cm-2014 (to verify).
      </div>
    </>
  );
}
