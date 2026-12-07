// Category filter context object, its value type and the hook to read it. Kept apart from the
// provider component so that the provider file only exports a component (needed for fast refresh).

import { createContext, useContext } from 'react';
import type { Category } from '../sheets/types';

export interface CategoryFilterState {
  listCategory: Category | 'all';
  setListCategory: (category: Category | 'all') => void;
  overviewCategory: Category | 'all';
  setOverviewCategory: (category: Category | 'all') => void;
  yearlyCategory: Category | 'all';
  setYearlyCategory: (category: Category | 'all') => void;
}

export const CategoryFilterContext = createContext<CategoryFilterState | undefined>(undefined);

/** Returns the selected categories of all pages; throws if used outside a CategoryFilterProvider. */
export function useCategoryFilter(): CategoryFilterState {
  const context = useContext(CategoryFilterContext);
  if (!context) throw new Error('useCategoryFilter must be used within a CategoryFilterProvider');
  return context;
}
