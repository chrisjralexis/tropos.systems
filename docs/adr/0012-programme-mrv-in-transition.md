# ADR-0012 · Programme-level MRV grows inside Tropos Transition
Status: **proposed** (C.11E, 26 December 2026). Nothing of it is built. It is accepted when REAP decides to build the first module, and that module has a specialist and an institution. Details: [docs/116](../116-programme-mrv.md).

## Context

Tropos Transition reports a country's electricity: submissions, review by three people, versions, methods, comparison. A programme asks another question: what did these projects, on these sites, with this money, change? The first example is solar equipment in agriculture, as an owner's benchmark (a request for proposals of the International Solar Alliance, **not read**: [116 §1](../116-programme-mrv.md#1--what-this-rests-on)).

## Decision

1. **One application, one codebase.** Programme MRV is a section of Transition. No new application, service, message bus, workflow engine or formula language.
2. **A register of its own, by reference:**

   ```
   jurisdiction ─ programme ─┬─ project ─┬─ site ─ commissioned asset
                 (sector)    └─ funding  └─ (a site or asset may serve several projects)
   ```

   Each has an identifier that never changes and is never reused, and dates from and to. *Belongs to* is a relation with a share and dates, not a column: programme–project, project–site, project–asset, project–funding are many-to-many. A site, asset, person or document that Tropos already has is **referred to**, never copied.
3. **Counted once.** An asset, a piece of land or an output has one identity. Within one programme it counts once, whatever the number of projects or funders. Across programmes each may report it; a sum over programmes takes the distinct identities, or gives no value. Shares may divide a result among funders only if they add up to the whole.
4. **The hierarchy gives no access.** Rights come only from an organisation's membership and from explicit, dated consent. To be in a programme lets nobody see a customer's readings. The programme gets an approved snapshot of named values ([116 §5](../116-programme-mrv.md#5--who-owns-which-fact)).
5. **Methods are code with a version**, listed in the register that exists (`TRANSITION_METHODS`), approved for each jurisdiction by two people (`transition_method_decisions`). No arbitrary formula from a user.
6. **What was accepted stays.** A result keeps its inputs, revisions, method, factors and rounding; a recalculation is a new version with a reason. As `transition_releases` does today.
7. **Not known is not zero, and part is not the whole.** A programme value needs every site. Otherwise it is withheld, and the known part is given with its coverage under another name.
8. **A country that asks for it gets an installation of its own:** the same version, its own database, storage, keys, sign-in, audit log and copies ([116 §7](../116-programme-mrv.md#7--a-country-of-its-own)). Row-level security separates customers in one installation. It is not sovereignty.

## Alternatives

| Option | Assessment |
|---|---|
| A separate application "Tropos MRV" | Rejected: a second register of sites, people and evidence, and a second system to operate |
| `transition_projects` gets more columns | Rejected: it is a row of a yearly dataset with a name and no lasting identity. It stays as the national pipeline; a project may name its row |
| Energy's portfolios become programmes | Rejected: a portfolio is the customer's view and carries access |
| Transition reads Energy's tables | Rejected: a report would see customers without consent, and change when a reading is corrected |
| Formulas entered on a screen | Rejected: cannot be reviewed, tested or reproduced |

## Consequences

- Work, review, versions, evidence, audit and consent are reused. New: the register, its relations, site observations by period, sampling, milestones.
- National indicators, comparison and NDC tracking do not change, and their tests stay the guard.
- The first module needs a migration, and with it this decision.
- The isolated calculation `packages/shared/test/reference/cropping-intensity.ts` tried points 3, 5, 6 and 7. It is no product.
