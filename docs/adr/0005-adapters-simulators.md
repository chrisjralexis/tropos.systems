# ADR-0005 · Integration adapters with simulators first
Status: accepted

**Decision.** Every external system sits behind a TypeScript interface (`ChargingAdapter`, `PaymentProvider`, energy ingestion, vehicle telemetry). Development uses deterministic simulators that implement the same interface and label their data `quality='simulated'`. Real adapters are added only after a vendor agreement, sandbox credentials and an integration-test plan exist. `SIMULATION=on` is refused in production.

**Consequences.** Product flows are fully testable today. Adding the first real charger touches one adapter, not the apps.
