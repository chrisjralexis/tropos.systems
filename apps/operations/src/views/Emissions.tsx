// View: Emissions
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Emissions({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(min(100%,300px),1fr))", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "20px" }}>
          <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#5F6270" }}>
            REPORTING PERIOD
          </div>
          <div style={{ "marginTop": "12px", "display": "flex", "gap": "7px", "flexWrap": "wrap" }}>
            {(v.periods ?? []).map((p: any, p$i: number) => (
              <Fragment key={p$i}>
                <button onClick={p.pick} style={{ "height": "34px", "padding": "0 13px", "border": `1px solid ${p.border}`, "background": `${p.bg}`, "color": `${p.fg}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
                  {p.label}
                </button>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "20px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#5F6270" }}>
            FRAMEWORK
          </div>
          <div style={{ "marginTop": "11px", "display": "flex", "flexDirection": "column", "gap": "8px" }}>
            {(v.frameworks ?? []).map((fw: any, fw$i: number) => (
              <Fragment key={fw$i}>
                <button onClick={fw.pick} aria-pressed={fw.pressed} style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "13px 15px", "background": `${fw.bg}`, "border": `1px solid ${fw.border}`, "borderRadius": "10px", "cursor": "pointer", "textAlign": "left", "width": "100%" }}>
                  <span style={{ "font": "500 13.5px Archivo,sans-serif", "color": "#14151A" }}>
                    {fw.label}
                  </span>
                  <span style={{ "padding": "4px 8px", "background": `${fw.tagBg}`, "borderRadius": "6px", "font": "600 11px 'JetBrains Mono',monospace", "color": `${fw.tagFg}`, "flex": "none" }}>
                    {fw.tag}
                  </span>
                </button>
              </Fragment>
            ))}
          </div>
        </div>
        <div style={{ "background": "#0E2E30", "borderRadius": "12px", "padding": "20px" }}>
          <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px", "flexWrap": "wrap" }}>
            <div style={{ "font": "600 16px Archivo,sans-serif", "color": "#F1F5F3" }}>
              {v.periodTitle}
            </div>
            <span style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#A9C6C5" }}>
              DRAFT · UNSUBMITTED
            </span>
          </div>
          <div style={{ "marginTop": "18px", "display": "flex", "flexDirection": "column", "gap": "13px" }}>
            {(v.emissionRows ?? []).map((r: any, r$i: number) => (
              <Fragment key={r$i}>
                <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "14px", "paddingBottom": "12px", "borderBottom": "1px solid #1C4E50" }}>
                  <div style={{ "minWidth": "0" }}>
                    <div style={{ "font": "500 13.5px Archivo,sans-serif", "color": "#F1F5F3" }}>
                      {r.label}
                    </div>
                    <div style={{ "marginTop": "4px", "font": "400 11.5px/1.45 Archivo,sans-serif", "color": "#A9C6C5", "textWrap": "pretty" }}>
                      {r.basis}
                    </div>
                  </div>
                  <div style={{ "textAlign": "right", "flex": "none" }}>
                    <div style={{ "font": "600 20px/1 'JetBrains Mono',monospace", "color": "#E3E52C" }}>
                      {r.value}
                    </div>
                    <div style={{ "marginTop": "5px", "font": "400 11px 'JetBrains Mono',monospace", "color": "#A9C6C5" }}>
                      {r.unit}
                    </div>
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "8px", "display": "flex", "gap": "9px", "flexWrap": "wrap" }}>
            <button onClick={v.generateReport} style={{ "height": "40px", "padding": "0 15px", "border": "0", "background": "#E3E52C", "borderRadius": "9px", "font": "600 13px Archivo,sans-serif", "color": "#174C4F", "cursor": "pointer", "display": "flex", "alignItems": "center", "gap": "9px" }}>
              {v.busyReport ? (
                <>
                  <span aria-hidden="true" style={{ "width": "14px", "height": "14px", "border": "2px solid rgba(23,76,79,.3)", "borderTopColor": "#174C4F", "borderRadius": "50%", "animation": "tspin .7s linear infinite" }}></span>
                </>
              ) : null}
              {v.reportLabel}
            </button>
            <button onClick={v.downloadWorkings} style={{ "height": "40px", "padding": "0 15px", "background": "transparent", "border": "1px solid #2A6467", "borderRadius": "9px", "font": "600 13px Archivo,sans-serif", "color": "#F1F5F3", "cursor": "pointer" }}>
              Download workings
            </button>
          </div>
        </div>
      </div>
      <div style={{ "marginTop": "14px", "padding": "16px 18px", "background": "#FDF6E7", "border": "1px solid #E8D9B0", "borderRadius": "11px" }}>
        <div style={{ "display": "flex", "alignItems": "center", "gap": "9px" }}>
          <span style={{ "width": "8px", "height": "8px", "borderRadius": "4px", "background": "#B4700A", "flex": "none" }}></span>
          <span style={{ "font": "600 13px Archivo,sans-serif", "color": "#7A4E06" }}>
            Every figure carries its method and its assumptions
          </span>
        </div>
        <div style={{ "marginTop": "8px", "font": "400 12.5px/1.6 Archivo,sans-serif", "color": "#7A4E06", "maxWidth": "860px", "textWrap": "pretty" }}>
          {v.emissionMethod ?? 'Emissions avoided uses the Grenlec published grid emission factor for the period and a displaced-fleet baseline of 8.1 litres per 100 km. Energy is metered at the charge point, not estimated. Vehicle-kilometres are derived from delivered energy at 6.1 km per kWh unless the operator supplies odometer data. Changing a factor restates the series and is recorded in the audit log — no figure is published without its workings attached.'}
        </div>
      </div>
      <div style={{ "marginTop": "22px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div style={{ "padding": "16px 18px", "borderBottom": "1px solid #EFEDE8", "font": "600 15px Archivo,sans-serif" }}>
          Submitted reports
        </div>
        {(v.reports ?? []).map((r: any, r$i: number) => (
          <Fragment key={r$i}>
            <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "14px", "padding": "14px 18px", "borderBottom": "1px solid #F3F1EC", "flexWrap": "wrap" }}>
              <div style={{ "minWidth": "0" }}>
                <div style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                  {r.name}
                </div>
                <div style={{ "marginTop": "4px", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>
                  {r.meta}
                </div>
              </div>
              <div style={{ "display": "flex", "alignItems": "center", "gap": "12px", "flex": "none" }}>
                <span style={{ "padding": "4px 9px", "borderRadius": "7px", "background": `${r.bg}`, "color": `${r.fg}`, "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                  {r.state}
                </span>
                <button onClick={r.open} aria-label={`PDF of ${r.name}`} style={{ "border": "0", "background": "transparent", "padding": "4px 2px", "font": "600 11.5px 'JetBrains Mono',monospace", "color": "#174C4F", "cursor": "pointer", "textDecoration": "underline" }}>
                  PDF
                </button>
              </div>
            </div>
          </Fragment>
        ))}
      </div>
    </>
  );
}
