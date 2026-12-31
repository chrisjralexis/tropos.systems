// View: Admin
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';
import { OnboardOrg } from '../AdminForms';

export function Admin({ v }: { v: V }) {
  return (
    <>
      <div style={{ "padding": "14px 16px", "background": "#FDF6E7", "border": "1px solid #E8D9B0", "borderRadius": "11px", "display": "flex", "alignItems": "center", "gap": "11px" }}>
        <span style={{ "width": "8px", "height": "8px", "borderRadius": "4px", "background": "#B4700A", "flex": "none" }}></span>
        <div style={{ "font": "500 13px/1.45 Archivo,sans-serif", "color": "#7A4E06" }}>
          {"You are viewing the organisations of customers as a Tropos administrator. Access is "}
          <strong>
            read-only
          </strong>
          {" unless a support elevation is requested and logged in the audit trail."}
        </div>
      </div>
      <div style={{ "marginTop": "14px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "860px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ORGANISATION
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  TYPE
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  MARKET
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CHARGING SITES
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CHARGERS
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ENERGY SITES
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ACCESS
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.orgs ?? []).map((o: any, o$i: number) => (
                <Fragment key={o$i}>
                  <tr>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC" }}>
                      <div style={{ "display": "flex", "alignItems": "center", "gap": "9px" }}>
                        <span style={{ "width": "8px", "height": "8px", "borderRadius": "2px", "background": `${o.dot}`, "flex": "none" }}></span>
                        <span style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                          {o.name}
                        </span>
                      </div>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {o.type}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {o.market}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace" }}>
                      {o.sites}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace" }}>
                      {o.chargers}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {o.energy}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px", "padding": "4px 9px", "borderRadius": "7px", "background": `${o.aBg}` }}>
                        <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "color": `${o.aFg}` }}>
                          {o.access}
                        </span>
                      </span>
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {v.onboard ? <OnboardOrg {...v.onboard} /> : null}
    </>
  );
}
