import { createRoot } from 'react-dom/client';
import '@fontsource/archivo/400.css';
import '@fontsource/archivo/500.css';
import '@fontsource/archivo/600.css';
import '@fontsource/archivo/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@tropos/design-tokens/tokens.css';
import '@tropos/ui-web/ui.css';
import './styles.css';
import { FieldApp } from './FieldApp';

createRoot(document.getElementById('root')!).render(<FieldApp />);

// The service worker caches the application shell only (never API answers or customer data).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => { /* the app still works online */ }); });
}
