// Builds the per-day calendar index from all media entries.

import type { Category, DailyEntry, Medium } from './types';

export interface CalendarEntry {
  mediumName: string;
  category: Category;
  entry: DailyEntry;
}

/** All dated entries across all media, indexed by ISO date (yyyy-MM-dd). */
export type EntriesByDate = Map<string, CalendarEntry[]>;

/** Indexes every dated entry across all media by ISO date, for the calendar view. */
export function buildEntriesByDate(media: Medium[]): EntriesByDate {
  const byDate: EntriesByDate = new Map();

  for (const medium of media) {
    for (const entry of medium.entries) {
      // Entries without a date (legacy data) can't be placed in the calendar
      if (!entry.date) continue;
      const list = byDate.get(entry.date) ?? [];
      list.push({ mediumName: medium.name, category: medium.category, entry });
      byDate.set(entry.date, list);
    }
  }

  return byDate;
}
