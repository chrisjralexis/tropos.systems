// View: Revenue
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Revenue({ v }: { v: V }) {
  return (
    <>
      <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "20px", "maxWidth": "620px" }}>
        <div style={{ "font": "600 15px Archivo,sans-serif" }}>
          {`Settlement waterfall · ${v.periodLabel ?? "this period"} (`}{v.currency}{")"}
        </div>
        <div style={{ "marginTop": "18px", "display": "flex", "flexDirection": "column" }}>
          {(v.waterfall ?? []).map((w: any, w$i: number) => (
            <Fragment key={w$i}>
              <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "14px 0", "borderBottom": "1px solid #F3F1EC" }}>
                <div style={{ "display": "flex", "alignItems": "center", "gap": "11px", "minWidth": "0" }}>
                  <span style={{ "width": "4px", "height": "26px", "borderRadius": "2px", "background": `${w.color}`, "flex": "none" }}></span>
                  <div>
                    <div style={{ "font": `${w.font}` }}>
                      {w.label}
                    </div>
                    <div style={{ "marginTop": "2px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                      {w.note}
                    </div>
                  </div>
                </div>
                <div style={{ "font": `${w.valueFont}`, "color": `${w.valueColor}`, "whiteSpace": "nowrap", "flex": "none" }}>
                  {w.value}
                </div>
              </div>
            </Fragment>
          ))}
        </div>
      </div>
      <div style={{ "marginTop": "14px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(168px,1fr))", "gap": "10px", "maxWidth": "620px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "15px" }}>
          <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
            SETTLEMENTS DUE
          </div>
          <div style={{ "marginTop": "11px", "font": "600 22px/1 'JetBrains Mono',monospace" }}>
            {v.settlementsDue}
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "15px" }}>
          <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
            FAILED PAYMENTS
          </div>
          <div style={{ "marginTop": "11px", "font": "600 22px/1 'JetBrains Mono',monospace", "color": /[1-9]/.test(String(v.failedPayments ?? '')) ? "#C13B2E" : "#14151A" }}>
            {v.failedPayments ?? "—"}
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "15px" }}>
          <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
            REFUNDS
          </div>
          <div style={{ "marginTop": "11px", "font": "600 22px/1 'JetBrains Mono',monospace" }}>
            {v.refunds}
          </div>
        </div>
      </div>
    </>
  );
}
