-- Daily backups: a private bucket with one JSON file per company per day,
-- written by the Vercel cron (service role, bypasses RLS). Members can list
-- and download their own company's files from Settings.

insert into storage.buckets (id, name, public) values ('backups', 'backups', false)
  on conflict (id) do nothing;

create policy "members read own backups" on storage.objects for select
  using (bucket_id = 'backups' and public.is_member(((storage.foldername(name))[1])::uuid));
-- No insert/update/delete policies: only the service role writes backups.

-- One row per cron run, so the app can show "last backup: …" and warn when it stops.
create table public.backup_runs (
  id          uuid primary key default gen_random_uuid(),
  ran_at      timestamptz not null default now(),
  ok          boolean not null,
  companies   int not null default 0,
  rows        int not null default 0,
  bytes       bigint not null default 0,
  emails_sent int not null default 0,
  error       text
);
create index on public.backup_runs (ran_at desc);

alter table public.backup_runs enable row level security;
-- Any signed-in user may read the run log (it holds counts only, no data).
create policy "signed-in read backup runs" on public.backup_runs for select
  using (auth.uid() is not null);
-- Inserts only via service role.
