# Domains, DNS and corporate website (C.8.3)

Status: **plan**. No domain has been registered and nothing is published. `<domain>` is a placeholder until REAP chooses and registers one (OA-09). Examples use `example.invalid`.

## 1. Host plan

| Host | Purpose | Staging | Production | Auth |
|---|---|---|---|---|
| `<domain>`, `www.` | Corporate website (static, separate from the apps) | — | yes | none |
| `energy.` | Tropos Energy web app + BFF | `energy.staging.` | when the pilot is accepted | OIDC via BFF |
| `operations.` | Tropos Operations web app + BFF (includes the platform console) | `operations.staging.` | yes | OIDC via BFF |
| `driver.` | Driver web build (the native app uses the API) | `driver.staging.` once validated | later | OIDC |
| `transition.` | Tropos Transition | `transition.staging.` **only when the institutional pilot is authorised** | separate approval | OIDC |
| `api.` | Public API for mobile and external clients | `api.staging.` only if needed (TRUSTED_PROXY_HOPS=1) | later | bearer tokens |
| `status.` | Status page (external uptime service) | — | yes | none |

## 2. DNS template (zone file excerpt, placeholders)

```text
; <domain> — values are placeholders until the provider and addresses are chosen
@                    A      <web-host-ipv4>
www                  CNAME  <domain>.
energy.staging       A      <staging-ipv4>
operations.staging   A      <staging-ipv4>
; driver.staging / api.staging / transition.staging: add only when authorised
status               CNAME  <status-provider-target>.
@                    CAA    0 issue "letsencrypt.org"
@                    TXT    "v=spf1 -all"            ; until a sending provider is chosen (then its include)
_dmarc               TXT    "v=DMARC1; p=reject; rua=mailto:<reports-address>"
```

- Use short TTLs (300 s) during set-up and raise them to 3600 s after.
- Enable DNSSEC at the registrar if it is supported.
- Set up mail (SPF, DKIM, DMARC) only when a transactional e-mail provider is chosen (DEC-C6-01).

## 3. Routing, authentication and HTTPS per host

- **TLS:** every host serves HTTPS only, with certificates from Let's Encrypt via Traefik ([80 §5](80-dokploy-staging-package.md#5-firewall-and-https-checklist)) and HSTS.
- **Identity provider:** OIDC redirect URIs are registered per host: `https://operations.<…>/auth/callback`, `https://energy.<…>/` and `https://transition.<…>/`. The BFF accepts only its own host.
- **Separation:** staging and production use separate identity-provider applications, databases, buckets and secrets. Cookies are scoped to each host, never to the parent domain.

## 4. Corporate website (implementation-ready outline)

A lightweight static site, built and deployed separately from the apps; no shared cookies and no API calls.

| Page | Content | Claims rule |
|---|---|---|
| Home | Tropos ecosystem: Energy, Operations, Driver, Transition | Describe capabilities; mark pilots as pilots |
| Energy | Solar monitoring, performance analytics, maintenance | No performance guarantees; "pilot with REAP clients" only once true |
| Operations | Fleet and charging operations | Charging and payments shown as "in development" until verified |
| Transition | Institutional energy-transition data | "In preparation with institutions"; never name an institution without written consent |
| Intelligence | Explanations of calculated results, governed AI | No "autonomous", no "AI-optimised savings" claims |
| About / Contact | REAP, contact form (no tracking by default) | |
| Legal | Privacy notice, terms, cookie statement | Reviewed by counsel before publication (OA-15) |

Technical recommendations:
- A static site generator, deployed to a static host or the same Traefik.
- No third-party trackers by default.
- WCAG 2.2 AA, matching the established Tropos brand tokens (`packages/shared/src/brand.ts`, `design-tokens.ts`).
