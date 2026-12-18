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
import { EnergyApp } from './EnergyApp';

createRoot(document.getElementById('root')!).render(<EnergyApp />);
