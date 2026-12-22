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
import { TransitionApp } from './TransitionApp';

createRoot(document.getElementById('root')!).render(<TransitionApp />);
