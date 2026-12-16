import { useEffect, useState } from 'react';
import { useApp } from '../lib/appContext';
import { fetchClients } from '../lib/data';
import { errorMessage } from '../lib/supabase';
import type { Client } from '../lib/types';
import ClientForm from './ClientForm';
import { Badge, Card, Empty, ErrorBox, Header } from './ui';

export default function ClientsScreen() {
  const { company, clients, projects, reload } = useApp();
  const [showArchived, setShowArchived] = useState(false);
  const [archived, setArchived] = useState<Client[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ client: Client | null } | null>(null);

  useEffect(() => {
    if (!showArchived) return;
    fetchClients(company.id, true)
      .then((all) => setArchived(all.filter((c) => c.archived_at)))
      .catch((err) => setError(errorMessage(err)));
  }, [showArchived, company.id, clients]);

  const list = showArchived ? [...clients, ...archived] : clients;

  return (
    <div>
      <Header title="Clients" right={<button className="text-sm font-semibold text-green-900" onClick={() => setForm({ client: null })}>+ Add</button>} />
      <div className="space-y-2 px-4">
        <ErrorBox message={error} />
        {list.length === 0 && <Empty title="No clients yet" body="Add the companies you invoice. Each client has its own rate, address and VAT number." />}
        {list.map((c) => {
          const n = projects.filter((p) => p.client_id === c.id).length;
          return (
            <Card key={c.id} onClick={() => setForm({ client: c })}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{c.name}</p>
                  <p className="truncate text-sm text-gray-500">
                    {[c.contact_name, c.city].filter(Boolean).join(' · ') || 'No details yet'}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {c.hourly_rate != null && <Badge tone="green">€{Number(c.hourly_rate)}/h</Badge>}
                    {n > 0 && <Badge>{n} project{n > 1 ? 's' : ''}</Badge>}
                    {c.vat_rate === 0 && <Badge tone="amber">VAT reverse-charged</Badge>}
                    {c.archived_at && <Badge tone="gray">archived</Badge>}
                  </div>
                </div>
                <span className="text-gray-300">›</span>
              </div>
            </Card>
          );
        })}
        <button className="w-full py-3 text-center text-sm text-gray-500" onClick={() => setShowArchived((v) => !v)}>
          {showArchived ? 'Hide archived' : 'Show archived'}
        </button>
      </div>
      {form && (
        <ClientForm
          client={form.client}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            void reload();
          }}
        />
      )}
    </div>
  );
}
