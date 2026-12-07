// Auth context object, its value types and the hook to read it. Kept apart from the provider
// component so that the provider file only exports a component (needed for fast refresh).

import { createContext, useContext } from 'react';

export interface User {
  displayName: string;
  email: string;
}

export interface AuthState {
  user: User | null;
  accessToken: string | null;
  loading: boolean;
  error: string | null;
  signIn: () => void;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | undefined>(undefined);

/** Returns the current auth state; throws if used outside an AuthProvider. */
export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
