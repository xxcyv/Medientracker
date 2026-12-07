// Google sign-in for the app: loads Google Identity Services, obtains an OAuth access token for the
// Sheets API and exposes the signed-in user and token through React context. After a page reload
// it tries to restore the session silently, without showing any UI.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { googleClientId } from '../config/env';
import { AuthContext, type User } from './useAuth';

// Scope needed to read the tracking spreadsheet via the Google Sheets REST API.
const SHEETS_READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

// If the silent reload check doesn't call back at all (e.g. the browser closes Google's hidden
// popup without a response), fall back to the login screen instead of loading forever.
const SILENT_SIGN_IN_TIMEOUT_MS = 4000;

// Marks this browser as having signed in before. Without it a silent check cannot succeed,
// so the login screen is shown right away instead of waiting for Google to answer.
const SESSION_HINT_KEY = 'google-session-hint';

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

// Returns whether this browser has signed in before; false if storage is unavailable.
function hasSessionHint(): boolean {
  try {
    return localStorage.getItem(SESSION_HINT_KEY) === 'true';
  } catch {
    return false;
  }
}

// Stores or removes the "signed in before" flag, silently ignoring storage errors.
function setSessionHint(active: boolean): void {
  try {
    if (active) localStorage.setItem(SESSION_HINT_KEY, 'true');
    else localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Storage may be unavailable (e.g. private mode); the hint is only an optimization.
  }
}

// Loads the Google Identity Services script once, reusing the preloaded tag from index.html if present.
function loadGoogleIdentityServices(): Promise<void> {
  if (window.google?.accounts.oauth2) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const script =
      document.querySelector<HTMLScriptElement>(`script[src="${GSI_SCRIPT_SRC}"]`) ?? document.createElement('script');
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('Google Identity Services konnte nicht geladen werden.')));
    if (!script.isConnected) {
      script.src = GSI_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.append(script);
    }
    // The preloaded script may have finished before the listeners were attached.
    if (window.google?.accounts.oauth2) resolve();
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
    // Runs once on mount: prepares the Google token client and, if possible, restores the last session.
    const trySilentSignIn = hasSessionHint();
    // Nothing to restore: show the login screen immediately while the Google script keeps loading.
    if (!trySilentSignIn) setLoading(false);

    loadGoogleIdentityServices()
      .then(() => {
        if (!googleClientId) throw new Error('VITE_GOOGLE_CLIENT_ID ist nicht konfiguriert.');
        const client = window.google.accounts.oauth2.initTokenClient({
          client_id: googleClientId,
          scope: `${SHEETS_READONLY_SCOPE} openid email profile`,
          callback: handleTokenResponse,
          error_callback: handleTokenError,
        });
        setTokenClient(client);
        if (!trySilentSignIn) return;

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

    // Ends the pending token request: stops the fallback timer and reports whether it was the silent reload check.
    function settlePendingRequest(): boolean {
      if (silentSignInTimeout.current) {
        clearTimeout(silentSignInTimeout.current);
        silentSignInTimeout.current = null;
      }
      const wasSilentAttempt = isSilentAttempt.current;
      isSilentAttempt.current = false;
      return wasSilentAttempt;
    }

    // Called when the popup can't open or is closed without a token response, so we needn't wait for the timeout.
    function handleTokenError(error: { type: string }) {
      const wasSilentAttempt = settlePendingRequest();
      // Google's check runs in a popup; if the browser blocked it, tell the user why they were logged out.
      // The session hint is kept so the automatic login works again once popups are allowed.
      if (wasSilentAttempt && error.type === 'popup_failed_to_open') {
        setError(
          'Die automatische Anmeldung ist fehlgeschlagen, weil der Browser Popups blockiert hat. ' +
            'Erlaube Popups für diese Seite und lade sie neu, oder melde dich manuell an.',
        );
      }
      setLoading(false);
    }

    // Handles a token response: stores the token and loads the user's profile, or reports the failure.
    async function handleTokenResponse(response: google.accounts.oauth2.TokenResponse) {
      const wasSilentAttempt = settlePendingRequest();

      if (response.error || !response.access_token) {
        // A failed silent attempt just means the user needs to sign in manually; don't show it as an error.
        if (wasSilentAttempt) setSessionHint(false);
        else setError(response.error_description ?? 'Anmeldung fehlgeschlagen.');
        setLoading(false);
        return;
      }

      try {
        // The token is only useful together with the account's display name and email
        const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${response.access_token}` },
        });
        if (!profileResponse.ok) throw new Error('Google-Profil konnte nicht geladen werden.');
        const profile = (await profileResponse.json()) as { email?: string; name?: string };
        setSessionHint(true);
        setAccessToken(response.access_token);
        setUser({ displayName: profile.name ?? profile.email ?? 'Google-Konto', email: profile.email ?? '' });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
      } finally {
        setLoading(false);
      }
    }

    // Cleanup on unmount: stop the fallback timer and drop the token client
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
    setSessionHint(false);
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
