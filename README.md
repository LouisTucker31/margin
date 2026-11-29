# Margin – personal financial discipline tracker

An offline-first React + Vite + TypeScript PWA. All data stays on the device in IndexedDB. No backend, accounts or external services.

Every source file sits in the project root (no sub-folders).

## Run locally

```bash
npm install
npm run dev        # development server
npm run build      # type-check and build into dist/
npm run preview    # serve the production build (service worker active)
```

## Deploy

Upload the contents of `dist/` to any static host (GitHub Pages, Netlify, etc.). Paths are relative, so it works from a sub-path such as `username.github.io/margin/`. Open it in Safari on iPhone and use **Share → Add to Home Screen**.

For GitHub Pages: build locally, then publish `dist/` (for example with a `gh-pages` branch or a Pages workflow that runs `npm ci && npm run build`).

## Updates and caching

`sw.js` is a template. Each build writes `dist/sw.js` with a cache version made from `package.json` version plus a hash of every built file, so any change to the app produces a new cache version automatically. On the next visit the new worker installs, old `margin-*` caches are deleted and the page reloads once. Bump `version` in `package.json` for releases if you want a readable version in Settings.

Service worker updates never touch IndexedDB. Database migrations in `db.ts` are additive (`if (oldVersion < N)` blocks) and never delete existing stores.

## Files

| File | Purpose |
| --- | --- |
| `types.ts` | Data model (money in integer pence, dates as local `YYYY-MM-DD`) |
| `db.ts` | IndexedDB storage and migrations |
| `store.tsx` | App state; every change is saved before the UI updates |
| `calc.ts` | All four games and derived statistics |
| `insights.ts` | Local, rule-based insights |
| `csv.ts` | CSV parsing, validation and export (`Date,Amount,Category`) |
| `HomePage.tsx`, `SpendingLogPage.tsx`, `SettingsPage.tsx` | The three pages |
| `Calendar.tsx`, `Charts.tsx`, `ImportExport.tsx`, `TransactionModal.tsx`, `ui.tsx` | Components |
| `vite.config.ts` | Build config, including the plugin that writes the service worker |
| `manifest.webmanifest`, `icon*.png`, `icon.svg`, `apple-touch-icon.png` | PWA assets |

## Notes

- The default monthly disposable income is £500. Change it in Settings → Budget.
- Tracking starts on the day the app is first opened. Earlier days count as no-spend days only after you import a CSV and confirm the period it covers.
- Changing the budget applies from the current month onwards. Earlier months keep the budget that applied at the time.
- Renaming a category only affects the current month onwards; earlier months keep the old name. Deleting a category that has purchases keeps those purchases in your history.
