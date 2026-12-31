# Synthetic Energy import samples (Phase 6.2 §12)

**SYNTHETIC.** These files were generated from a smooth daylight curve. They are not from any real site, meter, inverter portal or customer. Use them only for onboarding practice and dry-run imports (`dryRun=1`).

| File | Segment | Import settings | What it demonstrates |
|---|---|---|---|
| `residential-15min-sample.csv` | Residential PV with battery | `interval=15&mode=interval` | Local timestamps in the site time zone. One empty consumption cell, which stays missing (never 0) |
| `commercial-hourly-sample.csv` | Commercial PV | `interval=60&mode=interval` | Timestamps with an offset (`-04:00`). Hourly rows are split into quarters stored as **calculated**, never as measured 15-minute data |
| `utility-cumulative-sample.csv` | Utility-scale PV, export meter | `interval=15&mode=cumulative` | Cumulative registers are differenced. A meter replacement (the register falls) is recorded as **missing**, never as a negative interval |

The test `services/core-api/test/energy-samples.test.ts` checks every file against the import rules (docs/53 §2).

**With expected results, worked out by hand:** [reference cases](reference/README.md), and [two facilities of two customers](two-facilities/README.md) for the [pilot kit](../../pilot/two-facility-kit.md).
