// View: Depot
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Depot({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(min(100%,300px),1fr))", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            {v.depotTitle ?? 'Vehicles at the depot'}
          </div>
          {v.depotChoices?.length ? <div role="group" aria-label="Depot" style={{ "display": "flex", "flexWrap": "wrap", "gap": "7px", "marginTop": "10px" }}>
            {v.depotChoices.map((x: { id: string; name: string; on: boolean; pick: () => void }) => <button key={x.id} onClick={x.pick} aria-pressed={x.on} style={{ "minHeight": "32px", "padding": "0 12px", "borderRadius": "8px", "border": `1px solid ${x.on ? '#101116' : '#D8D5CF'}`, "background": x.on ? '#101116' : '#fff', "color": x.on ? '#fff' : '#54576A', "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>{x.name}</button>)}
          </div> : null}
          <div style={{ "marginTop": "14px", "display": "grid", "gridTemplateColumns": "repeat(auto-fill,minmax(max(92px,calc((100% - 18px) / 3)),1fr))" /* three in a row, two where three are too narrow for a plate (C.11I) */, "gap": "9px" }}>
            {(v.bays ?? []).map((b: any, b$i: number) => (
              <Fragment key={b$i}>
                <div style={{ "border": `1px solid ${b.border}`, "background": `${b.bg}`, "borderRadius": "10px", "padding": "13px", "minHeight": "104px", "display": "flex", "flexDirection": "column" }}>
                  <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between" }}>
                    <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "color": `${b.fg}` }}>
                      {b.id}
                    </span>
                    <span style={{ "width": "8px", "height": "8px", "borderRadius": "4px", "background": `${b.dot}` }}></span>
                  </div>
                  <div style={{ "marginTop": "9px", "font": "600 12.5px Archivo,sans-serif", "color": `${b.fg}` }}>
                    {b.vehicle}
                  </div>
                  <div style={{ "marginTop": "auto", "font": "500 11px 'JetBrains Mono',monospace", "color": `${b.fg}` }}>
                    {b.detail}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
        <div style={{ "display": "flex", "flexDirection": "column", "gap": "14px" }}>
          <div style={{ "background": "#174C4F", "borderRadius": "12px", "padding": "18px" }}>
            <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#A9C6C5" }}>
              SITE LOAD NOW
            </div>
            <div style={{ "marginTop": "12px", "display": "flex", "alignItems": "baseline", "gap": "8px" }}>
              <span style={{ "font": "600 40px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                {v.depotLoad ?? '—'}
              </span>
              <span style={{ "font": "500 14px Archivo,sans-serif", "color": "#A9C6C5" }}>
                {v.depotCap ?? 'kW'}
              </span>
            </div>
            <div style={{ "marginTop": "14px", "height": "8px", "background": "#0F3B3E", "borderRadius": "4px", "overflow": "hidden" }}>
              <div style={{ "width": v.depotLoadW ?? "0%", "height": "8px", "background": "#E3E52C" }}></div>
            </div>
            <div style={{ "marginTop": "10px", "font": "400 12px Archivo,sans-serif", "color": "#A9C6C5" }}>
              {v.depotHeadroom ?? 'The load at the depot is not known.'}
            </div>
          </div>
          <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px", "display": "grid", "gridTemplateColumns": "1fr 1fr", "gap": "14px" }}>
            <div>
              <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                {v.depotEnergyLabel ?? 'ENERGY'}
              </div>
              <div style={{ "marginTop": "9px", "font": "600 24px/1 'JetBrains Mono',monospace" }}>
                {v.depotEnergy ?? '—'}
              </div>
            </div>
            <div>
              <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                {v.depotCostLabel ?? 'COST'}
              </div>
              <div style={{ "marginTop": "9px", "font": "600 24px/1 'JetBrains Mono',monospace" }}>
                {v.depotCost}
                {v.depotCostNote ? <div style={{ "marginTop": "6px", "font": "400 11.5px/1.4 Archivo,sans-serif", "color": "#7A4E06" }}>{v.depotCostNote}</div> : null}
              </div>
            </div>
            <div>
              <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                {v.depotAvailLabel ?? 'AVAILABLE'}
              </div>
              <div style={{ "marginTop": "9px", "font": "600 24px/1 'JetBrains Mono',monospace" }}>
                {v.depotAvail ?? '—'}
              </div>
            </div>
            <div>
              <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                {v.depotFaultsLabel ?? 'FAULTS'}
              </div>
              <div style={{ "marginTop": "9px", "font": "600 24px/1 'JetBrains Mono',monospace", "color": "#C13B2E" }}>
                {v.depotFaults ?? '—'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
