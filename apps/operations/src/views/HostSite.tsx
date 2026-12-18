// View: HostSite
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function HostSite({ v }: { v: V }) {
  return (
    <>
      <div style={{ "maxWidth": "860px", "display": "flex", "flexDirection": "column", "gap": "14px" }}>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "20px" }}>
          <div style={{ "display": "flex", "flexWrap": "wrap", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
            <div>
              <div style={{ "font": "600 17px Archivo,sans-serif" }}>
                Blue Horizon Grand Anse
              </div>
              <div style={{ "marginTop": "5px", "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                Camerhogne Park, Grand Anse, St. George · hosted for REAP Charge
              </div>
            </div>
            <span style={{ "padding": "6px 10px", "borderRadius": "7px", "background": "#E6F4F0", "font": "600 9.5px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#0A6E55", "flex": "none" }}>
              HOST AGREEMENT ACTIVE
            </span>
          </div>
          <div style={{ "marginTop": "18px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(150px,1fr))", "gap": "10px" }}>
            {(v.hostKpis ?? []).map((k: any, k$i: number) => (
              <Fragment key={k$i}>
                <div style={{ "background": "#FBFAF8", "border": "1px solid #EFEDE8", "borderRadius": "11px", "padding": "14px" }}>
                  <div style={{ "display": "flex", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "8px" }}>
                    <span style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#5F6270" }}>
                      {k.label}
                    </span>
                    <span title={k.srcTitle} style={{ "flex": "none", "padding": "2px 6px", "borderRadius": "999px", "background": `${k.pBg}`, "color": `${k.pFg}`, "font": "600 8.5px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                      {k.src}
                    </span>
                  </div>
                  <div style={{ "marginTop": "10px", "font": "600 21px/1 'JetBrains Mono',monospace" }}>
                    {k.value}
                  </div>
                  <div style={{ "marginTop": "7px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                    {k.note}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
          <div style={{ "padding": "16px 18px", "borderBottom": "1px solid #EFEDE8", "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px", "flexWrap": "wrap" }}>
            <div style={{ "font": "600 15px Archivo,sans-serif" }}>
              {`Revenue at your hosted sites · ${v.periodLabel ?? "September"} (`}{v.currency}{")"}
            </div>
            <div style={{ "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
              Hosted sites only · VAT 15%
            </div>
          </div>
          <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
            <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "640px" }}>
              <thead>
                <tr>
                  <th style={{ "textAlign": "left", "padding": "11px 18px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                    SITE
                  </th>
                  <th style={{ "textAlign": "right", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                    UTILISATION
                  </th>
                  <th style={{ "textAlign": "right", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                    NET
                  </th>
                  <th style={{ "textAlign": "right", "padding": "11px 14px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                    VAT
                  </th>
                  <th style={{ "textAlign": "right", "padding": "11px 18px", "font": "600 10px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                    GROSS
                  </th>
                </tr>
              </thead>
              <tbody>
                {(v.hostSites ?? []).map((hs: any, hs$i: number) => (
                  <Fragment key={hs$i}>
                    <tr style={{ "background": `${hs.bg}` }}>
                      <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC" }}>
                        <div style={{ "font": `${hs.font}` }}>
                          {hs.name}
                        </div>
                        <div style={{ "marginTop": "3px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                          {hs.meta}
                        </div>
                      </td>
                      <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                        {hs.util}
                      </td>
                      <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                        {hs.net}
                      </td>
                      <td style={{ "padding": "13px 14px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "500 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                        {hs.vat}
                      </td>
                      <td style={{ "padding": "13px 18px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "600 12.5px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                        {hs.gross}
                      </td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ "padding": "12px 18px", "background": "#FBFAF8", "borderTop": "1px solid #EFEDE8", "font": "400 12px/1.55 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
            Net + VAT = gross on every row, to the cent. Utilisation is connector-hours in use ÷ connector-hours available. Other operators' sites and REAP's own sites are outside this view.
          </div>
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "20px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            {`Your share at ${v.hostSiteName ?? "Grand Anse"} · ${v.periodLabel ?? "September"} (`}{v.currency}{")"}
          </div>
          <div style={{ "marginTop": "6px", "font": "400 12.5px/1.5 Archivo,sans-serif", "color": "#5F6270", "maxWidth": "560px", "textWrap": "pretty" }}>
            A site host sees the revenue their site produced and the share due to them. Driver identity, other operators’ sites and REAP’s own margin are outside this scope.
          </div>
          <div style={{ "marginTop": "16px", "display": "flex", "flexDirection": "column" }}>
            {(v.hostShare ?? []).map((w: any, w$i: number) => (
              <Fragment key={w$i}>
                <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "13px 0", "borderBottom": "1px solid #F3F1EC" }}>
                  <div style={{ "display": "flex", "alignItems": "center", "gap": "11px", "minWidth": "0" }}>
                    <span style={{ "width": "4px", "height": "24px", "borderRadius": "2px", "background": `${w.color}`, "flex": "none" }}></span>
                    <div>
                      <div style={{ "font": `${w.font}` }}>
                        {w.label}
                      </div>
                      <div style={{ "marginTop": "2px", "font": "400 11.5px Archivo,sans-serif", "color": "#5F6270" }}>
                        {w.note}
                      </div>
                    </div>
                  </div>
                  <div style={{ "font": `${w.valueFont}`, "whiteSpace": "nowrap", "flex": "none" }}>
                    {w.value}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
          <button onClick={v.openStatement} style={{ "marginTop": "16px", "height": "40px", "padding": "0 16px", "border": "1px solid #D8D5CF", "background": "#fff", "borderRadius": "9px", "font": "600 12.5px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
            {v.statementLabel}
          </button>
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "20px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            Site events this month
          </div>
          <div style={{ "marginTop": "14px", "display": "flex", "flexDirection": "column", "gap": "10px" }}>
            {(v.hostEvents ?? []).map((e: any, e$i: number) => (
              <Fragment key={e$i}>
                <div style={{ "display": "flex", "gap": "11px", "alignItems": "flex-start", "padding": "12px 13px", "background": "#FBFAF8", "borderRadius": "10px" }}>
                  <span style={{ "width": "7px", "height": "7px", "marginTop": "6px", "flex": "none", "borderRadius": "4px", "background": `${e.dot}` }}></span>
                  <div>
                    <div style={{ "font": "600 13px Archivo,sans-serif" }}>
                      {e.title}
                    </div>
                    <div style={{ "marginTop": "3px", "font": "400 12px/1.5 Archivo,sans-serif", "color": "#5F6270" }}>
                      {e.body}
                    </div>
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
