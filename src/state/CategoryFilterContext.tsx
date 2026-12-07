// Provides the selected category of the list, overview and yearly views. Lives above the pages so
// the selections survive switching between them.

import { useMemo, useState, type ReactNode } from 'react';
import type { Category } from '../sheets/types';
import { CategoryFilterContext } from './useCategoryFilter';

/** Keeps category filters alive across view switches by lifting them out of the per-page component state. */
export function CategoryFilterProvider({ children }: { children: ReactNode }) {
  const [listCategory, setListCategory] = useState<Category | 'all'>('all');
  const [overviewCategory, setOverviewCategory] = useState<Category | 'all'>('all');
  const [yearlyCategory, setYearlyCategory] = useState<Category | 'all'>('all');

  // Keeps the context value reference stable across renders so consumers don't re-render needlessly.
  const value = useMemo(
    () => ({ listCategory, setListCategory, overviewCategory, setOverviewCategory, yearlyCategory, setYearlyCategory }),
    [listCategory, overviewCategory, yearlyCategory],
  );

  return <CategoryFilterContext.Provider value={value}>{children}</CategoryFilterContext.Provider>;
}
