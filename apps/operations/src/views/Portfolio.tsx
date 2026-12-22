// View: Portfolio
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';
import { Kpis } from './Kpis';

export function Portfolio({ v }: { v: V }) {
  return (
    <>
      <Kpis items={v.portKpis} label="Portfolio" />
      <div style={{ "marginTop": "20px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div style={{ "display": "flex", "alignItems": "center", "gap": "10px", "padding": "14px 16px", "borderBottom": "1px solid #EFEDE8", "flexWrap": "wrap" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Sites by parish
          </div>
          <div style={{ "marginLeft": "auto", "font": "500 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
            {v.portCount ?? ""}
          </div>
        </div>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "880px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SITE
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  PARISH
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  {v.isPrototype ? 'DEPARTMENT' : 'ACCESS'}
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CHARGERS
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  STATUS
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ENERGY MTD
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  UTILISATION MTD
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.portfolio ?? []).map((p: any, p$i: number) => (
                <Fragment key={p$i}>
                  <tr>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "600 13.5px Archivo,sans-serif", "whiteSpace": "nowrap" }}>
                      {p.site}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {p.parish}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {p.dept}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace" }}>
                      {p.chargers}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px", "padding": "4px 9px", "borderRadius": "7px", "background": `${p.stBg}` }}>
                        <span style={{ "width": "7px", "height": "7px", "borderRadius": "4px", "background": `${p.stDot}` }}></span>
                        <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "color": `${p.stFg}` }}>
                          {p.status}
                        </span>
                      </span>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {p.energy}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "color": `${p.upColor}`, "whiteSpace": "nowrap" }}>
                      {p.uptime}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
