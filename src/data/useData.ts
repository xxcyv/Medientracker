// Data context object, its value type and the hook to read it. Kept apart from the provider
// component so that the provider file only exports a component (needed for fast refresh).

import { createContext, useContext } from 'react';
import type { Category, MediaGroup, Medium } from '../sheets/types';

export interface DataState {
  /** Media with user-defined groups merged in; use this for the list view and statistics. */
  media: Medium[];
  groups: MediaGroup[];
  loading: boolean;
  error: string | null;
  reload: () => void;
  createGroup: (category: Category, memberNames: string[], label: string) => void;
  addToGroup: (id: string, memberNames: string[]) => void;
  deleteGroup: (id: string) => void;
}

export const DataContext = createContext<DataState | undefined>(undefined);

/** Returns the loaded media and group actions; throws if used outside a DataProvider. */
export function useData(): DataState {
  const context = useContext(DataContext);
  if (!context) throw new Error('useData must be used within a DataProvider');
  return context;
}
