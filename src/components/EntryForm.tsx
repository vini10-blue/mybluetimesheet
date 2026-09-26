import { useState } from 'react';
import { CUSTOMERS } from '../lib/customers';
import { formatDayLabel } from '../lib/dates';
import { formatHours, type EntryInput } from '../lib/timesheet';

interface EntryFormProps {
  mode: 'add' | 'edit';
  initial: EntryInput;
  onCancel: () => void;
  onSave: (input: EntryInput) => Promise<void>;
  onDelete?: () => Promise<void>;
}

const QUICK_HOURS = [4, 6, 8];

export function EntryForm({ mode, initial, onCancel, onSave, onDelete }: EntryFormProps) {
  const [date, setDate] = useState(initial.date);
  const [customer, setCustomer] = useState(initial.customer);
  const [hours, setHours] = useState(initial.hours ? formatHours(initial.hours) : '');
  const [description, setDescription] = useState(initial.description);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const customerOptions = CUSTOMERS.includes(customer) || !customer ? CUSTOMERS : [customer, ...CUSTOMERS];
  const parsedHours = Number(hours.replace(',', '.').trim());
  const hoursValid = Number.isFinite(parsedHours) && parsedHours > 0 && parsedHours <= 24;
  const canSave = hoursValid && !!date && !!customer && busy === null;

  async function handleSave() {
    if (!canSave) return;
    setBusy('save');
    setError(null);
    try {
      await onSave({
        date,
        customer,
        hours: Math.round(parsedHours * 100) / 100,
        description: description.trim(),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      setBusy(null);
    }
  }

  async function handleDelete() {
    if (!onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy('delete');
    setError(null);
    try {
      await onDelete();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete.');
      setBusy(null);
      setConfirmDelete(false);
    }
  }

  return (
    <main className="min-h-full flex flex-col">
      <header className="flex items-center justify-between gap-3 px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-4">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy !== null}
          className="text-sm font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
        >
          Cancel
        </button>
        <h1 className="text-base font-semibold text-slate-900">{mode === 'add' ? 'Log hours' : 'Edit entry'}</h1>
        <span className="w-12" aria-hidden />
      </header>

      <form
        className="flex-1 px-6 pb-8 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void handleSave();
        }}
      >
        <Field label="Date" hint={date ? formatDayLabel(date) : undefined}>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className={inputClass}
          />
        </Field>

        <Field label="Client">
          <select value={customer} onChange={(e) => setCustomer(e.target.value)} className={inputClass}>
            {customerOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Hours">
          <input
            type="text"
            inputMode="decimal"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            placeholder="8"
            autoFocus={mode === 'add'}
            className={`${inputClass} text-2xl font-semibold tabular-nums`}
          />
          <div className="mt-2 flex gap-2">
            {QUICK_HOURS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHours(String(h))}
                className={`rounded-full px-4 py-1.5 text-sm font-medium ring-1 transition active:scale-95 ${
                  parsedHours === h
                    ? 'bg-[#0b3b5e] text-white ring-[#0b3b5e]'
                    : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                {h} h
              </button>
            ))}
          </div>
          {hours && !hoursValid && (
            <p className="mt-1 text-xs text-rose-600">Enter a number between 0 and 24.</p>
          )}
        </Field>

        <Field label="Description" hint="optional">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="What did you work on?"
            className={inputClass}
          />
        </Field>

        {error && (
          <div className="rounded-lg bg-rose-50 ring-1 ring-rose-200 p-3">
            <p className="text-xs text-rose-700 whitespace-pre-wrap break-words">{error}</p>
          </div>
        )}

        <button
          type="submit"
          disabled={!canSave}
          className="w-full rounded-xl bg-[#0b3b5e] px-4 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-[#0a3452] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition"
        >
          {busy === 'save' ? 'Saving…' : mode === 'add' ? 'Save hours' : 'Save changes'}
        </button>

        {onDelete && (
          <button
            type="button"
            onClick={() => void handleDelete()}
            disabled={busy !== null}
            className={`w-full rounded-xl px-4 py-3 text-sm font-medium ring-1 transition active:scale-[0.98] disabled:opacity-50 ${
              confirmDelete
                ? 'bg-rose-600 text-white ring-rose-600'
                : 'bg-white text-rose-700 ring-rose-200 hover:bg-rose-50'
            }`}
          >
            {busy === 'delete' ? 'Deleting…' : confirmDelete ? 'Tap again to delete' : 'Delete entry'}
          </button>
        )}
      </form>
    </main>
  );
}

const inputClass =
  'w-full rounded-xl bg-white px-3.5 py-3 text-base text-slate-900 ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0b3b5e]';

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        {hint && <span className="text-xs text-slate-400">{hint}</span>}
      </span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}
