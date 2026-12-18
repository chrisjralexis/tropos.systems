import { createRoot } from 'react-dom/client';
import '@fontsource/archivo/400.css';
import '@fontsource/archivo/500.css';
import '@fontsource/archivo/600.css';
import '@fontsource/archivo/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@tropos/design-tokens/tokens.css';
import '@tropos/ui-web/ui.css';
import './template.css';
import { OpsApp } from './OpsApp';
import { AcceptOrgInvitation, INVITE_KEY } from './Invitation';

const params = new URLSearchParams(location.search);
// C.7.5: an invitation link (/?invite=<token>) leaves the address bar at once and waits in this tab's session storage.
const invite = params.get('invite');
if (invite) { try { sessionStorage.setItem(INVITE_KEY, invite); } catch { /* unavailable */ } history.replaceState(null, '', '/?invitation=1'); }
const pending = params.has('invitation') || invite ? (() => { try { return sessionStorage.getItem(INVITE_KEY); } catch { return null; } })() : null;
if (pending) createRoot(document.getElementById('root')!).render(<AcceptOrgInvitation token={pending} />);
else createRoot(document.getElementById('root')!).render(<OpsApp startRole={params.get('role') ?? undefined} startView={params.get('view') ?? undefined} mode={params.get('mode') === 'demo' ? 'demo' : 'live'} />);
