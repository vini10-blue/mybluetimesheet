import {
  LogLevel,
  PublicClientApplication,
  type Configuration,
  type RedirectRequest,
} from '@azure/msal-browser';

/**
 * MSAL configuration for the Blue Lagoon Consulting tenant. Same shape as
 * the expenses app: single-tenant authority, SPA + PKCE, redirect flow
 * (popups are unreliable inside an iOS home-screen PWA), localStorage cache
 * so the login survives PWA cold starts.
 */

const clientId = import.meta.env.VITE_MSAL_CLIENT_ID;
const tenantId = import.meta.env.VITE_MSAL_TENANT_ID;
const rawAppUrl = import.meta.env.VITE_APP_URL;

if (!clientId || !tenantId || !rawAppUrl) {
  // eslint-disable-next-line no-console
  console.error(
    '[MSAL config] Missing env vars —',
    `VITE_MSAL_CLIENT_ID=${clientId ? 'set' : 'missing'}`,
    `VITE_MSAL_TENANT_ID=${tenantId ? 'set' : 'missing'}`,
    `VITE_APP_URL=${rawAppUrl ? 'set' : 'missing'}`,
  );
  throw new Error('App configuration is incomplete. Contact your administrator.');
}

// A trailing slash is a common misconfiguration and is subtly wrong as an
// OAuth redirect URI.
export const APP_URL: string = rawAppUrl.replace(/\/+$/, '');

export const msalConfig: Configuration = {
  auth: {
    clientId,
    authority: `https://login.microsoftonline.com/${tenantId}`,
    redirectUri: APP_URL,
    postLogoutRedirectUri: APP_URL,
    navigateToLoginRequestUrl: true,
  },
  cache: {
    cacheLocation: 'localStorage',
    storeAuthStateInCookie: false,
  },
  system: {
    loggerOptions: {
      logLevel: import.meta.env.DEV ? LogLevel.Info : LogLevel.Warning,
      loggerCallback: (level, message, containsPii) => {
        if (containsPii) return;
        const tag = `[MSAL ${LogLevel[level]}]`;
        // eslint-disable-next-line no-console
        if (level === LogLevel.Error) console.error(tag, message);
        else if (level === LogLevel.Warning) console.warn(tag, message);
        else if (import.meta.env.DEV) console.log(tag, message);
      },
      piiLoggingEnabled: false,
    },
  },
};

export const loginRequest: RedirectRequest = {
  scopes: ['User.Read', 'Files.ReadWrite', 'offline_access'],
};

export const msalInstance = new PublicClientApplication(msalConfig);
