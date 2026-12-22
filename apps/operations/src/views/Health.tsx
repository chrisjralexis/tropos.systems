// View: Health
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Health({ v }: { v: V }) {
  return (
    <>
      <div style={{ "maxWidth": "860px", "display": "flex", "flexDirection": "column", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "20px" }}>
          <div style={{ "display": "flex", "flexWrap": "wrap", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
            <div style={{ "font": "600 16px Archivo,sans-serif" }}>
              Platform services
            </div>
            <div style={{ "font": "400 12px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
              {v.healthChecked ?? "CHECKED 14:12 AST"}
            </div>
          </div>
          <div style={{ "marginTop": "16px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(230px,1fr))", "gap": "10px" }}>
            {(v.services ?? []).map((v: any, v$i: number) => (
              <Fragment key={v$i}>
                <div style={{ "background": "#FBFAF8", "border": "1px solid #EFEDE8", "borderRadius": "11px", "padding": "14px" }}>
                  <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "10px" }}>
                    <span style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                      {v.name}
                    </span>
                    <span style={{ "padding": "4px 8px", "borderRadius": "6px", "background": `${v.bg}`, "color": `${v.fg}`, "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em", "flex": "none" }}>
                      {v.state}
                    </span>
                  </div>
                  <div style={{ "marginTop": "8px", "font": "400 11.5px/1.5 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                    {v.note}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "14px", "padding": "13px 15px", "background": "#FBFAF8", "border": "1px dashed #D8D5CF", "borderRadius": "10px", "font": "400 12px/1.55 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
            Visible to Tropos staff only. Customers see a degraded service as a plain message on the screen it affects, not as an infrastructure list.
          </div>
        </div>
      </div>
    </>
  );
}
