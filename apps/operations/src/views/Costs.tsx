// View: Costs
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Costs({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(168px,1fr))", "gap": "10px" }}>
        {(v.costKpis ?? []).map((k: any, k$i: number) => (
          <Fragment key={k$i}>
            <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "15px" }}>
              <div style={{ "display": "flex", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "8px" }}>
                <span style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                  {k.label}
                </span>
                <span title={k.srcTitle} style={{ "flex": "none", "padding": "2px 6px", "borderRadius": "999px", "background": `${k.pBg}`, "color": `${k.pFg}`, "font": "600 8.5px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                  {k.src}
                </span>
              </div>
              <div style={{ "marginTop": "11px", "font": "600 26px/1 'JetBrains Mono',monospace" }}>
                {k.value}
              </div>
              <div style={{ "marginTop": "7px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                {k.note}
              </div>
            </div>
          </Fragment>
        ))}
      </div>
      <div style={{ "marginTop": "16px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
        <div style={{ "font": "600 15px Archivo,sans-serif" }}>
          {"Cost by vehicle · this month ("}{v.currency}{")"}
        </div>
        <div style={{ "marginTop": "16px", "display": "flex", "flexDirection": "column", "gap": "10px" }}>
          {(v.costRows ?? []).map((r: any, r$i: number) => (
            <Fragment key={r$i}>
              <div style={{ "display": "flex", "alignItems": "center", "gap": "14px" }}>
                <div style={{ "width": "160px", "flex": "none", "font": "500 12.5px Archivo,sans-serif", "whiteSpace": "nowrap", "overflow": "hidden", "textOverflow": "ellipsis" }}>
                  {r.name}
                </div>
                <div style={{ "flex": "1", "height": "22px", "background": "#F6F5F2", "borderRadius": "4px", "overflow": "hidden" }}>
                  <div style={{ "width": `${r.w}`, "height": "22px", "background": "#174C4F" }}></div>
                </div>
                <div style={{ "width": "86px", "flex": "none", "textAlign": "right", "font": "600 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                  {r.value}
                </div>
                <div style={{ "width": "74px", "flex": "none", "textAlign": "right", "font": "500 11.5px 'JetBrains Mono',monospace", "color": "#5F6270", "whiteSpace": "nowrap" }}>
                  {r.perKm}{"/km"}
                </div>
              </div>
            </Fragment>
          ))}
        </div>
      </div>
    </>
  );
}
