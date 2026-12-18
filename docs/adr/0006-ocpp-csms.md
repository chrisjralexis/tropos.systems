# ADR-0006 · Use an existing CSMS before building an OCPP backend
Status: proposed (decide in Phase 3 spike)

**Decision.** Don't build a proprietary OCPP server first. Evaluate (a) **LF Energy CitrineOS** (Apache-2.0; OCPP 2.0.1, with 1.6 support added in 2025), (b) **SteVe** (OCPP 1.6; confirm licence terms), and (c) managed CPMS vendors with an API and data-export rights. Tropos integrates through a `ChargingAdapter` against the chosen CSMS's API and events. Selection criteria: the actual charger models' protocol and firmware, security profile support, transaction recovery after offline periods, hosting cost, and contractual data ownership.
