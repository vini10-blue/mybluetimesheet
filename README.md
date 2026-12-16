# MyBlueTimesheet

Phone-first PWA for logging hours and issuing invoices. Multi-company: each
person signs in with their email and sees only their own company's data.

- **Hours**: weekly view, quick-add per day, per client and optional project.
- **Clients**: address, VAT number, rate, payment term, PO reference, projects.
- **Invoices**: pick a client, tick the unbilled hours, add free lines, create.
  Gap-free numbering per company per year, PDF with a specification page,
  statuses open / sent / paid / overdue, credit notes for corrections.
- **Settings**: company details (KvK, BTW, IBAN, logo), invoice defaults,
  change email, sign out.

## Stack

- Vite + React 19 + Tailwind 4, installable PWA (`vite-plugin-pwa`).
- Supabase: Auth (magic link), Postgres with row-level security, Storage for
  PDFs and logos. All invoice logic lives in SQL functions
  (`supabase/migrations/0001_init.sql`).
- PDF rendered in the browser with `pdf-lib`, lazy-loaded.
- Hosting: Vercel (static). No server code.

## Setup (once)

1. Create a Supabase project (EU region). In the SQL editor, run
   `supabase/migrations/0001_init.sql`. It creates the tables, policies,
   functions and the two private storage buckets.
2. Supabase → Authentication → URL configuration: set Site URL to your Vercel
   URL and add `http://localhost:5174` to the redirect list.
   Authentication → Providers → Email: keep "Confirm email" off, set
   "OTP expiry" to 600 seconds. Authentication → Settings: keep
   "Secure email change" on.
3. Copy `.env.example` to `.env` and fill in the project URL and anon key.
4. `npm install && npm run dev`.
5. On Vercel, import the repo and add the same two variables under
   Environment Variables. Production deploys from `main`.

## Scripts

- `npm run dev` — local Vite on port 5174.
- `npm run typecheck` — `tsc -b --noEmit`.
- `npm run build` — typecheck + production build.

## Data model

```
companies ─┬─ company_members (user ↔ company, role)
           ├─ clients ─── projects
           ├─ time_entries (client, project?, date, hours, invoice_id?)
           ├─ invoices ─── invoice_lines
           └─ invoice_sequences (per year counter)
```

Rules enforced in the database, not the UI:

- A time entry on an invoice cannot be edited or deleted.
- An issued invoice cannot change amounts, number or client, and cannot be
  deleted. Only status, sent/paid dates and the PDF path may change.
- `create_invoice()` assigns the number, builds the lines, snapshots the
  company and client details, and locks the entries in one transaction.
- `create_credit_note()` issues a numbered reversal and releases the hours.
- Every table is protected by RLS via `is_member(company_id)`; writes need
  `is_editor` (owner or member, not viewer).

## Testing the schema locally

`supabase/tests/run.sh` creates a scratch database on a local Postgres,
stubs the Supabase `auth` and `storage` schemas, applies the migrations and
runs `schema_test.sql`: two companies, isolation, numbering, locking,
immutability and credit notes. Six guarded operations are expected to fail.
