// View: Tariffs
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Tariffs({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(min(100%,300px),1fr))", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Tariff builder
          </div>
          <div style={{ "marginTop": "4px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
            {v.tariffLive ? v.tariffSiteName : 'Public DC — Grand Anse'}
          </div>
          <div style={{ "marginTop": "16px", "display": "flex", "flexDirection": "column", "gap": "11px" }}>
            {(v.tariffRows ?? []).map((t: any, t$i: number) => (
              <Fragment key={t$i}>
                <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "13px 14px", "border": "1px solid #EFEDE8", "borderRadius": "10px" }}>
                  <div style={{ "minWidth": "0" }}>
                    <div style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                      {t.label}
                    </div>
                    <div style={{ "marginTop": "3px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                      {t.note}
                    </div>
                  </div>
                  <div style={{ "font": "600 14px 'JetBrains Mono',monospace", "whiteSpace": "nowrap", "flex": "none" }}>
                    {t.value}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "14px", "padding": "14px", "background": "#F6F5F2", "borderRadius": "10px", "display": "flex", "alignItems": "center", "justifyContent": "space-between" }}>
            {v.tariffLive ? (
              <span style={{ "font": "400 12px/1.45 Archivo,sans-serif", "color": "#54576A" }}>{v.tariffExample}</span>
            ) : (<>
            <span style={{ "font": "600 13.5px Archivo,sans-serif" }}>
              Typical 30 kWh session
            </span>
            <span style={{ "font": "600 17px 'JetBrains Mono',monospace" }}>
              {v.tariffExample}
            </span>
            </>)}
          </div>
          {v.tariffLive ? (
            <div style={{ "marginTop": "12px", "display": "flex", "alignItems": "center", "gap": "10px", "flexWrap": "wrap" }}>
              <label htmlFor="tariff-energy" style={{ "font": "600 12.5px Archivo,sans-serif" }}>New energy price ({v.tariffCurrency ?? "EC$"}/kWh, VAT-inclusive)</label>
              <input id="tariff-energy" inputMode="decimal" value={v.tariffDraft} onChange={v.setTariffDraft} style={{ "width": "90px", "height": "34px", "padding": "0 10px", "border": "1px solid #D8D5CF", "borderRadius": "8px", "font": "600 13px 'JetBrains Mono',monospace" }} />
              <button onClick={v.publishTariff} style={{ "height": "34px", "padding": "0 13px", "background": "#174C4F", "border": "1px solid #174C4F", "color": "#F1F5F3", "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
                Publish new version
              </button>
            </div>
          ) : null}
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Tariff assignment
          </div>
          <div style={{ "marginTop": "14px", "display": "flex", "flexDirection": "column", "gap": "9px" }}>
            {(v.tariffAssign ?? []).map((a: any, a$i: number) => (
              <Fragment key={a$i}>
                <div onClick={a.pick} role={a.pick ? 'button' : undefined} tabIndex={a.pick ? 0 : undefined} style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "13px 14px", "border": "1px solid #EFEDE8", "borderRadius": "10px", "cursor": a.pick ? 'pointer' : undefined }}>
                  <div style={{ "minWidth": "0" }}>
                    <div style={{ "font": "600 13.5px Archivo,sans-serif" }}>
                      {a.scope}
                    </div>
                    <div style={{ "marginTop": "3px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                      {a.detail}
                    </div>
                  </div>
                  <div style={{ "font": "600 12px 'JetBrains Mono',monospace", "color": "#2B54D8", "whiteSpace": "nowrap", "flex": "none" }}>
                    {a.rate}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
