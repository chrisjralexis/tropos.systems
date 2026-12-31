# Two synthetic facilities, with figures worked out by hand

**SYNTHETIC.** Invented for the [pilot kit](../../../pilot/two-facility-kit.md). No real site, meter, portal or customer. No manufacturer's export looks like these files as far as is known here.

| File | What it is | Import settings |
|---|---|---|
| `facility-a-15min.csv` | A packing house, 40 kWp. Local time without an offset, units in the headings | `interval=15` |
| `facility-b-hourly.csv` | A guest house, 10 kWp. Hourly, with the offset `-04:00` | `interval=60` |
| `facility-b-as-a-portal-may-write-it.csv` | The same three days of B with semicolons, decimal commas, days written 12.10.2026, energy in Wh and power beside it. **Tropos refuses it**; the [mapping guide](../../../pilot/two-facility-kit.md#4--mapping-a-file) says what to do | – |
| `reference-meter-a.csv` | Daily values of an invented reference meter for A | For `scripts/pilot-reconcile.mjs` |

## What has to come out (12 to 14 October 2026, America/Grenada)

| | A | B |
|---|---|---|
| 12 October | 32 quarter hours × 2.5 = **80 kWh** | 8 hours × 4 = **32 kWh** |
| 13 October | No rows from 10:00 to 11:00: 28 × 2.5 = **70 kWh**, and the day is not complete | **32 kWh** |
| 14 October | A cloudy day: 32 × 1.25 = **40 kWh** | The inverter was off and the portal wrote zeros: **0 kWh, a real zero** |
| Together | **190 kWh**, 284 of 288 quarter hours known (98.6 %) | **64 kWh**, all of the time known |
| Kind of value | Reported | Calculated: an hour divided into four quarters is no reading of a quarter |
| Against the reference meter | 12 and 14 October within 2 % (−0.74 % and −0.50 %); 13 October −12.9 %, open until a person explains it | – |

`services/core-api/test/s5-two-facilities.test.ts` imports both files for two customers and checks these figures, the reports, and that neither customer sees anything of the other.
