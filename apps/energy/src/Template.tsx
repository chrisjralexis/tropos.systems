// Shell: chrome, navigation, modals and toasts
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Energy.dc.html)
// with tools/dc-to-react, then maintained by hand. Visual structure and inline styles are
// deliberately kept 1:1 with the design; see docs/14-energy.md.
/* eslint-disable */
import { Fragment } from 'react';
import { Skeleton } from '@tropos/ui-web';
/** Values built by EnergyApp; the template binds to them exactly as the design did. */
type V = any;

const card = { background: '#fff', border: '1px solid #E4E2DD', borderRadius: '14px', padding: '16px' } as const;
const h2 = { margin: '0 0 4px', font: '600 16px Archivo,sans-serif' } as const;
const note = { margin: '0 0 12px', font: '400 12.5px/1.5 Archivo,sans-serif', color: '#5F6270', textWrap: 'pretty' } as any;
const btn = { minHeight: '32px', padding: '0 12px', border: '1px solid #D8D5CF', borderRadius: '8px', background: '#fff', color: '#14151A', font: '600 12.5px Archivo,sans-serif', cursor: 'pointer' } as const;
const btnDark = { ...btn, background: '#174C4F', border: '1px solid #174C4F', color: '#F6F5F2' } as const;
const input = { minHeight: '34px', padding: '0 10px', border: '1px solid #D8D5CF', borderRadius: '8px', font: '400 13px Archivo,sans-serif', background: '#fff', minWidth: 0 } as const;
const lbl = { display: 'grid', gap: '4px', font: '500 12px Archivo,sans-serif', color: '#54576A' } as const;



/** When the strip scrolls (narrow screens), open it at the most recent days, which matter most (C.5.1). */
function endOfStrip(el: HTMLDivElement | null) {
  if (el && !el.dataset.opened) { el.scrollLeft = el.scrollWidth; el.dataset.opened = '1'; }
}

/** Roving focus within the day strip (C.5.1): Arrow keys move one day, Home/End to the first and last day. */
function dayKeys(e: React.KeyboardEvent<HTMLDivElement>) {
  const days = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button.en-day')];
  const at = days.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? days.length - 1 : null;
  if (to == null || !days[to]) return;
  e.preventDefault();
  days[at]!.tabIndex = -1; days[to]!.tabIndex = 0; days[to]!.focus();
}

export function Template({ v }: { v: V }) {
  return (
    <>
      <div style={{ "minHeight": "100vh", "display": "flex", "flexDirection": "column", "background": "#F6F5F2" }}>
        <header style={{ "background": "#0E2E30", "color": "#F6F5F2" }}>
          <div className="en-bar" style={{ "maxWidth": "1240px", "margin": "0 auto", "padding": "14px 16px", "display": "flex", "gap": "10px 16px", "alignItems": "center", "flexWrap": "wrap" }}>
            <div style={{ "display": "flex", "alignItems": "center", "gap": "10px", "font": "700 15px Archivo,sans-serif", "letterSpacing": ".02em" }}>
              <span aria-hidden="true" style={{ "width": "10px", "height": "10px", "borderRadius": "50%", "background": "#E3E52C" }}></span>
              TROPOS ENERGY
            </div>
            {v.centreUrl ? <a href={v.centreUrl} style={{ "font": "500 12px Archivo,sans-serif", "color": "#A9C6C5", "minHeight": "24px", "display": "inline-flex", "alignItems": "center" }}>Back to the Experience Centre</a> : null}
            {v.signedIn ? (
              <>
                <div style={{ "display": "flex", "alignItems": "center", "gap": "8px", "font": "400 12px Archivo,sans-serif", "color": "#A9C6C5", "flexWrap": "wrap" }}>
                  {v.userLine}
                  <button onClick={v.signOut} style={{ "minHeight": "28px", "padding": "0 10px", "border": "1px solid #2A6467", "borderRadius": "8px", "background": "transparent", "color": "#F6F5F2", "font": "600 12px Archivo,sans-serif", "cursor": "pointer" }}>
                    Sign out
                  </button>
                </div>
              </>
            ) : null}
            <span title="All readings are synthetic. No inverter, battery or meter is connected." style={{ "marginLeft": "auto", "padding": "4px 8px", "borderRadius": "6px", "background": "#2E2410", "border": "1px solid #55400F", "color": "#D8C79C", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "whiteSpace": "nowrap" }}>
              SYNTHETIC DATA · MONITOR ONLY
            </span>
          </div>
        </header>
        {v.sections ? (
          <nav aria-label="Portfolio views" className="tp-root tp-sections">
            <div className="tp-sections__row" data-nav-row="" style={{ maxWidth: '1240px', minHeight: '46px' }}>
              {v.sections.map((x: any) => <a key={x.href} href={x.href} aria-current={x.on}>{x.label}</a>)}
            </div>
          </nav>
        ) : null}
        <main className="en-main" style={{ "flex": "1", "width": "100%", "maxWidth": "1240px", "margin": "0 auto", "padding": "0 16px 48px" }}>
          {v.question ? <div className="tp-root">{v.question}</div> : null}
          {v.toast ? (
            <div role="status" style={{ position: 'fixed', right: '16px', bottom: '16px', zIndex: 20, maxWidth: '420px', display: 'flex', gap: '10px', alignItems: 'center', padding: '12px 14px', background: '#14151A', color: '#F6F5F2', borderRadius: '12px', font: '500 13px/1.45 Archivo,sans-serif', animation: 'tpop .18s ease' }}>
              <span aria-hidden="true" style={{ width: '8px', height: '8px', borderRadius: '50%', background: v.toastDot, flex: 'none' }}></span>
              {v.toast.msg}
            </div>
          ) : null}
          {v.error ? (
            <div role="alert" style={{ margin: '16px 0 0', padding: '12px 14px', background: '#FDF1EF', border: '1px solid #F0C9C2', borderRadius: '12px', font: '400 13px Archivo,sans-serif', color: '#8E2B20', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              {v.error}
              {v.retry ? <button onClick={v.retry} style={btn}>Retry</button> : null}
            </div>
          ) : null}
          {v.loading ? <p role="status" style={{ margin: '24px 0', font: '400 14px Archivo,sans-serif', color: '#5F6270' }}>Loading from Tropos Core…</p> : null}
          {v.isSignin ? (
            <>
              <section aria-labelledby="en-login-h" style={{ "maxWidth": "520px", "margin": "48px auto", "background": "#fff", "border": "1px solid #E4E2DD", "borderRadius": "14px", "padding": "20px" }}>
                <h1 id="en-login-h" style={{ "margin": "0", "font": "600 24px Archivo,sans-serif", "letterSpacing": "-.01em" }}>
                  Sign in
                </h1>
                <p style={{ "margin": "6px 0 18px", "font": "400 14px/1.5 Archivo,sans-serif", "color": "#54576A" }}>
                  Development sandbox. Choose a synthetic account to see how access differs by role.
                </p>
                <div style={{ "display": "flex", "flexDirection": "column", "gap": "8px" }}>
                  {(v.accounts ?? []).map((a: any, a$i: number) => (
                    <Fragment key={a$i}>
                      <button onClick={a.pick} style={{ "width": "100%", "minHeight": "58px", "padding": "10px 14px", "border": "1px solid #D8D5CF", "borderRadius": "10px", "background": "#fff", "textAlign": "left", "cursor": "pointer", "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "12px" }}>
                        <span style={{ "minWidth": "0" }}>
                          <span style={{ "display": "block", "font": "600 14px Archivo,sans-serif", "color": "#14151A" }}>
                            {a.label}
                          </span>
                          <span style={{ "display": "block", "marginTop": "3px", "font": "400 12.5px Archivo,sans-serif", "color": "#5F6270" }}>
                            {a.note}
                          </span>
                        </span>
                        <span style={{ "flex": "none", "padding": "3px 8px", "borderRadius": "999px", "background": "#F3F1EC", "color": "#54576A", "font": "500 11px 'JetBrains Mono',monospace" }}>
                          {a.scope}
                        </span>
                      </button>
                    </Fragment>
                  ))}
                </div>
                <p style={{ "margin": "16px 0 0", "font": "400 12px/1.5 Archivo,sans-serif", "color": "#5F6270" }}>
                  Accounts use the reserved example.invalid domain. Real sign-in uses the managed identity provider.
                </p>
              </section>
            </>
          ) : null}
          {v.isPortfolio ? (
            <>
              <h1 style={{ "margin": "24px 0 4px", "font": "600 24px Archivo,sans-serif", "letterSpacing": "-.01em" }}>
                {v.portfolioTitle ?? 'Portfolio'}
              </h1>
              <p style={{ "margin": "0 0 4px", "font": "400 14px Archivo,sans-serif", "color": "#54576A" }}>
                {v.portfolioSub}
              </p>
              {v.portfolioWorkspace ?? null}
              {v.portfolioExtras ?? null}
            </>
          ) : null}
          {v.isSite ? (
            <>
              <button onClick={v.backToPortfolio} style={{ "marginTop": "16px", "minHeight": "32px", "border": "0", "background": "none", "padding": "0", "font": "600 14px Archivo,sans-serif", "color": "#174C4F", "cursor": "pointer" }}>
                ← Portfolio
              </button>
              <h1 style={{ "margin": "10px 0 4px", "font": "600 24px/1.2 Archivo,sans-serif", "letterSpacing": "-.01em", "textWrap": "pretty" }}>
                {v.site.name}
              </h1>
              <p style={{ "margin": "0 0 10px", "font": "400 14px/1.5 Archivo,sans-serif", "color": "#54576A", "minHeight": "21px" }}>
                {v.site.sub}
              </p>
              {/* B48: on a phone the ten sections took five rows. One menu names them all; the links stay on wider screens. */}
              {v.tabs ? (
                <label className="en-section">Section
                  <select value={v.tabs.find((t: any) => t.current)?.id} onChange={(e) => { location.hash = v.tabs.find((t: any) => t.id === e.target.value).href; }}>
                    {v.tabs.map((t: any) => <option key={t.id} value={t.id}>{t.label}{t.count ? ` (${t.count})` : ''}</option>)}
                  </select>
                </label>
              ) : null}
              {v.tabs ? (
                <nav aria-label="Site sections" className="en-tabs" data-nav-row="">
                  {v.tabs.map((t: any) => (
                    <a key={t.id} href={t.href} aria-current={t.current ? 'page' : undefined}
                    >
                      {t.label}{t.count ? <span style={{ marginLeft: '6px', padding: '0 6px', borderRadius: '999px', background: '#FDF1EF', color: '#8E2B20', font: '600 11px \'JetBrains Mono\',monospace' }}>{t.count}</span> : null}
                    </a>
                  ))}
                </nav>
              ) : null}
              {v.closed ? (
                <div role="note" style={{ margin: '0 0 12px', padding: '12px 14px', background: '#F3F1EC', border: '1px solid #D8D5CF', borderRadius: '12px', font: '400 13.5px/1.5 Archivo,sans-serif', color: '#14151A' }}>
                  <strong>Closed since the end of {v.closed.on}.</strong> Its history stays readable. It takes no new work, equipment or data, and is no longer one of the operating facilities. <a href={v.closed.href} style={{ color: '#174C4F' }}>Why, and by whom</a>
                </div>
              ) : null}
              {/* Everything below belongs to the chosen section: it moves on a change, the name and the sections stay. */}
              <div className="en-part">
              {!v.hasSite ? (v.error ? null : <div className="tp-root tp-stack"><p role="status" className="tp-sr">Loading this site…</p><Skeleton height={120} /><Skeleton height={280} /></div>) : <>
              {v.siteGlance ?? null}
              <div style={{ "display": v.show.tiles ? "grid" : "none", "gridTemplateColumns": "repeat(auto-fit,minmax(min(100%,170px),1fr))", "gap": "12px" }}>
                {(v.siteTiles ?? []).map((t: any, t$i: number) => (
                  <Fragment key={t$i}>
                    <div style={{ "background": "#fff", "border": "1px solid #E4E2DD", "borderRadius": "14px", "padding": "16px", "minWidth": "0" }}>
                      <div style={{ "display": "flex", "flexWrap": "wrap", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "6px 8px" }}>
                        <span style={{ "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".08em", "color": "#5F6270" }}>
                          {t.label}
                        </span>
                        <span title={t.srcTitle} style={{ "flex": "none", "padding": "2px 8px", "borderRadius": "999px", "background": `${t.pBg}`, "color": `${t.pFg}`, "font": "500 11px 'JetBrains Mono',monospace" }}>
                          {t.src}
                        </span>
                      </div>
                      <div style={{ "marginTop": "6px", "font": `700 ${t.size} 'JetBrains Mono',monospace`, "color": `${t.fg}`, "fontVariantNumeric": "tabular-nums" }}>
                        {v.withPeriod ? t.value : <Skeleton height={26} width="70%" />}
                      </div>
                      <div style={{ "marginTop": "4px", "font": "400 12px/1.45 Archivo,sans-serif", "color": "#5F6270" }}>
                        {v.withPeriod ? t.note : ' '}
                      </div>
                    </div>
                  </Fragment>
                ))}
              </div>
              <div style={{ "display": v.show.chart ? "block" : "none", "marginTop": "16px", "background": "#fff", "border": "1px solid #E4E2DD", "borderRadius": "14px", "padding": "16px" }}>
                <div style={{ "display": "flex", "alignItems": "center", "justifyContent": "space-between", "gap": "8px", "flexWrap": "wrap" }}>
                  <h2 style={{ "margin": "0", "font": "600 16px Archivo,sans-serif" }}>
                    {v.chartTitle ?? 'Daily generation and consumption'}
                  </h2>
                  {v.periodChips ?? null}
                  <button onClick={v.toggleTable} aria-pressed={v.tablePressed} style={{ "minHeight": "36px", "padding": "0 14px", "border": "1px solid #D8D5CF", "borderRadius": "10px", "background": "#fff", "font": "600 13px Archivo,sans-serif", "color": "#14151A", "cursor": "pointer" }}>
                    {v.tableLabel}
                  </button>
                </div>
                <div style={{ "marginTop": "10px", "display": "flex", "gap": "6px 16px", "flexWrap": "wrap", "font": "400 12px Archivo,sans-serif", "color": "#54576A" }}>
                  <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px" }}>
                    <span style={{ "width": "10px", "height": "10px", "borderRadius": "3px", "background": "#00918A" }}></span>
                    Generation
                  </span>
                  <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px" }}>
                    <span style={{ "width": "10px", "height": "10px", "borderRadius": "3px", "background": "#B5650A" }}></span>
                    Consumption
                  </span>
                  <span style={{ "color": "#5F6270" }}>
                    ◌ = incomplete day (gaps or partial period)
                  </span>
                  <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px" }}>
                    <span className="en-none" style={{ "position": "static", "width": "10px", "height": "10px", "borderRadius": "3px", "border": "1px solid #D8D5CF" }}></span>
                    No data
                  </span>
                </div>
                {v.waiting ? <div className="tp-root" style={{ marginTop: '30px' }}><p role="status" className="tp-sr">Loading the chosen period…</p><Skeleton height={246} /></div> : null}
                {v.showChart ? (
                  <>
                    <div role="group" aria-label={v.chartLabel} style={{ "marginTop": "30px", "position": "relative", "height": "276px", "paddingLeft": "44px" }}>
                      <div aria-hidden="true" style={{ "position": "absolute", "left": "0", "right": "0", "top": "0", "height": "230px" }}>
                      {(v.ticks ?? []).map((tk: any, tk$i: number) => (
                        <Fragment key={tk$i}>
                          <div aria-hidden="true" style={{ "position": "absolute", "left": "44px", "right": "0", "bottom": `${tk.pos}`, "borderTop": "1px solid #EFEDE8" }}></div>
                          <div aria-hidden="true" style={{ "position": "absolute", "left": "0", "width": "38px", "textAlign": "right", "bottom": `${tk.pos}`, "transform": "translateY(50%)", "font": "400 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                            {tk.label}
                          </div>
                        </Fragment>
                      ))}
                      <div aria-hidden="true" style={{ "position": "absolute", "left": "0", "top": "-26px", "width": "38px", "textAlign": "right", "font": "400 11px 'JetBrains Mono',monospace", "color": "#5F6270" }}>
                        kWh
                      </div>
                      </div>
                      {/* C.5.1 (A11Y-768-01): each day is at least 24 px wide (WCAG 2.5.8); when the month does not fit,
                          the strip scrolls sideways instead of shrinking targets (they were 7-22 px at 320-768 px).
                          C.10.1: the dates and the "incomplete" marks are part of their day. They used to be separate rows that
                          did not scroll, so on a phone every date stood under the wrong bars.
                          One Tab stop for the whole strip; Arrow/Home/End move between days (roving focus). */}
                      <div className="en-days" role="group" aria-label="Days of the month (use the arrow keys)" onKeyDown={dayKeys} ref={endOfStrip} style={{ "position": "absolute", "left": "44px", "right": "0", "top": "0", "bottom": "0", "display": "flex", "alignItems": "stretch", "overflowX": "auto", "overflowY": "hidden" }}>
                        {(v.days ?? []).map((d: any, d$i: number) => (
                          <Fragment key={d$i}>
                            <button className="en-day" onClick={d.pick} onMouseEnter={d.pick} onFocus={d.pick} aria-label={d.aria} aria-pressed={d.pressed}
                              tabIndex={(v.days.some((x: any) => x.pressed === 'true') ? d.pressed === 'true' : d$i === 0) ? 0 : -1}
                              style={{ "flex": "1 0 24px", "minWidth": "24px", "height": "100%", "padding": "0", "border": "0", "background": "transparent", "cursor": "pointer", "position": "relative" }}>
                              <span className="en-hover" style={{ "position": "absolute", "inset": "0", "background": `${d.bg}`, "borderRadius": "3px" }}></span>
                              {d.silent ? <span aria-hidden="true" className="en-none"></span> : null}
                              <span style={{ "position": "absolute", "left": "0", "right": "0", "top": "0", "height": "230px", "display": "flex", "alignItems": "flex-end", "justifyContent": "center", "gap": "1px" }}>
                                <span style={{ "width": "36%", "maxWidth": "12px", "height": `${d.genH}`, "background": "#00918A", "borderRadius": "3px 3px 0 0" }}></span>
                                <span style={{ "width": "36%", "maxWidth": "12px", "height": `${d.conH}`, "background": "#B5650A", "borderRadius": "3px 3px 0 0" }}></span>
                              </span>
                              <span aria-hidden="true" className="en-tick" style={{ "position": "absolute", "left": "0", "right": "0", "top": "234px", "display": "flex", "justifyContent": d$i === 0 ? "flex-start" : d$i === v.days.length - 1 ? "flex-end" : "center", "font": "400 11px/14px 'JetBrains Mono',monospace", "color": "#5F6270", "whiteSpace": "nowrap" }}>{d.tick}</span>
                              <span aria-hidden="true" style={{ "position": "absolute", "left": "0", "right": "0", "top": "247px", "textAlign": "center", "font": "400 11px/12px Archivo,sans-serif", "color": "#85631C" }}>{d.mark}</span>
                            </button>
                          </Fragment>
                        ))}
                      </div>
                    </div>
                    <div role="status" style={{ "marginTop": "10px", "padding": "10px 12px", "background": "#FBFAF8", "border": "1px solid #EFEDE8", "borderRadius": "10px", "display": "flex", "gap": "6px 16px", "flexWrap": "wrap", "font": "400 12.5px Archivo,sans-serif", "color": "#54576A" }}>
                      <strong style={{ "font": "600 12.5px 'JetBrains Mono',monospace", "color": "#14151A" }}>
                        {v.readout.date}
                      </strong>
                      <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px" }}>
                        <span style={{ "width": "8px", "height": "8px", "borderRadius": "2px", "background": "#00918A" }}></span>
                        {"Generation "}{v.readout.gen}
                      </span>
                      <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px" }}>
                        <span style={{ "width": "8px", "height": "8px", "borderRadius": "2px", "background": "#B5650A" }}></span>
                        {"Consumption "}{v.readout.con}
                      </span>
                      <span>
                        {v.readout.state}
                      </span>
                    </div>
                  </>
                ) : null}
                {v.showTable ? (
                  <>
                    <div style={{ "marginTop": "12px", "overflowX": "auto", "maxHeight": "420px", "overflowY": "auto" }}>
                      <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "420px", "fontVariantNumeric": "tabular-nums" }}>
                        <thead>
                          <tr>
                            <th style={{ "position": "sticky", "top": "0", "background": "#fff", "textAlign": "left", "padding": "9px 8px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                              DAY (AST)
                            </th>
                            <th style={{ "position": "sticky", "top": "0", "background": "#fff", "textAlign": "right", "padding": "9px 8px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                              GENERATION
                            </th>
                            <th style={{ "position": "sticky", "top": "0", "background": "#fff", "textAlign": "right", "padding": "9px 8px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                              CONSUMPTION
                            </th>
                            <th style={{ "position": "sticky", "top": "0", "background": "#fff", "textAlign": "left", "padding": "9px 8px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                              DATA
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {(v.days ?? []).map((d: any, d$i: number) => (
                            <Fragment key={d$i}>
                              <tr>
                                <td style={{ "padding": "8px", "borderBottom": "1px solid #F3F1EC", "font": "400 12.5px 'JetBrains Mono',monospace" }}>
                                  {d.iso}
                                </td>
                                <td style={{ "padding": "8px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "400 12.5px 'JetBrains Mono',monospace" }}>
                                  {d.genLabel}
                                </td>
                                <td style={{ "padding": "8px", "borderBottom": "1px solid #F3F1EC", "textAlign": "right", "font": "400 12.5px 'JetBrains Mono',monospace" }}>
                                  {d.conLabel}
                                </td>
                                <td style={{ "padding": "8px", "borderBottom": "1px solid #F3F1EC", "font": "400 12.5px Archivo,sans-serif", "color": `${d.dataFg}` }}>
                                  {d.dataLabel}
                                </td>
                              </tr>
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : null}
              </div>
              <div style={{ "marginTop": "16px", "display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(min(100%,340px),1fr))", "gap": "12px", "alignItems": "start" }}>
                {/* C.5.1 (A11Y-768-02): the table wrapper below is what scrolls, so IT is the focusable, labelled region
                    (the card was focusable but never scrolled, leaving the real scroller out of keyboard reach). */}
                <div style={{ "display": v.show.equipment ? "block" : "none", "background": "#fff", "border": "1px solid #E4E2DD", "borderRadius": "14px", "padding": "16px", "minWidth": "0" }}>
                  <h2 style={{ "margin": "0 0 4px", "font": "600 16px Archivo,sans-serif" }}>
                    Equipment & integrations
                  </h2>
                  <p style={{ "margin": "0 0 12px", "font": "400 12.5px/1.5 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                    CONNECTED appears only after an authorised integration-test plan is signed off. None are connected in this build.
                  </p>
                  <div className="en-scroll" tabIndex={0} role="region" aria-label="Equipment and integrations table (scrolls sideways on small screens)" style={{ "overflowX": "auto" }}>
                    <table style={{ "width": "100%", "borderCollapse": "collapse", "minWidth": "520px" }}>
                      <thead>
                        <tr>
                          <th style={{ "textAlign": "left", "padding": "9px 8px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                            DEVICE
                          </th>
                          <th style={{ "textAlign": "left", "padding": "9px 8px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                            MAKE / MODEL
                          </th>
                          <th style={{ "textAlign": "left", "padding": "9px 8px", "font": "500 11px 'JetBrains Mono',monospace", "letterSpacing": ".06em", "color": "#5F6270", "borderBottom": "1px solid #EFEDE8" }}>
                            INTEGRATION
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(v.devices ?? []).map((dv: any, dv$i: number) => (
                          <Fragment key={dv$i}>
                            <tr>
                              <td style={{ "padding": "10px 8px", "borderBottom": "1px solid #F3F1EC", "verticalAlign": "top", "font": "500 13px Archivo,sans-serif" }}>
                                {dv.kind}
                              </td>
                              <td style={{ "padding": "10px 8px", "borderBottom": "1px solid #F3F1EC", "verticalAlign": "top" }}>
                                <div style={{ "font": "500 13px Archivo,sans-serif" }}>
                                  {dv.make}
                                </div>
                                <div style={{ "marginTop": "2px", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>
                                  {dv.model}
                                </div>
                              </td>
                              <td style={{ "padding": "10px 8px", "borderBottom": "1px solid #F3F1EC", "verticalAlign": "top" }}>
                                <span style={{ "display": "inline-flex", "alignItems": "center", "gap": "6px", "padding": "2px 8px", "borderRadius": "999px", "background": `${dv.bg}`, "color": `${dv.fg}`, "font": "500 11px 'JetBrains Mono',monospace", "whiteSpace": "nowrap" }}>
                                  <span style={{ "width": "6px", "height": "6px", "borderRadius": "50%", "background": `${dv.fg}` }}></span>
                                  {dv.status}
                                </span>
                                <div style={{ "marginTop": "5px", "font": "400 12px/1.45 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                                  {dv.route}
                                </div>
                                <div style={{ marginTop: '4px', font: "400 11.5px 'JetBrains Mono',monospace", color: dv.warnFg }}>{dv.extra}</div>
                                {dv.canEdit ? (
                                  <div style={{ marginTop: '8px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                    <button onClick={dv.toggle} disabled={v.busy === 'dev-' + dv.id} style={{ ...btn, minHeight: '28px', fontSize: '12px' }}>{dv.toggleLabel}</button>
                                    <button onClick={dv.raiseWo} style={{ ...btn, minHeight: '28px', fontSize: '12px' }}>Raise work order</button>
                                  </div>
                                ) : null}
                              </td>
                            </tr>
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {v.canWriteEnergy && !v.isPlanned ? (
                    <div style={{ marginTop: '12px' }}>
                      <button onClick={v.openForm('device')} aria-expanded={v.form === 'device'} style={btn}>{v.form === 'device' ? 'Cancel' : 'Add equipment'}</button>
                      {v.form === 'device' ? (
                        <form onSubmit={(e) => { e.preventDefault(); v.submitDevice(); }} style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,160px),1fr))', gap: '10px', alignItems: 'end' }}>
                          <label style={lbl}>Kind<select value={v.draft.kind ?? 'inverter'} onChange={v.set('kind')} style={input}>{v.deviceKinds.map((k: any) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></label>
                          <label style={lbl}>Manufacturer<input required minLength={2} value={v.draft.manufacturer ?? ''} onChange={v.set('manufacturer')} style={input} /></label>
                          <label style={lbl}>Model<input required value={v.draft.model ?? ''} onChange={v.set('model')} style={input} /></label>
                          <label style={lbl}>Serial number<input required minLength={3} value={v.draft.serial ?? ''} onChange={v.set('serial')} style={input} /></label>
                          <label style={lbl}>Rated kW<input type="number" min="0.000001" max="100000" step="any" inputMode="decimal" value={v.draft.ratedKw ?? ''} onChange={v.set('ratedKw')} style={input} /></label>
                          {v.draft.kind === 'battery' ? <label style={lbl}>Battery capacity (kWh)<input type="number" min="0.000001" max="100000" step="any" inputMode="decimal" value={v.draft.capacityKwh ?? ''} onChange={v.set('capacityKwh')} style={input} /></label> : null}
                          <label style={lbl}>Warranty until<input type="date" value={v.draft.warrantyUntil ?? ''} onChange={v.set('warrantyUntil')} style={input} /></label>
                          {!v.isPlanned ? <label style={lbl}>Telemetry adapter<select value={v.draft.adapter ?? 'none'} onChange={v.set('adapter')} style={input}>{v.adapterOptions.map((a: any) => <option key={a.key} value={a.key}>{a.label}</option>)}</select></label> : null}
                          <button type="submit" disabled={v.busy === 'device'} style={btnDark}>Save to register</button>
                        </form>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {/* Only where it holds something: empty, it took half the width from the equipment (C.10.6). */}
                <div style={{ "display": v.show.equipment ? "none" : "grid", "gap": "12px" }}>
                  <div style={{ "display": v.show.alarms ? "block" : "none", "background": "#fff", "border": "1px solid #E4E2DD", "borderRadius": "14px", "padding": "16px" }}>
                    <h2 style={{ "margin": "0 0 12px", "font": "600 16px Archivo,sans-serif" }}>
                      Alarms
                    </h2>
                    {v.noAlarms ? (
                      <>
                        <p style={{ "margin": "0", "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                          No alarms have been recorded.
                        </p>
                      </>
                    ) : null}
                    <div style={{ "display": "flex", "flexDirection": "column", "gap": "10px" }}>
                      {(v.alarms ?? []).map((al: any, al$i: number) => (
                        <Fragment key={al$i}>
                          <div style={{ "display": "flex", "gap": "10px", "alignItems": "flex-start" }}>
                            <span style={{ "marginTop": "6px", "width": "7px", "height": "7px", "borderRadius": "4px", "background": `${al.dot}`, "flex": "none" }}></span>
                            <div style={{ "minWidth": "0" }}>
                              <div style={{ "font": "400 13px/1.45 Archivo,sans-serif" }}>
                                <strong style={{ "fontWeight": "600" }}>
                                  {al.severity}
                                </strong>
                                {" — "}{al.message}
                              </div>
                              <div style={{ "marginTop": "3px", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>
                                {al.meta}
                              </div>
                            </div>
                          </div>
                        </Fragment>
                      ))}
                    </div>
                    {v.alarmsMore ? <p style={{ "margin": "12px 0 0", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>{v.alarmsMore}</p> : null}
                  </div>
                  <div style={{ "display": v.show.workOrders ? "block" : "none", "background": "#fff", "border": "1px solid #E4E2DD", "borderRadius": "14px", "padding": "16px" }}>
                    <h2 style={{ "margin": "0 0 12px", "font": "600 16px Archivo,sans-serif" }}>
                      Work orders
                    </h2>
                    {v.noWorkOrders ? (
                      <>
                        <p style={{ "margin": "0", "font": "400 13px Archivo,sans-serif", "color": "#5F6270" }}>
                          None.
                        </p>
                      </>
                    ) : null}
                    <div style={{ "display": "flex", "flexDirection": "column", "gap": "10px" }}>
                      {(v.workOrders ?? []).map((wo: any, wo$i: number) => (
                        <Fragment key={wo$i}>
                          <div style={{ "display": "flex", "alignItems": "flex-start", "justifyContent": "space-between", "gap": "10px" }}>
                            <div style={{ "minWidth": "0" }}>
                              <div style={{ "font": "500 13px/1.45 Archivo,sans-serif", "textWrap": "pretty" }}>
                                {wo.title}
                              </div>
                              <div style={{ "marginTop": "3px", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>
                                {wo.meta}
                              </div>
                            </div>
                            <span style={{ "flex": "none", "padding": "2px 8px", "borderRadius": "999px", "background": `${wo.bg}`, "color": `${wo.fg}`, "font": "500 11px 'JetBrains Mono',monospace" }}>
                              {wo.state}
                            </span>
                          </div>
                          {wo.findings ? <div style={{ margin: '-4px 0 0', padding: '8px 10px', background: '#F6F5F2', borderRadius: '8px', font: '400 12px/1.5 Archivo,sans-serif', color: '#54576A' }}>Findings: {wo.findings}</div> : null}
                          {wo.ack ? <div style={{ margin: '-4px 0 0', font: '400 12px Archivo,sans-serif', color: '#5F6270' }}>{wo.ack}</div> : null}
                          {wo.canAck ? <div style={{ display: 'flex', gap: '8px' }}><button onClick={wo.accept} disabled={v.busy === 'wo-' + wo.id} style={{ ...btn, minHeight: '28px', fontSize: '12px' }}>Confirm work done</button><button onClick={wo.dispute} disabled={v.busy === 'wo-' + wo.id} style={{ ...btn, minHeight: '28px', fontSize: '12px' }}>Dispute</button></div> : null}
                          {wo.canAdvance || wo.planHref ? <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>{wo.canAdvance ? <button onClick={wo.advance} disabled={v.busy === 'wo-' + wo.id} style={{ ...btn, minHeight: '28px', fontSize: '12px' }}>{wo.nextLabel}</button> : null}{wo.planHref ? <a href={wo.planHref} aria-label={`Plan a visit for ${wo.title}`} style={{ font: '500 12px Archivo,sans-serif', color: '#174C4F' }}>Plan a visit</a> : null}</div> : null}
                        </Fragment>
                      ))}
                    </div>
                    {v.workOrdersMore ? <p style={{ "margin": "12px 0 0", "font": "400 12px Archivo,sans-serif", "color": "#5F6270" }}>{v.workOrdersMore}</p> : null}
                    {v.form === 'findings' ? (
                      <form onSubmit={(e) => { e.preventDefault(); v.submitFindings(); }} style={{ marginTop: '12px', display: 'grid', gap: '8px' }}>
                        <label style={lbl}>Findings for “{v.findingsTitle}” (required to close)<textarea required minLength={5} rows={3} value={v.draft.findings ?? ''} onChange={v.set('findings')} style={{ ...input, padding: '8px 10px' }} /></label>
                        <div style={{ display: 'flex', gap: '8px' }}><button type="submit" style={btnDark}>Close work order</button><button type="button" onClick={v.closeForm} style={btn}>Cancel</button></div>
                      </form>
                    ) : null}
                    {v.canWriteWo ? (
                      <div style={{ marginTop: '12px' }}>
                        {v.form !== 'wo' ? <button onClick={v.openForm('wo')} style={btn}>New work order</button> : (
                          <form onSubmit={(e) => { e.preventDefault(); v.submitWo(); }} style={{ display: 'grid', gap: '8px' }}>
                            <label style={lbl}>Type<select value={v.draft.woKind ?? 'inspection'} onChange={v.set('woKind')} style={input}>{v.woKinds.map((k: any) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></label>
                            <label style={lbl}>Title<input required minLength={3} value={v.draft.woTitle ?? ''} onChange={v.set('woTitle')} style={input} /></label>
                            <label style={lbl}>Equipment<select value={v.draft.woDevice ?? ''} onChange={v.set('woDevice')} style={input}><option value="">Whole site</option>{(v.devices ?? []).map((dv: any) => <option key={dv.id} value={dv.id}>{dv.kind} · {dv.make} {dv.model}</option>)}</select></label>
                            <label style={lbl}>Due<input type="date" value={v.draft.woDue ?? ''} onChange={v.set('woDue')} style={input} /></label>
                            <div style={{ display: 'flex', gap: '8px' }}><button type="submit" disabled={v.busy === 'wo'} style={btnDark}>Raise work order</button><button type="button" onClick={v.closeForm} style={btn}>Cancel</button></div>
                          </form>
                        )}
                      </div>
                    ) : null}
                  </div>
                  <div style={{ ...card, display: v.show.clientReport ? 'block' : 'none' }}>
                    {/* C.9R H1: an uncontrolled preview is labelled as such and is not the primary action; customers rely on the
                        issued revisions under Engineering reports. */}
                    <h2 style={h2}>Quick performance preview (not a controlled report)</h2>
                    <p style={note}>Generated from current data for a quick look: not reviewed, approved or issued. For anything to rely on, use the issued reports under <b>Engineering reports</b> below. Figures are synthetic in this build and say so.</p>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button onClick={v.downloadHtml} disabled={v.busy === 'report-html'} style={btn}>Open preview (print to PDF)</button>
                      <button onClick={v.downloadCsv} disabled={v.busy === 'report-csv'} style={btn}>Download preview CSV</button>
                    </div>
                  </div>
                  {v.canWriteEnergy && !v.isPlanned ? (
                    <div style={{ ...card, display: v.show.ingestion ? 'block' : 'none' }}>
                      <h2 style={h2}>Data ingestion</h2>
                      <p style={note}>Simulates a vendor platform payload for this site. It is stored raw (SHA-256, duplicates ignored), then normalised to 15-minute intervals marked REPORTED. No real vendor account is connected.</p>
                      <form onSubmit={(e) => { e.preventDefault(); v.simulate(); }} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,150px),1fr))', gap: '8px', alignItems: 'end' }}>
                        <label style={lbl}>Vendor adapter<select value={v.draft.ingestAdapter ?? v.ingestAdapters[0]?.key ?? ''} onChange={v.set('ingestAdapter')} style={input}>{v.ingestAdapters.map((a: any) => <option key={a.key} value={a.key}>{a.label}</option>)}</select></label>
                        <label style={lbl}>Day<input type="date" value={v.ingestDate} onChange={v.set('ingestDate')} style={input} /></label>
                        <button type="submit" disabled={v.busy === 'ingest'} style={btnDark}>Simulate payload</button>
                      </form>
                      {v.ingestDetail ? <p style={{ ...note, marginTop: '6px' }}>Adapter: {v.ingestDetail}</p> : null}
                      <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {v.noRaw ? <p style={{ margin: 0, font: '400 13px Archivo,sans-serif', color: '#5F6270' }}>No payloads received for this site yet.</p> : null}
                        {(v.rawRows ?? []).map((r: any, i: number) => (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'flex-start' }}>
                            <div style={{ minWidth: 0 }}><div style={{ font: "500 12.5px 'JetBrains Mono',monospace" }}>{r.label}</div><div style={{ marginTop: '2px', font: '400 12px Archivo,sans-serif', color: '#5F6270' }}>{r.meta}</div></div>
                            <span style={{ flex: 'none', padding: '2px 8px', borderRadius: '999px', background: r.bg, color: r.fg, font: "500 11px 'JetBrains Mono',monospace" }}>{r.state}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {v.hasRec && v.show.recommendation ? (
                    <>
                      <div style={{ "background": "#fff", "border": "1px solid #E4E2DD", "borderRadius": "14px", "padding": "16px" }}>
                        <div style={{ "display": "flex", "alignItems": "center", "gap": "8px", "flexWrap": "wrap" }}>
                          <h2 style={{ "margin": "0", "font": "600 16px Archivo,sans-serif" }}>
                            Recommendation
                          </h2>
                          <span title="Model or assumption based" style={{ "padding": "2px 8px", "borderRadius": "999px", "background": "#FDF6E7", "color": "#7A4E06", "font": "500 11px 'JetBrains Mono',monospace" }}>
                            ESTIMATED
                          </span>
                        </div>
                        <div style={{ "marginTop": "12px", "font": "600 14px Archivo,sans-serif" }}>
                          {v.rec.title}
                        </div>
                        <p style={{ "margin": "6px 0 0", "font": "400 13px/1.55 Archivo,sans-serif", "color": "#5F6270", "textWrap": "pretty" }}>
                          {v.rec.rationale}
                        </p>
                        <p style={{ "margin": "12px 0 0", "padding": "12px 14px", "background": "#FDF6E7", "border": "1px solid #EBD9B4", "borderRadius": "12px", "font": "400 13px/1.5 Archivo,sans-serif", "color": "#7A4E06", "textWrap": "pretty" }}>
                          {v.rec.notice}
                        </p>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
              {v.siteExtras ?? null}
              </>}
              </div>
            </>
          ) : null}
        </main>
      </div>
    </>
  );
}
