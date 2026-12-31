// View: Costs
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';
import { Kpis } from './Kpis';

export function Costs({ v }: { v: V }) {
  return (
    <>
      <Kpis items={v.costKpis} label="Fleet costs" />
      <div style={{ "marginTop": "16px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
        <div style={{ "font": "600 15px Archivo,sans-serif" }}>
          {v.costRowsTitle ?? "Cost by vehicle · this month"}{" ("}{v.currency}{")"}
        </div>
        <div style={{ "marginTop": "16px", "display": "flex", "flexDirection": "column", "gap": "10px" }}>
          {(v.costRows ?? []).map((r: any, r$i: number) => (
            <Fragment key={r$i}>
              <div className="ops-costrow">
                <div style={{ "font": "500 12.5px/1.35 Archivo,sans-serif", "minWidth": "0", "overflowWrap": "anywhere" }}>
                  {r.name}
                  {r.note && !r.plain ? <div style={{ "marginTop": "2px", "font": "400 11.5px/1.4 Archivo,sans-serif", "color": r.known || r.value === '—' ? "#7A4E06" : "#5F6270" }}>{r.note}</div> : null}
                </div>
                <div className="ops-costrow__bar" style={{ "height": "22px", "background": "#F6F5F2", "borderRadius": "4px", "overflow": "hidden" }}>
                  <div style={{ "width": `${r.w}`, "height": "22px", "background": "#174C4F" }}></div>
                </div>
                <div style={{ "textAlign": "right", "font": "600 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                  {r.known ? 'known: ' : ''}{r.value}
                </div>
                <div style={{ "textAlign": "right", "font": "500 11.5px 'JetBrains Mono',monospace", "color": "#5F6270", "whiteSpace": "nowrap" }}>
                  {r.perKm}{r.perKm === '—' ? " per km" : "/km"}
                </div>
              </div>
            </Fragment>
          ))}
          {v.costRows?.length ? null : <div style={{ "font": "400 13px/1.6 Archivo,sans-serif", "color": "#5F6270" }}>No vehicle of the fleet finished a charging session in this period.</div>}
        </div>
      </div>
    </>
  );
}
