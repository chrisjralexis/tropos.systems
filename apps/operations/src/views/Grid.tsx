// View: Grid
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Grid({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(168px,1fr))", "gap": "10px" }}>
        {(v.gridKpis ?? []).map((k: any, k$i: number) => (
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
      <div style={{ "marginTop": "22px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "20px" }}>
        <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px", "flexWrap": "wrap" }}>
          <div>
            <div style={{ "font": "600 15px Archivo,sans-serif" }}>
              Charging load against system demand
            </div>
            <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
              {v.gridSub ?? 'Yesterday · national system load in grey, public charging load in teal'}
            </div>
          </div>
          <div style={{ "display": "flex", "gap": "14px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
            <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px" }}>
              <span style={{ "width": "10px", "height": "10px", "borderRadius": "3px", "background": "#DEDBD4" }}></span>
              System
            </span>
            <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px" }}>
              <span style={{ "width": "10px", "height": "10px", "borderRadius": "3px", "background": "#174C4F" }}></span>
              Charging
            </span>
          </div>
        </div>
        <div style={{ "marginTop": "22px", "display": "flex", "alignItems": "flex-end", "gap": "5px" }}>
          {(v.loadHours ?? []).map((h: any, h$i: number) => (
            <Fragment key={h$i}>
              <div style={{ "flex": "1", "display": "flex", "flexDirection": "column", "alignItems": "center", "justifyContent": "flex-end", "gap": "7px" }}>
                <div style={{ "width": "100%", "flex": "none", "position": "relative", "height": `${h.sys}`, "background": "#DEDBD4", "borderRadius": "3px 3px 0 0", "minHeight": "4px" }}>
                  <div style={{ "position": "absolute", "left": "0", "right": "0", "bottom": "0", "flex": "none", "height": `${h.ev}`, "background": "#174C4F", "borderRadius": "3px 3px 0 0", "minHeight": "2px" }}></div>
                </div>
                <div style={{ "font": "500 9.5px 'JetBrains Mono',monospace", "color": `${h.labelColor}` }}>
                  {h.label}
                </div>
              </div>
            </Fragment>
          ))}
        </div>
        <div style={{ "marginTop": "18px", "padding": "14px 16px", "background": "#FBFAF8", "border": "1px solid #EFEDE8", "borderRadius": "11px", "font": "400 12.5px/1.6 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
          {v.gridNarrative ? <>{v.gridNarrative}</> : (<>
          {"System peak falls at 19:00. Public charging currently contributes "}
          <strong style={{ "color": "#14151A" }}>
            1.9 MW of the 31.4 MW peak
          </strong>
          {" — six per cent. At the 2030 EV target and unmanaged charging, the same profile would add roughly 9 MW to the evening peak. Managed charging moves most of it past 22:00, which is the case for the smart-charging module rather than new generation."}
          </>)}
        </div>
      </div>
      <div style={{ "marginTop": "14px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(320px,1fr))", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Feeder headroom
          </div>
          <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
            Where the next site can connect without reinforcement
          </div>
          <div style={{ "marginTop": "18px", "display": "flex", "flexDirection": "column", "gap": "14px" }}>
            {(v.feeders ?? []).map((f: any, f$i: number) => (
              <Fragment key={f$i}>
                <div>
                  <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
                    <span style={{ "font": "500 13px Archivo,sans-serif" }}>
                      {f.name}
                    </span>
                    <span style={{ "font": "600 12.5px 'JetBrains Mono',monospace", "color": `${f.c}`, "whiteSpace": "nowrap" }}>
                      {f.value}
                    </span>
                  </div>
                  <div style={{ "marginTop": "8px", "height": "7px", "background": "#EFEDE8", "borderRadius": "4px", "overflow": "hidden" }}>
                    <div style={{ "width": `${f.w}`, "height": "7px", "background": `${f.c}` }}></div>
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px dashed #B9B6AE", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "display": "flex", "alignItems": "center", "gap": "9px" }}>
            <span style={{ "padding": "3px 7px", "borderRadius": "5px", "background": "#E3E52C", "color": "#174C4F", "font": "600 9px 'JetBrains Mono',monospace", "letterSpacing": ".1em" }}>
              FUTURE
            </span>
            <span style={{ "font": "600 15px Archivo,sans-serif" }}>
              Demand response
            </span>
          </div>
          <div style={{ "marginTop": "9px", "font": "400 13px/1.6 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
            Once the utility is a tenant rather than a data recipient, the same connectors become a dispatchable resource: an event window, a target reduction, per-site opt-in, and settlement against measured curtailment. The figures above are the evidence base for that conversation — this view exists to make the utility want the next module.
          </div>
          <div style={{ "marginTop": "14px", "display": "flex", "gap": "8px", "flexWrap": "wrap" }}>
            <div style={{ "padding": "9px 13px", "background": "#FBFAF8", "border": "1px solid #EFEDE8", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#54576A" }}>
              Event windows
            </div>
            <div style={{ "padding": "9px 13px", "background": "#FBFAF8", "border": "1px solid #EFEDE8", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#54576A" }}>
              Curtailment settlement
            </div>
            <div style={{ "padding": "9px 13px", "background": "#FBFAF8", "border": "1px solid #EFEDE8", "borderRadius": "9px", "font": "500 12px Archivo,sans-serif", "color": "#54576A" }}>
              Aggregated DER
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
