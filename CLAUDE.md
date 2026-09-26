# MyBlueTimesheet — project notes for Claude Code

## What this is

PWA that lets Vini (sole owner of Blue Lagoon Consulting B.V.) log billable
hours per day on his phone. Each entry is a row in an Excel Table in his
OneDrive. Sister app of `vini10-blue/expenses-app` — same Entra app
registration, same OneDrive, same stack, same conventions. When in doubt,
mirror the expenses app.

- Frontend: Vite + React 19 + Tailwind 4, PWA via `vite-plugin-pwa`
  (`injectManifest`, `registerType: 'prompt'`, custom `src/sw.ts`).
- Auth: MSAL redirect flow → Microsoft Graph (`Files.ReadWrite`).
- No backend. Hosting: Vercel static, production from `main`.

## Workbook

`BlueLagoon Consulting/Timesheet 2026/Timesheet 2026.xlsx` (`src/lib/paths.ts`),
one Table named `Timesheet` with columns `Date | Customer | Hours | Description | Week`.

- Created on first save from `public/timesheet-template.xlsx` (generated with
  openpyxl; ships with one blank body row because Excel tables need one —
  `addEntry` fills that row instead of appending).
- Rows are projected onto the workbook's actual headers BY NAME
  (`buildRowValues` in `src/lib/timesheet.ts`), so Vini can add or reorder
  columns in Excel without breaking saves.
- Dates are written as ISO strings (Graph coerces `DD/MM` text wrongly) and
  the Date column's number format is set to `dd-mm-yyyy` after each save.
- Edit/delete re-read the table and match the row by content before
  mutating (`locateRow`) — indices shift when rows are added in Excel.

## Layout

- `src/components/Home.tsx` — phase-routed shell (`home` / `add` / `edit`),
  no router lib. `WeekCard` is the Mon–Sun grid; `EntryForm` handles add + edit.
- `src/lib/graph.ts` — the only Graph client (trimmed copy of the expenses
  app's). All errors are `GraphError`.
- `src/lib/dates.ts` — ISO-only date helpers, UTC arithmetic, ISO-week ids.

## Dev workflow

- `npm run typecheck` before committing. `npm run build` is what Vercel runs.
- `npm run icons` re-renders `public/*.png` from `scripts/icon.svg`.
- Env vars (`VITE_MSAL_CLIENT_ID`, `VITE_MSAL_TENANT_ID`, `VITE_APP_URL`)
  live in `.env.local` / Vercel. The local dev port is 5174 so both apps can
  run side by side.
- `erasableSyntaxOnly` is on: no TS constructor parameter properties.

## Planned next: Fieldglass

Vini submits these hours weekly into SAP Fieldglass (Vattenfall's contractor
portal; email + password login, no MFA). Two candidate designs, NOT yet
chosen — do not build until Vini picks and sends a screenshot of the
Fieldglass weekly grid:

- A': app prompts for the Fieldglass password each week → small always-on
  server runs Playwright to log in, fill, submit, discard the password.
- B: browser extension that fills the Fieldglass grid from the workbook while
  Vini is logged in on his laptop; he clicks Submit.

## Working with this repo as Claude Code

- Vini is non-technical for anything not UX-visible. Screenshots over commit
  messages. He tests on an iPhone PWA, which caches aggressively — remind him
  to tap "Reload" on the update banner or force-quit the app.
- Merges go through PRs via the GitHub MCP tools.
