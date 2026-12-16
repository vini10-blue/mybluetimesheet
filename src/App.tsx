import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from './auth/useSession';
import SignInScreen from './components/SignInScreen';
import Onboarding from './components/Onboarding';
import AppShell from './components/AppShell';
import { Spinner, ErrorBox, Button } from './components/ui';
import { AppContext, type AppState } from './lib/appContext';
import { fetchClients, fetchMyCompanies, fetchProjects } from './lib/data';
import { errorMessage, supabase } from './lib/supabase';
import type { Client, Company, Project } from './lib/types';

const COMPANY_KEY = 'timesheet:company';

export default function App() {
  const { session, loading } = useSession();
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(() => localStorage.getItem(COMPANY_KEY));
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);

  const userId = session?.user.id;

  const reload = useCallback(async () => {
    if (!userId) return;
    setError(null);
    try {
      const cs = await fetchMyCompanies();
      setCompanies(cs);
      const current = cs.find((c) => c.id === companyId) ?? cs[0];
      if (!current) return;
      if (current.id !== companyId) {
        setCompanyId(current.id);
        localStorage.setItem(COMPANY_KEY, current.id);
      }
      const [cl, pr] = await Promise.all([fetchClients(current.id), fetchProjects(current.id)]);
      setClients(cl);
      setProjects(pr);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [userId, companyId]);

  useEffect(() => {
    if (userId) void reload();
    else {
      setCompanies(null);
      setClients([]);
      setProjects([]);
    }
  }, [userId, reload]);

  const switchCompany = useCallback((id: string) => {
    localStorage.setItem(COMPANY_KEY, id);
    setCompanyId(id);
  }, []);

  const company = companies?.find((c) => c.id === companyId) ?? companies?.[0] ?? null;

  const state = useMemo<AppState | null>(() => {
    if (!session || !company || !companies) return null;
    return {
      userId: session.user.id,
      userEmail: session.user.email ?? '',
      company,
      companies,
      clients,
      projects,
      reload,
      switchCompany,
    };
  }, [session, company, companies, clients, projects, reload, switchCompany]);

  if (loading) return <Spinner />;
  if (!session) return <SignInScreen />;
  if (error) {
    return (
      <div className="mx-auto max-w-sm space-y-3 p-6">
        <ErrorBox message={error} />
        <Button className="w-full" onClick={() => void reload()}>Try again</Button>
        <Button variant="ghost" className="w-full" onClick={() => supabase.auth.signOut()}>Sign out</Button>
      </div>
    );
  }
  if (!companies) return <Spinner />;
  if (companies.length === 0) return <Onboarding onCreated={() => void reload()} />;
  if (!state) return <Spinner />;

  return (
    <AppContext.Provider value={state}>
      <AppShell />
    </AppContext.Provider>
  );
}
