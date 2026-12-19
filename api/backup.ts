import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Daily backup, triggered by the Vercel cron in vercel.json.
 *
 * For every company: export all its rows to one JSON file in the private
 * `backups` bucket (backups/<company_id>/<YYYY-MM-DD>.json), prune old files,
 * and record the run in `backup_runs` so Settings can show it. The query
 * traffic also keeps a free-tier Supabase project from pausing.
 *
 * On Mondays, if RESEND_API_KEY and BACKUP_FROM_EMAIL are set, each company
 * with an email address gets its file mailed as an attachment.
 *
 * Env (Vercel → Settings → Environment Variables, server-side only):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET,
 *   optional RESEND_API_KEY, BACKUP_FROM_EMAIL.
 */

export const config = { maxDuration: 60 };

const TABLES = ['clients', 'projects', 'time_entries', 'invoices', 'invoice_lines', 'invoice_sequences'] as const;
const KEEP_DAILY_DAYS = 60; // older files are deleted unless they are from the 1st of a month

type Row = Record<string, unknown>;

export interface BackupSummary {
  ok: boolean;
  companies: number;
  rows: number;
  bytes: number;
  emails_sent: number;
  error?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ error: 'unauthorized' });
    return;
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    res.status(500).json({ error: 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set' });
    return;
  }
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const summary = await runBackup(admin, new Date(), {
    resendKey: process.env.RESEND_API_KEY,
    fromEmail: process.env.BACKUP_FROM_EMAIL,
  });
  res.status(summary.ok ? 200 : 500).json(summary);
}

export async function runBackup(
  admin: SupabaseClient,
  now: Date,
  mail: { resendKey?: string; fromEmail?: string },
): Promise<BackupSummary> {
  const summary: BackupSummary = { ok: true, companies: 0, rows: 0, bytes: 0, emails_sent: 0 };
  const day = now.toISOString().slice(0, 10);
  const isMonday = now.getUTCDay() === 1;

  try {
    const { data: companies, error } = await admin.from('companies').select('*').order('name');
    if (error) throw error;

    for (const company of (companies ?? []) as Row[]) {
      const companyId = String(company.id);
      const dump: Record<string, unknown> = {
        exported_at: now.toISOString(),
        format: 'mybluetimesheet-backup-v1',
        company,
        members: [],
      };
      const { data: members } = await admin.from('company_members').select('user_id, role').eq('company_id', companyId);
      dump.members = members ?? [];

      let rowCount = 0;
      for (const t of TABLES) {
        const rows = await fetchAll(admin, t, companyId);
        dump[t] = rows;
        rowCount += rows.length;
      }

      const json = JSON.stringify(dump, null, 1);
      const bytes = Buffer.byteLength(json);
      const path = `${companyId}/${day}.json`;
      const up = await admin.storage.from('backups').upload(path, Buffer.from(json), { contentType: 'application/json', upsert: true });
      if (up.error) throw up.error;

      await prune(admin, companyId, now);

      summary.companies += 1;
      summary.rows += rowCount;
      summary.bytes += bytes;

      const to = typeof company.email === 'string' ? company.email.trim() : '';
      if (isMonday && mail.resendKey && mail.fromEmail && to) {
        const sent = await sendMail(mail.resendKey, mail.fromEmail, to, {
          subject: `MyBlueTimesheet weekly backup – ${String(company.name)} – ${day}`,
          text: [
            `Weekly backup of ${String(company.name)} from MyBlueTimesheet.`,
            '',
            `Rows: ${rowCount}. Size: ${(bytes / 1024).toFixed(1)} KB. File: ${day}.json (attached).`,
            '',
            'Keep this email. It is a complete copy of your clients, hours and invoices as of today.',
            'Invoice PDFs are not included; they are regenerated from this data when needed.',
          ].join('\n'),
          filename: `mybluetimesheet-${slug(String(company.name))}-${day}.json`,
          content: json,
        });
        if (sent) summary.emails_sent += 1;
      }
    }
  } catch (err) {
    summary.ok = false;
    summary.error = err instanceof Error ? err.message : String(err);
  }

  // Record the run even when it failed; Settings reads the latest row.
  const { error: logError } = await admin.from('backup_runs').insert({
    ran_at: now.toISOString(),
    ok: summary.ok,
    companies: summary.companies,
    rows: summary.rows,
    bytes: summary.bytes,
    emails_sent: summary.emails_sent,
    error: summary.error ?? null,
  });
  if (logError && summary.ok) {
    summary.ok = false;
    summary.error = `backup written but run log failed: ${logError.message}`;
  }
  return summary;
}

/** Pages through a table so a big company never hits PostgREST's row cap. */
async function fetchAll(admin: SupabaseClient, table: string, companyId: string): Promise<Row[]> {
  const out: Row[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await admin.from(table).select('*').eq('company_id', companyId).order('id').range(from, from + page - 1);
    if (error) throw error;
    out.push(...((data ?? []) as Row[]));
    if (!data || data.length < page) break;
  }
  return out;
}

/** Keep every daily file for KEEP_DAILY_DAYS, plus the 1st of each month forever. */
async function prune(admin: SupabaseClient, companyId: string, now: Date): Promise<void> {
  const { data: files } = await admin.storage.from('backups').list(companyId, { limit: 1000 });
  if (!files) return;
  const cutoff = new Date(now.getTime() - KEEP_DAILY_DAYS * 86400000).toISOString().slice(0, 10);
  const doomed = files
    .map((f) => f.name)
    .filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))
    .filter((n) => n.slice(0, 10) < cutoff && !n.endsWith('-01.json'))
    .map((n) => `${companyId}/${n}`);
  if (doomed.length) await admin.storage.from('backups').remove(doomed);
}

async function sendMail(
  apiKey: string,
  from: string,
  to: string,
  msg: { subject: string; text: string; filename: string; content: string },
): Promise<boolean> {
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        subject: msg.subject,
        text: msg.text,
        attachments: [{ filename: msg.filename, content: Buffer.from(msg.content).toString('base64') }],
      }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'company';
}
