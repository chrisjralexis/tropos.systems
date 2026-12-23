# 16 · Technical ownership and access

For REAP: who owns each account that Tropos depends on, who may use it, and what to do when a person comes or goes. For
developers: what you may expect to get, and what you will not.

**This is a checklist, not a permission.** Nothing here has been changed, opened or bought by writing it down. **This page is
public:** never write names, account numbers, addresses or passwords here. Keep the filled-in copy in REAP's private records.

**Four rules**

1. **Accounts belong to REAP, not to a person or a contractor:** opened in the company's name, with a company address and a company payment method.
2. **Two people can get in.** One account held by one person is the largest single risk to the platform today (§1).
3. **A second factor everywhere.** Recovery codes are kept offline by somebody other than the daily user.
4. **As little as needed.** Reading for most, writing for some, administration for two.

## 1 · What exists and what does not

| Area | Today | REAP has to |
|---|---|---|
| **GitHub** | One owner and administrator (@chrisjralexis). Repository public. `main` protected; eight checks required; nobody can bypass | Name a **second administrator** (deferred, OA-C9V-02). Confirm secret scanning and push protection (OA-03). Decide on the licence text (OA-04) |
| **Domain and DNS** | None | Register in the company's name, lock the transfer, renew automatically (OA-09, [docs/90](../90-owner-domain-and-hosting-guide.md)) |
| **Hosting** | None | Company account; separate staging and production (OA-10, OA-33) |
| **Database** | None | Company account. Three logins: administrator (stored, not used daily), owner (migrations only), runtime (the application) ([07 §7.1](07-database.md#71--engine-and-access)) (OA-11) |
| **Object storage** | None | Private, versions kept; separate keys for staging and production (OA-12) |
| **Container registry** | Nothing published | Decide on publication; the package stays private (OA-24, OA-40) |
| **App stores, Expo** | None | Apple and Google accounts for the **company**, not a person; the signing keys belong to REAP and exist twice (OA-35) |
| **Identity provider** | None | Company tenant; second factor required for operators and administrators; an emergency account (OA-13) |
| **E-mail sending** | None | Company account; DNS records (OA-19, OA-34) |
| **Integration access** (Huawei and others, payments, maps, AI) | None; everything simulated or off | One technical account per system, read-only where possible, never a person's own login ([08](08-integrations.md)) |
| **Secrets** | None outside development defaults | A secret store with a record of who read what. A list of the **names** of secrets, their owner and the date of the last change |
| **Backups** | Tools and drill exist; no data | Name who receives a failed-backup alert, who may restore, where the second copy is ([docs/58](../58-operations-runbook.md)) |
| **Alerts and incidents** | No receiver | Owner, deputy, telephone (OA-27) |

## 2 · For every account, record privately

- [ ] Name of the service, what it is for, the contract and its end date
- [ ] Registered to: company name, company address, company payment method
- [ ] Two administrators; who uses it daily
- [ ] Second factor on; where the recovery codes are
- [ ] What breaks if it is lost, and how to get it back
- [ ] Date of the last look at who has access (every three months)

## 3 · When a developer starts

The whole job, with hours, contract results and the first 30 days: [111](../111-developer-takeover-package.md).

- [ ] A contract with confidentiality and with the rights in the work, signed **before** access
- [ ] Added to GitHub with their own account and second factor, as a contributor (*Write*), not an administrator
- [ ] Told the rules: [`AGENTS.md`](../../AGENTS.md), [CONTRIBUTING](../../CONTRIBUTING.md), [6 · Security](06-security.md), and that the repository is public
- [ ] [First day](12-onboarding.md) done on synthetic data. **No** production access, customer data or secrets are needed to develop
- [ ] Staging only when the work needs it, through their own identity, with an end date
- [ ] Production: only for named people on call; database access only with a reason and a record
- [ ] Listed privately: what they have and why

## 4 · When a developer leaves (the same day)

- [ ] Remove from GitHub; look at open pull requests, tokens, deploy keys and SSH keys they created
- [ ] Remove from the identity provider, hosting, database, storage, registry, stores, monitoring, e-mail
- [ ] Deactivate their accounts in Tropos (takes effect with the next request)
- [ ] **Change every secret they could have read.** `SESSION_SECRET` can be changed without signing everybody out (`SESSION_SECRET_PREVIOUS`)
- [ ] Hand over: open work, decisions, anything only they know → into the handbook or the register
- [ ] Two people are still administrators everywhere
- [ ] Record date and who did it

## 5 · If somebody loses access

| Lost | First step |
|---|---|
| Telephone with the second factor | Recovery codes; then a new second factor and new codes |
| The only GitHub administrator | GitHub's account recovery, which can take long. This is why there should be two |
| A secret, or it may have been seen | Change it first, investigate afterwards ([`SECURITY.md`](../../SECURITY.md)) |
| Domain or hosting | The provider's recovery with company papers: another reason for company accounts |
| The database | Restore into a **new** one ([docs/58 §3](../58-operations-runbook.md#3--restore-procedure)) |

## 6 · What the owner can do now, without cost

1. Add a second person as GitHub administrator, or place a sealed recovery with somebody trusted.
2. Confirm secret scanning and push protection in the repository's settings.
3. Create the private record of §2, even while it is almost empty.
4. Decide in whose name domain, hosting and store accounts will be opened.
