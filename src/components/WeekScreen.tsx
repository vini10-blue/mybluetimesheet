import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/appContext';
import { fetchEntries, fetchUnbilledEntries } from '../lib/data';
import { addDays, dayName, formatDate, isoWeekNumber, shortDate, today, weekDays, weekStart } from '../lib/dates';
import { formatHours, formatMoney } from '../lib/money';
import { errorMessage } from '../lib/supabase';
import type { TimeEntry } from '../lib/types';
import EntrySheet from './EntrySheet';
import { Badge, Button, Card, Empty, ErrorBox, Header, Spinner } from './ui';

export default function WeekScreen() {
  const { company, clients, projects } = useApp();
  const [start, setStart] = useState(() => weekStart(today()));
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  const [unbilled, setUnbilled] = useState<TimeEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ mode: 'new'; date: string } | { mode: 'edit'; entry: TimeEntry } | null>(null);

  const days = useMemo(() => weekDays(start), [start]);
  const clientName = useCallback((id: string) => clients.find((c) => c.id === id)?.name ?? 'Unknown client', [clients]);
  const projectName = useCallback((id: string | null) => (id ? projects.find((p) => p.id === id)?.name ?? null : null), [projects]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [e, u] = await Promise.all([fetchEntries(company.id, start, addDays(start, 6)), fetchUnbilledEntries(company.id)]);
      setEntries(e);
      setUnbilled(u);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [company.id, start]);

  useEffect(() => {
    setEntries(null);
    void load();
  }, [load]);

  const weekTotal = (entries ?? []).reduce((s, e) => s + Number(e.hours), 0);

  // Unbilled value per client, using the same rate fallback the invoice uses.
  const unbilledByClient = useMemo(() => {
    const map = new Map<string, { hours: number; amount: number }>();
    for (const e of unbilled) {
      const p = e.project_id ? projects.find((x) => x.id === e.project_id) : undefined;
      const c = clients.find((x) => x.id === e.client_id);
      const rate = p?.hourly_rate ?? c?.hourly_rate ?? company.default_hourly_rate;
      const cur = map.get(e.client_id) ?? { hours: 0, amount: 0 };
      cur.hours += Number(e.hours);
      cur.amount += Number(e.hours) * Number(rate);
      map.set(e.client_id, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].amount - a[1].amount);
  }, [unbilled, clients, projects, company.default_hourly_rate]);

  const isThisWeek = start === weekStart(today());

  return (
    <div>
      <Header
        title={
          <span>
            Week {isoWeekNumber(start)} <span className="text-sm font-normal text-gray-500">{shortDate(start)} – {shortDate(addDays(start, 6))}</span>
          </span>
        }
        left={<button className="px-2 py-1 text-xl text-green-900" onClick={() => setStart(addDays(start, -7))} aria-label="Previous week">‹</button>}
        right={
          <>
            {!isThisWeek && (
              <button className="mr-1 text-xs text-green-900" onClick={() => setStart(weekStart(today()))}>Today</button>
            )}
            <button className="px-2 py-1 text-xl text-green-900" onClick={() => setStart(addDays(start, 7))} aria-label="Next week">›</button>
          </>
        }
      />

      <div className="space-y-3 px-4">
        <ErrorBox message={error} />

        {clients.length === 0 && <Empty title="Add a client first" body="Go to Clients and add the company you work for. Then come back here to log hours." />}

        {entries === null ? (
          <Spinner />
        ) : (
          days.map((d) => {
            const dayEntries = entries.filter((e) => e.date === d);
            const total = dayEntries.reduce((s, e) => s + Number(e.hours), 0);
            const isToday = d === today();
            return (
              <section key={d}>
                <div className="mb-1 flex items-baseline justify-between px-1">
                  <h2 className={`text-sm font-semibold ${isToday ? 'text-green-900' : 'text-gray-700'}`}>
                    {dayName(d)} {shortDate(d)} {isToday && <Badge tone="green">today</Badge>}
                  </h2>
                  <span className="text-sm text-gray-500">{total > 0 ? formatHours(total) : ''}</span>
                </div>
                <div className="space-y-2">
                  {dayEntries.map((e) => (
                    <Card key={e.id} onClick={() => setSheet({ mode: 'edit', entry: e })}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{clientName(e.client_id)}</p>
                          <p className="truncate text-sm text-gray-600">
                            {projectName(e.project_id) && <span className="text-gray-900">{projectName(e.project_id)} · </span>}
                            {e.description || <span className="text-gray-400">no description</span>}
                          </p>
                          <div className="mt-1 flex gap-1">
                            {!e.billable && <Badge>not billable</Badge>}
                            {e.invoice_id && <Badge tone="blue">invoiced</Badge>}
                          </div>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums">{formatHours(Number(e.hours))}</span>
                      </div>
                    </Card>
                  ))}
                  <button
                    onClick={() => setSheet({ mode: 'new', date: d })}
                    disabled={clients.length === 0}
                    className="w-full rounded-2xl border border-dashed border-gray-300 py-2 text-sm text-green-900 disabled:opacity-40"
                  >
                    + Add hours
                  </button>
                </div>
              </section>
            );
          })
        )}

        <div className="flex items-center justify-between rounded-2xl bg-green-900 px-4 py-3 text-white">
          <span className="text-sm">Week total</span>
          <span className="text-lg font-semibold tabular-nums">{formatHours(weekTotal)}</span>
        </div>

        {unbilledByClient.length > 0 && (
          <section className="pt-2">
            <h2 className="mb-1 px-1 text-sm font-semibold text-gray-700">Unbilled</h2>
            <Card>
              <ul className="divide-y divide-gray-100">
                {unbilledByClient.map(([cid, v]) => (
                  <li key={cid} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                    <span className="truncate">{clientName(cid)}</span>
                    <span className="shrink-0 text-right text-sm">
                      <span className="font-semibold tabular-nums">{formatMoney(v.amount, company.currency)}</span>
                      <span className="block text-xs text-gray-500">{formatHours(v.hours)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <p className="mt-1 px-1 text-xs text-gray-500">Oldest unbilled entry: {formatDate(unbilled[0]?.date)}</p>
          </section>
        )}
      </div>

      {sheet && (
        <EntrySheet
          initial={sheet.mode === 'edit' ? sheet.entry : { date: sheet.date }}
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            void load();
          }}
        />
      )}

      {clients.length > 0 && entries !== null && (
        <Button className="fixed bottom-20 right-4 z-10 h-14 w-14 rounded-full p-0 text-3xl shadow-lg" onClick={() => setSheet({ mode: 'new', date: days.includes(today()) ? today() : start })} aria-label="Add hours">
          +
        </Button>
      )}
    </div>
  );
}
