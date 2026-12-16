// View: FleetOverview
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function FleetOverview({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(168px,1fr))", "gap": "10px" }}>
        {(v.fleetKpis ?? []).map((k: any, k$i: number) => (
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
              <div style={{ "marginTop": "11px", "font": "600 26px/1 'JetBrains Mono',monospace", "color": `${k.color}` }}>
                {k.value}
              </div>
              <div style={{ "marginTop": "7px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                {k.note}
              </div>
            </div>
          </Fragment>
        ))}
      </div>
      <div style={{ "marginTop": "22px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
        <div style={{ "font": "600 15px Archivo,sans-serif" }}>
          Fleet readiness
        </div>
        <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
          {v.fleetSub ?? "28 vehicles across two depots · departure window 05:30 – 07:00"}
        </div>
        <div style={{ "marginTop": "16px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(150px,1fr))", "gap": "10px" }}>
          {(v.statusBoard ?? []).map((b: any, b$i: number) => (
            <Fragment key={b$i}>
              <div style={{ "border": `1px solid ${b.border}`, "background": `${b.bg}`, "borderRadius": "11px", "padding": "14px" }}>
                <div style={{ "display": "flex", "alignItems": "center", "gap": "7px" }}>
                  <span style={{ "width": "8px", "height": "8px", "borderRadius": "4px", "background": `${b.dot}` }}></span>
                  <span style={{ "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": `${b.fg}` }}>
                    {b.label}
                  </span>
                </div>
                <div style={{ "marginTop": "11px", "font": "600 28px/1 'JetBrains Mono',monospace", "color": `${b.fg}` }}>
                  {b.count}
                </div>
                <div style={{ "marginTop": "7px", "font": "400 11.5px Archivo,sans-serif", "color": `${b.fg}` }}>
                  {b.note}
                </div>
              </div>
            </Fragment>
          ))}
        </div>
      </div>
      <div style={{ "marginTop": "22px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(320px,1fr))", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Needs attention
          </div>
          <div style={{ "marginTop": "14px", "display": "flex", "flexDirection": "column", "gap": "9px" }}>
            {(v.alerts ?? []).map((a: any, a$i: number) => (
              <Fragment key={a$i}>
                <div style={{ "display": "flex", "alignItems": "flex-start", "gap": "11px", "padding": "12px", "border": "1px solid #EFEDE8", "borderRadius": "10px" }}>
                  <span style={{ "marginTop": "4px", "width": "8px", "height": "8px", "borderRadius": "4px", "background": `${a.dot}`, "flex": "none" }}></span>
                  <div style={{ "minWidth": "0" }}>
                    <div style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                      {a.title}
                    </div>
                    <div style={{ "marginTop": "3px", "font": "400 12px/1.45 Archivo,sans-serif", "color": "#5F6270" }}>
                      {a.body}
                    </div>
                  </div>
                  <span style={{ "marginLeft": "auto", "font": "600 9.5px 'JetBrains Mono',monospace", "color": `${a.dot === "#B4700A" ? "#8A5A08" : a.dot}`, "whiteSpace": "nowrap", "flex": "none" }}>
                    {a.tag}
                  </span>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between" }}>
            <div style={{ "font": "600 15px Archivo,sans-serif" }}>
              Charging cost, last 14 days
            </div>
            <div style={{ "font": "600 12px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
              {v.currency}
            </div>
          </div>
          <div style={{ "marginTop": "18px", "display": "flex", "alignItems": "flex-end", "gap": "6px", "height": "130px" }}>
            {(v.bars ?? []).map((b: any, b$i: number) => (
              <Fragment key={b$i}>
                <div style={{ "flex": "1", "display": "flex", "flexDirection": "column", "justifyContent": "flex-end", "height": "100%" }}>
                  <div style={{ "height": `${b.h}`, "background": `${b.c}`, "borderRadius": "3px 3px 0 0" }}></div>
                </div>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "10px", "display": "flex", "justifyContent": "space-between", "font": "400 10.5px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
            <span>
              {v.chartFrom ?? ""}
            </span>
            <span>
              {v.chartTo ?? ""}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
