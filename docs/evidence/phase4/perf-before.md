### Tier S — {"tenants":5,"sites":10,"chargers":10,"drivers":100,"sessionsPerDriver":10,"energySites":10,"days":30,"messages":20000}

Row counts: charging_sessions 1,000 · payments 1,000 · energy_intervals 28,800 · csms_messages 20,000 · documents 50 · seed 1.0 s

| Query | Execution (ms) | Scans |
|---|---:|---|
| Driver history (user, recent 20) | 0.04 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_user_idx) |
| Operator sessions (tenant, 30 days) | 0.17 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_tenant_time_idx) |
| Site sessions by end time (host statement) | 0.17 | Seq Scan on charging_sessions |
| Active sessions (engine tick) | 0.01 | Index Scan (sessions_active_connector_uq) |
| Payment by session (receipt) | 0.09 | Seq Scan on payments |
| Payment by provider ref (webhook) | 0.09 | Seq Scan on payments |
| Documents by owner | 0.02 | Seq Scan on documents |
| Energy intervals, one site, 7 days | 0.16 | Bitmap Heap Scan on energy_intervals; Bitmap Index Scan (energy_intervals_pkey) |
| Portfolio aggregation, one tenant, 7 days | 2.93 | Seq Scan on energy_intervals |
| CSMS dedupe lookup | 0.02 | Index Only Scan (csms_messages_dedupe) |
| Charger message log | 0.28 | Index Scan (csms_messages_pkey) |

### Tier M — {"tenants":20,"sites":100,"chargers":100,"drivers":1000,"sessionsPerDriver":10,"energySites":100,"days":14,"messages":100000}

Row counts: charging_sessions 10,000 · payments 10,000 · energy_intervals 134,400 · csms_messages 100,000 · documents 500 · seed 4.5 s

| Query | Execution (ms) | Scans |
|---|---:|---|
| Driver history (user, recent 20) | 0.05 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_user_idx) |
| Operator sessions (tenant, 30 days) | 0.14 | Index Scan (sessions_tenant_time_idx) |
| Site sessions by end time (host statement) | 1.34 | Seq Scan on charging_sessions |
| Active sessions (engine tick) | 0.01 | Index Scan (sessions_active_connector_uq) |
| Payment by session (receipt) | 0.78 | Seq Scan on payments |
| Payment by provider ref (webhook) | 0.91 | Seq Scan on payments |
| Documents by owner | 0.09 | Seq Scan on documents |
| Energy intervals, one site, 7 days | 0.17 | Bitmap Heap Scan on energy_intervals; Bitmap Index Scan (energy_intervals_pkey) |
| Portfolio aggregation, one tenant, 7 days | 10.62 | Seq Scan on energy_intervals |
| CSMS dedupe lookup | 0.02 | Index Only Scan (csms_messages_dedupe) |
| Charger message log | 0.26 | Index Only Scan (csms_messages_charger) |

### Tier L — {"tenants":50,"sites":500,"chargers":500,"drivers":10000,"sessionsPerDriver":10,"energySites":1000,"days":7,"messages":500000}

Row counts: charging_sessions 100,000 · payments 100,000 · energy_intervals 672,000 · csms_messages 500,000 · documents 5,000 · seed 29.2 s

| Query | Execution (ms) | Scans |
|---|---:|---|
| Driver history (user, recent 20) | 0.13 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_user_idx) |
| Operator sessions (tenant, 30 days) | 0.43 | Index Scan (sessions_tenant_time_idx) |
| Site sessions by end time (host statement) | 22.10 | Seq Scan on charging_sessions |
| Active sessions (engine tick) | 0.01 | Index Scan (sessions_active_connector_uq) |
| Payment by session (receipt) | 12.52 | Seq Scan on payments |
| Payment by provider ref (webhook) | 7.43 | Seq Scan on payments |
| Documents by owner | 1.15 | Seq Scan on documents |
| Energy intervals, one site, 7 days | 0.23 | Index Scan (energy_intervals_pkey) |
| Portfolio aggregation, one tenant, 7 days | 30.59 | Seq Scan on energy_intervals |
| CSMS dedupe lookup | 0.03 | Index Only Scan (csms_messages_dedupe) |
| Charger message log | 0.31 | Index Only Scan (csms_messages_charger) |

