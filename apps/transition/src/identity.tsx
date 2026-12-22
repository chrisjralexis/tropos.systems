// C.10.3C: how a country is identified everywhere: its name, its code and one fixed colour. The colour follows the country,
// never its position or its value, and is never the only cue. A country without a colour of its own gets the neutral one,
// so a new jurisdiction needs one line in styles.css and no code.
import { CARIBBEAN_TERRITORIES } from '@tropos/shared';

export const countryColor = (code: string): string => `var(--tt-country-${code}, var(--tt-country-other))`;
/** ISO codes as shown to people: "BB · BRB". Fictional jurisdictions have the two-letter code only. */
export const isoCodes = (code: string): string => { const t = CARIBBEAN_TERRITORIES.find((x) => x.iso2 === code); return t?.iso3 ? `${code} · ${t.iso3}` : code; };
export const Country = ({ code, name }: { code: string; name: string }) => <span className="tt-country"><i style={{ background: countryColor(code) }} aria-hidden />{name}</span>;
