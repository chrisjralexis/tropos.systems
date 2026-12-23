// View: Access
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';
import { AccessAdmin } from '../AdminForms';

export function Access({ v }: { v: V }) {
  return (
    <>
      <div style={{ "padding": "14px 16px", "background": "#E7F0EE", "border": "1px solid #B9D4D0", "borderRadius": "11px", "font": "500 13px/1.5 Archivo,sans-serif", "color": "#0E3336" }}>
        Delegated administration. The central account holds the contract and the tariff; each department administers only its own sites, users and vehicles.
      </div>
      <div style={{ "marginTop": "14px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "780px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  USER
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ROLE
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SCOPE
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CAN SPEND
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  {v.usersLastLabel ?? 'LAST ACTIVE'}
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.orgUsers ?? []).map((u: any, u$i: number) => (
                <Fragment key={u$i}>
                  <tr>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC" }}>
                      <div style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                        {u.name}
                      </div>
                      {u.email ? <div style={{ "marginTop": "3px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                        {u.email}
                      </div> : null}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {u.role}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {u.scope}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px", "padding": "4px 9px", "borderRadius": "7px", "background": `${u.pBg}` }}>
                        <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "color": `${u.pFg}` }}>
                          {u.spend}
                        </span>
                      </span>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12px 'JetBrains Mono',monospace", "color": "#5F6270", "whiteSpace": "nowrap" }}>
                      {u.last}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {v.accessAdmin ? <AccessAdmin {...v.accessAdmin} /> : null}
    </>
  );
}
