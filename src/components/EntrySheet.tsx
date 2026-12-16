import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../lib/appContext';
import { createEntry, deleteEntry, updateEntry } from '../lib/data';
import { errorMessage } from '../lib/supabase';
import type { TimeEntry } from '../lib/types';
import { Button, ErrorBox, Field, Input, Select, Sheet, Textarea, parseNum } from './ui';

const LAST_CLIENT_KEY = 'timesheet:last-client';

type Props = {
  initial: TimeEntry | { date: string };
  onClose: () => void;
  onSaved: () => void;
};

const QUICK_HOURS = [0.5, 1, 2, 4, 8];

export default function EntrySheet({ initial, onClose, onSaved }: Props) {
  const { company, userId, clients, projects } = useApp();
  const editing = 'id' in initial ? initial : null;
  const locked = Boolean(editing?.invoice_id);

  const [date, setDate] = useState(initial.date);
  const [clientId, setClientId] = useState(editing?.client_id ?? localStorage.getItem(LAST_CLIENT_KEY) ?? clients[0]?.id ?? '');
  const [projectId, setProjectId] = useState(editing?.project_id ?? '');
  const [hours, setHours] = useState(editing ? String(editing.hours) : '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [billable, setBillable] = useState(editing?.billable ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientProjects = useMemo(() => projects.filter((p) => p.client_id === clientId), [projects, clientId]);
  const activeClients = useMemo(() => {
    // Keep the current client selectable even if it was archived after the entry was made.
    if (editing && !clients.some((c) => c.id === editing.client_id)) return clients;
    return clients;
  }, [clients, editing]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const h = parseNum(hours);
    if (h === null || h <= 0 || h > 24) {
      setError('Enter hours between 0 and 24, e.g. 7,5');
      return;
    }
    if (!clientId) {
      setError('Pick a client');
      return;
    }
    setBusy(true);
    setError(null);
    const input = { date, client_id: clientId, project_id: projectId || null, hours: h, description: description.trim(), billable };
    try {
      if (editing) await updateEntry(editing.id, input);
      else await createEntry(company.id, userId, input);
      localStorage.setItem(LAST_CLIENT_KEY, clientId);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing || !confirm('Delete these hours?')) return;
    setBusy(true);
    try {
      await deleteEntry(editing.id);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Sheet title={editing ? 'Edit hours' : 'Add hours'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {locked && <ErrorBox message="These hours are on an invoice and can no longer be changed." />}
        <fieldset disabled={locked || busy} className="space-y-4">
          <Field label="Date">
            <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Client">
            <Select
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setProjectId('');
              }}
            >
              {activeClients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
          {clientProjects.length > 0 && (
            <Field label="Project" hint="Optional. Sets the rate and groups hours on the invoice.">
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">No project</option>
                {clientProjects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Hours">
            <Input type="text" inputMode="decimal" required placeholder="e.g. 7,5" value={hours} onChange={(e) => setHours(e.target.value)} />
            <div className="mt-2 flex gap-2">
              {QUICK_HOURS.map((q) => (
                <button type="button" key={q} onClick={() => setHours(String(q))} className={`flex-1 rounded-lg border py-1.5 text-sm ${parseNum(hours) === q ? 'border-green-900 bg-green-50 text-green-900' : 'border-gray-300 text-gray-700'}`}>
                  {q}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Description">
            <Textarea placeholder="What did you work on?" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <label className="flex items-center gap-3">
            <input type="checkbox" className="h-5 w-5 accent-green-900" checked={billable} onChange={(e) => setBillable(e.target.checked)} />
            <span className="text-sm">Billable</span>
          </label>
        </fieldset>
        <ErrorBox message={error} />
        {!locked && (
          <div className="flex gap-2">
            {editing && (
              <Button type="button" variant="danger" onClick={remove} disabled={busy}>Delete</Button>
            )}
            <Button type="submit" className="flex-1" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
          </div>
        )}
      </form>
    </Sheet>
  );
}
