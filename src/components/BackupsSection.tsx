import { useEffect, useState } from 'react';
import { useApp } from '../lib/appContext';
import { downloadBackup, fetchLatestBackupRun, listBackups, type BackupFile, type BackupRun } from '../lib/data';
import { formatDate } from '../lib/dates';
import { errorMessage } from '../lib/supabase';
import { Badge, Button, ErrorBox } from './ui';

const STALE_AFTER_HOURS = 36;

/** Shows the last cron run and this company's backup files, with download. */
export default function BackupsSection() {
  const { company } = useApp();
  const [run, setRun] = useState<BackupRun | null | undefined>(undefined);
  const [files, setFiles] = useState<BackupFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchLatestBackupRun(), listBackups(company.id)])
      .then(([r, f]) => {
        setRun(r);
        setFiles(f);
      })
      .catch((err) => {
        setError(errorMessage(err));
        setRun(null);
      });
  }, [company.id]);

  async function download(name: string) {
    setBusy(name);
    try {
      const blob = await downloadBackup(company.id, name);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mybluetimesheet-${company.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${name}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const ageHours = run ? (Date.now() - new Date(run.ran_at).getTime()) / 3_600_000 : null;
  const stale = ageHours !== null && ageHours > STALE_AFTER_HOURS;
  const visible = showAll ? files : files.slice(0, 5);

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Backups</h2>
        {run === undefined ? null : run === null ? (
          <Badge tone="amber">never ran</Badge>
        ) : !run.ok ? (
          <Badge tone="red">last run failed</Badge>
        ) : stale ? (
          <Badge tone="red">stale</Badge>
        ) : (
          <Badge tone="green">ok</Badge>
        )}
      </div>

      {run === null && !error && (
        <p className="text-sm text-amber-800">
          The daily backup has not run yet. It runs on Vercel at 03:17 UTC once the server-side keys are set (see README).
        </p>
      )}
      {run && (
        <p className="text-sm text-gray-600">
          Last run {formatDate(run.ran_at.slice(0, 10))} at {run.ran_at.slice(11, 16)} UTC:{' '}
          {run.ok ? (
            <>
              {run.companies} compan{run.companies === 1 ? 'y' : 'ies'}, {run.rows} rows, {(run.bytes / 1024).toFixed(0)} KB
              {run.emails_sent > 0 && <>, {run.emails_sent} email{run.emails_sent > 1 ? 's' : ''} sent</>}.
            </>
          ) : (
            <span className="text-red-700">failed: {run.error}</span>
          )}
          {stale && run.ok && <span className="block text-red-700">That is more than {STALE_AFTER_HOURS} hours ago. Check the cron on Vercel.</span>}
        </p>
      )}
      <ErrorBox message={error} />

      {files.length > 0 && (
        <ul className="divide-y divide-gray-100 text-sm">
          {visible.map((f) => (
            <li key={f.name} className="flex items-center justify-between py-1.5">
              <span>
                {formatDate(f.name.slice(0, 10))} <span className="text-gray-400">· {(f.size / 1024).toFixed(0)} KB</span>
              </span>
              <Button type="button" variant="ghost" className="px-2 py-1 text-sm" onClick={() => download(f.name)} disabled={busy !== null}>
                {busy === f.name ? '…' : 'Download'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {files.length > 5 && (
        <button type="button" className="text-sm text-green-900" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer' : `Show all ${files.length}`}
        </button>
      )}
      <p className="text-xs text-gray-500">
        One JSON file per day with all your clients, hours and invoices. Daily files are kept 60 days, the 1st of each month forever. Download one now and then and keep it somewhere of your own.
      </p>
    </section>
  );
}
