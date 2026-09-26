# MyBlueTimesheet

Phone-first PWA for Blue Lagoon Consulting. Log billable hours per day per
client; every entry lands as a row in an Excel workbook in OneDrive
(`BlueLagoon Consulting/Timesheet 2026/Timesheet 2026.xlsx`). The workbook
is created automatically on first save.

Sister app of [expenses-app](https://github.com/vini10-blue/expenses-app) —
same Microsoft login, same OneDrive, same stack.

## Stack

- **Frontend**: Vite + React 19 + TypeScript + Tailwind v4
- **Auth**: MSAL (Microsoft Entra, single-tenant, redirect + PKCE)
- **Storage**: Microsoft Graph → OneDrive Excel table
- **PWA**: vite-plugin-pwa, custom service worker with update prompt
- **Hosting**: Vercel (static)

## Setup

1. `npm install`
2. Copy `.env.example` to `.env.local`, fill in the Entra client / tenant ids
   (the expenses-app registration can be reused — add
   `http://localhost:5174` and the Vercel URL as SPA redirect URIs).
3. `npm run dev` → http://localhost:5174

## Scripts

- `npm run dev` — local Vite dev server
- `npm run typecheck` — `tsc -b --noEmit`
- `npm run build` — `tsc -b && vite build`
- `npm run icons` — re-render PWA icons from `scripts/icon.svg`
