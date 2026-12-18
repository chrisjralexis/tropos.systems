// Build-time configuration. EXPO_PUBLIC_* values are inlined into the bundle: never put secrets here.
export const API_URL: string | undefined = process.env.EXPO_PUBLIC_TROPOS_API_URL || undefined;
export const IS_LIVE = Boolean(API_URL);
export const APP_VERSION = '1.0.0';
