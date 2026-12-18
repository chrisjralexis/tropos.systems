// View: Disputes
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Disputes({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(168px,1fr))", "gap": "10px" }}>
        {(v.disputeKpis ?? []).map((k: any, k$i: number) => (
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
      <div style={{ "marginTop": "22px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(min(100%,330px),1fr))", "gap": "14px", "alignItems": "start" }}>
        <div style={{ "display": "flex", "flexDirection": "column", "gap": "8px" }}>
          <div style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#5F6270" }}>
            OPEN QUEUE · OLDEST FIRST
          </div>
          {(v.cases ?? []).map((c: any, c$i: number) => (
            <Fragment key={c$i}>
              <button onClick={c.pick} aria-pressed={c.pressed} style={{ "textAlign": "left", "background": `${c.bg}`, "border": `${c.border}`, "borderRadius": "12px", "padding": "14px 15px", "cursor": "pointer", "display": "block", "width": "100%" }}>
                <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "10px" }}>
                  <span style={{ "font": "600 11.5px 'JetBrains Mono',monospace", "color": "#54576A" }}>
                    {c.id}
                  </span>
                  <span style={{ "padding": "3px 7px", "borderRadius": "6px", "background": `${c.slaBg}`, "color": `${c.slaFg}`, "font": "600 9px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                    {c.sla}
                  </span>
                </div>
                <div style={{ "marginTop": "9px", "font": "600 14px Archivo,sans-serif", "color": "#14151A" }}>
                  {c.reason}
                </div>
                <div style={{ "marginTop": "5px", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>
                  {c.driver}{" · "}{c.site}{" · open "}{c.age}
                </div>
                <div style={{ "marginTop": "10px", "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "10px" }}>
                  <span style={{ "font": "500 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                    {c.tx}
                  </span>
                  <span style={{ "font": "600 13px 'JetBrains Mono',monospace", "color": "#14151A" }}>
                    {c.amountLabel}
                  </span>
                </div>
              </button>
            </Fragment>
          ))}
        </div>
        <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
          <div style={{ "padding": "18px 20px", "borderBottom": "1px solid #EFEDE8", "display": "flex", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "14px", "flexWrap": "wrap" }}>
            <div>
              <div style={{ "font": "600 18px Archivo,sans-serif" }}>
                {v.sel.reason}
              </div>
              <div style={{ "marginTop": "5px", "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                {v.sel.id}{" · "}{v.sel.driver}{" · "}{v.sel.site}{" · "}{v.sel.tx}
              </div>
            </div>
            <div style={{ "textAlign": "right", "flex": "none" }}>
              <div style={{ "font": "600 22px/1 'JetBrains Mono',monospace" }}>
                {v.sel.amountLabel}
              </div>
              <div style={{ "marginTop": "5px", "font": "400 11px Archivo,sans-serif", "color": "#5F6270" }}>
                {v.currency}{" in dispute"}
              </div>
            </div>
          </div>
          <div style={{ "padding": "18px 20px", "display": "flex", "flexDirection": "column", "gap": "14px" }}>
            <div style={{ "padding": "15px 16px", "background": "#FBFAF8", "border": "1px solid #EFEDE8", "borderRadius": "11px" }}>
              <div style={{ "font": "500 9.5px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#5F6270" }}>
                WHAT THE DRIVER SAYS
              </div>
              <div style={{ "marginTop": "9px", "font": "400 13.5px/1.6 Archivo,sans-serif", "color": "#14151A", "textWrap": "pretty" }}>
                {v.sel.claim}
              </div>
            </div>
            <div style={{ "padding": "15px 16px", "background": "#0E2E30", "borderRadius": "11px" }}>
              <div style={{ "font": "500 9.5px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#A9C6C5" }}>
                WHAT THE METER SAYS
              </div>
              <div style={{ "marginTop": "10px", "font": "500 12.5px/1.7 'JetBrains Mono',monospace", "color": "#F1F5F3", "textWrap": "pretty" }}>
                {v.sel.evidence}
              </div>
              <div style={{ "marginTop": "14px", "paddingTop": "13px", "borderTop": "1px solid #1C4E50", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(110px,1fr))", "gap": "14px" }}>
                <div>
                  <div style={{ "font": "600 16px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                    {v.sel.kwh}
                  </div>
                  <div style={{ "marginTop": "5px", "font": "400 10.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
                    kWh metered
                  </div>
                </div>
                <div>
                  <div style={{ "font": "600 16px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                    {v.sel.amountLabel}
                  </div>
                  <div style={{ "marginTop": "5px", "font": "400 10.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
                    settled
                  </div>
                </div>
                <div>
                  <div style={{ "font": "600 16px/1 'JetBrains Mono',monospace", "color": "#F1F5F3" }}>
                    {v.sel.partialLabel}
                  </div>
                  <div style={{ "marginTop": "5px", "font": "400 10.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
                    disputed portion
                  </div>
                </div>
              </div>
            </div>
            {v.refundOpen ? (
              <>
                <div style={{ "padding": "15px 16px", "background": "#FDF1EF", "border": "1px solid #EDC8C2", "borderRadius": "11px" }}>
                  <div style={{ "font": "600 14px Archivo,sans-serif", "color": "#8E2B20" }}>
                    {v.refundLabel}{" — "}{v.refundAmount}{" "}{v.currency}{"?"}
                  </div>
                  <div style={{ "marginTop": "7px", "font": "400 12.5px/1.55 Archivo,sans-serif", "color": "#8E2B20", "textWrap": "pretty" }}>
                    {v.refundWarning}
                  </div>
                  {v.isDecline ? (
                    <>
                      <label style={{ "marginTop": "12px", "display": "flex", "flexDirection": "column", "gap": "6px" }}>
                        <span style={{ "font": "500 10px 'JetBrains Mono',monospace", "letterSpacing": ".11em", "color": "#8E2B20" }}>
                          REASON THE DRIVER WILL SEE · REQUIRED
                        </span>
                        <textarea value={v.declineReason} onChange={v.setDeclineReason} rows={3} placeholder="e.g. The meter shows 25.3 kWh delivered; losses inside the vehicle are not billable under tariff GD-PUB-01." style={{ "width": "100%", "resize": "vertical", "border": "1px solid #EDC8C2", "borderRadius": "9px", "padding": "10px 12px", "font": "400 13px/1.5 Archivo,sans-serif", "color": "#14151A", "background": "#fff" }}></textarea>
                      </label>
                    </>
                  ) : null}
                  <div style={{ "marginTop": "14px", "display": "flex", "gap": "9px", "flexWrap": "wrap" }}>
                    <button onClick={v.commitRefund} disabled={Boolean(v.commitDisabled)} style={{ "height": "40px", "padding": "0 16px", "border": "0", "borderRadius": "9px", "background": "#C13B2E", "color": "#fff", "font": "600 13px Archivo,sans-serif", "cursor": "pointer" }}>
                      {v.commitLabel}
                    </button>
                    <button onClick={v.cancelRefund} style={{ "height": "40px", "padding": "0 16px", "border": "1px solid #D8D5CF", "borderRadius": "9px", "background": "#fff", "font": "600 13px Archivo,sans-serif", "cursor": "pointer" }}>
                      Cancel
                    </button>
                  </div>
                </div>
              </>
            ) : null}
            {v.refundDone ? (
              <>
                <div style={{ "padding": "15px 16px", "background": "#E6F4F0", "border": "1px solid #B9DFD2", "borderRadius": "11px", "display": "flex", "alignItems": "center", "gap": "10px" }}>
                  <span style={{ "width": "8px", "height": "8px", "borderRadius": "4px", "background": "#0E8F6E", "flex": "none" }}></span>
                  <div style={{ "font": "600 13.5px Archivo,sans-serif", "color": "#0A6E55" }}>
                    {v.refundDoneText}
                  </div>
                </div>
              </>
            ) : null}
            <div style={{ "display": "flex", "gap": "9px", "flexWrap": "wrap" }}>
              <button onClick={v.openRefund} disabled={Boolean(v.caseClosed)} style={{ "height": "42px", "padding": "0 15px", "border": "0", "borderRadius": "9px", "background": "#174C4F", "color": "#fff", "font": "600 13px Archivo,sans-serif", "cursor": "pointer" }}>
                Refund in full
              </button>
              <button onClick={v.openPartial} disabled={Boolean(v.caseClosed)} style={{ "height": "42px", "padding": "0 15px", "border": "1px solid #D8D5CF", "borderRadius": "9px", "background": "#fff", "font": "600 13px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                Refund disputed portion
              </button>
              <button onClick={v.openDecline} disabled={Boolean(v.caseClosed)} style={{ "height": "42px", "padding": "0 15px", "border": "1px solid #D8D5CF", "borderRadius": "9px", "background": "#fff", "font": "600 13px Archivo,sans-serif", "color": "#C13B2E", "cursor": "pointer" }}>
                Decline with reason
              </button>
              <button onClick={v.askDriver} style={{ "height": "42px", "padding": "0 15px", "border": "1px solid #D8D5CF", "borderRadius": "9px", "background": "#fff", "font": "600 13px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                Ask the driver for more
              </button>
            </div>
            <div style={{ "padding": "14px 16px", "background": "#FBFAF8", "border": "1px solid #EFEDE8", "borderRadius": "11px", "font": "400 12.5px/1.6 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
              {v.disputePolicy ?? "A refund over 150.00 EC$ or a second refund to the same driver in 30 days needs a second approver. Tariff GD-PUB-01 governs what is billable: energy at the meter, idle time after 15 minutes, nothing for vehicle-side losses."}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
