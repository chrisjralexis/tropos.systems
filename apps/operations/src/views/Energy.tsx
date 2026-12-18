// View: Energy
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Energy({ v }: { v: V }) {
  return (
    <>
      <div style={{ "background": "#174C4F", "borderRadius": "14px", "padding": "24px" }}>
        <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "flexWrap": "wrap", "gap": "12px" }}>
          <div>
            <div style={{ "font": "600 18px Archivo,sans-serif", "color": "#F1F5F3" }}>
              {v.energySiteName ?? "Grand Anse site"} · energy flow
            </div>
            {v.energySites && v.energySites.length > 1 ? (
              <label style={{ "display": "inline-flex", "alignItems": "center", "gap": "8px", "marginTop": "8px", "font": "500 12px Archivo,sans-serif", "color": "#A9C6C5" }}>
                Site
                <select value={v.energySiteId ?? ""} onChange={(e) => v.pickEnergySite?.(e.target.value)} style={{ "height": "30px", "borderRadius": "8px", "border": "1px solid #2A6467", "background": "#0F3B3E", "color": "#F1F5F3", "padding": "0 8px" }}>
                  {v.energySites.map((x: { id: string; name: string }) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
            ) : null}
            <div style={{ "marginTop": "5px", "font": "400 13px Archivo,sans-serif", "color": "#A9C6C5" }}>
              Concept. Same shell, same tables, same status vocabulary — one additional module.
            </div>
          </div>
          <div style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".13em", "color": "#A9C6C5" }}>
            {v.energyLive ?? "LIVE · 13:42"}
          </div>
        </div>
        <div style={{ "marginTop": "22px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(160px,1fr))", "gap": "11px" }}>
          {(v.energyTiles ?? []).map((e: any, e$i: number) => (
            <Fragment key={e$i}>
              <div style={{ "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "12px", "padding": "16px" }}>
                <div style={{ "display": "flex", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "8px" }}>
                  <span style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#A9C6C5" }}>
                    {e.label}
                  </span>
                  <span style={{ "flex": "none", "padding": "2px 6px", "borderRadius": "999px", "background": `${e.pBg}`, "color": `${e.pFg}`, "font": "600 8.5px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                    {e.src}
                  </span>
                </div>
                <div style={{ "marginTop": "12px", "font": "600 28px/1 'JetBrains Mono',monospace", "color": `${e.color}` }}>
                  {e.value}
                </div>
                <div style={{ "marginTop": "8px", "font": "400 11.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
                  {e.note}
                </div>
              </div>
            </Fragment>
          ))}
        </div>
        <div style={{ "marginTop": "16px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#A9C6C5" }}>
            DISPATCH TODAY
          </div>
          <div style={{ "marginTop": "16px", "display": "flex", "flexDirection": "column", "gap": "12px" }}>
            {(v.energyFlow ?? []).map((f: any, f$i: number) => (
              <Fragment key={f$i}>
                <div style={{ "display": "flex", "alignItems": "center", "gap": "14px" }}>
                  <div style={{ "width": "130px", "flex": "none", "font": "500 12.5px Archivo,sans-serif", "color": "#F1F5F3" }}>
                    {f.label}
                  </div>
                  <div style={{ "flex": "1", "height": "20px", "background": "#0A2E31", "borderRadius": "4px", "overflow": "hidden", "display": "flex" }}>
                    <div style={{ "width": `${f.w}`, "height": "20px", "background": `${f.c}` }}></div>
                  </div>
                  <div style={{ "width": "88px", "flex": "none", "textAlign": "right", "font": "600 12.5px 'JetBrains Mono',monospace", "color": "#F1F5F3", "whiteSpace": "nowrap" }}>
                    {f.value}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
        <div style={{ "marginTop": "16px", "display": "flex", "gap": "8px", "flexWrap": "wrap" }}>
          <div style={{ "padding": "9px 13px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#A9C6C5" }}>
            Solar PV
          </div>
          <div style={{ "padding": "9px 13px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#A9C6C5" }}>
            Battery storage
          </div>
          <div style={{ "padding": "9px 13px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#A9C6C5" }}>
            Demand response
          </div>
          <div style={{ "padding": "9px 13px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#A9C6C5" }}>
            Virtual power plant
          </div>
        </div>
      </div>
    </>
  );
}
