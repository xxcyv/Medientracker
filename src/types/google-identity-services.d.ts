// Minimal type declarations for the Google Identity Services script loaded at runtime.
declare namespace google.accounts.oauth2 {
  interface TokenResponse {
    access_token?: string;
    error?: string;
    error_description?: string;
  }

  interface TokenClient {
    requestAccessToken(overrides?: { prompt?: string }): void;
  }

  interface TokenClientConfig {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type: string }) => void;
  }

  // Creates the client that requests OAuth access tokens.
  function initTokenClient(config: TokenClientConfig): TokenClient;
  // Revokes an access token, calling back once Google has processed it.
  function revoke(token: string, callback: () => void): void;
}

interface Window {
  google?: {
    accounts: {
      oauth2: {
        initTokenClient: typeof google.accounts.oauth2.initTokenClient;
        revoke: typeof google.accounts.oauth2.revoke;
      };
    };
  };
}