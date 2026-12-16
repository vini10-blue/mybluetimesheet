import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../lib/appContext';
import {
  createCreditNote,
  downloadInvoicePdf,
  downloadLogo,
  fetchEntriesForInvoice,
  fetchInvoice,
  fetchInvoiceLines,
  setInvoicePdfPath,
  setInvoiceStatus,
  uploadInvoicePdf,
} from '../lib/data';
import { formatDate } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { errorMessage } from '../lib/supabase';
import type { Invoice, InvoiceLine, TimeEntry } from '../lib/types';
import { invoiceTone } from './InvoicesScreen';
import { Badge, Button, Card, ErrorBox, Header, Sheet, Spinner, Textarea } from './ui';

type Props = { id: string; onBack: () => void; onOpen: (id: string) => void };

export default function InvoiceDetail({ id, onBack, onOpen }: Props) {
  const { company, projects } = useApp();
  const [inv, setInv] = useState<Invoice | null>(null);
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [creditSheet, setCreditSheet] = useState(false);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [i, l, e] = await Promise.all([fetchInvoice(id), fetchInvoiceLines(id), fetchEntriesForInvoice(id)]);
      setInv(i);
      setLines(l);
      setEntries(e);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Returns PDF bytes, rendering and storing them on first use. */
  async function ensurePdf(): Promise<Blob> {
    if (!inv) throw new Error('not loaded');
    if (inv.pdf_path) {
      try {
        return await downloadInvoicePdf(inv.pdf_path);
      } catch {
        /* fall through and re-render */
      }
    }
    let logo: { bytes: ArrayBuffer; type: 'png' | 'jpg' } | null = null;
    if (company.logo_path) {
      const b = await downloadLogo(company.logo_path);
      if (b) logo = { bytes: await b.arrayBuffer(), type: company.logo_path.endsWith('.jpg') ? 'jpg' : 'png' };
    }
    const projectNames = Object.fromEntries(projects.map((p) => [p.id, p.name]));
    // pdf-lib is ~300 KB; only load it when someone actually opens a PDF.
    const { renderInvoicePdf } = await import('../lib/invoicePdf');
    const bytes = await renderInvoicePdf({ invoice: inv, lines, entries, projectNames, logo });
    const path = await uploadInvoicePdf(company.id, inv.id, bytes);
    await setInvoicePdfPath(inv.id, path);
    setInv({ ...inv, pdf_path: path });
    return new Blob([bytes as BlobPart], { type: 'application/pdf' });
  }

  async function openPdf(mode: 'view' | 'share') {
    if (!inv) return;
    setBusy(mode);
    setError(null);
    try {
      const blob = await ensurePdf();
      const name = `${inv.kind === 'credit_note' ? 'Creditnota' : 'Factuur'} ${inv.number} - ${inv.client_snapshot.name}.pdf`;
      const file = new File([blob], name, { type: 'application/pdf' });
      if (mode === 'share' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.target = '_blank';
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function setStatus(status: Invoice['status']) {
    if (!inv) return;
    setBusy(status);
    try {
      await setInvoiceStatus(inv.id, status);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function credit() {
    if (!inv) return;
    setBusy('credit');
    try {
      const cnId = await createCreditNote(inv.id, reason.trim());
      setCreditSheet(false);
      onOpen(cnId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (!inv) {
    return (
      <div>
        <Header title="Invoice" left={<button className="text-sm text-green-900" onClick={onBack}>‹ Back</button>} />
        <div className="px-4"><ErrorBox message={error} />{!error && <Spinner />}</div>
      </div>
    );
  }

  const t = invoiceTone(inv);
  const isCredit = inv.kind === 'credit_note';

  return (
    <div>
      <Header title={inv.number} left={<button className="text-sm text-green-900" onClick={onBack}>‹ Back</button>} />
      <div className="space-y-3 px-4">
        <Card>
          <div className="flex items-start justify-between">
            <div>
              <p className="text-lg font-semibold">{inv.client_snapshot.name}</p>
              <p className="text-sm text-gray-500">{isCredit ? 'Credit note' : 'Invoice'} · {formatDate(inv.issue_date)}</p>
              {!isCredit && <p className="text-sm text-gray-500">Due {formatDate(inv.due_date)}</p>}
              {inv.period_from && <p className="text-sm text-gray-500">Period {formatDate(inv.period_from)} – {formatDate(inv.period_to)}</p>}
            </div>
            <Badge tone={t.tone}>{t.label}</Badge>
          </div>
          <div className="mt-3 border-t border-gray-100 pt-3">
            {lines.map((l) => (
              <div key={l.id} className="flex justify-between py-1 text-sm">
                <span className="min-w-0 flex-1 truncate pr-2">{l.description}</span>
                <span className="shrink-0 text-gray-500">{Number(l.quantity)} {l.unit === 'hour' ? 'h' : '×'} {formatMoney(Number(l.unit_price), inv.currency)}</span>
                <span className="w-24 shrink-0 text-right tabular-nums">{formatMoney(Number(l.amount), inv.currency)}</span>
              </div>
            ))}
            <div className="mt-2 space-y-0.5 border-t border-gray-100 pt-2 text-sm">
              <div className="flex justify-between text-gray-500"><span>Subtotal</span><span className="tabular-nums">{formatMoney(Number(inv.subtotal), inv.currency)}</span></div>
              <div className="flex justify-between text-gray-500"><span>VAT {Number(inv.vat_rate)}%</span><span className="tabular-nums">{formatMoney(Number(inv.vat_amount), inv.currency)}</span></div>
              <div className="flex justify-between text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatMoney(Number(inv.total), inv.currency)}</span></div>
            </div>
          </div>
          {inv.notes && <p className="mt-3 text-sm text-gray-600">{inv.notes}</p>}
        </Card>

        <ErrorBox message={error} />

        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => openPdf('view')} disabled={busy !== null}>{busy === 'view' ? 'Preparing…' : 'Open PDF'}</Button>
          <Button onClick={() => openPdf('share')} disabled={busy !== null}>{busy === 'share' ? 'Preparing…' : 'Share / send'}</Button>
        </div>

        {!isCredit && (
          <Card>
            <p className="mb-2 text-sm font-semibold">Status</p>
            <div className="flex flex-wrap gap-2">
              {inv.status !== 'sent' && inv.status !== 'paid' && <Button variant="secondary" onClick={() => setStatus('sent')} disabled={busy !== null}>Mark as sent</Button>}
              {inv.status !== 'paid' && <Button onClick={() => setStatus('paid')} disabled={busy !== null}>Mark as paid</Button>}
              {inv.status === 'paid' && <Button variant="secondary" onClick={() => setStatus('sent')} disabled={busy !== null}>Undo paid</Button>}
            </div>
            <p className="mt-2 text-xs text-gray-500">
              {inv.sent_at && <>Sent {formatDate(inv.sent_at.slice(0, 10))}. </>}
              {inv.paid_at && <>Paid {formatDate(inv.paid_at.slice(0, 10))}.</>}
            </p>
          </Card>
        )}

        {!isCredit && (
          <Card>
            <p className="text-sm font-semibold">Something wrong?</p>
            <p className="mt-1 text-xs text-gray-500">Issued invoices can't be edited. A credit note reverses this one in full and releases the hours so you can invoice them again.</p>
            <Button variant="secondary" className="mt-2" onClick={() => setCreditSheet(true)} disabled={busy !== null}>Create credit note</Button>
          </Card>
        )}
        {isCredit && inv.credits_invoice_id && (
          <Button variant="ghost" className="w-full" onClick={() => onOpen(inv.credits_invoice_id!)}>View the credited invoice</Button>
        )}

        {entries.length > 0 && (
          <Card>
            <p className="mb-1 text-sm font-semibold">Hours on this invoice</p>
            <ul className="divide-y divide-gray-100 text-sm">
              {entries.map((e) => (
                <li key={e.id} className="flex justify-between py-1">
                  <span className="truncate pr-2">{formatDate(e.date)} <span className="text-gray-500">{e.description}</span></span>
                  <span className="shrink-0 tabular-nums">{Number(e.hours)} h</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      {creditSheet && (
        <Sheet title={`Credit note for ${inv.number}`} onClose={() => setCreditSheet(false)}>
          <p className="mb-3 text-sm text-gray-600">This creates a numbered credit note for {formatMoney(Number(inv.total), inv.currency)} and frees the hours. Send both documents to the client.</p>
          <Textarea placeholder="Reason (optional, printed on the credit note)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button variant="danger" className="mt-3 w-full" onClick={credit} disabled={busy !== null}>{busy === 'credit' ? 'Creating…' : 'Create credit note'}</Button>
        </Sheet>
      )}
    </div>
  );
}
