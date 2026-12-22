// View: Chargers
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Chargers({ v }: { v: V }) {
  return (
    <>
      <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "940px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CHARGER
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SITE
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  HARDWARE
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  POWER
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  OCPP
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  HEARTBEAT
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  UTIL.
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}></th>
              </tr>
            </thead>
            <tbody>
              {(v.chargers ?? []).map((c: any, c$i: number) => (
                <Fragment key={c$i}>
                  <tr>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "minWidth": "210px" }}>
                      <div style={{ "font": "600 13px 'JetBrains Mono',monospace" }}>
                        {c.id}
                      </div>
                      <div style={{ "marginTop": "3px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                        {c.connectors}
                      </div>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {c.site}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {c.hw}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {c.power}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px", "padding": "4px 9px", "borderRadius": "7px", "background": `${c.stBg}` }}>
                        <span style={{ "width": "7px", "height": "7px", "borderRadius": "4px", "background": `${c.stDot}` }}></span>
                        <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": `${c.stFg}` }}>
                          {c.status}
                        </span>
                      </span>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "whiteSpace": "nowrap" }}>
                      <span style={{ "display": "inline-block", "padding": "3px 8px", "borderRadius": "999px", "background": `${c.hbBg}`, "color": `${c.hbFg}`, "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                        {c.hbState}
                      </span>
                      <div style={{ "marginTop": "4px", "font": "500 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                        {c.lastSeen}
                      </div>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {c.util}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right" }}>
                      <button onClick={c.open} style={{ "height": "32px", "padding": "0 12px", "border": "1px solid #D8D5CF", "background": "#fff", "borderRadius": "8px", "font": "600 12px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer", "whiteSpace": "nowrap" }}>
                        Manage
                      </button>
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
