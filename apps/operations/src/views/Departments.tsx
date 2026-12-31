// View: Departments
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Departments({ v }: { v: V }) {
  return (
    <>
      <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
        <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "flexWrap": "wrap", "gap": "10px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Budget against actual · this quarter
          </div>
          <div style={{ "font": "600 12px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
            {v.currency}
          </div>
        </div>
        <div style={{ "marginTop": "18px", "display": "flex", "flexDirection": "column", "gap": "16px" }}>
          {(v.departments ?? []).map((d: any, d$i: number) => (
            <Fragment key={d$i}>
              <div>
                <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
                  <div style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                    {d.name}
                  </div>
                  <div style={{ "font": "500 12px 'JetBrains Mono',monospace", "color": "#5F6270", "whiteSpace": "nowrap", "flex": "none" }}>
                    {d.known ? 'known: ' : ''}{d.spend}{" of "}{d.budget}
                  </div>
                </div>
                <div style={{ "marginTop": "8px", "height": "20px", "background": "#F6F5F2", "borderRadius": "4px", "overflow": "hidden", "position": "relative" }}>
                  <div style={{ "width": `${d.w}`, "height": "20px", "background": `${d.c}` }}></div>
                  <div style={{ "position": "absolute", "top": "-3px", "bottom": "-3px", "left": `${d.budgetMark}`, "width": "2px", "background": "#14151A" }}></div>
                </div>
                <div style={{ "marginTop": "6px", "display": "flex", "flexWrap": "wrap", "gap": "4px 16px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                  <span>
                    {d.kwh}{" kWh"}
                  </span>
                  <span>
                    {d.vehicles}{" vehicles"}
                  </span>
                  {d.note ? <span style={{ "color": "#7A4E06" }}>{d.note}</span> : null}
                  {d.perKm === '—' ? null : <span>
                    {d.perKm}{" / km"}
                  </span>}
                </div>
              </div>
            </Fragment>
          ))}
        </div>
        <div style={{ "marginTop": "18px", "paddingTop": "16px", "borderTop": "1px solid #EFEDE8", "display": "flex", "gap": "16px", "flexWrap": "wrap", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
          <span style={{ "display": "flex", "alignItems": "center", "gap": "6px" }}>
            <span style={{ "width": "12px", "height": "8px", "borderRadius": "2px", "background": "#174C4F" }}></span>
            Within budget
          </span>
          <span style={{ "display": "flex", "alignItems": "center", "gap": "6px" }}>
            <span style={{ "width": "12px", "height": "8px", "borderRadius": "2px", "background": "#C13B2E" }}></span>
            Over budget
          </span>
          <span style={{ "display": "flex", "alignItems": "center", "gap": "6px" }}>
            <span style={{ "width": "2px", "height": "12px", "background": "#14151A" }}></span>
            Quarter allocation
          </span>
        </div>
      </div>
    </>
  );
}
