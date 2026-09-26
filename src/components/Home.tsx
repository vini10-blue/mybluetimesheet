import { useMsal } from '@azure/msal-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { lastCustomer, rememberCustomer } from '../lib/customers';
import { addDays, formatDayLabel, mondayOf, todayISO, weekDates } from '../lib/dates';
import { graphErrorToMessage, type GraphContext } from '../lib/graph';
import { TIMESHEET_YEAR } from '../lib/paths';
import {
  addEntry,
  deleteEntry,
  formatHours,
  loadEntries,
  updateEntry,
  type EntryInput,
  type TimeEntry,
} from '../lib/timesheet';
import { EntryForm } from './EntryForm';
import { Logo } from './Logo';
import { VersionFooter } from './VersionFooter';
import { WeekCard } from './WeekCard';

type Phase = { kind: 'home' } | { kind: 'add'; date: string } | { kind: 'edit'; entry: TimeEntry };

export function Home() {
  const { instance } = useMsal();
  const account = instance.getActiveAccount() ?? instance.getAllAccounts()[0];
  const ctx = useMemo<GraphContext | null>(
    () => (account ? { msal: instance, account } : null),
    [instance, account],
  );

  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [monday, setMonday] = useState(() => mondayOf(todayISO()));
  const [phase, setPhase] = useState<Phase>({ kind: 'home' });
  const [toast, setToast] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!ctx) return;
    setLoadError(null);
    try {
      setEntries(await loadEntries(ctx));
    } catch (e) {
      setLoadError(graphErrorToMessage(e, 'Could not load the timesheet.'));
      setEntries((prev) => prev ?? []);
    }
  }, [ctx]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!ctx) return null;

  const weekSet = new Set(weekDates(monday));
  const weekEntries = (entries ?? [])
    .filter((e) => weekSet.has(e.date))
    .sort((a, b) => (a.date === b.date ? b.index - a.index : b.date.localeCompare(a.date)));

  async function handleAdd(input: EntryInput) {
    await addEntry(ctx!, input);
    rememberCustomer(input.customer);
    setMonday(mondayOf(input.date));
    setPhase({ kind: 'home' });
    setToast(`Saved ${formatHours(input.hours)} h on ${formatDayLabel(input.date)}`);
    void refresh();
  }

  async function handleUpdate(original: TimeEntry, input: EntryInput) {
    await updateEntry(ctx!, original, input);
    rememberCustomer(input.customer);
    setMonday(mondayOf(input.date));
    setPhase({ kind: 'home' });
    setToast('Entry updated');
    void refresh();
  }

  async function handleDelete(original: TimeEntry) {
    await deleteEntry(ctx!, original);
    setPhase({ kind: 'home' });
    setToast('Entry deleted');
    void refresh();
  }

  if (phase.kind === 'add') {
    return (
      <EntryForm
        mode="add"
        initial={{ date: phase.date, customer: lastCustomer(), hours: 0, description: '' }}
        onCancel={() => setPhase({ kind: 'home' })}
        onSave={handleAdd}
      />
    );
  }

  if (phase.kind === 'edit') {
    const entry = phase.entry;
    return (
      <EntryForm
        mode="edit"
        initial={entry}
        onCancel={() => setPhase({ kind: 'home' })}
        onSave={(input) => handleUpdate(entry, input)}
        onDelete={() => handleDelete(entry)}
      />
    );
  }

  return (
    <main className="min-h-full flex flex-col">
      <header className="flex items-center justify-between gap-3 px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-5">
        <div className="flex items-center gap-2.5">
          <Logo size={32} />
          <div>
            <h1 className="text-lg font-semibold leading-tight text-slate-900">Timesheet {TIMESHEET_YEAR}</h1>
            <p className="text-xs text-slate-500">{account.name ?? account.username}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void instance.logoutRedirect({ account })}
          className="text-xs font-medium text-slate-500 hover:text-slate-900"
        >
          Sign out
        </button>
      </header>

      <div className="flex-1 px-6 space-y-5">
        <WeekCard
          monday={monday}
          entries={entries ?? []}
          onPrev={() => setMonday(addDays(monday, -7))}
          onNext={() => setMonday(addDays(monday, 7))}
          onToday={() => setMonday(mondayOf(todayISO()))}
          onPickDay={(iso) => setPhase({ kind: 'add', date: iso })}
        />

        <button
          type="button"
          onClick={() => setPhase({ kind: 'add', date: todayISO() })}
          className="w-full rounded-xl bg-[#0b3b5e] px-4 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-[#0a3452] active:scale-[0.98] transition"
        >
          Log hours for today
        </button>

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">This week's entries</h2>
            <button
              type="button"
              onClick={() => {
                setEntries(null);
                void refresh();
              }}
              className="text-xs font-medium text-[#0b3b5e] hover:underline"
            >
              Refresh
            </button>
          </div>

          {loadError && (
            <div className="mt-3 rounded-lg bg-rose-50 ring-1 ring-rose-200 p-3">
              <p className="text-xs text-rose-700 whitespace-pre-wrap break-words">{loadError}</p>
            </div>
          )}

          {entries === null ? (
            <p className="mt-3 text-sm text-slate-400">Loading…</p>
          ) : weekEntries.length === 0 ? (
            <p className="mt-3 rounded-2xl bg-white ring-1 ring-slate-200 p-5 text-center text-sm text-slate-500">
              No hours logged this week yet. Tap a day above to add some.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              {weekEntries.map((e) => (
                <li key={`${e.index}-${e.date}`}>
                  <button
                    type="button"
                    onClick={() => setPhase({ kind: 'edit', entry: e })}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50 active:bg-slate-100 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900">{formatDayLabel(e.date)}</p>
                      <p className="truncate text-xs text-slate-500">
                        {e.customer}
                        {e.description && <span> · {e.description}</span>}
                      </p>
                    </div>
                    <span className="shrink-0 text-base font-semibold tabular-nums text-slate-900">
                      {formatHours(e.hours)} <span className="text-xs font-normal text-slate-500">h</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[calc(env(safe-area-inset-bottom)+16px)]">
          <div className="rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-lg [animation:toast-in_.2s_ease-out]">
            {toast}
          </div>
        </div>
      )}

      <VersionFooter />
    </main>
  );
}
