# Website image provenance

Every image on the website is original to Tropos:

* **Pictures of the products** (`screens/`) show the local demonstration (`npm run demo`) with **synthetic data only**:
  fictional people, organisations and sites, simulated chargers and payments, a simulated gateway. They show no customer, no
  real installation and no REAP facility, and the website says so under each one. Energy pictures use the fictional Spice
  Harbour Group of the public demonstration, Coral Cove and Harbour Foods, so that no facility with REAP's name appears with figures. The sample charging network carries REAP
  Charge names (REAP is the developer); its chargers, sessions and revenue are simulated. Figures of Grenada, Barbados, Saint
  Lucia and Jamaica in Tropos Transition are invented. The strips that exist only in the demonstration (persona switcher,
  link back to the Experience Centre) are left out; nothing else is changed.
  Last taken on 2026-12-26 from commit `e0cc747` by `apps/website/scripts/capture-screens.mjs` (energyWork, energySite). Earlier
  pictures: the history of this file.
* **Diagrams, icons and the logo mark** are drawn for this site (`apps/website/src/art.mjs`). The browser icons and the
  picture for social networks are made from them by `apps/website/scripts/make-brand-images.mjs`.
* **Typeface:** Archivo (SIL Open Font License 1.1), served from the site with its licence.
* No stock photography or third-party imagery is used. A photograph added later needs a recorded licence and, if it shows
  a facility, a statement of whose facility it is and its status.

| Picture | Taken from | Size | SHA-256 (prefix) |
|---|---|---|---|
| `energy-portfolio.jpg` | the public demonstration, `#/` | 1600×1000 | `0f10421b8ffc067d` |
| `energy-site.jpg` | the public demonstration, `#/site/esite_fort_view/performance` | 1600×1000 | `61bd7be0281338c2` |
| `energy-work.jpg` | the public demonstration, `#/maintenance` | 1600×1000 | `b0e76fd88df10f45` |
| `energy-overview.jpg` | the public demonstration, `#/site/esite_cinnamon_hill/overview` | 1600×1000 | `a75269f934ff450f` |
| `energy-maintenance.jpg` | the public demonstration, `#/site/esite_old_mill/maintenance` | 1600×1000 | `6fba137404ec52f6` |
| `energy-report.jpg` | the public demonstration, `#/site/esite_old_mill/reports` | 1600×1000 | `304ed49ec66329b9` |
| `energy-copilot.jpg` | http://127.0.0.1:5174/ as host, `#/site/esite_coral_resort/performance` | 1600×1000 | `9cd32297bbe9d3d7` |
| `edge-connectivity.jpg` | http://127.0.0.1:5174/ as facilities, `#/edge` | 1600×1000 | `4b67d582baf29e50` |
| `field-review.jpg` | http://127.0.0.1:5174/ as service.manager, `#/field` | 1600×1000 | `23503856907f39f3` |
| `field-visit.jpg` | http://127.0.0.1:5177/ as field.technician, `#/` | 780×1688 | `0549220fea246ce3` |
| `field-record.jpg` | http://127.0.0.1:5177/ as field.technician, `#/` | 780×1688 | `8bc7a762d8e53a30` |
| `field-waiting.jpg` | http://127.0.0.1:5177/ as field.technician, `#/` | 780×1688 | `8ffdc447e0112f4a` |
| `operations-overview.jpg` | http://127.0.0.1:3000/?role=operator | 1600×1000 | `6710b9eaf567f2e9` |
| `transition-dashboard.jpg` | http://127.0.0.1:5176/ as transition.viewer, `#/dashboard/GD` | 1600×1000 | `c51676f25a7f7090` |
| `transition-regional.jpg` | http://127.0.0.1:5176/ as transition.fourcountries, `#/regional` | 1600×1000 | `53c34ffc70ce7aba` |
| `driver-home.jpg` | http://127.0.0.1:8081/ | 780×1688 | `c4dfcb8713f707f3` |
| `social/tropos-social.png` | drawn | 1200×630 | `4ea076327dc2e64d` |
