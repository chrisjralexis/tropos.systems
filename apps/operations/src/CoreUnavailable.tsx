// Shown in live mode instead of any figures until Tropos Core has answered for this role and organisation
// (Phase 6.3 §8). Never renders design samples: those exist only in explicit demo mode (?mode=demo).
export function CoreUnavailable({ state, account, error, onRetry, roles, onRole }: {
  state: 'connecting' | 'unavailable' | 'unauthorised'; account: string; error: string; onRetry: () => void; roles: { id: string; label: string }[]; onRole: (id: string) => void;
}) {
  const box = { width: '100%', maxWidth: '520px', background: '#fff', border: '1px solid #D8D5CF', borderRadius: '14px', padding: '24px' } as const;
  const btn = { height: '38px', padding: '0 14px', border: '1px solid #174C4F', borderRadius: '9px', background: '#fff', color: '#174C4F', font: '600 13px Archivo,sans-serif', cursor: 'pointer' } as const;
  return (
    <div style={{ minHeight: '100vh', background: '#EDEBE6', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
      <main aria-labelledby="core-h" style={box}>
        <div style={{ font: "600 12px/1 'JetBrains Mono',monospace", letterSpacing: '.3em', color: '#174C4F' }}>TROPOS · OPERATIONS</div>
        {state === 'connecting' ? (
          <>
            <h1 id="core-h" style={{ margin: '10px 0 6px', font: '600 22px/1.2 Archivo,sans-serif' }}>Connecting to Tropos Core…</h1>
            <p role="status" style={{ margin: 0, font: '400 14px/1.5 Archivo,sans-serif', color: '#54576A' }}>Signing in as {account}. No figures are shown until Tropos Core answers.</p>
          </>
        ) : state === 'unauthorised' ? (
          <>
            <h1 id="core-h" style={{ margin: '10px 0 6px', font: '600 22px/1.2 Archivo,sans-serif' }}>Your access has ended</h1>
            <p role="alert" style={{ margin: '0 0 14px', padding: '10px 12px', background: '#FDF1EF', color: '#8E2B20', borderRadius: '9px', font: '500 13px/1.45 Archivo,sans-serif' }}>{error || 'Tropos Core refused the request (signed out, expired or access removed).'}</p>
            <p style={{ margin: '0 0 16px', font: '400 14px/1.5 Archivo,sans-serif', color: '#54576A' }}>The data previously shown for this role has been cleared from this page.</p>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button style={btn} onClick={onRetry}>Sign in again</button>
            </div>
          </>
        ) : (
          <>
            <h1 id="core-h" style={{ margin: '10px 0 6px', font: '600 22px/1.2 Archivo,sans-serif' }}>Tropos Core is unavailable</h1>
            <p role="alert" style={{ margin: '0 0 14px', padding: '10px 12px', background: '#FDF1EF', color: '#8E2B20', borderRadius: '9px', font: '500 13px/1.45 Archivo,sans-serif' }}>{error || 'No answer from Tropos Core.'}</p>
            <p style={{ margin: '0 0 16px', font: '400 14px/1.5 Archivo,sans-serif', color: '#54576A' }}>Nothing is shown rather than sample figures that could be mistaken for real data.</p>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button style={btn} onClick={onRetry}>Try again</button>
              <a style={{ ...btn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href="?mode=demo">Open design samples (demo mode)</a>
            </div>
          </>
        )}
        {roles.length > 1 ? (
          <nav aria-label="Other roles" style={{ marginTop: '18px', font: '400 12px/1.5 Archivo,sans-serif', color: '#5F6270' }}>
            Other roles: {roles.map((r, i) => <span key={r.id}>{i ? ' · ' : ''}<button onClick={() => onRole(r.id)} style={{ border: 0, background: 'none', padding: 0, color: '#174C4F', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>{r.label}</button></span>)}
          </nav>
        ) : null}
      </main>
    </div>
  );
}
