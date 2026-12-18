# C.9V · Repository exposure assessment (full history)

**Performed:** 17 Dec 2026, on every commit reachable from every branch: 335 commits, 29 branches, 0 tags, 2,147 distinct
file paths ever added. The candidate tree was also scanned. No history was rewritten and no credential was rotated. No
values are reproduced here.

**Conclusion: no credentials, keys, real customer documents, real customer energy data or personal e-mail addresses
were found.** A clean scan does not prove absence: §4 lists what automated checks cannot establish.

## 1. Automated secret and personal-data scan

| Item | Result |
|---|---|
| Command | `node scripts/check-secrets.mjs --history`: every line ever added on every branch and tag |
| Coverage | private keys; AWS, Google, Stripe, GitHub, Slack, npm and Expo tokens; JWTs; PostgreSQL URLs with real passwords; `*SECRET/TOKEN/PASSWORD/API_KEY=` assignments; e-mail addresses on real domains; Caribbean telephone numbers. Binary files (images, fonts) are not text-scanned |
| Result | **0 findings outside the allowlist.** 12 accepted historical findings, all documented in `docs/security/scan-allowlist.json` (below) |

The 12 accepted historical findings (removed from the current tree; still in history):

| Count | What | Assessment |
|---|---|---|
| 9 | E-mail addresses on real domains in the original design prototypes and demo data | Invented sample contacts, replaced with `@example.invalid` in `79629ad`. They may coincide with real mailboxes |
| 2 | Telephone numbers on real Grenada exchanges in the original Driver design prototype | **Possibly real organisations' numbers** (charging-station listings); replaced with fictitious numbers in Phase 6.4 |
| 1 | JWT-shaped string | Fabricated test input for log redaction; not a credential |

## 2. Supplementary checks (not covered by the scanner)

| Check | Method | Result |
|---|---|---|
| Environment and credential files ever added | Every added path matched against `.env*`, `*.pem/.key/.p12/.pfx/.jks`, keystores, `credentials*`, `google-services.json`, `GoogleService-Info.plist`, `id_rsa`, `.npmrc`, `.netrc`, `secrets.*` | Only `.env.example` and `services/core-api/.env.example` (placeholders) |
| Documents and data files ever added | Extensions pdf, doc(x), xls(x), ppt(x), zip/tar/gz/7z, csv, sqlite/db/dump, kml/kmz, dwg/dxf, tif, heic, jpg, png, mp4/mov | No office documents, archives, databases, drawings or video. 7 CSV files, 6 JPG files, 1,037 PNG files (below) |
| CSV content | Header and rows inspected | Synthetic samples and templates (`docs/samples/energy/*`, `docs/pilot/*`, one controlled-report sample labelled "data basis: synthetic"). The unit-economics file holds placeholders only |
| Images | Locations | JPGs are website screenshots of the synthetic demonstration. PNGs are phase screenshots of the synthetic demo (`docs/screenshots/*`) and REAP brand artwork (`design/project/assets`, `design/project/uploads`: logo files, 4500×4500, no metadata beyond DPI) |
| Design conversation transcript | `design/chats/chat1.md` (8 KB, first commit) | A product-design conversation. No credentials, contacts, prices or customer data. It mentions investor demonstrations as an audience |
| Commit metadata | Author and committer e-mail of every commit | Only GitHub and Anthropic `noreply` addresses and `example.invalid`. **No personal e-mail address** |
| Confidential, financial and identity keywords in added lines | confidential, business case, do not distribute, IBAN, routing or account number, salary, passport, date of birth, plant id, station code, FusionSolar | Only policy statements ("never commit the confidential business case"), redaction key lists, documentation of integration fields, and base64 image data. No account numbers or identity data |

## 3. What the repository contains (owner awareness)

This is not secret, but it is REAP's intellectual property or business information. It was publicly readable until the
repository was made **private on 18 Dec 2026**, and may persist in clones made before then:
- the complete source code, architecture and security design of the ecosystem, including the Field and Edge designs;
- product strategy, roadmaps, competitive benchmarking and commercial positioning documents;
- budget and infrastructure estimates (docs/93), with placeholders, not REAP's confidential business case;
- details of the **planned** REAP Conference facility (location, capacity, inverter and logger models) in 38
  documents, always described as planned;
- REAP logos and brand artwork;
- the AI-assisted development record (commit trailers and session links, inventoried in C.9.4).

## 4. Limits of this assessment

- Pattern scanning cannot recognise unknown credential formats, real personal names, or engineering details that
  are confidential by agreement.
- Images were not examined visually one by one. They are screenshots of the synthetic demonstration, by the capture
  scripts that produced them.
- Public clones and caches made while the repository was public cannot be found or withdrawn.

## 5. Remediation

**None required before consolidation:** nothing found needs rotation or removal.

**Optional owner decision:** whether the two possibly real telephone numbers in early prototype history warrant a
history rewrite. **Not recommended.** They appeared in a public prototype, rewriting would invalidate every commit SHA
cited by the release evidence, and public copies would remain.
