import { useState, type FormEvent } from 'react';
import { supabase, supabaseConfigured, errorMessage } from '../lib/supabase';
import { Button, ErrorBox, Field, Input } from './ui';

export default function SignInScreen() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) setError(errorMessage(error));
    else setSent(true);
  }

  return (
    <div className="flex min-h-full flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-green-900 text-3xl text-white">⏱</div>
          <h1 className="text-2xl font-bold">MyBlueTimesheet</h1>
          <p className="mt-1 text-sm text-gray-500">Log hours, create invoices.</p>
        </div>

        {!supabaseConfigured && (
          <ErrorBox message="App is not configured: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are missing. See .env.example." />
        )}

        {sent ? (
          <div className="rounded-2xl bg-white p-5 text-center shadow-sm">
            <p className="font-medium">Check your email</p>
            <p className="mt-1 text-sm text-gray-600">
              We sent a sign-in link to <b>{email}</b>. Open it on this device. It works once and expires in 10 minutes.
            </p>
            <Button variant="ghost" className="mt-3" onClick={() => setSent(false)}>
              Use a different email
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
            <Field label="Email">
              <Input type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
            </Field>
            <ErrorBox message={error} />
            <Button type="submit" className="w-full" disabled={busy || !supabaseConfigured}>
              {busy ? 'Sending…' : 'Send me a sign-in link'}
            </Button>
            <p className="text-center text-xs text-gray-500">No password. We email you a one-time link.</p>
          </form>
        )}
      </div>
    </div>
  );
}
