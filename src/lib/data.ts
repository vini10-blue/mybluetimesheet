import { supabase } from './supabase';
import type { Client, Company, FreeLine, Invoice, InvoiceLine, Project, TimeEntry } from './types';

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

// ---------------------------------------------------------------- company
export async function fetchMyCompanies(): Promise<Company[]> {
  return unwrap(await supabase.from('companies').select('*').order('name'));
}

export async function createCompany(name: string): Promise<string> {
  return unwrap(await supabase.rpc('create_company', { p_name: name }));
}

export async function updateCompany(id: string, patch: Partial<Company>): Promise<void> {
  unwrap(await supabase.from('companies').update(patch).eq('id', id));
}

// ---------------------------------------------------------------- clients
export async function fetchClients(companyId: string, includeArchived = false): Promise<Client[]> {
  let q = supabase.from('clients').select('*').eq('company_id', companyId).order('name');
  if (!includeArchived) q = q.is('archived_at', null);
  return unwrap(await q);
}

export type ClientInput = Omit<Client, 'id' | 'company_id' | 'archived_at'>;

export async function createClient(companyId: string, input: ClientInput): Promise<Client> {
  return unwrap(await supabase.from('clients').insert({ ...input, company_id: companyId }).select().single());
}

export async function updateClient(id: string, patch: Partial<ClientInput> & { archived_at?: string | null }): Promise<void> {
  unwrap(await supabase.from('clients').update(patch).eq('id', id));
}

// ---------------------------------------------------------------- projects
export async function fetchProjects(companyId: string): Promise<Project[]> {
  return unwrap(await supabase.from('projects').select('*').eq('company_id', companyId).is('archived_at', null).order('name'));
}

export async function createProject(companyId: string, clientId: string, input: { name: string; hourly_rate: number | null; hour_budget: number | null }): Promise<Project> {
  return unwrap(await supabase.from('projects').insert({ ...input, company_id: companyId, client_id: clientId }).select().single());
}

export async function updateProject(id: string, patch: Partial<Pick<Project, 'name' | 'hourly_rate' | 'hour_budget' | 'archived_at'>>): Promise<void> {
  unwrap(await supabase.from('projects').update(patch).eq('id', id));
}

// ---------------------------------------------------------------- time entries
export async function fetchEntries(companyId: string, from: string, to: string): Promise<TimeEntry[]> {
  return unwrap(
    await supabase.from('time_entries').select('*').eq('company_id', companyId).gte('date', from).lte('date', to).order('date').order('created_at'),
  );
}

export async function fetchUnbilledEntries(companyId: string, clientId?: string): Promise<TimeEntry[]> {
  let q = supabase.from('time_entries').select('*').eq('company_id', companyId).is('invoice_id', null).eq('billable', true).order('date');
  if (clientId) q = q.eq('client_id', clientId);
  return unwrap(await q);
}

export async function fetchEntriesForInvoice(invoiceId: string): Promise<TimeEntry[]> {
  return unwrap(await supabase.from('time_entries').select('*').eq('invoice_id', invoiceId).order('date'));
}

export type EntryInput = Pick<TimeEntry, 'client_id' | 'project_id' | 'date' | 'hours' | 'description' | 'billable'>;

export async function createEntry(companyId: string, userId: string, input: EntryInput): Promise<TimeEntry> {
  return unwrap(await supabase.from('time_entries').insert({ ...input, company_id: companyId, user_id: userId }).select().single());
}

export async function updateEntry(id: string, patch: Partial<EntryInput>): Promise<void> {
  unwrap(await supabase.from('time_entries').update(patch).eq('id', id));
}

export async function deleteEntry(id: string): Promise<void> {
  unwrap(await supabase.from('time_entries').delete().eq('id', id));
}

// ---------------------------------------------------------------- invoices
export async function fetchInvoices(companyId: string): Promise<Invoice[]> {
  return unwrap(await supabase.from('invoices').select('*').eq('company_id', companyId).order('issue_date', { ascending: false }).order('number', { ascending: false }));
}

export async function fetchInvoice(id: string): Promise<Invoice> {
  return unwrap(await supabase.from('invoices').select('*').eq('id', id).single());
}

export async function fetchInvoiceLines(invoiceId: string): Promise<InvoiceLine[]> {
  return unwrap(await supabase.from('invoice_lines').select('*').eq('invoice_id', invoiceId).order('position'));
}

export async function createInvoice(args: {
  clientId: string;
  entryIds: string[];
  lines: FreeLine[];
  issueDate: string;
  periodFrom: string | null;
  periodTo: string | null;
  notes: string;
}): Promise<string> {
  return unwrap(
    await supabase.rpc('create_invoice', {
      p_client_id: args.clientId,
      p_entry_ids: args.entryIds,
      p_lines: args.lines,
      p_issue_date: args.issueDate,
      p_period_from: args.periodFrom,
      p_period_to: args.periodTo,
      p_notes: args.notes,
    }),
  );
}

export async function createCreditNote(invoiceId: string, reason: string): Promise<string> {
  return unwrap(await supabase.rpc('create_credit_note', { p_invoice_id: invoiceId, p_reason: reason }));
}

export async function setInvoiceStatus(id: string, status: Invoice['status']): Promise<void> {
  const patch: Partial<Invoice> = { status };
  if (status === 'sent') patch.sent_at = new Date().toISOString();
  if (status === 'paid') patch.paid_at = new Date().toISOString();
  if (status === 'open') { patch.sent_at = null; patch.paid_at = null; }
  unwrap(await supabase.from('invoices').update(patch).eq('id', id));
}

export async function setInvoicePdfPath(id: string, pdfPath: string): Promise<void> {
  unwrap(await supabase.from('invoices').update({ pdf_path: pdfPath }).eq('id', id));
}

// ---------------------------------------------------------------- storage
export async function uploadInvoicePdf(companyId: string, invoiceId: string, bytes: Uint8Array): Promise<string> {
  const path = `${companyId}/${invoiceId}.pdf`;
  const { error } = await supabase.storage.from('invoices').upload(path, bytes, { contentType: 'application/pdf', upsert: true });
  if (error) throw error;
  return path;
}

export async function downloadInvoicePdf(path: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from('invoices').download(path);
  if (error) throw error;
  return data;
}

export async function uploadLogo(companyId: string, file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() === 'jpg' ? 'jpg' : file.type === 'image/jpeg' ? 'jpg' : 'png';
  const path = `${companyId}/logo.${ext}`;
  const { error } = await supabase.storage.from('logos').upload(path, file, { contentType: file.type, upsert: true });
  if (error) throw error;
  return path;
}

export async function downloadLogo(path: string): Promise<Blob | null> {
  const { data, error } = await supabase.storage.from('logos').download(path);
  if (error) return null;
  return data;
}

// ---------------------------------------------------------------- backups
export interface BackupRun {
  id: string;
  ran_at: string;
  ok: boolean;
  companies: number;
  rows: number;
  bytes: number;
  emails_sent: number;
  error: string | null;
}

export async function fetchLatestBackupRun(): Promise<BackupRun | null> {
  const { data, error } = await supabase.from('backup_runs').select('*').order('ran_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export interface BackupFile {
  name: string; // YYYY-MM-DD.json
  size: number;
}

export async function listBackups(companyId: string): Promise<BackupFile[]> {
  const { data, error } = await supabase.storage.from('backups').list(companyId, { limit: 400, sortBy: { column: 'name', order: 'desc' } });
  if (error) throw error;
  return (data ?? [])
    .filter((f) => f.name.endsWith('.json'))
    .map((f) => ({ name: f.name, size: Number((f.metadata as { size?: number } | null)?.size ?? 0) }));
}

export async function downloadBackup(companyId: string, name: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from('backups').download(`${companyId}/${name}`);
  if (error) throw error;
  return data;
}
