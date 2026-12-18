# Website image provenance

Every image on the website is original to Tropos:

* **Screenshots** of the Tropos applications running the local demonstration (`npm run demo`) with **synthetic data
  only**: synthetic personas, synthetic sites and simulated chargers and payments. They show no customer, no real
  installation and no REAP facility, and the website captions each one accordingly. Energy screenshots use the fictional
  Coral Cove and Harbour Foods personas so that no REAP-named facility appears with figures. The demonstration's sample
  charging network carries REAP Charge names (REAP is the developer); its chargers, sessions and revenue are simulated.
  Captured on 2026-12-10 by `apps/website/scripts/capture-screens.mjs`.
* **Diagrams and the logo mark** are inline SVG drawn for this site (`apps/website/src/art.mjs`).
* **Typeface:** Archivo (SIL Open Font License 1.1), served from the site with its licence (`fonts/ARCHIVO-OFL-LICENSE.txt`).
* No stock photography or third-party imagery is used. Any future photograph needs a recorded licence and, if it shows
  a facility, a statement of whose facility it is and its status.

| File | Source (demonstration) | Size | SHA-256 (prefix) |
|---|---|---|---|
| `energy-portfolio.jpg` | http://127.0.0.1:5174/ | 1440×540 | `5faa05ec15879dc1` |
| `energy-site.jpg` | http://127.0.0.1:5174/ | 1440×900 | `cf4afb38b71fc7b4` |
| `energy-copilot.jpg` | http://127.0.0.1:5174/ | 1440×900 | `7ab2fb57f687413c` |
| `operations-overview.jpg` | http://127.0.0.1:3000/ | 1440×900 | `4edc6e63f3bd5e47` |
| `transition-register.jpg` | http://127.0.0.1:5176/ | 1440×900 | `204f869dc31e6814` |
| `driver-map.jpg` | http://127.0.0.1:8081/ | 390×844 (mobile) | `aa444ef6db182d6e` |
