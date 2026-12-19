import { useEffect, useState, type FormEvent } from 'react';
import { useApp } from '../lib/appContext';
import { downloadLogo, updateCompany, uploadLogo } from '../lib/data';
import { errorMessage, supabase } from '../lib/supabase';
import type { Company } from '../lib/types';
import BackupsSection from './BackupsSection';
import { Button, ErrorBox, Field, Input, Select, Textarea, parseNum } from './ui';

export default function SettingsScreen() {
  const { company, companies, switchCompany, reload, userEmail } = useApp();
  const [f, setF] = useState<Company>(company);
  const [rate, setRate] = useState(String(company.default_hourly_rate));
  const [vat, setVat] = useState(String(company.default_vat_rate));
  const [term, setTerm] = useState(String(company.payment_term_days));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    setF(company);
    setRate(String(company.default_hourly_rate));
    setVat(String(company.default_vat_rate));
    setTerm(String(company.payment_term_days));
  }, [company]);

  useEffect(() => {
    let url: string | null = null;
    if (company.logo_path) {
      downloadLogo(company.logo_path).then((b) => {
        if (b) {
          url = URL.createObjectURL(b);
          setLogoUrl(url);
        }
      });
    } else setLogoUrl(null);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [company.logo_path]);

  function set<K extends keyof Company>(k: K, v: Company[K]) {
    setF((s) => ({ ...s, [k]: v }));
    setSaved(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await updateCompany(company.id, {
        name: f.name.trim(),
        address_line1: f.address_line1,
        postcode: f.postcode,
        city: f.city,
        country: f.country,
        kvk: f.kvk,
        vat_number: f.vat_number,
        iban: f.iban,
        email: f.email,
        phone: f.phone,
        default_hourly_rate: parseNum(rate) ?? 0,
        default_vat_rate: parseNum(vat) ?? 21,
        payment_term_days: Math.max(0, Math.round(Number(term) || 30)),
        invoice_number_prefix: f.invoice_number_prefix,
        invoice_number_padding: f.invoice_number_padding,
        invoice_footer: f.invoice_footer,
      });
      await reload();
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function onLogo(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const path = await uploadLogo(company.id, file);
      await updateCompany(company.id, { logo_path: path });
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const previewNumber =
    f.invoice_number_prefix.replace('{YYYY}', String(new Date().getFullYear())).replace('{YY}', String(new Date().getFullYear()).slice(2)) +
    '1'.padStart(f.invoice_number_padding, '0');

  return (
    <div>
      <header className="px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h1 className="text-lg font-semibold">Settings</h1>
      </header>
      <form onSubmit={submit} className="space-y-4 px-4">
        {companies.length > 1 && (
          <Field label="Company">
            <Select value={company.id} onChange={(e) => switchCompany(e.target.value)}>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        )}

        <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-semibold">Company details</h2>
          <p className="text-xs text-gray-500">These print on every invoice. Dutch invoices must show KvK and BTW numbers.</p>
          <Field label="Name"><Input required value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Street and number"><Input value={f.address_line1} onChange={(e) => set('address_line1', e.target.value)} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Postcode"><Input value={f.postcode} onChange={(e) => set('postcode', e.target.value)} /></Field>
            <div className="col-span-2"><Field label="City"><Input value={f.city} onChange={(e) => set('city', e.target.value)} /></Field></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="KvK number"><Input value={f.kvk} onChange={(e) => set('kvk', e.target.value)} /></Field>
            <Field label="BTW / VAT number"><Input placeholder="NL…B01" value={f.vat_number} onChange={(e) => set('vat_number', e.target.value)} /></Field>
          </div>
          <Field label="IBAN"><Input value={f.iban} onChange={(e) => set('iban', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email"><Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
            <Field label="Phone"><Input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          </div>
          <Field label="Logo" hint="PNG or JPG. Shown top-right on the invoice.">
            <div className="flex items-center gap-3">
              {logoUrl && <img src={logoUrl} alt="Logo" className="h-12 w-auto rounded border border-gray-200 bg-white object-contain" />}
              <input type="file" accept="image/png,image/jpeg" onChange={(e) => void onLogo(e.target.files?.[0])} className="text-sm" />
            </div>
          </Field>
        </section>

        <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-semibold">Invoice defaults</h2>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Hourly rate"><Input inputMode="decimal" value={rate} onChange={(e) => { setRate(e.target.value); setSaved(false); }} /></Field>
            <Field label="VAT %"><Input inputMode="decimal" value={vat} onChange={(e) => { setVat(e.target.value); setSaved(false); }} /></Field>
            <Field label="Term (days)"><Input inputMode="numeric" value={term} onChange={(e) => { setTerm(e.target.value); setSaved(false); }} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Number prefix" hint="{YYYY} = year">
              <Input value={f.invoice_number_prefix} onChange={(e) => set('invoice_number_prefix', e.target.value)} />
            </Field>
            <Field label="Digits" hint={`Next: ${previewNumber}`}>
              <Select value={f.invoice_number_padding} onChange={(e) => set('invoice_number_padding', Number(e.target.value))}>
                {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Footer text" hint="Payment instructions, terms, a thank-you. Printed at the bottom of each invoice.">
            <Textarea value={f.invoice_footer} onChange={(e) => set('invoice_footer', e.target.value)} />
          </Field>
        </section>

        <ErrorBox message={error} />
        <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Saving…' : saved ? 'Saved ✓' : 'Save settings'}</Button>

        <BackupsSection />

        <AccountSection email={userEmail} />

        <p className="pb-4 text-center text-xs text-gray-400">Build {__BUILD_ID__}</p>
      </form>
    </div>
  );
}

function AccountSection({ email }: { email: string }) {
  const [newEmail, setNewEmail] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function changeEmail() {
    setMsg(null);
    setError(null);
    const { error } = await supabase.auth.updateUser({ email: newEmail.trim() }, { emailRedirectTo: window.location.origin });
    if (error) setError(errorMessage(error));
    else {
      setMsg(`Confirmation links sent to ${email} and ${newEmail.trim()}. Open both to complete the change.`);
      setNewEmail('');
    }
  }

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="font-semibold">Account</h2>
      <p className="text-sm text-gray-600">Signed in as <b>{email}</b></p>
      <Field label="Change email" hint="Your data stays; only the sign-in address changes.">
        <div className="flex gap-2">
          <Input type="email" placeholder="new@address.com" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <Button type="button" variant="secondary" onClick={changeEmail} disabled={!newEmail.includes('@')}>Send</Button>
        </div>
      </Field>
      {msg && <p className="text-sm text-green-800">{msg}</p>}
      <ErrorBox message={error} />
      <Button type="button" variant="ghost" className="w-full" onClick={() => supabase.auth.signOut()}>Sign out</Button>
    </section>
  );
}
