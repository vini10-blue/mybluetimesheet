-- Timesheet app: initial schema.
-- Multi-company from day one: every business table carries company_id and is
-- protected by row-level security through is_member(company_id).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Companies and membership
-- ---------------------------------------------------------------------------
create table public.companies (
  id                     uuid primary key default gen_random_uuid(),
  name                   text not null,
  address_line1          text not null default '',
  postcode               text not null default '',
  city                   text not null default '',
  country                text not null default 'NL',
  kvk                    text not null default '',
  vat_number             text not null default '',
  iban                   text not null default '',
  email                  text not null default '',
  phone                  text not null default '',
  logo_path              text,
  currency               text not null default 'EUR',
  default_hourly_rate    numeric(10,2) not null default 0,
  default_vat_rate       numeric(5,2)  not null default 21,
  payment_term_days      int           not null default 30,
  -- "{YYYY}-" + zero-padded counter, e.g. 2026-001. Counter resets per year.
  invoice_number_prefix  text not null default '{YYYY}-',
  invoice_number_padding int  not null default 3,
  invoice_footer         text not null default '',
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create table public.company_members (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'owner' check (role in ('owner', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index on public.company_members (user_id);

-- True when the signed-in user belongs to the company. SECURITY DEFINER so it
-- can read company_members without recursing into that table's own policy.
create or replace function public.is_member(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.company_members m
    where m.company_id = p_company_id and m.user_id = auth.uid()
  );
$$;

create or replace function public.is_editor(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.company_members m
    where m.company_id = p_company_id and m.user_id = auth.uid()
      and m.role in ('owner', 'member')
  );
$$;

-- Create a company and make the caller its owner, in one transaction.
create or replace function public.create_company(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  insert into public.companies (name) values (trim(p_name)) returning id into v_id;
  insert into public.company_members (company_id, user_id, role) values (v_id, auth.uid(), 'owner');
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Clients and projects
-- ---------------------------------------------------------------------------
create table public.clients (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies(id) on delete cascade,
  name              text not null,
  contact_name      text not null default '',
  email             text not null default '',
  phone             text not null default '',
  address_line1     text not null default '',
  postcode          text not null default '',
  city              text not null default '',
  country           text not null default 'NL',
  vat_number        text not null default '',
  hourly_rate       numeric(10,2),
  payment_term_days int,
  -- null = company default. 0 for reverse-charge (BTW verlegd) EU clients.
  vat_rate          numeric(5,2),
  reference         text not null default '',
  notes             text not null default '',
  archived_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index on public.clients (company_id);

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  client_id   uuid not null references public.clients(id) on delete cascade,
  name        text not null,
  hourly_rate numeric(10,2),
  hour_budget numeric(8,2),
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on public.projects (company_id, client_id);

-- ---------------------------------------------------------------------------
-- Invoices (declared before time_entries, which reference them)
-- ---------------------------------------------------------------------------
create table public.invoices (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies(id) on delete cascade,
  client_id          uuid not null references public.clients(id) on delete restrict,
  kind               text not null default 'invoice' check (kind in ('invoice', 'credit_note')),
  credits_invoice_id uuid references public.invoices(id),
  number             text not null,
  issue_date         date not null,
  due_date           date not null,
  period_from        date,
  period_to          date,
  -- open: created, not yet sent. sent: emailed to client. paid: money received.
  -- Overdue is derived in the app from due_date + status.
  status             text not null default 'open' check (status in ('open', 'sent', 'paid')),
  currency           text not null default 'EUR',
  subtotal           numeric(12,2) not null,
  vat_rate           numeric(5,2)  not null,
  vat_amount         numeric(12,2) not null,
  total              numeric(12,2) not null,
  notes              text not null default '',
  pdf_path           text,
  sent_at            timestamptz,
  paid_at            timestamptz,
  -- What the invoice said on the day it was issued; never changes afterwards.
  company_snapshot   jsonb not null,
  client_snapshot    jsonb not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (company_id, number)
);
create index on public.invoices (company_id, issue_date desc);

create table public.invoice_lines (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references public.invoices(id) on delete cascade,
  company_id  uuid not null references public.companies(id) on delete cascade,
  position    int  not null,
  description text not null,
  quantity    numeric(10,2) not null,
  unit        text not null default 'hour' check (unit in ('hour', 'item')),
  unit_price  numeric(10,2) not null,
  amount      numeric(12,2) not null
);
create index on public.invoice_lines (invoice_id);

-- Per-company, per-year counter. The row lock taken by the upsert in
-- next_invoice_number() is what makes numbering gap-free under concurrency.
create table public.invoice_sequences (
  company_id  uuid not null references public.companies(id) on delete cascade,
  year        int  not null,
  last_number int  not null default 0,
  primary key (company_id, year)
);

-- ---------------------------------------------------------------------------
-- Time entries
-- ---------------------------------------------------------------------------
create table public.time_entries (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  client_id   uuid not null references public.clients(id) on delete restrict,
  project_id  uuid references public.projects(id) on delete set null,
  user_id     uuid not null references auth.users(id) on delete cascade,
  date        date not null,
  hours       numeric(6,2) not null check (hours > 0 and hours <= 24),
  description text not null default '',
  billable    boolean not null default true,
  invoice_id  uuid references public.invoices(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on public.time_entries (company_id, date desc);
create index on public.time_entries (company_id, client_id) where invoice_id is null;
create index on public.time_entries (invoice_id);

-- ---------------------------------------------------------------------------
-- Triggers: updated_at, and lock invoiced entries
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger companies_updated_at    before update on public.companies    for each row execute function public.set_updated_at();
create trigger clients_updated_at      before update on public.clients      for each row execute function public.set_updated_at();
create trigger projects_updated_at     before update on public.projects     for each row execute function public.set_updated_at();
create trigger invoices_updated_at     before update on public.invoices     for each row execute function public.set_updated_at();
create trigger time_entries_updated_at before update on public.time_entries for each row execute function public.set_updated_at();

-- An entry that is on an invoice cannot change or disappear. Only the
-- invoicing functions (which set app.invoicing for the transaction) may touch it.
create or replace function public.guard_invoiced_entry()
returns trigger language plpgsql as $$
begin
  if old.invoice_id is not null and coalesce(current_setting('app.invoicing', true), '') <> '1' then
    raise exception 'This entry is on invoice and can no longer be changed'
      using errcode = 'check_violation';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger time_entries_guard before update or delete on public.time_entries
  for each row execute function public.guard_invoiced_entry();

-- Invoices themselves are immutable except for status bookkeeping and the PDF path.
create or replace function public.guard_invoice_update()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.invoicing', true), '') = '1' then
    return new;
  end if;
  if new.number <> old.number or new.total <> old.total or new.subtotal <> old.subtotal
     or new.vat_amount <> old.vat_amount or new.client_id <> old.client_id
     or new.issue_date <> old.issue_date or new.kind <> old.kind
     or new.company_snapshot <> old.company_snapshot or new.client_snapshot <> old.client_snapshot then
    raise exception 'Issued invoices cannot be changed; create a credit note instead'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger invoices_guard before update on public.invoices
  for each row execute function public.guard_invoice_update();

create or replace function public.block_delete()
returns trigger language plpgsql as $$
begin
  raise exception 'Issued invoices cannot be deleted; create a credit note instead'
    using errcode = 'check_violation';
end;
$$;

create trigger invoices_no_delete before delete on public.invoices
  for each row execute function public.block_delete();
create trigger invoice_lines_no_delete before delete on public.invoice_lines
  for each row execute function public.block_delete();

-- ---------------------------------------------------------------------------
-- Invoice numbering and creation
-- ---------------------------------------------------------------------------
create or replace function public.next_invoice_number(p_company_id uuid, p_issue_date date)
returns text
language plpgsql
as $$
declare
  v_year    int := extract(year from p_issue_date)::int;
  v_n       int;
  v_prefix  text;
  v_padding int;
begin
  select invoice_number_prefix, invoice_number_padding
    into v_prefix, v_padding
    from public.companies where id = p_company_id;

  insert into public.invoice_sequences (company_id, year, last_number)
    values (p_company_id, v_year, 1)
    on conflict (company_id, year) do update
      set last_number = public.invoice_sequences.last_number + 1
    returning last_number into v_n;

  return replace(replace(v_prefix, '{YYYY}', v_year::text), '{YY}', right(v_year::text, 2))
         || lpad(v_n::text, v_padding, '0');
end;
$$;

-- Create an invoice from a set of time entries plus optional free lines.
-- p_lines: jsonb array of {description, quantity, unit, unit_price}.
-- Hours are grouped into one line per (project, rate). Everything happens in
-- one transaction: number, lines, locking the entries.
create or replace function public.create_invoice(
  p_client_id   uuid,
  p_entry_ids   uuid[],
  p_lines       jsonb default '[]'::jsonb,
  p_issue_date  date  default current_date,
  p_period_from date  default null,
  p_period_to   date  default null,
  p_notes       text  default ''
)
returns uuid
language plpgsql
as $$
declare
  v_company     public.companies%rowtype;
  v_client      public.clients%rowtype;
  v_invoice_id  uuid;
  v_number      text;
  v_due         date;
  v_pos         int := 0;
  v_subtotal    numeric(12,2) := 0;
  v_vat         numeric(12,2);
  v_rate        numeric(5,2);
  r             record;
  l             jsonb;
begin
  select * into v_client from public.clients where id = p_client_id;
  if not found then
    raise exception 'client not found';
  end if;
  if not public.is_editor(v_client.company_id) then
    raise exception 'not allowed';
  end if;
  select * into v_company from public.companies where id = v_client.company_id;

  -- Every entry must belong to this client, this company, and be unbilled + billable.
  if exists (
    select 1 from public.time_entries e
    where e.id = any(p_entry_ids)
      and (e.client_id <> p_client_id or e.company_id <> v_company.id
           or e.invoice_id is not null or not e.billable)
  ) then
    raise exception 'Some hours are already invoiced or belong to another client';
  end if;

  perform set_config('app.invoicing', '1', true);

  v_number := public.next_invoice_number(v_company.id, p_issue_date);
  v_due    := p_issue_date + coalesce(v_client.payment_term_days, v_company.payment_term_days);
  v_rate   := coalesce(v_client.vat_rate, v_company.default_vat_rate);

  insert into public.invoices (
    company_id, client_id, number, issue_date, due_date, period_from, period_to,
    currency, subtotal, vat_rate, vat_amount, total, notes,
    company_snapshot, client_snapshot
  ) values (
    v_company.id, p_client_id, v_number, p_issue_date, v_due, p_period_from, p_period_to,
    v_company.currency, 0, v_rate, 0, 0, coalesce(p_notes, ''),
    to_jsonb(v_company) - 'logo_path' - 'created_at' - 'updated_at',
    to_jsonb(v_client) - 'notes' - 'created_at' - 'updated_at' - 'archived_at'
  ) returning id into v_invoice_id;

  -- Hour lines: one per (project, effective rate).
  for r in
    select
      coalesce(p.name, 'Hours') as project_name,
      coalesce(p.hourly_rate, v_client.hourly_rate, v_company.default_hourly_rate) as rate,
      sum(e.hours) as hours,
      min(e.date) as from_date,
      max(e.date) as to_date
    from public.time_entries e
    left join public.projects p on p.id = e.project_id
    where e.id = any(p_entry_ids)
    group by 1, 2
    order by 1, 2
  loop
    v_pos := v_pos + 1;
    insert into public.invoice_lines (invoice_id, company_id, position, description, quantity, unit, unit_price, amount)
    values (
      v_invoice_id, v_company.id, v_pos,
      r.project_name || ' (' || to_char(r.from_date, 'DD-MM-YYYY') || ' – ' || to_char(r.to_date, 'DD-MM-YYYY') || ')',
      r.hours, 'hour', r.rate, round(r.hours * r.rate, 2)
    );
    v_subtotal := v_subtotal + round(r.hours * r.rate, 2);
  end loop;

  -- Free lines (travel, fixed fee, ...).
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb))
  loop
    v_pos := v_pos + 1;
    insert into public.invoice_lines (invoice_id, company_id, position, description, quantity, unit, unit_price, amount)
    values (
      v_invoice_id, v_company.id, v_pos,
      l->>'description',
      (l->>'quantity')::numeric,
      coalesce(l->>'unit', 'item'),
      (l->>'unit_price')::numeric,
      round((l->>'quantity')::numeric * (l->>'unit_price')::numeric, 2)
    );
    v_subtotal := v_subtotal + round((l->>'quantity')::numeric * (l->>'unit_price')::numeric, 2);
  end loop;

  if v_pos = 0 then
    raise exception 'An invoice needs at least one line';
  end if;

  v_vat := round(v_subtotal * v_rate / 100, 2);
  update public.invoices
    set subtotal = v_subtotal, vat_amount = v_vat, total = v_subtotal + v_vat
    where id = v_invoice_id;

  update public.time_entries set invoice_id = v_invoice_id where id = any(p_entry_ids);

  return v_invoice_id;
end;
$$;

-- Credit note: a new numbered document that reverses an invoice in full and
-- releases its hours so they can be invoiced again.
create or replace function public.create_credit_note(p_invoice_id uuid, p_reason text default '')
returns uuid
language plpgsql
as $$
declare
  v_inv  public.invoices%rowtype;
  v_id   uuid;
  v_num  text;
  r      record;
begin
  select * into v_inv from public.invoices where id = p_invoice_id;
  if not found then
    raise exception 'invoice not found';
  end if;
  if not public.is_editor(v_inv.company_id) then
    raise exception 'not allowed';
  end if;
  if v_inv.kind <> 'invoice' then
    raise exception 'Only invoices can be credited';
  end if;
  if exists (select 1 from public.invoices where credits_invoice_id = p_invoice_id) then
    raise exception 'This invoice already has a credit note';
  end if;

  perform set_config('app.invoicing', '1', true);
  v_num := public.next_invoice_number(v_inv.company_id, current_date);

  insert into public.invoices (
    company_id, client_id, kind, credits_invoice_id, number, issue_date, due_date,
    period_from, period_to, status, currency, subtotal, vat_rate, vat_amount, total, notes,
    company_snapshot, client_snapshot
  ) values (
    v_inv.company_id, v_inv.client_id, 'credit_note', p_invoice_id, v_num, current_date, current_date,
    v_inv.period_from, v_inv.period_to, 'open', v_inv.currency,
    -v_inv.subtotal, v_inv.vat_rate, -v_inv.vat_amount, -v_inv.total,
    'Credit note for invoice ' || v_inv.number || case when p_reason <> '' then '. ' || p_reason else '' end,
    v_inv.company_snapshot, v_inv.client_snapshot
  ) returning id into v_id;

  for r in select * from public.invoice_lines where invoice_id = p_invoice_id order by position loop
    insert into public.invoice_lines (invoice_id, company_id, position, description, quantity, unit, unit_price, amount)
    values (v_id, r.company_id, r.position, r.description, -r.quantity, r.unit, r.unit_price, -r.amount);
  end loop;

  update public.time_entries set invoice_id = null where invoice_id = p_invoice_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.companies         enable row level security;
alter table public.company_members   enable row level security;
alter table public.clients           enable row level security;
alter table public.projects          enable row level security;
alter table public.time_entries      enable row level security;
alter table public.invoices          enable row level security;
alter table public.invoice_lines     enable row level security;
alter table public.invoice_sequences enable row level security;

create policy "members read company"   on public.companies for select using (public.is_member(id));
create policy "owners update company"  on public.companies for update using (public.is_editor(id)) with check (public.is_editor(id));
-- Inserts go through create_company(); no direct insert policy.

create policy "see own memberships"    on public.company_members for select using (user_id = auth.uid() or public.is_member(company_id));

create policy "members read clients"   on public.clients for select using (public.is_member(company_id));
create policy "editors write clients"  on public.clients for insert with check (public.is_editor(company_id));
create policy "editors update clients" on public.clients for update using (public.is_editor(company_id)) with check (public.is_editor(company_id));
create policy "editors delete clients" on public.clients for delete using (public.is_editor(company_id));

create policy "members read projects"   on public.projects for select using (public.is_member(company_id));
create policy "editors write projects"  on public.projects for insert with check (public.is_editor(company_id));
create policy "editors update projects" on public.projects for update using (public.is_editor(company_id)) with check (public.is_editor(company_id));
create policy "editors delete projects" on public.projects for delete using (public.is_editor(company_id));

create policy "members read entries"   on public.time_entries for select using (public.is_member(company_id));
create policy "editors write entries"  on public.time_entries for insert with check (public.is_editor(company_id) and user_id = auth.uid());
create policy "editors update entries" on public.time_entries for update using (public.is_editor(company_id)) with check (public.is_editor(company_id));
create policy "editors delete entries" on public.time_entries for delete using (public.is_editor(company_id));

create policy "members read invoices"   on public.invoices for select using (public.is_member(company_id));
create policy "editors write invoices"  on public.invoices for insert with check (public.is_editor(company_id));
create policy "editors update invoices" on public.invoices for update using (public.is_editor(company_id)) with check (public.is_editor(company_id));

create policy "members read lines"  on public.invoice_lines for select using (public.is_member(company_id));
create policy "editors write lines" on public.invoice_lines for insert with check (public.is_editor(company_id));

create policy "editors use sequences" on public.invoice_sequences for all using (public.is_editor(company_id)) with check (public.is_editor(company_id));

-- ---------------------------------------------------------------------------
-- Storage: invoice PDFs and logos, both private, keyed by company id folder.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('invoices', 'invoices', false)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('logos', 'logos', false)
  on conflict (id) do nothing;

create policy "members read company files" on storage.objects for select
  using (bucket_id in ('invoices', 'logos') and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "editors write company files" on storage.objects for insert
  with check (bucket_id in ('invoices', 'logos') and public.is_editor(((storage.foldername(name))[1])::uuid));
create policy "editors update company files" on storage.objects for update
  using (bucket_id in ('invoices', 'logos') and public.is_editor(((storage.foldername(name))[1])::uuid));
create policy "editors delete company files" on storage.objects for delete
  using (bucket_id in ('invoices', 'logos') and public.is_editor(((storage.foldername(name))[1])::uuid));
