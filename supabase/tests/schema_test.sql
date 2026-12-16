\set ON_ERROR_STOP on
grant all on all tables in schema public to authenticated;
grant all on all tables in schema storage to authenticated;
grant execute on all functions in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
insert into auth.users values ('11111111-1111-1111-1111-111111111111','vini@example.com'), ('22222222-2222-2222-2222-222222222222','her@example.com');

-- Act as Vini
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111', false);
select public.create_company('Blue Lagoon') as c1 \gset
update public.companies set default_hourly_rate = 100, kvk='123', vat_number='NL001' where id = :'c1';
insert into public.clients (company_id, name, hourly_rate) values (:'c1', 'Vattenfall', 120) returning id as cl1 \gset
insert into public.projects (company_id, client_id, name) values (:'c1', :'cl1', 'Rollout') returning id as p1 \gset
insert into public.time_entries (company_id, client_id, project_id, user_id, date, hours, description)
  values (:'c1', :'cl1', :'p1', '11111111-1111-1111-1111-111111111111', '2026-12-01', 8, 'work'),
         (:'c1', :'cl1', :'p1', '11111111-1111-1111-1111-111111111111', '2026-12-02', 4.5, 'more'),
         (:'c1', :'cl1', null,  '11111111-1111-1111-1111-111111111111', '2026-12-03', 2, 'call');

-- Act as her
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222', false);
select public.create_company('Her Co') as c2 \gset
insert into public.clients (company_id, name) values (:'c2', 'Her client') returning id as cl2 \gset
\echo 'Isolation: she should see 1 company, 1 client, 0 entries'
select (select count(*) from public.companies) companies, (select count(*) from public.clients) clients, (select count(*) from public.time_entries) entries;
\echo 'Isolation: she cannot insert into his company (expect error)'
\set ON_ERROR_STOP off
insert into public.clients (company_id, name) values (:'c1', 'Sneaky');
\set ON_ERROR_STOP on

-- Back to Vini: create invoice
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111', false);
select array_agg(id) as ids from public.time_entries where invoice_id is null \gset
select public.create_invoice(:'cl1', :'ids'::uuid[], '[{"description":"Train tickets","quantity":1,"unit":"item","unit_price":45.50}]'::jsonb, '2026-12-15', '2026-12-01', '2026-12-31', 'Thanks') as inv1 \gset
select number, issue_date, due_date, subtotal, vat_rate, vat_amount, total, status from public.invoices where id = :'inv1';
select position, description, quantity, unit, unit_price, amount from public.invoice_lines where invoice_id = :'inv1' order by position;
\echo 'All 3 entries now locked:'
select count(*) filter (where invoice_id is not null) locked from public.time_entries;
\echo 'Editing a locked entry fails (expect error):'
\set ON_ERROR_STOP off
update public.time_entries set hours = 1 where invoice_id = :'inv1';
delete from public.time_entries where invoice_id = :'inv1';
\echo 'Changing invoice total fails (expect error):'
update public.invoices set total = 1 where id = :'inv1';
\echo 'Re-invoicing same entries fails (expect error):'
select public.create_invoice(:'cl1', :'ids'::uuid[]);
\set ON_ERROR_STOP on
\echo 'Status update allowed:'
update public.invoices set status='sent', sent_at=now() where id = :'inv1' returning number, status;
\echo 'Second invoice gets next number; her first invoice is independent:'
insert into public.time_entries (company_id, client_id, user_id, date, hours) values (:'c1', :'cl1', '11111111-1111-1111-1111-111111111111', '2026-12-10', 3) returning id as e4 \gset
select public.create_invoice(:'cl1', array[:'e4']::uuid[]) as inv2 \gset
select number from public.invoices where id = :'inv2';
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222', false);
insert into public.time_entries (company_id, client_id, user_id, date, hours) values (:'c2', :'cl2', '22222222-2222-2222-2222-222222222222', '2026-12-10', 3) returning id as e5 \gset
select public.create_invoice(:'cl2', array[:'e5']::uuid[]) as inv3 \gset
select number, total from public.invoices where id = :'inv3';
\echo 'She cannot credit his invoice (expect error):'
\set ON_ERROR_STOP off
select public.create_credit_note(:'inv1');
\set ON_ERROR_STOP on
\echo 'He credits invoice 1; hours released:'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111', false);
select public.create_credit_note(:'inv1', 'Wrong rate') as cn \gset
select number, kind, total, notes from public.invoices where id = :'cn';
select count(*) released from public.time_entries where invoice_id is null and company_id = :'c1';
