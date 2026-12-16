import { useState, type FormEvent } from 'react';
import { createCompany } from '../lib/data';
import { errorMessage, supabase } from '../lib/supabase';
import { Button, ErrorBox, Field, Input } from './ui';

export default function Onboarding({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createCompany(name);
      onCreated();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <h1 className="text-xl font-bold">Welcome 👋</h1>
        <p className="text-sm text-gray-600">Start by naming your company. You can fill in the KvK, VAT number and bank details later in Settings.</p>
        <Field label="Company name">
          <Input required autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Blue Lagoon Consulting B.V." />
        </Field>
        <ErrorBox message={error} />
        <Button type="submit" className="w-full" disabled={busy || name.trim().length < 2}>
          {busy ? 'Creating…' : 'Create company'}
        </Button>
        <Button type="button" variant="ghost" className="w-full" onClick={() => supabase.auth.signOut()}>
          Sign out
        </Button>
      </form>
    </div>
  );
}
