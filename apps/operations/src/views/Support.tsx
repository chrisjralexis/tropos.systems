// View: Support
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Support({ v }: { v: V }) {
  return (
    <>
      <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div style={{ "padding": "16px 18px", "borderBottom": "1px solid #EFEDE8", "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px", "flexWrap": "wrap" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            {v.supportHeading}
          </div>
          <div style={{ "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
            In-app, WhatsApp and the published support line all land in one queue
          </div>
        </div>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "880px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 18px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CASE
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CHANNEL
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  FROM
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SUBJECT
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SESSION
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  OWNER
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  WAITING
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 18px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  STATE
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.supportRows ?? []).map((r: any, r$i: number) => (
                <Fragment key={r$i}>
                  <tr style={{ "background": `${r.rowBg}` }}>
                    <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <button onClick={r.pick} aria-pressed={r.pressed} style={{ "border": "0", "background": "transparent", "padding": "0", "font": "600 12.5px 'JetBrains Mono',monospace", "color": "#2B54D8", "textDecoration": "underline", "cursor": "pointer" }}>
                        {r.id}
                      </button>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270", "whiteSpace": "nowrap" }}>
                      {r.channel}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "600 13px Archivo,sans-serif", "whiteSpace": "nowrap" }}>
                      {r.who}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#14151A" }}>
                      {r.subject}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "500 12px 'JetBrains Mono',monospace", "color": "#174C4F", "whiteSpace": "nowrap" }}>
                      {r.session}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270", "whiteSpace": "nowrap" }}>
                      {r.owner}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {r.age}
                    </td>
                    <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <span style={{ "padding": "4px 9px", "borderRadius": "7px", "background": `${r.bg}`, "color": `${r.fg}`, "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                        {r.state}
                      </span>
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ "padding": "14px 18px", "background": "#FBFAF8", "borderTop": "1px solid #EFEDE8", "font": "400 12.5px/1.6 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
          Anything about money moves to Refunds & disputes, where the meter evidence is attached. Support answers questions; disputes make decisions.
        </div>
      </div>
      <div style={{ "marginTop": "14px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(min(100%,280px),1fr))", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Standard replies
          </div>
          <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
            {"The session data fills itself in. Sends to "}
            <strong style={{ "color": "#14151A" }}>
              {v.replyTarget}
            </strong>
            {" — pick another case by its number above."}
          </div>
          <div style={{ "marginTop": "14px", "display": "flex", "flexWrap": "wrap", "gap": "7px" }}>
            {(v.replies ?? []).map((rp: any, rp$i: number) => (
              <Fragment key={rp$i}>
                <button onClick={rp.send} style={{ "padding": "9px 13px", "background": "#FBFAF8", "border": "1px solid #E4E2DD", "borderRadius": "9px", "font": "500 12.5px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                  {rp.label}
                </button>
              </Fragment>
            ))}
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Service commitments
          </div>
          <div style={{ "marginTop": "14px", "display": "flex", "flexDirection": "column", "gap": "11px" }}>
            <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
              <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                First response, in-app
              </span>
              <span style={{ "font": "600 12.5px 'JetBrains Mono',monospace" }}>
                2 HOURS
              </span>
            </div>
            <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
              <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                First response, stranded driver
              </span>
              <span style={{ "font": "600 12.5px 'JetBrains Mono',monospace" }}>
                15 MINUTES
              </span>
            </div>
            <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
              <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                Refund decision
              </span>
              <span style={{ "font": "600 12.5px 'JetBrains Mono',monospace" }}>
                24 HOURS
              </span>
            </div>
            <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
              <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                Money back on the card
              </span>
              <span style={{ "font": "600 12.5px 'JetBrains Mono',monospace" }}>
                3 WORKING DAYS
              </span>
            </div>
          </div>
          <div style={{ "marginTop": "14px", "paddingTop": "13px", "borderTop": "1px solid #EFEDE8", "font": "400 12.5px/1.55 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
            A stranded driver at a faulted charger is the only contact that pages someone. Everything else waits for working hours.
          </div>
        </div>
      </div>
    </>
  );
}
