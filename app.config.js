// Read only when Expo is started in this folder by mistake (C.10.2). The app is in apps/driver. Without this file Expo
// looks for an app here and stops with: Unable to resolve "../../App" from "node_modules/expo/AppEntry.js".
const message = `
Expo was started in the repository root. Tropos Driver is in apps/driver.
From this folder, run one of these instead:

  npm run demo           every Tropos app with synthetic data (the Driver is on http://localhost:8081)
  npm run dev:driver     the Driver only, in a browser

If it still fails: docs/handbook/04-local-setup.md, "If Tropos does not start".
`;
throw Object.assign(new Error(message), { stack: message });
