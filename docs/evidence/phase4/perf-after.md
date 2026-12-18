### Tier S — {"tenants":5,"sites":10,"chargers":10,"drivers":100,"sessionsPerDriver":10,"energySites":10,"days":30,"messages":20000}

Row counts: charging_sessions 1,000 · payments 1,000 · energy_intervals 28,800 · csms_messages 20,000 · documents 50 · seed 0.2 s

| Query | Execution (ms) | Scans |
|---|---:|---|
| Driver history (user, recent 20) | 0.07 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_user_idx) |
| Operator sessions (tenant, 30 days) | 0.16 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_tenant_time_idx) |
| Site sessions by end time (host statement) | 0.10 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_site_ended_idx) |
| Active sessions (engine tick) | 0.01 | Index Scan (sessions_active_connector_uq) |
| Payment by session (receipt) | 0.03 | Index Scan (payments_session_idx) |
| Payment by provider ref (webhook) | 0.04 | Index Scan (payments_provider_ref_idx) |
| Documents by owner | 0.03 | Seq Scan on documents |
| Energy intervals, one site, 7 days | 0.24 | Bitmap Heap Scan on energy_intervals; Bitmap Index Scan (energy_intervals_pkey) |
| Portfolio aggregation, one tenant, 7 days | 0.43 | Bitmap Heap Scan on energy_intervals; Bitmap Index Scan (energy_intervals_tenant_time_idx) |
| CSMS dedupe lookup | 0.07 | Index Only Scan (csms_messages_dedupe) |
| Charger message log | 0.08 | Index Only Scan (csms_messages_charger) |

### Tier M — {"tenants":20,"sites":100,"chargers":100,"drivers":1000,"sessionsPerDriver":10,"energySites":100,"days":14,"messages":100000}

Row counts: charging_sessions 10,000 · payments 10,000 · energy_intervals 134,400 · csms_messages 100,000 · documents 500 · seed 0.4 s

| Query | Execution (ms) | Scans |
|---|---:|---|
| Driver history (user, recent 20) | 0.07 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_user_idx) |
| Operator sessions (tenant, 30 days) | 0.13 | Index Scan (sessions_tenant_time_idx) |
| Site sessions by end time (host statement) | 0.21 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_site_ended_idx) |
| Active sessions (engine tick) | 0.01 | Index Scan (sessions_active_connector_uq) |
| Payment by session (receipt) | 0.02 | Index Scan (payments_session_idx) |
| Payment by provider ref (webhook) | 0.04 | Index Scan (payments_provider_ref_idx) |
| Documents by owner | 0.03 | Bitmap Heap Scan on documents; Bitmap Index Scan (documents_owner_idx) |
| Energy intervals, one site, 7 days | 0.19 | Bitmap Heap Scan on energy_intervals; Bitmap Index Scan (energy_intervals_pkey) |
| Portfolio aggregation, one tenant, 7 days | 0.89 | Bitmap Heap Scan on energy_intervals; Bitmap Index Scan (energy_intervals_tenant_time_idx) |
| CSMS dedupe lookup | 0.05 | Index Only Scan (csms_messages_dedupe) |
| Charger message log | 0.08 | Index Only Scan (csms_messages_charger) |

### Tier L — {"tenants":50,"sites":500,"chargers":500,"drivers":10000,"sessionsPerDriver":10,"energySites":1000,"days":7,"messages":500000}

Row counts: charging_sessions 100,000 · payments 100,000 · energy_intervals 672,000 · csms_messages 500,000 · documents 5,000 · seed 0.8 s

| Query | Execution (ms) | Scans |
|---|---:|---|
| Driver history (user, recent 20) | 0.09 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_user_idx) |
| Operator sessions (tenant, 30 days) | 0.19 | Index Scan (sessions_tenant_time_idx) |
| Site sessions by end time (host statement) | 0.23 | Bitmap Heap Scan on charging_sessions; Bitmap Index Scan (sessions_site_ended_idx) |
| Active sessions (engine tick) | 0.01 | Index Scan (sessions_active_connector_uq) |
| Payment by session (receipt) | 0.03 | Index Scan (payments_session_idx) |
| Payment by provider ref (webhook) | 0.04 | Index Scan (payments_provider_ref_idx) |
| Documents by owner | 0.07 | Index Scan (documents_owner_idx) |
| Energy intervals, one site, 7 days | 0.32 | Index Scan (energy_intervals_pkey) |
| Portfolio aggregation, one tenant, 7 days | 3.76 | Bitmap Heap Scan on energy_intervals; Bitmap Index Scan (energy_intervals_tenant_time_idx) |
| CSMS dedupe lookup | 0.03 | Index Only Scan (csms_messages_dedupe) |
| Charger message log | 0.31 | Index Only Scan (csms_messages_charger) |

