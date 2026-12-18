# Phase C.9.2 report: release hardening, product excellence and corporate brand development

**Branch:** `release/1.0` · **PR:** #26 (draft, → `main`) · **Baseline:** `7889433` · **Checkpoint:** [phase-c9.2-checkpoint.md](phase-c9.2-checkpoint.md)

**Bottom line.**
* The release candidate is **approval-ready**:
  * the runtime image is distroless and 70% smaller;
  * the nine OS findings that needed an exception decision are **gone**;
  * the one remaining HIGH finding has an upstream fix, so a digest refresh clears it;
  * publication promotes the exact tested image.
* The path to the first cloud deployment is written as an evidence-based [C.9.3 plan](c9.3-deployment-execution-plan.md). It needs REAP's accounts, not another broad development phase.
* The corporate website has been rebuilt around real screenshots of the synthetic demonstration, with documented provenance.

**Nothing was merged, tagged, published, deployed or bought. No exception was approved, no e-mail was sent, and no live equipment, payment or AI provider was connected.** Passing CI is not a claim of production readiness. Every rehearsal ran on one development machine.

## 1. Deliverables and their classification

Classifications:

* **Verified**: tests and CI;
* **Implemented**: not externally verified;
* **Rehearsed**: locally;
* **Awaiting approval**;
* **Awaiting credentials**;
* **Blocked**;
* **Deferred**.

| # | Deliverable (brief §) | Classification | Evidence |
|---|---|---|---|
| 1 | Runtime image option B (distroless, server-only deps, digest-pinned bases); before and after metrics (C.9.2.1) | **Verified** (CI container job) and **Rehearsed** | [image comparison](c9.2-runtime-image-and-release-evidence.md#1-runtime-image-before-and-after-c921) |
| 2 | Vulnerability register; no exception approved; nothing suppressed | **Verified**: 1 HIGH remains, with an upstream fix. **No exception proposed** | [register](c9.2-runtime-image-and-release-evidence.md#2-vulnerability-register-release-image) |
| 3 | Supply chain: check identity; promotion; registry ambiguity; concurrency; exception expiry; SBOM accuracy; provenance; retention; evidence on failure; tag integrity; recovery (C.9.2.2) | **Implemented** (workflow inactive) and **Verified** (scripts unit-tested; gate run against real CI data) | [release evidence §3](c9.2-runtime-image-and-release-evidence.md#3-release-supply-chain-assurance-c922); [79 §11](../79-release-manifest-and-consolidation.md#11-c92-promotion-model-retention-and-recovery) |
| 4 | Merge sequence with protection, CODEOWNERS and review **before** the merge | **Awaiting approval** | [79 §12](../79-release-manifest-and-consolidation.md#12-exact-merge-and-release-sequence-c92-supersedes-10) |
| 5 | Deployment topology:<br>• CA provisioning, TLS, roles, connection limits, private networks, proxy trust;<br>• Cloudflare DNS-only for staging, proxied for production, applied consistently;<br>• dedicated host;<br>• separate configurations (C.9.2.3) | **Verified** (`check-deploy` tests) and **Rehearsed** (CA: correct accepted, wrong refused) | [deployment evidence §1–2](c9.2-deployment-and-recovery-evidence.md) |
| 6 | Coordinated DR (database + objects + configuration) into a disposable environment, with RTO and RPO (C.9.2.4) | **Rehearsed** (local); cloud figures to be measured in C.9.3 | [deployment evidence §4](c9.2-deployment-and-recovery-evidence.md#4-coordinated-disaster-recovery-scriptsdr-rehearsalsh) |
| 7 | RB-01 review: explicit compatibility policy, no readiness bypass | **Verified** and **Rehearsed** | migration 0053; [deployment evidence §3](c9.2-deployment-and-recovery-evidence.md#3-schema-compatibility-and-rollback-policy-review-of-c91-rb-01) |
| 8 | Product refinements: Core concurrency and stale actions; Energy; Operations; Driver build validation (advisories, native checks, no device claims); Transition (C.9.2.5) | **Verified** (fixes), **Deferred** (3 items with reasons) | [product refinement report](c9.2-product-refinement-report.md) |
| 9 | Website: homepage, 5 product pages, 7 industry solutions, brand, real screenshots with provenance, honesty controls; publication, enquiries and live links disabled; desktop and mobile screenshots; offline preview (C.9.2.6) | **Verified** (12 content tests, axe at 320 and 1440 px). **Awaiting approval** for publication (OA-26) | [website preview](c9.2-website-preview.md); `docs/screenshots/c92-website/` |
| 10 | AI assurance:<br>• token-count rate limits;<br>• in-flight revocation;<br>• usage categories;<br>• cache;<br>• versioning;<br>• overrun;<br>• emergency controls;<br>• evidence validation (C.9.2.7) | **Verified** (mock providers only; no provider activated) | [83 §4](../83-tropos-intelligence.md#4-controls-built-in-c8-extended-in-c90c92); §4 below |
| 11 | Longer mixed performance tests; local distinguished from cloud (C.9.2.8) | **Rehearsed** (local only). One defect found and fixed | [performance results](c9.2-performance-results.md) |
| 12 | Roadmap (C.9.3, C.9A, C.10, C.11, D.1–D.3, E), parallel workstreams, shared and product-specific estimates, commercial opportunities without prices (C.9.2.9) | **Implemented** | [89](../89-roadmap-c9-to-e.md); [remaining work](remaining-developer-work.md#totals-and-split-c92) |
| 13 | Security assessment | **Implemented** (self-assessment; independent test is OA-21) | [security assessment](c9.2-security-assessment.md) |
| 14 | C.9.3 deployment execution plan | **Implemented** | [plan](c9.3-deployment-execution-plan.md) |
| 15 | Registers: defects, owner actions (prioritised), remaining work, current status | **Implemented** | links in §7 |
| 16 | Live staging | **Blocked** (accounts, Gate C) | — |

## 2. Changes (commits on `release/1.0`)

| Commit | Content |
|---|---|
| `5acc9ed` | Distroless runtime image; `verify-image.mjs`; check-identity release gate; `check-exceptions.mjs`; SBOM accuracy; promotion workflow (inactive) |
| `791e01d` | CA as a compose secret; edge-mode validation and the Cloudflare overlay; migration **0053** `schema_compat` and the readiness policy; `dr-rehearsal.sh`; deployment and recovery evidence |
| `a86d10a` | Corporate website redesign with real screenshots; admin concurrency (ADM-C92-01/02); graceful drain (REL-C92-03); AI evidence figures and rate preflight; `load-mixed.mjs` |
| *(final commit)* | AI in-flight revocation (AI-C92-03); Driver native-configuration validator; documentation, plans and registers |

**Migrations:** one added (0053, additive). No applied migration was edited.
**Endpoints:** none added. The suspend endpoint's OpenAPI entry gained its 403, 404 and 409 responses. Its negative tests cover an organisation administrator (403), an unknown user (404) and an erased account (409).

## 3. Verification

* `npm run check` on the final commit, results in [§8](#8-final-verification):
  * lint, typecheck and the documentation checks;
  * core API (830+ tests on PGlite), shared packages and the apps;
  * website and release scripts.
* CI, with all six jobs on the final commit, results in §8:
  * PostgreSQL integration;
  * browser end to end;
  * the container smoke with `verify-image.mjs`;
  * the Transition profile;
  * the OIDC browser journeys.
* **CI history, stated plainly:** the CI runs on the intermediate commits `5acc9ed`, `791e01d` and `a86d10a` failed their two container jobs. Their non-root check used `id -u`, which the distroless image no longer contains (CI-C92-01). The check now uses Node, and the other four jobs passed on those commits.
* **No test was weakened, skipped or removed.** The website content tests' selectors were updated for the new markup, with the same checks. Every other change adds tests.

## 4. AI assurance review (C.9.2.7)

AI is a supporting workstream, and **no provider was activated**.

| Brief item | State |
|---|---|
| Token-count rate limits | The per-organisation rate limit now applies **before** `countTokens`, which is itself a provider call (AI-C92-02). Budgets reserve from the exact count; a paid provider without a count is refused (C.9.1) |
| In-flight revocation | **New:** emergency switch or entitlement withdrawn during the call → answer withheld, cost settled (`withheld`), nothing cached (AI-C92-03) |
| Usage categories | `ai_usage` records product, feature, data class and outcome (`ok`, `invalid_output`, `provider_error`, `timeout`, `withheld`) with metadata only |
| Cache | Keyed by tenant, feature, provider, model and prompt hash. Admission is re-checked on every hit (C.9.0 AI-01). Withheld answers are never cached |
| Versioning | Append-only `ai_prices`; the model is in the cache key and usage rows; the schema-checked output format |
| Overrun | Settled uncapped, alerted, and the circuit breaker switches AI off for paid providers (C.9.1) |
| Emergency controls | Fail-closed control row; audited; checked before dispatch, on cache hits and now after the call |
| Evidence validation | Citations must be given references (C.8), and **now every figure in an observation must match its cited evidence** (AI-C92-01) |

## 5. Readiness matrix (end of C.9.2)

| Area | Software | Rehearsed locally | In a cloud environment | Blocking item |
|---|---|---|---|---|
| Release image | Ready | Yes (smoke 15/15, rehearsal) | No | A14 digest refresh; OA-24 |
| Release process | Ready (inactive) | Dry run | No | OA-25 → OA-06 → review → OA-01 → OA-07 → OA-24 |
| Staging deployment | Ready | Yes | No | Gate C accounts (OA-09–OA-13, OA-33, OA-14, OA-27) |
| Recovery | Ready | Yes (DR, rollback) | No | C.9.3 steps 11–12 |
| Identity | Ready (OIDC, MFA rule) | Mock IdP | No | OA-13 |
| E-mail | Ready (outbox, SMTP reference) | Fake server | No | OA-19, OA-34 |
| Energy pilot | Ready | Synthetic | No | C.9.3, then OA-15 and OA-20 |
| Operations (charging) | Simulated chargers and payments | Simulator | No | Payment provider; charger bench (D.1); OA-36 for host share |
| Driver | Web tested; native configuration validated | Web only | No device tests | OA-35 |
| Transition | Ready for a synthetic pilot | Synthetic | No | OA-22; DEC-C92-02 |
| Intelligence | Gateway ready; mock model | Mock | No | OA-16, OA-17, OA-31 |
| Website | Ready, unpublished | Preview | No | OA-15, OA-09, OA-26 |
| Production | — | — | — | All of the above, plus the penetration test OA-21 |

## 6. Blockers and next steps

**Blockers.** None is an engineering gap; all are owner actions:

1. **Gate B** (the C.9.2 order):
   * OA-25 CODEOWNERS → OA-06 protection → review;
   * then OA-01 merge → OA-07 tag;
   * then OA-24 publication, after A14 (the distroless rebuild containing glibc deb13u6).
2. **Gate C accounts:** domain, dedicated VM, managed PostgreSQL with its CA, bucket, identity provider, budget, incident owner.

**Next steps:**

1. When the distroless base is rebuilt, refresh `RUNTIME_IMAGE` and re-run the dry run. The target is 0 HIGH/CRITICAL.
2. REAP works through Gate B in the 79 §12 order.
3. Execute the [C.9.3 plan](c9.3-deployment-execution-plan.md). This includes reproducing REL-C92-04, two replicas (A15), and the cloud DR drill with measured RTO and RPO.
4. In parallel:
   * OA-35 Driver build inputs, then internal builds and device tests;
   * OA-28 accessibility review;
   * OA-15 counsel review (website and pilot agreement);
   * payment provider selection.

## 7. Where everything is

* **Evidence:**
  * [runtime image and release](c9.2-runtime-image-and-release-evidence.md);
  * [deployment and recovery](c9.2-deployment-and-recovery-evidence.md);
  * [performance](c9.2-performance-results.md);
  * [product refinement](c9.2-product-refinement-report.md);
  * [website preview](c9.2-website-preview.md);
  * [security assessment](c9.2-security-assessment.md).
* **Plans:**
  * [C.9.3 deployment](c9.3-deployment-execution-plan.md);
  * [roadmap](../89-roadmap-c9-to-e.md);
  * [release sequence](../79-release-manifest-and-consolidation.md#12-exact-merge-and-release-sequence-c92-supersedes-10).
* **Registers:**
  * [defects](consolidated-defect-register.md#c92-defects-and-findings-release-hardening);
  * [owner actions](owner-action-register.md);
  * [remaining work](remaining-developer-work.md);
  * [current status](../00-current-status.md).

## 8. Final verification

**Code verified at `3aa3477`.** The commit that follows changes only this report.

* **CI run 48355867036 passed all six jobs:**
  * PGlite unit and API tests;
  * PostgreSQL 16 with RLS as non-superuser;
  * container smoke with `verify-image`;
  * the Transition container smoke;
  * browser end to end;
  * cross-browser.
* **The new release gate run against that real run:**
  ```
  node scripts/release-checks.mjs select|verify …
  ```
  Output: *"release gate: .github/workflows/ci.yml run 48355867036 attempt 1 on 3aa3477…: all 6 required jobs passed"*.
* **`npm run check` locally:**
  * core API 832 passed and 8 skipped. One more test failed in that run: the privileged-path inventory needed the new reviewed AI `db.sys` call recorded. It was fixed in `3aa3477`, passes when re-run, and CI confirms it as part of the full suite;
  * shared 143, scripts 67, Operations 61, Driver 56, website 12, API client 10, Transition 7, Energy 6;
  * secret scan, typecheck, generated references and documentation links (231 files) pass.
* **Intermediate CI failures** (CI-C92-01, §3) are fixed and recorded.
