# 117 · What is whose: an engineering inventory

26 December 2026 (C.11E). **DRAFT — NOT APPROVED. An inventory by engineers, not legal advice.** It changes no licence, notice, owner or visibility. The repository is public: offers, prices, contracts and names of partners do not belong here.

## 1 · What there is

| Class | What | Where | Record |
|---|---|---|---|
| **Background:** existed before any commission | All source of the applications, Core, Edge, the packages; database schema; design system; documents; tests | The repository, history since the first commit, tags rc.1 to rc.4 | Git history with dates; [CHANGELOG](../CHANGELOG.md) |
| Reusable platform inside it | Identity and rights, separation of organisations, provenance, controlled reports, offline work, evidence, method register, consent | `services/core-api`, `packages/*` | [Codebase map](handbook/reference/codebase-map.md) |
| Third parties: packages | 652 packages in the lock file, 545 of them MIT; also ISC, BSD, Apache-2.0, OFL (typefaces), MPL-2.0 (`lightningcss` for building, `axe` for testing), one CC-BY (`caniuse-lite`) and one with a choice of BSD or GPL (`node-forge`) | `package-lock.json` | [Licence inventory](sbom/licences.md), checked in CI; [dependencies](07-dependencies-licensing.md) |
| Third parties: images | Node.js on distroless Debian, PostgreSQL, HAProxy, Traefik, ClamAV (GPL, as a service of its own) | `deploy/` by digest | [Container review](security/c10.8-container-review.md) |
| Third parties: data | World Bank and NASA POWER with their terms, kept apart and labelled | `data/`, [public data](public-data/README.md) | Registry with a licence for each source |
| Configuration of a customer | Tariffs, facilities, roles, forms, texts | Database of an installation, **not** the repository | — |
| Work that a customer pays for | **None so far.** Would be: a module, an adapter, forms, a language, a report template | A branch, marked commits, its own folder where possible | Proposal in §3 |
| Data of customers and programmes | **None so far** | Never the repository | Contract |
| How to build and operate | Dockerfile, compose files, scripts, runbooks | `deploy/`, `scripts/`, `docs/` | [111](111-developer-takeover-package.md) |

**Facts that somebody has to judge:** there is no `LICENSE` file ([79](79-release-manifest-and-consolidation.md)); the packages say `UNLICENSED`; the repository is public. The software was written with much help from AI under the owner's account; commits say so. The domain is held within the owner's group, not proven for REAP. "Tropos Systems" is a working name.

## 2 · What an institutional buyer may ask for

The owner's brief names, for the ISA benchmark: transfer of source code, pre-existing components, revision history that can be audited, deliverables that can be edited, arrangements for transition. **The clauses themselves were not read** ([116 §1](116-programme-mrv.md#1--what-this-rests-on)).

| Asked for | Technically possible today | Question for counsel |
|---|---|---|
| Source code | Yes: one repository, builds from scratch, checks included | Assignment or licence? Of the new work only, or of the platform? For which use, may it be passed on? |
| Pre-existing components | They can be listed by commit before the start | Is REAP the owner of all of it? What do contracts of people who worked on it say, and the terms of AI tools? |
| Auditable history | Yes: pull requests, checks, immutable tags | How long, by whom kept |
| Editable deliverables | Yes: Markdown, SVG, TypeScript, CSV | — |
| Transition to another operator | Rehearsed on one machine; [116 §7](116-programme-mrv.md#7--a-country-of-its-own) | Duration, price, support after the end |
| Third parties | Inventory | Notices that go with a delivery; OFL, MPL, CC-BY, GPL of the scanner |

## 3 · Before the first commissioned line: a technical proposal

1. Tag the commit from which the work starts, and attach the list of background and of third parties to the contract.
2. Commissioned work in folders and commits of its own; what improves the platform is offered apart, under the owner's terms.
3. No customer's name, figure or form in the public repository. Customer work in a private one.
4. A delivery is: tag, source archive, list of packages with licences, digest of the image, build record, documents, result of the checks.

## 4 · Should the repository stay public?

Not decided here, and nothing was changed. **Out of it in any case**, now and later: offers and their preparation, prices, negotiations, a buyer's document with terms of use, methods a partner has not released, security findings that are open, designs REAP wants to protect. This document and [116](116-programme-mrv.md) stay general for that reason. Public costs: anybody reads along. Private costs: fewer free minutes in GitHub Actions; copies made so far stay where they are.

## 5 · What REAP should settle first

| # | Decision | With |
|---|---|---|
| 1 | Who owns the software: REAP, its owner, or a holding company; written down | Counsel |
| 2 | A licence notice, and public or private | Counsel |
| 3 | Never sell the platform with a project: what is licensed, what is transferred at most | Counsel |
| 4 | Written rights for everybody who has worked or will work on it | Counsel |
| 5 | The name, the mark and the domain | Counsel |
| 6 | Who may offer what in REAP's name, and where such papers are kept | Owner |
