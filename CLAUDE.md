# MyBlueTimesheet — project notes for Claude Code

## What this is

PWA for logging hours and issuing invoices, built for Vini (Blue Lagoon
Consulting B.V.) and his partner's company. Sister project of `expenses-app`
but on a different backend: Supabase instead of OneDrive/Excel, because
invoicing needs transactional numbering and immutability.

- Frontend: Vite + React 19 + Tailwind 4 (via `@tailwindcss/vite`), PWA via
  `vite-plugin-pwa` (generateSW, `registerType: 'prompt'`, update banner in
  `UpdatePrompt.tsx`).
- Backend: Supabase. Auth = magic link. Database schema and ALL invoice
  business rules are in `supabase/migrations/0001_init.sql`. There is no
  server code; the browser talks to Supabase directly with the anon key and
  RLS does the authorisation.
- Hosting: Vercel. `vercel.json` rewrites everything except `/api/*` and
  assets to index.html, sets hardened headers, and defines the daily cron.
- `api/backup.ts` is the only server code: Vercel cron → export every
  company to the private `backups` bucket, prune, log to `backup_runs`,
  optional Monday email via Resend. Needs server-side env vars (see
  `.env.example`). `runBackup()` is exported so it can be smoke-tested with a
  fake client; the real run is only testable on Vercel. Settings →
  `BackupsSection.tsx` shows the latest run and flags staleness > 36 h.

## Layout

- `src/App.tsx` — session → companies → onboarding or `AppShell`. Provides
  `AppContext` (company, clients, projects, reload). Company choice persists
  in localStorage `timesheet:company`.
- `src/components/AppShell.tsx` — bottom tabs: Hours, Invoices, Clients,
  Settings. No router lib; sub-screens are local state inside each tab.
- `src/components/WeekScreen.tsx` + `EntrySheet.tsx` — timesheet.
- `src/components/ClientsScreen.tsx` + `ClientForm.tsx` — clients and their
  projects (projects are edited inside the client sheet).
- `src/components/InvoicesScreen.tsx`, `NewInvoiceScreen.tsx`,
  `InvoiceDetail.tsx` — invoicing. `invoiceTone()` derives overdue from
  due_date client-side.
- `src/components/SettingsScreen.tsx` — company details, invoice defaults,
  logo upload, change email, sign out, build id.
- `src/lib/data.ts` — every Supabase call. `src/lib/invoicePdf.ts` — pdf-lib
  renderer, imported dynamically. `src/lib/dates.ts` — ISO strings in local
  time, Monday weeks, DD-MM-YYYY display.

## Rules that live in the database (don't re-implement in the UI)

- Numbering: `next_invoice_number()` upserts `invoice_sequences` per
  (company, year); prefix supports `{YYYY}` and `{YY}`.
- `create_invoice(p_client_id, p_entry_ids, p_lines, p_issue_date, …)`
  groups hours into one line per (project, rate), appends free lines,
  snapshots company + client into jsonb, locks entries. Rate fallback:
  project → client → company default. VAT: client.vat_rate → company default.
- Triggers block edits/deletes of invoiced entries and of issued invoices;
  the functions bypass them by setting `app.invoicing = '1'` for the
  transaction.
- `create_credit_note()` reverses an invoice in full and frees its hours.

## Conventions

- `erasableSyntaxOnly` is on: no TS parameter properties or enums.
- Numeric columns come back from PostgREST as numbers in JS but wrap with
  `Number()` before arithmetic anyway; some drivers return strings.
- Money formatting: `formatMoney()` in the UI (Intl nl-NL), a manual
  formatter in the PDF because Helvetica lacks the narrow no-break space.
- Run `npm run typecheck` before committing.

## Local schema test

Postgres 16 is installed in the cloud session image but needs starting as the
`postgres` user (initdb refuses root): `su postgres -c "initdb -D
/var/lib/postgresql/ts/data -A trust"` then `pg_ctl start` with
`-o '-p 5499 -k /var/lib/postgresql/ts'`. Then
`PGHOST=/var/lib/postgresql/ts PGPORT=5499 PGUSER=postgres supabase/tests/run.sh`.
Run it after every migration change; six guarded operations must fail.

## Working with Vini

- Non-technical for anything not UX-visible. Screenshots over commit messages.
- Prefers direct merges to main; if branch protection is on, create + merge a
  PR through the GitHub API.

## History

The first commit (September 2026) was a hours-only scaffold writing to a
OneDrive Excel workbook via MSAL, mirroring expenses-app. It was replaced
wholesale in December 2026 by this Supabase app because invoicing needs
transactional numbering and the second user has no Microsoft 365.

## Parked idea: Fieldglass

Vini submits his hours weekly into SAP Fieldglass (Vattenfall's contractor
portal). Two candidate designs were sketched before the rewrite, neither
chosen: a Playwright-based submitter on a small server, or a browser
extension that fills the Fieldglass grid from the app. Don't build until
Vini picks one and sends a screenshot of the Fieldglass weekly grid.
