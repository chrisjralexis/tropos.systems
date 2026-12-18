// Crash reporting and push registration (live mode only).
// • Crashes: uncaught JS errors are posted to Tropos Core (POST /v1/client-errors), which redacts and
//   forwards them to the configured error reporter. No third-party crash SDK is bundled in the beta.
// • Push: the Expo push token is registered with Tropos Core after the driver grants permission.
//   Delivery only happens if the API has an Expo access token configured; otherwise notifications
//   stay in-app. SDK 57 APIs checked against the installed expo-notifications type definitions.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { api } from './live';
import { APP_VERSION, IS_LIVE } from './config';

let installed = false;
export function installCrashReporting() {
  if (!IS_LIVE || installed) return;
  installed = true;
  const report = (e: unknown, screen?: string) => {
    const err = e instanceof Error ? e : new Error(String(e));
    void api.request('POST', '/v1/client-errors', { app: 'driver', version: APP_VERSION, platform: Platform.OS, message: err.message.slice(0, 500), stack: err.stack?.slice(0, 4000), screen }).catch(() => {});
  };
  const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } };
  if (g.ErrorUtils) {
    const prev = g.ErrorUtils.getGlobalHandler();
    g.ErrorUtils.setGlobalHandler((e, fatal) => { report(e); prev(e, fatal); });
  } else if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('error', (ev) => report(ev.error ?? ev.message));
    window.addEventListener('unhandledrejection', (ev) => report((ev as PromiseRejectionEvent).reason));
  }
}

/** Ask for notification permission and register this device's push token. Returns the delivery mode. */
export async function registerForPush(): Promise<string> {
  if (!IS_LIVE || Platform.OS === 'web' || !Device.isDevice) return 'in-app only';
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'Charging updates', importance: Notifications.AndroidImportance.DEFAULT });
  const cur = await Notifications.getPermissionsAsync();
  const status = cur.granted ? cur : await Notifications.requestPermissionsAsync();
  if (!status.granted) return 'in-app only (permission not granted)';
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return 'in-app only (EAS project not configured)';
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  const r = await api.request<{ delivery: string }>('POST', '/v1/me/push-tokens', { platform: Platform.OS, token: data });
  return r.delivery;
}
