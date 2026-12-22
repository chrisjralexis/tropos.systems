// View: Notice
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Notice({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(min(100%,330px),1fr))", "gap": "14px", "alignItems": "start" }}>
        <div style={{ "background": "#0E2E30", "borderRadius": "14px", "padding": "24px" }}>
          <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".14em", "color": "#A9C6C5" }}>
            SHOWN ONCE, ON ASSIGNMENT
          </div>
          <div style={{ "marginTop": "14px", "font": "600 24px/1.15 Archivo,sans-serif", "letterSpacing": "-.02em", "color": "#F1F5F3" }}>
            Your fleet vehicle is
            <br />
            connected to Tropos
          </div>
          <div style={{ "marginTop": "12px", "font": "400 13.5px/1.6 Archivo,sans-serif", "color": "#A9C6C5", "textWrap": "pretty" }}>
            {"Van 07 belongs to "}{v.org}{". While it is assigned to you, the organisation receives the following from the vehicle and the chargers it uses."}
          </div>
          <div style={{ "marginTop": "20px", "display": "flex", "flexDirection": "column", "gap": "9px" }}>
            {(v.noticeGets ?? []).map((n: any, n$i: number) => (
              <Fragment key={n$i}>
                <div style={{ "display": "flex", "alignItems": "center", "gap": "10px" }}>
                  <span style={{ "width": "6px", "height": "6px", "borderRadius": "3px", "background": "#E3E52C", "flex": "none" }}></span>
                  <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#F1F5F3" }}>
                    {n}
                  </span>
                </div>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "20px", "display": "flex", "flexDirection": "column", "gap": "9px" }}>
            <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "13px 15px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "11px" }}>
              <span style={{ "font": "500 13px Archivo,sans-serif", "color": "#F1F5F3" }}>
                Vehicle location
              </span>
              <span style={{ "padding": "4px 9px", "borderRadius": "7px", "background": "#14403F", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em", "color": "#A9C6C5" }}>
                DISABLED
              </span>
            </div>
            <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "13px 15px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "11px" }}>
              <span style={{ "font": "500 13px Archivo,sans-serif", "color": "#F1F5F3" }}>
                Driving-behaviour analytics
              </span>
              <span style={{ "padding": "4px 9px", "borderRadius": "7px", "background": "#14403F", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em", "color": "#A9C6C5" }}>
                DISABLED
              </span>
            </div>
            <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px", "padding": "13px 15px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "11px" }}>
              <span style={{ "font": "500 13px Archivo,sans-serif", "color": "#F1F5F3" }}>
                Outside working hours
              </span>
              <span style={{ "padding": "4px 9px", "borderRadius": "7px", "background": "#14403F", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em", "color": "#A9C6C5" }}>
                NOT COLLECTED
              </span>
            </div>
          </div>
          <div style={{ "marginTop": "20px", "display": "flex", "gap": "9px", "flexWrap": "wrap" }}>
            <button onClick={v.ackNotice} style={{ "height": "44px", "padding": "0 16px", "border": "0", "background": `${v.ackBg}`, "borderRadius": "10px", "font": "600 14px Archivo,sans-serif", "color": `${v.ackFg}`, "cursor": "pointer" }}>
              {v.ackLabel}
            </button>
            <button onClick={v.toggleFullNotice} aria-expanded={v.fullNoticeExpanded} style={{ "height": "44px", "padding": "0 16px", "background": "transparent", "border": "1px solid #2A6467", "borderRadius": "10px", "font": "600 14px Archivo,sans-serif", "color": "#F1F5F3", "cursor": "pointer" }}>
              {v.fullNoticeLabel}
            </button>
          </div>
          {v.fullNotice ? (
            <>
              <div style={{ "marginTop": "16px", "padding": "16px", "background": "#0F3B3E", "border": "1px solid #2A6467", "borderRadius": "11px", "display": "flex", "flexDirection": "column", "gap": "11px", "font": "400 13px/1.6 Archivo,sans-serif", "color": "#F1F5F3", "animation": "tpop .2s ease both" }}>
                <div style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".12em", "color": "#A9C6C5" }}>
                  FULL NOTICE
                </div>
                <div style={{ "textWrap": "pretty" }}>
                  <strong>
                    Who is responsible.
                  </strong>
                  {" "}{v.org}{" decides what is collected from its vehicles. Tropos processes it on their behalf and REAP operates the chargers."}
                </div>
                <div style={{ "textWrap": "pretty" }}>
                  <strong>
                    Why.
                  </strong>
                  {" To charge the vehicle in time for its next departure, to bill the energy it used and to keep the depot under its power limit. It is not used to assess how you drive."}
                </div>
                <div style={{ "textWrap": "pretty" }}>
                  <strong>
                    What is never collected.
                  </strong>
                  {" Location, driving behaviour and anything outside working hours. If the fleet ever wants one of these, you are shown a new notice before it starts."}
                </div>
                <div style={{ "textWrap": "pretty" }}>
                  <strong>
                    Your rights.
                  </strong>
                  {" You can see what is held about the vehicle while it is assigned to you, ask for a correction, and raise a concern with your fleet administrator or with privacy@example.invalid."}
                </div>
              </div>
            </>
          ) : null}
        </div>
        <div style={{ "display": "flex", "flexDirection": "column", "gap": "14px" }}>
          <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
            <div style={{ "font": "600 15px Archivo,sans-serif" }}>
              Why this screen exists
            </div>
            <div style={{ "marginTop": "9px", "font": "400 13px/1.65 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
              A fleet vehicle is owned by an organisation and driven by a person. The organisation has a legitimate operational need for battery level, charging and readiness. It does not automatically acquire the right to know where an employee drove, or how they drove. Tropos states the boundary in plain words before the first reading is taken, rather than in a policy the driver never sees.
            </div>
          </div>
          <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
            <div style={{ "font": "600 15px Archivo,sans-serif" }}>
              If the vehicle can also be used privately
            </div>
            <div style={{ "marginTop": "9px", "font": "400 13px/1.65 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
              Where an organisation permits private use, the driver gets an off-duty mode. Charging that happens in off-duty mode is recorded for billing but is not attributed to a work trip, and readiness reporting pauses. The mode is visible to both sides — the driver sees that it is on, the fleet sees that the vehicle is off duty, and neither can turn it on for the other.
            </div>
            <div style={{ "marginTop": "14px", "display": "flex", "alignItems": "center", "gap": "9px" }}>
              <span style={{ "padding": "4px 8px", "borderRadius": "6px", "background": "#F2EFE3", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#7A5510" }}>
                FLEET V2
              </span>
              <span style={{ "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
                Off-duty mode is not in the MVP
              </span>
            </div>
          </div>
          <div style={{ "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
            <div style={{ "font": "600 15px Archivo,sans-serif" }}>
              How long it is kept
            </div>
            <div style={{ "marginTop": "12px", "display": "flex", "flexDirection": "column", "gap": "10px" }}>
              <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
                <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                  Readiness and battery readings
                </span>
                <span style={{ "font": "600 12px 'JetBrains Mono',monospace" }}>
                  90 DAYS
                </span>
              </div>
              <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
                <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                  Charging and cost records
                </span>
                <span style={{ "font": "600 12px 'JetBrains Mono',monospace" }}>
                  7 YEARS
                </span>
              </div>
              <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
                <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                  Driver assignment history
                </span>
                <span style={{ "font": "600 12px 'JetBrains Mono',monospace" }}>
                  24 MONTHS
                </span>
              </div>
              <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between", "gap": "12px" }}>
                <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                  Location
                </span>
                <span style={{ "font": "600 12px 'JetBrains Mono',monospace", "color": "#0A6E55" }}>
                  NOT HELD
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
