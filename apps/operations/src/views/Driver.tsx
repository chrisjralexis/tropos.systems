// View: Driver
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';

export function Driver({ v }: { v: V }) {
  return (
    <>
      <div style={{ "display": "flex", "gap": "22px", "flexWrap": "wrap", "alignItems": "flex-start" }}>
        <div style={{ "width": "min(330px, 100%)", "flex": "none", "background": "#0C0D11", "borderRadius": "26px", "padding": "22px", "border": "8px solid #1B1D24" }}>
          <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between" }}>
            <span style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".16em", "color": "#A9C6C5" }}>
              TROPOS FLEET
            </span>
            <span style={{ "font": "500 11px 'JetBrains Mono',monospace", "color": "#A9C6C5" }}>
              {v.drvClock ?? "06:12"}
            </span>
          </div>
          <div style={{ "marginTop": "22px", "display": "flex", "alignItems": "center", "gap": "8px" }}>
            <span style={{ "width": "8px", "height": "8px", "borderRadius": "4px", "background": "#0E8F6E" }}></span>
            <span style={{ "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".13em", "color": "#3FC59A" }}>
              {v.drvState ?? "READY TO DEPART"}
            </span>
          </div>
          <div style={{ "marginTop": "12px", "font": "600 30px/1.1 Archivo,sans-serif", "color": "#F6F5F2" }}>
            {v.drvName ?? "Van 04"}
          </div>
          <div style={{ "marginTop": "5px", "font": "500 12px 'JetBrains Mono',monospace", "color": "#A9C6C5" }}>
            {v.drvMeta ?? "G 7712 · e-Transit"}
          </div>
          <div style={{ "marginTop": "22px", "background": "#15171D", "border": "1px solid #23252E", "borderRadius": "14px", "padding": "16px" }}>
            <div style={{ "display": "flex", "alignItems": "baseline", "justifyContent": "space-between" }}>
              <span style={{ "font": "600 44px/1 'JetBrains Mono',monospace", "color": "#F6F5F2" }}>
                {v.drvSoc ?? "94"}
                <span style={{ "fontSize": "19px", "color": "#5F6270" }}>
                  %
                </span>
              </span>
              <span style={{ "font": "400 12.5px Archivo,sans-serif", "color": "#A9C6C5" }}>
                {v.drvRange ?? "312 km"}
              </span>
            </div>
            <div style={{ "marginTop": "13px", "height": "7px", "background": "#23252E", "borderRadius": "4px", "overflow": "hidden" }}>
              <div style={{ "width": "94%", "height": "7px", "background": "#0E8F6E" }}></div>
            </div>
          </div>
          <div style={{ "marginTop": "11px", "display": "flex", "flexDirection": "column", "gap": "9px" }}>
            <div style={{ "display": "flex", "justifyContent": "space-between", "padding": "13px 14px", "background": "#15171D", "border": "1px solid #23252E", "borderRadius": "12px" }}>
              <span style={{ "font": "500 13px Archivo,sans-serif", "color": "#A9C6C5" }}>
                Departure
              </span>
              <span style={{ "font": "600 13px 'JetBrains Mono',monospace", "color": "#F6F5F2" }}>
                {v.drvDeparts ?? "06:30"}
              </span>
            </div>
            <div style={{ "display": "flex", "justifyContent": "space-between", "padding": "13px 14px", "background": "#15171D", "border": "1px solid #23252E", "borderRadius": "12px" }}>
              <span style={{ "font": "500 13px Archivo,sans-serif", "color": "#A9C6C5" }}>
                Bay
              </span>
              <span style={{ "font": "600 13px 'JetBrains Mono',monospace", "color": "#F6F5F2" }}>
                {v.drvBay ?? "GA-B4"}
              </span>
            </div>
            <div style={{ "display": "flex", "justifyContent": "space-between", "padding": "13px 14px", "background": "#15171D", "border": "1px solid #23252E", "borderRadius": "12px" }}>
              <span style={{ "font": "500 13px Archivo,sans-serif", "color": "#A9C6C5" }}>
                {v.drvNextLabel ?? "Tonight's bay"}
              </span>
              <span style={{ "font": "600 13px 'JetBrains Mono',monospace", "color": "#F6F5F2" }}>
                {v.drvNext ?? "GA-B2"}
              </span>
            </div>
          </div>
          <div style={{ "marginTop": "16px", "padding": "13px 14px", "background": "#122A22", "border": "1px solid #1B4438", "borderRadius": "12px", "font": "400 12.5px/1.5 Archivo,sans-serif", "color": "#7FC8AC" }}>
            Unplug and stow the cable in the bay holster before leaving. No payment needed — charging is billed to the depot.
          </div>
        </div>
        <div style={{ "flex": "1", "minWidth": "280px", "maxWidth": "520px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "padding": "18px" }}>
          <div style={{ "font": "600 15px Archivo,sans-serif" }}>
            What the fleet driver never sees
          </div>
          <div style={{ "marginTop": "12px", "display": "flex", "flexDirection": "column", "gap": "8px" }}>
            {(v.driverHidden ?? []).map((h: any, h$i: number) => (
              <Fragment key={h$i}>
                <div style={{ "display": "flex", "alignItems": "center", "gap": "10px", "padding": "11px 13px", "border": "1px solid #EFEDE8", "borderRadius": "10px" }}>
                  <span style={{ "width": "16px", "height": "2px", "background": "#C9C6BE", "flex": "none" }}></span>
                  <span style={{ "font": "400 13px Archivo,sans-serif", "color": "#54576A" }}>
                    {h}
                  </span>
                </div>
              </Fragment>
            ))}
          </div>
          <div style={{ "marginTop": "16px", "font": "400 12.5px/1.6 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
            One screen, one question: can I drive this vehicle now. Everything commercial belongs to the fleet manager's console.
          </div>
        </div>
      </div>
    </>
  );
}
