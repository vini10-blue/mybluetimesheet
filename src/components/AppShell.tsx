import { useState } from 'react';
import WeekScreen from './WeekScreen';
import ClientsScreen from './ClientsScreen';
import InvoicesScreen from './InvoicesScreen';
import SettingsScreen from './SettingsScreen';
import UpdatePrompt from './UpdatePrompt';

type Tab = 'week' | 'clients' | 'invoices' | 'settings';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'week', label: 'Hours', icon: '⏱' },
  { id: 'invoices', label: 'Invoices', icon: '🧾' },
  { id: 'clients', label: 'Clients', icon: '👥' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

export default function AppShell() {
  const [tab, setTab] = useState<Tab>('week');

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col">
      <main className="flex-1 pb-24">
        {tab === 'week' && <WeekScreen />}
        {tab === 'clients' && <ClientsScreen />}
        {tab === 'invoices' && <InvoicesScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-lg">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-xs ${tab === t.id ? 'font-semibold text-green-900' : 'text-gray-500'}`}
            >
              <span className="text-xl leading-none">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
      <UpdatePrompt />
    </div>
  );
}
