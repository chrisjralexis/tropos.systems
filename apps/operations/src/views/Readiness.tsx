// View: Readiness
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Readiness({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(168px,1fr))", "gap": "10px" }}>
        {(v.readyKpis ?? []).map((k: any, k$i: number) => (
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
      <div style={{ "marginTop": "14px", "padding": "14px 16px", "background": "#FDF6E7", "border": "1px solid #E8D9B0", "borderRadius": "11px", "display": "flex", "alignItems": "flex-start", "gap": "11px" }}>
        <span style={{ "width": "8px", "height": "8px", "borderRadius": "4px", "background": "#B4700A", "marginTop": "5px", "flex": "none" }}></span>
        <div style={{ "font": "400 12.5px/1.6 Archivo,sans-serif", "color": "#7A4E06", "maxWidth": "880px", "textWrap": "pretty" }}>
          {v.staleBanner}
        </div>
      </div>
      <div style={{ "marginTop": "14px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div style={{ "padding": "16px 18px", "borderBottom": "1px solid #EFEDE8", "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px", "flexWrap": "wrap" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            This morning's departures
          </div>
          <div style={{ "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270", "maxWidth": "620px", "textWrap": "pretty" }}>
            {v.readyScope}
          </div>
        </div>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "1040px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 18px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  VEHICLE
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SOC
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  RANGE
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  STATUS
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  SOURCE
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  DEPARTS
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  NEEDS
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CHARGER
                </th>
                <th style={{ "textAlign": "right", "padding": "11px 18px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  READY BY
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.fleetVehicles ?? []).map((v: any, v$i: number) => (
                <Fragment key={v$i}>
                  <tr onClick={v.pick} style={{ "cursor": "pointer", "background": `${v.rowBg}` }}>
                    <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <button onClick={v.pick} aria-pressed={v.pressed} style={{ "border": "0", "background": "transparent", "padding": "0", "font": "600 13.5px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer", "textAlign": "left" }}>
                        {v.id}
                      </button>
                      <div style={{ "marginTop": "3px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                        {v.model}
                      </div>
                    </td>
                    <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "600 13px 'JetBrains Mono',monospace", "color": `${v.socColor}` }}>
                      {v.soc}
                    </td>
                    <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                      {v.range}
                    </td>
                    <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px", "padding": "4px 9px", "borderRadius": "7px", "background": `${v.stBg}` }}>
                        <span style={{ "width": "7px", "height": "7px", "borderRadius": "4px", "background": `${v.stDot}` }}></span>
                        <span style={{ "font": "600 9.5px 'JetBrains Mono',monospace", "letterSpacing": ".08em", "color": `${v.stFg}` }}>
                          {v.status}
                        </span>
                      </span>
                    </td>
                    <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "color": "#54576A" }}>
                        {v.source}
                      </div>
                      <div style={{ "marginTop": "3px", "font": "400 10.5px 'JetBrains Mono',monospace", "color": `${v.ageColor}` }}>
                        {v.age}
                      </div>
                    </td>
                    <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {v.departs}
                    </td>
                    <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                      {v.needs}
                    </td>
                    <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270", "whiteSpace": "nowrap" }}>
                      {v.charger}
                    </td>
                    <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "color": `${v.readyColor}`, "whiteSpace": "nowrap" }}>
                      {v.readyBy}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ "marginTop": "14px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(340px,1fr))", "gap": "14px" }}>
        <div style={{ "background": "#174C4F", "borderRadius": "12px", "padding": "20px" }}>
          <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px", "flexWrap": "wrap" }}>
            <div style={{ "font": "600 17px Archivo,sans-serif", "color": "#F1F5F3" }}>
              {v.fv.id}{" · "}{v.fv.model}
            </div>
            <span style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#A9C6C5" }}>
              {v.fv.depot}
            </span>
          </div>
          <div style={{ "marginTop": "16px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(96px,1fr))", "gap": "14px" }}>
            <div>
              <div style={{ "font": "600 22px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                {v.fv.soc}
              </div>
              <div style={{ "marginTop": "5px", "font": "400 10.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
                state of charge
              </div>
            </div>
            <div>
              <div style={{ "font": "600 22px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                {v.fv.needs}
              </div>
              <div style={{ "marginTop": "5px", "font": "400 10.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
                required by departure
              </div>
            </div>
            <div>
              <div style={{ "font": "600 22px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                {v.fv.power}
              </div>
              <div style={{ "marginTop": "5px", "font": "400 10.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
                charging now
              </div>
            </div>
            <div>
              <div style={{ "font": "600 22px/1 'JetBrains Mono',monospace", "color": `${v.fv.readyLight}` }}>
                {v.fv.readyBy}
              </div>
              <div style={{ "marginTop": "5px", "font": "400 10.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
                ready by
              </div>
            </div>
          </div>
          <div style={{ "marginTop": "18px", "padding": "15px 16px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "11px" }}>
            <div style={{ "font": "500 9.5px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#A9C6C5" }}>
              WHY TROPOS CHOSE THIS PLAN
            </div>
            <div style={{ "marginTop": "9px", "font": "400 13px/1.6 Archivo,sans-serif", "color": "#F1F5F3", "textWrap": "pretty" }}>
              {v.fv.why}
            </div>
          </div>
          <div style={{ "marginTop": "14px", "display": "flex", "gap": "8px", "flexWrap": "wrap" }}>
            <button onClick={v.fvAccept} style={{ "height": "40px", "padding": "0 14px", "border": "0", "background": "#E3E52C", "borderRadius": "9px", "font": "600 13px Archivo,sans-serif", "color": "#174C4F", "cursor": "pointer" }}>
              {v.fvAcceptLabel}
            </button>
            <button onClick={v.fvPrioritise} style={{ "height": "40px", "padding": "0 14px", "background": "transparent", "border": "1px solid #2A6467", "borderRadius": "9px", "font": "600 13px Archivo,sans-serif", "color": "#F1F5F3", "cursor": "pointer" }}>
              {v.fvPrioLabel}
            </button>
            <button onClick={v.fvEditDeparts} aria-expanded={v.fvDepartsOpen} style={{ "height": "40px", "padding": "0 14px", "background": "transparent", "border": "1px solid #2A6467", "borderRadius": "9px", "font": "600 13px Archivo,sans-serif", "color": "#F1F5F3", "cursor": "pointer" }}>
              Change departure
            </button>
            <button onClick={v.fvEditNeeds} aria-expanded={v.fvNeedsOpen} style={{ "height": "40px", "padding": "0 14px", "background": "transparent", "border": "1px solid #2A6467", "borderRadius": "9px", "font": "600 13px Archivo,sans-serif", "color": "#F1F5F3", "cursor": "pointer" }}>
              Set required SOC
            </button>
            <button onClick={v.fvPause} style={{ "height": "40px", "padding": "0 14px", "background": "transparent", "border": "1px solid #2A6467", "borderRadius": "9px", "font": "600 13px Archivo,sans-serif", "color": "#F1F5F3", "cursor": "pointer" }}>
              {v.fvPauseLabel}
            </button>
          </div>
          {v.fvEditing ? (
            <>
              <div style={{ "marginTop": "12px", "padding": "13px 14px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "11px", "animation": "tpop .2s ease both" }}>
                <div style={{ "font": "500 9.5px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#A9C6C5" }}>
                  {v.fvEditTitle}
                </div>
                <div style={{ "marginTop": "10px", "display": "flex", "gap": "7px", "flexWrap": "wrap" }}>
                  {(v.fvChoices ?? []).map((o: any, o$i: number) => (
                    <Fragment key={o$i}>
                      <button onClick={o.pick} aria-pressed={o.pressed} style={{ "height": "34px", "padding": "0 12px", "border": `1px solid ${o.border}`, "background": `${o.bg}`, "color": `${o.fg}`, "borderRadius": "8px", "font": "600 12.5px 'JetBrains Mono',monospace", "cursor": "pointer" }}>
                        {o.label}
                      </button>
                    </Fragment>
                  ))}
                </div>
              </div>
            </>
          ) : null}
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "20px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            What this view is allowed to show
          </div>
          <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
            {"Fleet administrator scope · "}{v.org}
          </div>
          <div style={{ "marginTop": "16px", "display": "flex", "flexDirection": "column", "gap": "10px" }}>
            {(v.scopeNotes ?? []).map((n: any, n$i: number) => (
              <Fragment key={n$i}>
                <div style={{ "display": "flex", "alignItems": "flex-start", "gap": "10px" }}>
                  <span style={{ "width": "7px", "height": "7px", "borderRadius": "4px", "background": `${n.dot}`, "marginTop": "6px", "flex": "none" }}></span>
                  <div>
                    <div style={{ "font": "500 13px Archivo,sans-serif" }}>
                      {n.label}
                    </div>
                    <div style={{ "marginTop": "3px", "font": "400 12px/1.5 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                      {n.note}
                    </div>
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "16px", "paddingTop": "14px", "borderTop": "1px solid #EFEDE8", "font": "400 12.5px/1.6 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
            Opening a vehicle record writes an entry to the audit log with your user id. Drivers can see that their vehicle is connected and what the organisation receives.
          </div>
        </div>
      </div>
    </>
  );
}
