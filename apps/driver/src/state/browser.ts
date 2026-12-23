// On a phone the system does this: the Back button (AppState), no tab title, focus by the screen reader.
import type { Screen } from './AppState';
export function useBrowser(_screen: Screen, _goBack: () => boolean): void { /* web only: browser.web.ts */ }
