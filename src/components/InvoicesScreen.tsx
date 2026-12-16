import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/appContext';
import { fetchInvoices } from '../lib/data';
import { formatDate, today } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { errorMessage } from '../lib/supabase';
import type { Invoice } from '../lib/types';
import InvoiceDetail from './InvoiceDetail';
import NewInvoiceScreen from './NewInvoiceScreen';
import { Badge, Card, Empty, ErrorBox, Header, Spinner } from './ui';

export function invoiceTone(inv: Invoice): { label: string; tone: 'gray' | 'green' | 'amber' | 'red' | 'blue' } {
  if (inv.kind === 'credit_note') return { label: 'credit note', tone: 'gray' };
  if (inv.status === 'paid') return { label: 'paid', tone: 'green' };
  if (inv.due_date < today()) return { label: 'overdue', tone: 'red' };
  if (inv.status === 'sent') return { label: 'sent', tone: 'blue' };
  return { label: 'open', tone: 'amber' };
}

export default function InvoicesScreen() {
  const { company, clients } = useApp();
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'new' } | { kind: 'detail'; id: string }>({ kind: 'list' });

  const load = useCallback(async () => {
    setError(null);
    try {
      setInvoices(await fetchInvoices(company.id));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [company.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const clientName = (id: string) => clients.find((c) => c.id === id)?.name ?? invoices?.find((i) => i.client_id === id)?.client_snapshot.name ?? '—';

  const outstanding = useMemo(
    () => (invoices ?? []).filter((i) => i.kind === 'invoice' && i.status !== 'paid').reduce((s, i) => s + Number(i.total), 0),
    [invoices],
  );

  if (view.kind === 'new') {
    return (
      <NewInvoiceScreen
        onCancel={() => setView({ kind: 'list' })}
        onCreated={(id) => {
          void load();
          setView({ kind: 'detail', id });
        }}
      />
    );
  }
  if (view.kind === 'detail') {
    return (
      <InvoiceDetail
        id={view.id}
        onBack={() => {
          void load();
          setView({ kind: 'list' });
        }}
        onOpen={(id) => setView({ kind: 'detail', id })}
      />
    );
  }

  return (
    <div>
      <Header title="Invoices" right={<button className="text-sm font-semibold text-green-900" onClick={() => setView({ kind: 'new' })}>+ New</button>} />
      <div className="space-y-2 px-4">
        <ErrorBox message={error} />
        {invoices === null ? (
          <Spinner />
        ) : invoices.length === 0 ? (
          <Empty title="No invoices yet" body="Log some hours, then tap + New to turn them into an invoice." />
        ) : (
          <>
            {outstanding > 0 && (
              <div className="flex items-center justify-between rounded-2xl bg-green-900 px-4 py-3 text-white">
                <span className="text-sm">Outstanding</span>
                <span className="text-lg font-semibold tabular-nums">{formatMoney(outstanding, company.currency)}</span>
              </div>
            )}
            {invoices.map((inv) => {
              const t = invoiceTone(inv);
              return (
                <Card key={inv.id} onClick={() => setView({ kind: 'detail', id: inv.id })}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {inv.number} <span className="font-normal text-gray-500">· {clientName(inv.client_id)}</span>
                      </p>
                      <p className="text-sm text-gray-500">
                        {formatDate(inv.issue_date)}
                        {inv.kind === 'invoice' && inv.status !== 'paid' && <> · due {formatDate(inv.due_date)}</>}
                      </p>
                      <div className="mt-1"><Badge tone={t.tone}>{t.label}</Badge></div>
                    </div>
                    <span className={`shrink-0 font-semibold tabular-nums ${Number(inv.total) < 0 ? 'text-red-700' : ''}`}>{formatMoney(Number(inv.total), inv.currency)}</span>
                  </div>
                </Card>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
