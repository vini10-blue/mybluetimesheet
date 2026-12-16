import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/appContext';
import { createInvoice, fetchUnbilledEntries } from '../lib/data';
import { addDays, formatDate, monthEnd, monthStart, today } from '../lib/dates';
import { formatHours, formatMoney, round2 } from '../lib/money';
import { errorMessage } from '../lib/supabase';
import type { FreeLine, TimeEntry } from '../lib/types';
import { Badge, Button, Card, Empty, ErrorBox, Field, Header, Input, Select, Spinner, Textarea, parseNum } from './ui';

type Props = { onCancel: () => void; onCreated: (id: string) => void };

export default function NewInvoiceScreen({ onCancel, onCreated }: Props) {
  const { company, clients, projects } = useApp();
  const [clientId, setClientId] = useState('');
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [issueDate, setIssueDate] = useState(today());
  const [freeLines, setFreeLines] = useState<FreeLine[]>([]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const client = clients.find((c) => c.id === clientId);

  useEffect(() => {
    if (!clientId) {
      setEntries(null);
      return;
    }
    setEntries(null);
    fetchUnbilledEntries(company.id, clientId)
      .then((e) => {
        setEntries(e);
        setSelected(new Set(e.map((x) => x.id)));
      })
      .catch((err) => setError(errorMessage(err)));
  }, [clientId, company.id]);

  const rateFor = (e: TimeEntry) => {
    const p = e.project_id ? projects.find((x) => x.id === e.project_id) : undefined;
    return Number(p?.hourly_rate ?? client?.hourly_rate ?? company.default_hourly_rate);
  };

  const sel = useMemo(() => (entries ?? []).filter((e) => selected.has(e.id)), [entries, selected]);
  const hoursTotal = sel.reduce((s, e) => s + Number(e.hours), 0);
  const hoursAmount = sel.reduce((s, e) => s + Number(e.hours) * rateFor(e), 0);
  const freeAmount = freeLines.reduce((s, l) => s + l.quantity * l.unit_price, 0);
  const subtotal = round2(hoursAmount + freeAmount);
  const vatRate = Number(client?.vat_rate ?? company.default_vat_rate);
  const vat = round2((subtotal * vatRate) / 100);
  const total = round2(subtotal + vat);
  const periodFrom = sel.length ? sel[0].date : null;
  const periodTo = sel.length ? sel[sel.length - 1].date : null;
  const dueDate = addDays(issueDate, client?.payment_term_days ?? company.payment_term_days);

  function selectMonth(iso: string) {
    if (!entries) return;
    const from = monthStart(iso), to = monthEnd(iso);
    setSelected(new Set(entries.filter((e) => e.date >= from && e.date <= to).map((e) => e.id)));
  }

  const months = useMemo(() => {
    const set = new Set((entries ?? []).map((e) => e.date.slice(0, 7)));
    return [...set].sort();
  }, [entries]);

  async function submit() {
    if (!client) return;
    if (sel.length === 0 && freeLines.length === 0) {
      setError('Select hours or add a line first');
      return;
    }
    if (!company.kvk || !company.vat_number || !company.iban) {
      if (!confirm('Your company details are incomplete (KvK, BTW number or IBAN missing). A Dutch invoice must show these. Create the invoice anyway?')) return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = await createInvoice({
        clientId: client.id,
        entryIds: sel.map((e) => e.id),
        lines: freeLines.filter((l) => l.description.trim() && l.quantity && Number.isFinite(l.unit_price)),
        issueDate,
        periodFrom,
        periodTo,
        notes: notes.trim(),
      });
      onCreated(id);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div>
      <Header title="New invoice" left={<button className="text-sm text-green-900" onClick={onCancel}>Cancel</button>} />
      <div className="space-y-4 px-4">
        <Field label="Client">
          <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Choose a client…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>

        {clientId && entries === null && <Spinner label="Loading unbilled hours…" />}

        {entries && (
          <>
            <section>
              <div className="mb-1 flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold text-gray-700">Unbilled hours</h2>
                {entries.length > 0 && (
                  <div className="flex gap-2 text-xs">
                    <button className="text-green-900" onClick={() => setSelected(new Set(entries.map((e) => e.id)))}>All</button>
                    <button className="text-green-900" onClick={() => setSelected(new Set())}>None</button>
                  </div>
                )}
              </div>
              {months.length > 1 && (
                <div className="mb-2 flex flex-wrap gap-1">
                  {months.map((m) => (
                    <button key={m} className="rounded-full border border-gray-300 px-2 py-0.5 text-xs" onClick={() => selectMonth(m + '-01')}>
                      {formatDate(m + '-01').slice(3)}
                    </button>
                  ))}
                </div>
              )}
              {entries.length === 0 ? (
                <Empty title="No unbilled hours for this client" body="You can still add free lines below, e.g. a fixed fee." />
              ) : (
                <Card className="p-0">
                  <ul className="divide-y divide-gray-100">
                    {entries.map((e) => {
                      const on = selected.has(e.id);
                      const p = e.project_id ? projects.find((x) => x.id === e.project_id) : undefined;
                      return (
                        <li key={e.id}>
                          <label className="flex items-center gap-3 px-3 py-2">
                            <input
                              type="checkbox"
                              className="h-5 w-5 accent-green-900"
                              checked={on}
                              onChange={() => {
                                const n = new Set(selected);
                                if (on) n.delete(e.id);
                                else n.add(e.id);
                                setSelected(n);
                              }}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm">
                                {formatDate(e.date)} {p && <span className="text-gray-500">· {p.name}</span>}
                              </span>
                              <span className="block truncate text-xs text-gray-500">{e.description || '—'}</span>
                            </span>
                            <span className="text-right text-sm">
                              <span className="block font-medium tabular-nums">{formatHours(Number(e.hours))}</span>
                              <span className="block text-xs text-gray-500">€{rateFor(e)}/h</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              )}
            </section>

            <section>
              <h2 className="mb-1 px-1 text-sm font-semibold text-gray-700">Extra lines</h2>
              <div className="space-y-2">
                {freeLines.map((l, i) => (
                  <FreeLineRow key={i} line={l} onChange={(nl) => setFreeLines(freeLines.map((x, j) => (j === i ? nl : x)))} onRemove={() => setFreeLines(freeLines.filter((_, j) => j !== i))} />
                ))}
                <button className="w-full rounded-2xl border border-dashed border-gray-300 py-2 text-sm text-green-900" onClick={() => setFreeLines([...freeLines, { description: '', quantity: 1, unit: 'item', unit_price: 0 }])}>
                  + Add line (travel, fixed fee, …)
                </button>
              </div>
            </section>

            <section className="grid grid-cols-2 gap-3">
              <Field label="Invoice date"><Input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></Field>
              <Field label="Due date" hint={`${client?.payment_term_days ?? company.payment_term_days} days`}><Input value={formatDate(dueDate)} readOnly /></Field>
            </section>
            <Field label="Note on invoice" hint="Optional. Printed under the payment line."><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>

            <Card>
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between"><dt className="text-gray-500">Hours</dt><dd className="tabular-nums">{formatHours(hoursTotal)} · {formatMoney(hoursAmount, company.currency)}</dd></div>
                {freeLines.length > 0 && <div className="flex justify-between"><dt className="text-gray-500">Extra lines</dt><dd className="tabular-nums">{formatMoney(freeAmount, company.currency)}</dd></div>}
                <div className="flex justify-between"><dt className="text-gray-500">Subtotal</dt><dd className="tabular-nums">{formatMoney(subtotal, company.currency)}</dd></div>
                <div className="flex justify-between"><dt className="text-gray-500">VAT {vatRate}% {vatRate === 0 && <Badge tone="amber">reverse-charged</Badge>}</dt><dd className="tabular-nums">{formatMoney(vat, company.currency)}</dd></div>
                <div className="flex justify-between border-t border-gray-200 pt-1 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatMoney(total, company.currency)}</dd></div>
              </dl>
              {periodFrom && <p className="mt-2 text-xs text-gray-500">Period {formatDate(periodFrom)} – {formatDate(periodTo)}</p>}
            </Card>

            <ErrorBox message={error} />
            <p className="text-xs text-gray-500">Creating assigns the next invoice number and locks the selected hours. The invoice cannot be edited afterwards, only credited.</p>
            <Button className="w-full" onClick={submit} disabled={busy || (sel.length === 0 && freeLines.length === 0)}>
              {busy ? 'Creating…' : `Create invoice for ${formatMoney(total, company.currency)}`}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function FreeLineRow({ line, onChange, onRemove }: { line: FreeLine; onChange: (l: FreeLine) => void; onRemove: () => void }) {
  const [qty, setQty] = useState(String(line.quantity));
  const [price, setPrice] = useState(line.unit_price ? String(line.unit_price) : '');
  return (
    <Card className="space-y-2">
      <Input placeholder="Description, e.g. Train tickets Amsterdam–Utrecht" value={line.description} onChange={(e) => onChange({ ...line, description: e.target.value })} />
      <div className="flex gap-2">
        <Input inputMode="decimal" placeholder="Qty" value={qty} onChange={(e) => { setQty(e.target.value); onChange({ ...line, quantity: parseNum(e.target.value) ?? 0 }); }} />
        <Select value={line.unit} onChange={(e) => onChange({ ...line, unit: e.target.value as 'hour' | 'item' })}>
          <option value="item">item</option>
          <option value="hour">hour</option>
        </Select>
        <Input inputMode="decimal" placeholder="Price" value={price} onChange={(e) => { setPrice(e.target.value); onChange({ ...line, unit_price: parseNum(e.target.value) ?? 0 }); }} />
        <button className="px-2 text-gray-400" onClick={onRemove} aria-label="Remove line">✕</button>
      </div>
    </Card>
  );
}
