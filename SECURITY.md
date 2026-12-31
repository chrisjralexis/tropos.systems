# Security policy

Tropos is developed by REAP (Renewable Energy Asset Performance Ltd., Grenada). This repository is publicly visible. **It is not open source:** no licence is granted (see the README).

## Status

This code is a **development sandbox**:
- No product is deployed. Public are two sets of static pages without accounts or customer data: <https://tropos.systems> and <https://demo.tropos.systems>.
- Every account and every figure in it is synthetic.
- Chargers, payments, vehicle data and inverter feeds are simulated.
- Equipment control is disabled.

There is no production service. Please do not test against any system you do not own.

## Reporting a vulnerability

**Please report privately. Do not open a public issue, pull request or discussion about a vulnerability.**

1. **Preferred:** GitHub's private vulnerability reporting. Open this repository's **Security** tab and choose **Report a vulnerability**. The report is visible only to the maintainers.
2. **If that option is not shown:** contact the repository owner through GitHub without describing the details publicly, and ask for a private channel.

> **Owner action required:** REAP must enable *Private vulnerability reporting* (Settings → Code security). REAP may also add a monitored security e-mail address here. No e-mail address is published until REAP provides one.

**Please include:**
- the affected file or component and the commit;
- steps to reproduce;
- the impact as you understand it.

**Do not include** real personal data, or credentials beyond what is needed to demonstrate the issue.

## What to expect

These are targets, to be confirmed by REAP:
- acknowledgement within 5 working days;
- an initial assessment within 15 working days;
- coordinated disclosure once a fix is available.

## Scope

**In scope:** code in this repository, which covers:
- the Core API (authorisation, isolation, money handling);
- the web servers and the mobile app;
- the database migrations and the CI configuration.

**Out of scope:**
- third-party services and dependencies (report those upstream);
- findings that need physical access to a device;
- denial of service against a local development machine;
- issues in the synthetic demonstration data itself.

## For contributors

- **Secrets and personal data:**
  - never commit secrets, `.env` files, or real personal, customer, government or energy data;
  - `npm run check:secrets` scans every tracked file, and CI runs it;
  - `npm run check:secrets:history` scans the whole history (procedure: [docs/security/history-scan.md](docs/security/history-scan.md)).
- **If a credential is ever committed**, assume it is compromised. **Revoke and rotate it first**, then remove it from the code. Removing it from history alone is not enough, and history is not rewritten without REAP's approval.
- **Security model and reviewer checklist:** [docs/handbook/06-security.md](docs/handbook/06-security.md).
