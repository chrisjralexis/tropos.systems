// Sign-in screen for staging/production (managed identity provider). Design palette and type.
export function SignIn({ profile, notice, error, onSignIn }: { profile: string; notice: string; error: string; onSignIn: () => void }) {
  return (
    <div style={{ minHeight: '100vh', background: '#EDEBE6', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '7px 22px', background: '#E3E52C', color: '#174C4F', font: "600 10px 'JetBrains Mono',monospace", letterSpacing: '.14em' }}>
        {profile === 'staging' ? 'CLOSED BETA · STAGING' : 'TROPOS'}
      </div>
      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
        <section aria-labelledby="signin-h" style={{ width: '100%', maxWidth: '440px', background: '#fff', border: '1px solid #D8D5CF', borderRadius: '14px', padding: '24px' }}>
          <div style={{ font: "600 12px/1 'JetBrains Mono',monospace", letterSpacing: '.3em', color: '#174C4F' }}>TROPOS</div>
          <h1 id="signin-h" style={{ margin: '10px 0 6px', font: '600 24px/1.2 Archivo,sans-serif', letterSpacing: '-.01em' }}>Operations Platform</h1>
          <p style={{ margin: '0 0 18px', font: '400 14px/1.5 Archivo,sans-serif', color: '#54576A' }}>
            Sign in with your REAP-issued account. Operators, fleet and organisation administrators must use multi-factor authentication.
          </p>
          {error ? <p role="alert" style={{ margin: '0 0 14px', padding: '10px 12px', background: '#FDF1EF', color: '#8E2B20', borderRadius: '9px', font: '500 13px/1.45 Archivo,sans-serif' }}>{error}</p> : null}
          <button onClick={onSignIn} style={{ width: '100%', height: '42px', background: '#174C4F', color: '#F1F5F3', border: 0, borderRadius: '9px', font: '600 14px Archivo,sans-serif', cursor: 'pointer' }}>Sign in</button>
          <p style={{ margin: '14px 0 0', font: '400 12px/1.5 Archivo,sans-serif', color: '#5F6270' }}>{notice} Access is by invitation only.</p>
        </section>
      </main>
    </div>
  );
}
