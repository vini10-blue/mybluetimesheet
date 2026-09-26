import { AuthenticatedTemplate, UnauthenticatedTemplate } from '@azure/msal-react';
import { SignInScreen } from './components/SignInScreen';
import { Home } from './components/Home';
import { UpdatePrompt } from './components/UpdatePrompt';

interface AppProps {
  /** Surfaced from main.tsx if MSAL bootstrap (init / handleRedirectPromise) threw. */
  bootError: string | null;
}

export default function App({ bootError }: AppProps) {
  return (
    <>
      <UnauthenticatedTemplate>
        <SignInScreen bootError={bootError} />
      </UnauthenticatedTemplate>
      <AuthenticatedTemplate>
        <Home />
      </AuthenticatedTemplate>
      <UpdatePrompt />
    </>
  );
}
