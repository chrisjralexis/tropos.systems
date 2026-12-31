// Microsoft Entra ID through the ordinary OIDC integration (docs/94 §6). It is no second way to sign in: this file only knows in what three
// points the tokens of Entra differ from what the standard provider sends, and closes each of them on the safe side.
//
//  • `email` is what the directory says, not what somebody has proved, and there is no `email_verified`. The optional claim `xms_edov` says whether
//    the owner of the address's domain was verified. Only that counts here. No domain is trusted because of its name.
//  • `amr` arrives only when the application asks for it, and also names the single method that was used (`otp`, `sms`, `hwk` …). Entra adds `mfa`
//    when, and only when, a second factor was used. So nothing but `mfa` counts.
//  • An application for one directory has one issuer with the number of that directory. "common", "organizations", "consumers" and the directory of
//    personal Microsoft accounts would let in anybody who has an account at Microsoft.
const HOST = /^https:\/\/login\.microsoftonline\.com(\/|$)/i, SINGLE = /^https:\/\/login\.microsoftonline\.com\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/v2\.0$/, PERSONAL = '9188040d-6c67-4c5b-b112-36a304b66dad';

export const isEntra = (issuer: string | undefined): boolean => HOST.test(issuer ?? '');
/** Other sign-in services of Microsoft (older tokens, other clouds, the one for customers). Tropos has no guide for them, but their claims mean the same. */
export const speaksLikeEntra = (issuer: string | undefined): boolean => /^https:\/\/([a-z0-9-]+\.)*(microsoftonline\.(com|us|cn)|sts\.windows\.net|ciamlogin\.com)(\/|$)/i.test(issuer ?? '');

/** Why these settings cannot be used with Entra, or null. No value is repeated. */
export function entraProblem(c: { OIDC_ISSUER?: string; OIDC_JWKS_URL?: string; OIDC_AUDIENCE?: string; OIDC_CLIENT_ID?: string; OIDC_EMAIL_VERIFIED?: string }): string | null {
  if (!isEntra(c.OIDC_ISSUER)) return null;
  const dir = SINGLE.exec(c.OIDC_ISSUER!)?.[1];
  if (!dir || dir === PERSONAL) return 'OIDC_ISSUER must be https://login.microsoftonline.com/<directory (tenant) ID>/v2.0, without a slash at the end: one directory, never common, organizations, consumers or personal accounts (docs/94 §6)';
  if (c.OIDC_JWKS_URL !== `https://login.microsoftonline.com/${dir}/discovery/v2.0/keys`) return 'OIDC_JWKS_URL must be https://login.microsoftonline.com/<the same directory ID>/discovery/v2.0/keys (docs/94 §6)';
  if (!c.OIDC_CLIENT_ID || c.OIDC_AUDIENCE !== c.OIDC_CLIENT_ID) return 'OIDC_AUDIENCE must be the application (client) ID, the same as OIDC_CLIENT_ID: Tropos uses the ID token of Entra, because the access token belongs to Microsoft Graph (docs/94 §6)';
  if (c.OIDC_EMAIL_VERIFIED === 'implied') return 'OIDC_EMAIL_VERIFIED must stay on required: an address of Entra is confirmed by its claim xms_edov, not by itself (docs/94 §6)';
  return null;
}

/** What the claims of a verified token of Entra are worth. */
export function entraClaims(p: Record<string, unknown>): { amr: string[] | undefined; emailVerified: boolean | undefined } {
  const said = p.xms_edov, amr = Array.isArray(p.amr) ? p.amr.filter((a): a is string => a === 'mfa') : undefined;
  // Documented as a Boolean; it is also seen as 1 and as text. Anything else is no confirmation.
  return { amr, emailVerified: p.email_verified === false ? false : said === undefined ? undefined : said === true || said === 1 || said === '1' || said === 'true' };
}
