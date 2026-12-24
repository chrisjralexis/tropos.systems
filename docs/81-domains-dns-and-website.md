# Domains, DNS and corporate website (C.8.3)

Status: **plan**. The website is online on `tropos.systems` since 24 December 2026; no address of the platform exists. The owner uses **`tropos.systems`** (C.10.6). The owner said on 24 December 2026 that it is held within the owner's group; the owner set the two DNS entries of the website (OA-09). `<domain>` below stands for it. Examples use `example.invalid`.

The website is published on its own, by [docs/106](106-website-publication-runbook.md).

## 1. Host plan

| Host | Purpose | Staging | Production | Auth |
|---|---|---|---|---|
| `<domain>` (`www.` sends there) | Corporate website (static, separate from the apps, [docs/106](106-website-publication-runbook.md)) | — | yes | none |
| `energy.` | Tropos Energy web app + BFF | `energy.staging.` | when the pilot is accepted | OIDC via BFF |
| `operations.` | Tropos Operations web app + BFF (includes the platform console) | `operations.staging.` | yes | OIDC via BFF |
| `driver.` | Driver web build (the native app uses the API) | `driver.staging.` once validated | later | OIDC |
| `transition.` | Tropos Transition | `transition.staging.` **only when the institutional pilot is authorised** | separate approval | OIDC |
| `api.` | Public API for mobile and external clients | `api.staging.` only if needed (TRUSTED_PROXY_HOPS=1) | later | bearer tokens |
| `status.` | Status page (external uptime service) | — | yes | none |

## 2. DNS template (zone file excerpt, placeholders)

**An existing zone is added to, never replaced.** Mail records (`MX`, SPF, DKIM, DMARC) and ownership checks stay as they are ([docs/106 §4](106-website-publication-runbook.md#4--dns)). The mail lines below are for a domain that has no mail.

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

## 4. Corporate website

Built in `apps/website` and ready for a host: [guide](handbook/products/website.md), [publication](106-website-publication-runbook.md). It is static, separate from the applications, and has no cookies, scripts, forms or API calls. It describes the seven products with a status for each capability. Legal texts wait for counsel (OA-15).
