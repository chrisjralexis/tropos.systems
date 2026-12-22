// View: FleetAccess
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function FleetAccess({ v }: { v: V }) {
  return (
    <>
      <div className="ops-scroll" tabIndex={0} role="region" aria-label="Data access by role (scrolls sideways)" style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px 18px 8px", "overflowX": "auto" }}>
        <div style={{ "display": "flex", "flexWrap": "wrap", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
          <div>
            <div style={{ "font": "600 16px Archivo,sans-serif" }}>
              Who sees which category of data
            </div>
            <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
              Granted by role, inside this organisation only
            </div>
          </div>
          <div style={{ "display": "flex", "gap": "16px", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>
            <span>
              <strong style={{ "color": "#14151A" }}>
                ●
              </strong>
              {" full"}
            </span>
            <span>
              <strong style={{ "color": "#14151A" }}>
                ◐
              </strong>
              {" aggregated or own records only"}
            </span>
            <span>
              <strong style={{ "color": "#14151A" }}>
                ○
              </strong>
              {" none"}
            </span>
          </div>
        </div>
        <table style={{ "marginTop": "16px", "width": "100%", "borderCollapse": "collapse", "minWidth": "720px" }}>
          <thead>
            <tr>
              <th style={{ "textAlign": "left", "padding": "10px 14px 10px 0", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                DATA CATEGORY
              </th>
              {(v.fleetRoleCols ?? []).map((c: any, c$i: number) => (
                <Fragment key={c$i}>
                  <th style={{ "textAlign": "center", "padding": "10px 10px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8", "whiteSpace": "nowrap" }}>
                    {c}
                  </th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {(v.fleetAccessRows ?? []).map((row: any, row$i: number) => (
              <Fragment key={row$i}>
                <tr>
                  <td style={{ "padding": "12px 14px 12px 0", "borderBottom": "1px solid #F3F1EC" }}>
                    <div style={{ "font": "500 13.5px Archivo,sans-serif" }}>
                      {row.label}
                    </div>
                    <div style={{ "marginTop": "3px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                      {row.note}
                    </div>
                  </td>
                  {(row.cells ?? []).map((m: any, m$i: number) => (
                    <Fragment key={m$i}>
                      <td style={{ "padding": "12px 10px", "borderBottom": "1px solid #F3F1EC", "textAlign": "center", "font": "400 15px Archivo,sans-serif", "color": "#14151A" }}>
                        {m}
                      </td>
                    </Fragment>
                  ))}
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ "marginTop": "14px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(min(100%,320px),1fr))", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Monitoring settings for this fleet
          </div>
          <div style={{ "marginTop": "14px", "display": "flex", "flexDirection": "column", "gap": "11px" }}>
            {(v.monitorRows ?? []).map((m: any, m$i: number) => (
              <Fragment key={m$i}>
                <div style={{ "display": "flex", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "12px", "paddingBottom": "11px", "borderBottom": "1px solid #F3F1EC" }}>
                  <div style={{ "paddingRight": "8px" }}>
                    <div style={{ "font": "500 13.5px Archivo,sans-serif" }}>
                      {m.label}
                    </div>
                    <div style={{ "marginTop": "3px", "font": "400 12px/1.5 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                      {m.note}
                    </div>
                  </div>
                  <span style={{ "padding": "4px 9px", "borderRadius": "7px", "background": `${m.bg}`, "color": `${m.fg}`, "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em", "flex": "none" }}>
                    {m.state}
                  </span>
                </div>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "6px", "font": "400 12.5px/1.6 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
            Turning any of these on shows every affected driver a notice before it takes effect, and writes the change to the audit log. There is no covert setting.
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px dashed #B9B6AE", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Deliberately not available
          </div>
          <div style={{ "marginTop": "12px", "display": "flex", "flexDirection": "column", "gap": "12px" }}>
            <div>
              <div style={{ "font": "500 13px Archivo,sans-serif" }}>
                Finance cannot see location or driver behaviour
              </div>
              <div style={{ "marginTop": "3px", "font": "400 12px/1.5 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                Finance needs cost, energy and invoices. Nothing in a budget review requires knowing where a van was at 20:12.
              </div>
            </div>
            <div>
              <div style={{ "font": "500 13px Archivo,sans-serif" }}>
                Tropos support cannot see your telemetry
              </div>
              <div style={{ "marginTop": "3px", "font": "400 12px/1.5 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                Support sees charger and session records. Vehicle telemetry needs a time-boxed elevation you approve, and it appears in your audit log.
              </div>
            </div>
            <div>
              <div style={{ "font": "500 13px Archivo,sans-serif" }}>
                Government users get aggregates
              </div>
              <div style={{ "marginTop": "3px", "font": "400 12px/1.5 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                The ministry view reports energy and emissions by parish, never a named driver, vehicle history or location.
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
