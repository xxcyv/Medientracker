import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { googleClientId } from '../config/env';

// Scope needed to read the tracking spreadsheet via the Google Sheets REST API.
const SHEETS_READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

interface User {
  displayName: string;
  email: string;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  loading: boolean;
  error: string | null;
  signIn: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

// If the silent reload check doesn't call back at all (e.g. the browser closes Google's hidden
// popup without a response), fall back to the login screen instead of loading forever.
const SILENT_SIGN_IN_TIMEOUT_MS = 8000;

// Loads the Google Identity Services script once, reusing it if it is already present.
function loadGoogleIdentityServices(): Promise<void> {
  if (window.google?.accounts.oauth2) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Google Identity Services konnte nicht geladen werden.'));
    document.head.append(script);
  });
}

/** Provides Google sign-in and the Sheets OAuth token used directly by the client. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tokenClient, setTokenClient] = useState<google.accounts.oauth2.TokenClient | null>(null);
  // Tracks whether the pending token request is the automatic reload check, so a denial doesn't surface as an error.
  const isSilentAttempt = useRef(false);
  // Fallback timer for the silent reload check; cleared once its callback actually runs.
  const silentSignInTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadGoogleIdentityServices()
      .then(() => {
        if (!googleClientId) throw new Error('VITE_GOOGLE_CLIENT_ID ist nicht konfiguriert.');
        const client = window.google.accounts.oauth2.initTokenClient({
          client_id: googleClientId,
          scope: `${SHEETS_READONLY_SCOPE} openid email profile`,
          callback: handleTokenResponse,
        });
        setTokenClient(client);

        // Try to restore the session without any UI so a page reload doesn't force a fresh login.
        isSilentAttempt.current = true;
        client.requestAccessToken({ prompt: 'none' });
        // Google's account-chooser popup can be closed (by the browser or by Google itself) without
        // ever invoking the callback; without this, the app would be stuck on the loading screen.
        silentSignInTimeout.current = setTimeout(() => {
          isSilentAttempt.current = false;
          setLoading(false);
        }, SILENT_SIGN_IN_TIMEOUT_MS);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Anmeldung konnte nicht vorbereitet werden.');
        setLoading(false);
      });

    async function handleTokenResponse(response: google.accounts.oauth2.TokenResponse) {
      if (silentSignInTimeout.current) {
        clearTimeout(silentSignInTimeout.current);
        silentSignInTimeout.current = null;
      }
      const wasSilentAttempt = isSilentAttempt.current;
      isSilentAttempt.current = false;

      if (response.error || !response.access_token) {
        // A failed silent attempt just means the user needs to sign in manually; don't show it as an error.
        if (!wasSilentAttempt) setError(response.error_description ?? 'Anmeldung fehlgeschlagen.');
        setLoading(false);
        return;
      }

      try {
        const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${response.access_token}` },
        });
        if (!profileResponse.ok) throw new Error('Google-Profil konnte nicht geladen werden.');
        const profile = (await profileResponse.json()) as { email?: string; name?: string };
        setAccessToken(response.access_token);
        setUser({ displayName: profile.name ?? profile.email ?? 'Google-Konto', email: profile.email ?? '' });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
      } finally {
        setLoading(false);
      }
    }

    return () => {
      if (silentSignInTimeout.current) clearTimeout(silentSignInTimeout.current);
      setTokenClient(null);
    };
  }, []);

  // Starts the interactive Google consent flow to obtain a fresh access token.
  const signIn = useCallback(() => {
    setError(null);
    if (!tokenClient) {
      setError('Google Identity Services ist noch nicht bereit.');
      return;
    }
    tokenClient.requestAccessToken({ prompt: 'consent' });
  }, [tokenClient]);

  // Revokes the current access token with Google and clears the local session state.
  const signOut = useCallback(async () => {
    if (accessToken && window.google?.accounts.oauth2) {
      await new Promise<void>((resolve) => {
        window.google.accounts.oauth2.revoke(accessToken, () => resolve());
      });
    }
    setAccessToken(null);
    setUser(null);
  }, [accessToken]);

  // Keeps the context value reference stable across renders so consumers don't re-render needlessly.
  const value = useMemo(
    () => ({ user, accessToken, loading, error, signIn, signOut }),
    [user, accessToken, loading, error, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
