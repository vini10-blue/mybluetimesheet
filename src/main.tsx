import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { EventType } from '@azure/msal-browser';
import { MsalProvider } from '@azure/msal-react';
import App from './App';
import { msalInstance } from './auth/msal';
import './index.css';

// Register the callback BEFORE handleRedirectPromise(): MSAL emits
// LOGIN_SUCCESS from inside it, and a late listener never sees the event, so
// the active account would never be set.
msalInstance.addEventCallback((event) => {
  if (
    event.eventType === EventType.LOGIN_SUCCESS &&
    event.payload &&
    typeof event.payload === 'object' &&
    'account' in event.payload &&
    event.payload.account
  ) {
    msalInstance.setActiveAccount(event.payload.account);
  }
});

let bootError: string | null = null;

// A stale `interaction_in_progress` lock from a broken sign-in makes this
// throw; surface it in the UI instead of white-screening.
try {
  await msalInstance.initialize();
  await msalInstance.handleRedirectPromise();
} catch (e) {
  // eslint-disable-next-line no-console
  console.error('[Auth bootstrap failed]', e);
  bootError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

if (!msalInstance.getActiveAccount()) {
  const cached = msalInstance.getAllAccounts();
  if (cached.length > 0) {
    msalInstance.setActiveAccount(cached[0]);
  }
}

if (!msalInstance.getActiveAccount() && msalInstance.getAllAccounts().length === 0) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('msal.')) localStorage.removeItem(key);
    }
  } catch {
    // localStorage unavailable (private mode)
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MsalProvider instance={msalInstance}>
      <App bootError={bootError} />
    </MsalProvider>
  </StrictMode>,
);
