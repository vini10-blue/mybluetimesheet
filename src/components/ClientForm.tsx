import { useState, type FormEvent } from 'react';
import { useApp } from '../lib/appContext';
import { createClient, createProject, updateClient, updateProject, type ClientInput } from '../lib/data';
import { errorMessage } from '../lib/supabase';
import type { Client, Project } from '../lib/types';
import { Button, ErrorBox, Field, Input, Select, Sheet, Textarea, parseNum } from './ui';

type Props = { client: Client | null; onClose: () => void; onSaved: () => void };

const COUNTRIES = ['NL', 'BE', 'DE', 'FR', 'SE', 'DK', 'PT', 'ES', 'IT', 'GB', 'US', 'Other'];

export default function ClientForm({ client, onClose, onSaved }: Props) {
  const { company, projects, reload } = useApp();
  const [f, setF] = useState<ClientInput>({
    name: client?.name ?? '',
    contact_name: client?.contact_name ?? '',
    email: client?.email ?? '',
    phone: client?.phone ?? '',
    address_line1: client?.address_line1 ?? '',
    postcode: client?.postcode ?? '',
    city: client?.city ?? '',
    country: client?.country ?? 'NL',
    vat_number: client?.vat_number ?? '',
    hourly_rate: client?.hourly_rate ?? null,
    payment_term_days: client?.payment_term_days ?? null,
    vat_rate: client?.vat_rate ?? null,
    reference: client?.reference ?? '',
    notes: client?.notes ?? '',
  });
  const [rateText, setRateText] = useState(client?.hourly_rate != null ? String(client.hourly_rate) : '');
  const [termText, setTermText] = useState(client?.payment_term_days != null ? String(client.payment_term_days) : '');
  const [vatMode, setVatMode] = useState<'default' | 'reverse' | 'zero'>(client?.vat_rate === 0 ? 'reverse' : 'default');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clientProjects = client ? projects.filter((p) => p.client_id === client.id) : [];
  const [newProject, setNewProject] = useState('');

  function set<K extends keyof ClientInput>(k: K, v: ClientInput[K]) {
    setF((s) => ({ ...s, [k]: v }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const input: ClientInput = {
      ...f,
      name: f.name.trim(),
      hourly_rate: parseNum(rateText),
      payment_term_days: termText.trim() ? Math.round(Number(termText)) : null,
      vat_rate: vatMode === 'default' ? null : 0,
    };
    try {
      if (client) await updateClient(client.id, input);
      else await createClient(company.id, input);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function toggleArchive() {
    if (!client) return;
    const archiving = !client.archived_at;
    if (archiving && !confirm('Archive this client? It disappears from the pick lists but all history stays.')) return;
    setBusy(true);
    try {
      await updateClient(client.id, { archived_at: archiving ? new Date().toISOString() : null });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function addProject() {
    if (!client || !newProject.trim()) return;
    try {
      await createProject(company.id, client.id, { name: newProject.trim(), hourly_rate: null, hour_budget: null });
      setNewProject('');
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Sheet title={client ? 'Edit client' : 'New client'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={busy} className="space-y-4">
          <Field label="Company name">
            <Input required autoFocus={!client} value={f.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contact person"><Input value={f.contact_name} onChange={(e) => set('contact_name', e.target.value)} /></Field>
            <Field label="Phone"><Input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          </div>
          <Field label="Billing email" hint="Where invoices go."><Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Street and number"><Input value={f.address_line1} onChange={(e) => set('address_line1', e.target.value)} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Postcode"><Input value={f.postcode} onChange={(e) => set('postcode', e.target.value)} /></Field>
            <div className="col-span-2"><Field label="City"><Input value={f.city} onChange={(e) => set('city', e.target.value)} /></Field></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Country">
              <Select value={f.country} onChange={(e) => set('country', e.target.value)}>
                {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="VAT number"><Input placeholder="NL123456789B01" value={f.vat_number} onChange={(e) => set('vat_number', e.target.value)} /></Field>
          </div>

          <h3 className="pt-2 text-sm font-semibold text-gray-900">Billing</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Hourly rate" hint={`Blank = company default (€${Number(company.default_hourly_rate)})`}>
              <Input inputMode="decimal" placeholder={String(company.default_hourly_rate)} value={rateText} onChange={(e) => setRateText(e.target.value)} />
            </Field>
            <Field label="Payment term (days)" hint={`Blank = ${company.payment_term_days} days`}>
              <Input inputMode="numeric" placeholder={String(company.payment_term_days)} value={termText} onChange={(e) => setTermText(e.target.value)} />
            </Field>
          </div>
          <Field label="VAT" hint="Reverse-charge for business clients in other EU countries (BTW verlegd).">
            <Select value={vatMode} onChange={(e) => setVatMode(e.target.value as 'default' | 'reverse')}>
              <option value="default">{Number(company.default_vat_rate)}% (company default)</option>
              <option value="reverse">0% reverse-charged</option>
            </Select>
          </Field>
          <Field label="Reference / PO number" hint="Printed on every invoice for this client."><Input value={f.reference} onChange={(e) => set('reference', e.target.value)} /></Field>
          <Field label="Notes"><Textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        </fieldset>

        {client && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-gray-900">Projects</h3>
            <p className="text-xs text-gray-500">Optional. A project can have its own rate and an hour budget. Hours are grouped per project on the invoice.</p>
            {clientProjects.map((p) => (
              <ProjectRow key={p.id} project={p} onChanged={() => void reload()} />
            ))}
            <div className="flex gap-2">
              <Input placeholder="New project name" value={newProject} onChange={(e) => setNewProject(e.target.value)} />
              <Button type="button" variant="secondary" onClick={addProject} disabled={!newProject.trim()}>Add</Button>
            </div>
          </section>
        )}

        <ErrorBox message={error} />
        <div className="flex gap-2">
          {client && (
            <Button type="button" variant="secondary" onClick={toggleArchive} disabled={busy}>
              {client.archived_at ? 'Unarchive' : 'Archive'}
            </Button>
          )}
          <Button type="submit" className="flex-1" disabled={busy || !f.name.trim()}>{busy ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
    </Sheet>
  );
}

function ProjectRow({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const [rate, setRate] = useState(project.hourly_rate != null ? String(project.hourly_rate) : '');
  const [budget, setBudget] = useState(project.hour_budget != null ? String(project.hour_budget) : '');
  const [error, setError] = useState<string | null>(null);

  async function save() {
    try {
      await updateProject(project.id, { name: name.trim(), hourly_rate: parseNum(rate), hour_budget: parseNum(budget) });
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function archive() {
    if (!confirm(`Archive project "${project.name}"?`)) return;
    try {
      await updateProject(project.id, { archived_at: new Date().toISOString() });
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="flex w-full items-center justify-between rounded-xl border border-gray-200 px-3 py-2 text-left">
        <span className="font-medium">{project.name}</span>
        <span className="text-xs text-gray-500">
          {project.hourly_rate != null ? `€${Number(project.hourly_rate)}/h` : 'client rate'}
          {project.hour_budget != null ? ` · ${Number(project.hour_budget)} h budget` : ''}
        </span>
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-xl border border-green-800 p-3">
      <Input value={name} onChange={(e) => setName(e.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <Input inputMode="decimal" placeholder="Rate (blank = client)" value={rate} onChange={(e) => setRate(e.target.value)} />
        <Input inputMode="decimal" placeholder="Hour budget" value={budget} onChange={(e) => setBudget(e.target.value)} />
      </div>
      <ErrorBox message={error} />
      <div className="flex gap-2">
        <Button type="button" variant="secondary" onClick={archive}>Archive</Button>
        <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
        <Button type="button" className="flex-1" onClick={save} disabled={!name.trim()}>Save</Button>
      </div>
    </div>
  );
}
