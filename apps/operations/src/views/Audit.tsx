// View: Audit
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Operations.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/13-operations-parity.md.
/* eslint-disable */
import { Fragment } from 'react';
import type { V } from '../types';
import { AuditLog } from './AuditLog';

export function Audit({ v }: { v: V }) {
  if (!v.isPrototype) return v.console ? <AuditLog client={v.console.client} tenants={v.console.tenants} policy={v.auditPolicy ?? ''} onShown={v.console.auditShown} /> : null;
  return (
    <>
      <div style={{ "display": "flex", "flexWrap": "wrap", "gap": "7px" }}>
        {(v.auditChips ?? []).map((ch: any, ch$i: number) => (
          <Fragment key={ch$i}>
            <button onClick={ch.pick} aria-pressed={ch.pressed} style={{ "height": "32px", "padding": "0 13px", "background": `${ch.bg}`, "border": `1px solid ${ch.border}`, "color": `${ch.fg}`, "borderRadius": "8px", "font": "600 12.5px Archivo,sans-serif", "cursor": "pointer" }}>
              {ch.label}
            </button>
          </Fragment>
        ))}
        <span style={{ "marginLeft": "auto", "alignSelf": "center", "font": "500 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
          {v.auditCount}
        </span>
      </div>
      <div style={{ "marginTop": "14px", "background": "#fff", "border": "1px solid #D8D5CF", "borderRadius": "12px", "overflow": "hidden" }}>
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ "overflowX": "auto" }}>
          <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "1060px" }}>
            <thead>
              <tr>
                <th style={{ "textAlign": "left", "padding": "11px 18px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  TIME
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ACTOR
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ACTION
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  OBJECT
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  ORGANISATION
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 16px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CATEGORY
                </th>
                <th style={{ "textAlign": "left", "padding": "11px 18px", "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".1em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                  CORRELATION ID
                </th>
              </tr>
            </thead>
            <tbody>
              {(v.auditRows ?? []).map((a: any, a$i: number) => (
                <Fragment key={a$i}>
                  <tr>
                    <td style={{ "padding": "12px 18px", "borderBottom": "1px solid #F3F1EC", "font": "500 12px 'JetBrains Mono',monospace", "color": "#5F6270", "whiteSpace": "nowrap" }}>
                      {a.time}
                    </td>
                    <td style={{ "padding": "12px 16px", "borderBottom": "1px solid #F3F1EC", "font": "600 13px Archivo,sans-serif", "whiteSpace": "nowrap" }}>
                      {a.actor}
                    </td>
                    <td style={{ "padding": "12px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 13px Archivo,sans-serif", "color": "#14151A" }}>
                      {a.action}
                    </td>
                    <td style={{ "padding": "12px 16px", "borderBottom": "1px solid #F3F1EC", "font": "500 12px 'JetBrains Mono',monospace", "color": "#174C4F", "whiteSpace": "nowrap" }}>
                      {a.object}
                    </td>
                    <td style={{ "padding": "12px 16px", "borderBottom": "1px solid #F3F1EC", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270", "whiteSpace": "nowrap" }}>
                      {a.orgName}
                    </td>
                    <td style={{ "padding": "12px 16px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap" }}>
                      <span style={{ "padding": "4px 9px", "borderRadius": "7px", "background": `${a.bg}`, "color": `${a.fg}`, "font": "600 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em" }}>
                        {a.cat}
                      </span>
                    </td>
                    <td style={{ "padding": "12px 18px", "borderBottom": "1px solid #F3F1EC", "whiteSpace": "nowrap", "font": "500 11.5px 'JetBrains Mono',monospace", "color": "#54576A" }} title={a.corr}>
                      {a.corrShort}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ "padding": "14px 18px", "background": "#FBFAF8", "borderTop": "1px solid #EFEDE8", "font": "400 12.5px/1.6 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
          {v.auditPolicy ?? 'Entries cannot be changed or deleted.'}
        </div>
      </div>
    </>
  );
}
