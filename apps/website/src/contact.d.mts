// The types of contact.mjs, for the TypeScript that uses it (apps/energy/demo/vite.config.ts).
export const ADDRESS: Record<'enquiries' | 'info' | 'pilots' | 'partnerships', string>;
export const ROUTES: Record<string, [address: string, subject: string, body?: string]>;
export function addressOf(route: string): string;
export function mailto(route: string): string;
