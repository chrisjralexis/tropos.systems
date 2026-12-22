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
            {v.depotTitle ?? 'Grand Anse depot · bay layout'}
          </div>
          <div style={{ "marginTop": "14px", "display": "grid", "gridTemplateColumns": "repeat(3,1fr)", "gap": "9px" }}>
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
                {v.depotLoad ?? '184'}
              </span>
              <span style={{ "font": "500 14px Archivo,sans-serif", "color": "#A9C6C5" }}>
                {v.depotCap ?? 'kW of 250 kW'}
              </span>
            </div>
            <div style={{ "marginTop": "14px", "height": "8px", "background": "#0F3B3E", "borderRadius": "4px", "overflow": "hidden" }}>
              <div style={{ "width": v.depotLoadW ?? "74%", "height": "8px", "background": "#E3E52C" }}></div>
            </div>
            <div style={{ "marginTop": "10px", "font": "400 12px Archivo,sans-serif", "color": "#A9C6C5" }}>
              {v.depotHeadroom ?? 'Headroom 66 kW · load cap enforced by the scheduler'}
            </div>
          </div>
          <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px", "display": "grid", "gridTemplateColumns": "1fr 1fr", "gap": "14px" }}>
            <div>
              <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                {v.depotEnergyLabel ?? 'ENERGY TODAY'}
              </div>
              <div style={{ "marginTop": "9px", "font": "600 24px/1 'JetBrains Mono',monospace" }}>
                {v.depotEnergy ?? '612 kWh'}
              </div>
            </div>
            <div>
              <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                {v.depotCostLabel ?? 'COST TODAY'}
              </div>
              <div style={{ "marginTop": "9px", "font": "600 24px/1 'JetBrains Mono',monospace" }}>
                {v.depotCost}
              </div>
            </div>
            <div>
              <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                {v.depotAvailLabel ?? 'AVAILABLE'}
              </div>
              <div style={{ "marginTop": "9px", "font": "600 24px/1 'JetBrains Mono',monospace" }}>
                {v.depotAvail ?? '2 / 6'}
              </div>
            </div>
            <div>
              <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                {v.depotFaultsLabel ?? 'FAULTS'}
              </div>
              <div style={{ "marginTop": "9px", "font": "600 24px/1 'JetBrains Mono',monospace", "color": "#C13B2E" }}>
                {v.depotFaults ?? '1'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
