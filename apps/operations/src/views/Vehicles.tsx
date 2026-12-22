// View: Vehicles
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Vehicles({ v }: { v: V }) {
  return (
    <>
      <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div style={{ "display": "flex", "alignItems": "center", "gap": "8px", "padding": "13px 16px", "borderBottom": "1px solid #EFEDE8", "flexWrap": "wrap" }}>
          {(v.vehChips ?? []).map((ch: any, ch$i: number) => (
            <Fragment key={ch$i}>
              <button onClick={ch.pick} aria-pressed={ch.pressed} style={{ "height": "32px", "padding": "0 12px", "background": `${ch.bg}`, "border": `1px solid ${ch.border}`, "color": `${ch.fg}`, "borderRadius": "8px", "font": "600 12px Archivo,sans-serif", "cursor": "pointer" }}>
                {ch.label}
              </button>
            </Fragment>
          ))}
          <div style={{ "marginLeft": "auto", "font": "500 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
            {v.vehCountLabel}
          </div>
        </div>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "900px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  VEHICLE
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  DRIVER
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SOC
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  STATUS
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  RANGE (EST.)
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  DEPOT
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  DEPARTS
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  PRIORITY
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.vehicles ?? []).map((v: any, v$i: number) => (
                <Fragment key={v$i}>
                  <tr>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC" }}>
                      <div style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                        {v.name}
                      </div>
                      <div style={{ "marginTop": "3px", "font": "500 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                        {v.reg}
                      </div>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A" }}>
                      {v.driver}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <div style={{ "display": "flex", "alignItems": "center", "gap": "9px" }}>
                        <div style={{ "width": "54px", "height": "6px", "background": "#EFEDE8", "borderRadius": "3px", "overflow": "hidden" }}>
                          <div style={{ "width": v.soc < 0 ? "0%" : `${v.socPct}`, "height": "6px", "background": `${v.socColor}` }}></div>
                        </div>
                        <span style={{ "font": "600 12.5px 'JetBrains Mono',monospace" }}>
                          {v.socPct}
                        </span>
                      </div>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px", "padding": "4px 9px", "borderRadius": "7px", "background": `${v.stBg}` }}>
                        <span style={{ "width": "7px", "height": "7px", "borderRadius": "4px", "background": `${v.stDot}` }}></span>
                        <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": `${v.stFg}` }}>
                          {v.status}
                        </span>
                      </span>
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {v.range === '—' ? '—' : `${v.range} km`}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#54576A", "whiteSpace": "nowrap" }}>
                      {v.depot}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {v.departs}
                    </td>
                    <td style={{ "padding": "13px 16px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "600 11px 'JetBrains Mono',monospace", "color": `${v.prColor}`, "whiteSpace": "nowrap" }}>
                      {v.priority}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        {v.vehNone ? (
          <>
            <div style={{ "padding": "28px 18px", "textAlign": "center", "font": "400 13.5px Archivo,sans-serif", "color": "#5F6270" }}>
              {"No vehicles match these filters. "}
              <button onClick={v.vehClear} style={{ "border": "0", "background": "transparent", "padding": "0", "font": "600 13.5px Archivo,sans-serif", "color": "#2B54D8", "cursor": "pointer", "textDecoration": "underline" }}>
                Clear filters
              </button>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
