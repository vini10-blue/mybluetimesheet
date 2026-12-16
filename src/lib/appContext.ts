import { createContext, useContext } from 'react';
import type { Client, Company, Project } from './types';

export interface AppState {
  userId: string;
  userEmail: string;
  company: Company;
  companies: Company[];
  clients: Client[]; // active only
  projects: Project[]; // active only
  /** Re-fetch company, clients and projects. */
  reload: () => Promise<void>;
  switchCompany: (id: string) => void;
}

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp outside provider');
  return ctx;
}
