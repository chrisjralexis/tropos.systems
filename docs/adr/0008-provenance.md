# ADR-0008 · Provenance and freshness on every value
Status: accepted

**Decision.** Readings travel as `DataPoint<T>` = `{ value | null, unit, source: measured|reported|calculated|estimated, quality, observedAt, receivedAt, provider, methodology? }`. Unknown values are `null` and render as "—". Never substitute a default or a last-known value unless it is labelled stale. Charger status older than the heartbeat window is reported `offline`/stale, never `available`. Performance ratio is `null` without measured irradiance.

**Why.** Tropos must never imply live battery, charger or energy data it doesn't have, and government reports must say whether a figure is measured or estimated.
