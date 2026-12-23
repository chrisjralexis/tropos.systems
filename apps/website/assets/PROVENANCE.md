# Website image provenance

Every image on the website is original to Tropos:

* **Pictures of the products** (`screens/`) show the local demonstration (`npm run demo`) with **synthetic data only**:
  fictional people, organisations and sites, simulated chargers and payments, a simulated gateway. They show no customer, no
  real installation and no REAP facility, and the website says so under each one. Energy pictures use the fictional Coral
  Cove and Harbour Foods, so that no facility with REAP's name appears with figures. The sample charging network carries REAP
  Charge names (REAP is the developer); its chargers, sessions and revenue are simulated. Figures of Grenada, Barbados, Saint
  Lucia and Jamaica in Tropos Transition are invented. The strips that exist only in the demonstration (persona switcher,
  link back to the Experience Centre) are left out; nothing else is changed.
  Taken on 2026-12-23 from commit `e55f107` by `apps/website/scripts/capture-screens.mjs`.
* **Diagrams, icons and the logo mark** are drawn for this site (`apps/website/src/art.mjs`). The browser icons and the
  picture for social networks are made from them by `apps/website/scripts/make-brand-images.mjs`.
* **Typeface:** Archivo (SIL Open Font License 1.1), served from the site with its licence.
* No stock photography or third-party imagery is used. A photograph added later needs a recorded licence and, if it shows
  a facility, a statement of whose facility it is and its status.

| Picture | Taken from | Size | SHA-256 (prefix) |
|---|---|---|---|
| `energy-portfolio.jpg` | http://127.0.0.1:5174/ as host | 1600×1000 | `cf07df30c1c348f5` |
| `energy-site.jpg` | http://127.0.0.1:5174/ as facilities, `#/site/esite_harbour_cold/performance` | 1600×1000 | `e0d32b170d5d841d` |
| `energy-copilot.jpg` | http://127.0.0.1:5174/ as host, `#/site/esite_coral_resort/performance` | 1600×1000 | `a236d7f5d3fe22b3` |
| `edge-connectivity.jpg` | http://127.0.0.1:5174/ as facilities, `#/edge` | 1600×1000 | `924478ef75686858` |
| `field-review.jpg` | http://127.0.0.1:5174/ as service.manager, `#/field` | 1600×1000 | `181a5fe73a25040d` |
| `field-visit.jpg` | http://127.0.0.1:5177/ as field.technician, `#/` | 780×1688 | `0549220fea246ce3` |
| `operations-overview.jpg` | http://127.0.0.1:3000/?role=operator | 1600×1000 | `ef499e00a67d61e7` |
| `transition-dashboard.jpg` | http://127.0.0.1:5176/ as transition.viewer, `#/dashboard/GD` | 1600×1000 | `a6bf0d9b5ea94c8c` |
| `transition-regional.jpg` | http://127.0.0.1:5176/ as transition.fourcountries, `#/regional` | 1600×1000 | `8b73118f94cc1241` |
| `driver-map.jpg` | http://127.0.0.1:8081/ | 780×1688 | `b2f49aa5ea70903f` |
| `social/tropos-social.png` | drawn | 1200×630 | `4ea076327dc2e64d` |
