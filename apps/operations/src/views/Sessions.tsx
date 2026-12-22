// View: Sessions
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Sessions({ v }: { v: V }) {
  return (
    <>
      <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "880px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SESSION
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  DRIVER
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CHARGER
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  START
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  DURATION
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  kWh
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  COST
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  PAYMENT
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.opSessions ?? []).map((s: any, s$i: number) => (
                <Fragment key={s$i}>
                  <tr>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "500 12px 'JetBrains Mono',monospace", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {s.id}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "whiteSpace": "nowrap" }}>
                      {s.driver}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "500 12px 'JetBrains Mono',monospace", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {s.charger}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {s.start}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {s.dur}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "600 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {s.kwh}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "600 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {s.cost}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px", "padding": "4px 9px", "borderRadius": "7px", "background": `${s.pBg}` }}>
                        <span style={{ "width": "7px", "height": "7px", "borderRadius": "4px", "background": `${s.pDot}` }}></span>
                        <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "color": `${s.pFg}` }}>
                          {s.payment}
                        </span>
                      </span>
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {v.sessionsNote ? <div style={{ "padding": "12px 16px", "font": "400 12.5px/1.5 Archivo,sans-serif", "color": "#5F6270" }}>{v.sessionsNote}</div> : null}
      </div>
    </>
  );
}
