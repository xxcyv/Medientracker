// Pure data preparation for the statistics charts: date ranges, bucketing of entries into
// months/weeks/days and the totals shown in each overview and yearly chart. Contains no UI code.

import {
  addDays,
  differenceInCalendarDays,
  endOfDay,
  endOfMonth,
  endOfYear,
  format,
  getDayOfYear,
  getDaysInYear,
  getISOWeek,
  getISOWeeksInYear,
  isWithinInterval,
  parseISO,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from 'date-fns';
import { ALL_CATEGORIES, CATEGORY_LABELS } from '../../utils/format';
import { CATEGORY_CHART_COLORS } from '../../utils/categoryColors';
import type { Category, Medium } from '../../sheets/types';

export type Preset = 'last7Days' | 'thisMonth' | 'last3Months' | 'allTime' | 'custom' | `year-${number}`;
export type Granularity = 'month' | 'week' | 'day';
export type DateRange = { from: Date; to: Date };

export const OTHERS_LABEL = 'Andere';

const MONTH_LABELS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

/** One overview bar chart's worth of data; `title` is set when a category was split into sub-charts (e.g. book units). */
export type ChartSection = {
  key: string;
  title?: string;
  labels: string[];
  values: number[];
  valueLabel: string;
  /** True if the entry limit cut off entries, i.e. an "Andere" bucket would be non-empty. */
  hasOthers?: boolean;
  /** True if the last label/value is the aggregated "Andere" bucket. */
  includesOthers?: boolean;
  /** Only set for the "Alle" overview: distinct days with any consumption vs. all days of the selected period. */
  dayCoverage?: { consumed: number; total: number };
  /** Only set in the per-medium days view: distinct days on which any of the shown media was consumed. */
  distinctDays?: number;
};

/** One yearly bar chart's worth of data; `title` is set when a category was split into sub-charts (e.g. book units). */
export type YearlySection = {
  key: string;
  title?: string;
  datasets: { label: string; data: number[]; backgroundColor: string }[];
  valueLabel: string;
};

export interface OverviewOptions {
  range: DateRange;
  preset: Preset;
  /** Maximum number of media shown per chart; undefined shows all. */
  entryLimit: number | undefined;
  includeOthers: boolean;
  /** Count distinct days per medium instead of summing amounts. */
  daysView: boolean;
}

// Resolves a named preset into its concrete from/to date range.
function presetRange(preset: Exclude<Preset, 'custom'>): DateRange {
  const now = new Date();
  if (preset.startsWith('year-')) {
    // Year presets are encoded as "year-<yyyy>"
    const year = Number(preset.slice('year-'.length));
    return { from: new Date(year, 0, 1), to: endOfYear(new Date(year, 0, 1)) };
  }
  if (preset === 'last7Days') return { from: subDays(now, 6), to: now };
  if (preset === 'thisMonth') return { from: startOfMonth(now), to: endOfMonth(now) };
  if (preset === 'last3Months') return { from: startOfMonth(subMonths(now, 2)), to: endOfMonth(now) };
  // "allTime": an early start date covers all data
  return { from: new Date(2000, 0, 1), to: endOfYear(now) };
}

/** Resolves the active preset (or the custom ISO date inputs) into a concrete from/to date range. */
export function resolveDateRange(preset: Preset, customFrom: string, customTo: string): DateRange {
  if (preset === 'custom') {
    const from = startOfDay(parseISO(customFrom));
    const to = parseISO(customTo);
    // An end date before the start date collapses the range to the start day
    return { from, to: to < from ? from : to };
  }
  return presetRange(preset);
}

/** Splits books into chapter- and page-tracked groups; only returns two groups if both are non-empty (else null). */
export function splitBooksByUnit(books: Medium[]): { chapters: Medium[]; pages: Medium[] } | null {
  const chapters = books.filter((medium) => medium.bookUnit === 'chapters');
  const pages = books.filter((medium) => medium.bookUnit === 'pages');
  return chapters.length > 0 && pages.length > 0 ? { chapters, pages } : null;
}

/** Picks "Kapitel" or "Seiten" depending on which unit the majority of the given books use. */
function bookUnitLabel(books: Medium[]): string {
  const pagesCount = books.filter((medium) => medium.bookUnit === 'pages').length;
  const chaptersCount = books.filter((medium) => medium.bookUnit === 'chapters').length;
  return pagesCount > chaptersCount ? 'Seiten' : 'Kapitel';
}

/** Returns the unit label matching a category's amounts, so the chart and summary are self-explanatory. */
function valueLabelForCategory(category: Category, filteredMedia: Medium[]): string {
  switch (category) {
    case 'game':
      return 'Spielzeit';
    case 'series':
      return 'Folgen';
    case 'book':
      return bookUnitLabel(filteredMedia);
    case 'movie':
      return 'Aufrufe';
  }
}

/** Builds the overview chart sections for the selected category. Books are split into separate
 * "Kapitel"/"Seiten" sections when both units occur, since their amounts aren't comparable. */
export function buildOverviewSections(media: Medium[], category: Category | 'all', options: OverviewOptions): ChartSection[] {
  if (category === 'all') return [buildAllCategoriesOverview(media, options.range, options.preset)];

  const filteredMedia = media.filter((medium) => medium.category === category);

  // Day counts are comparable across units, so the days view never splits books.
  if (category === 'book' && !options.daysView) {
    const split = splitBooksByUnit(filteredMedia);
    if (split) {
      return [
        buildMediaOverview(split.chapters, category, options, 'Kapitel'),
        buildMediaOverview(split.pages, category, options, 'Seiten'),
      ];
    }
  }

  return [buildMediaOverview(filteredMedia, category, options)];
}

// Amounts are not comparable across categories (minutes vs. episodes vs. chapters), so the
// overview chart instead shows how many distinct days each category was consumed on.
function buildAllCategoriesOverview(media: Medium[], range: DateRange, preset: Preset): ChartSection {
  const daysPerCategory = new Map<Category, Set<string>>();
  for (const cat of ALL_CATEGORIES) daysPerCategory.set(cat, new Set());
  const consumedDays = new Set<string>();
  // Computed once for the whole loop instead of once per entry, since the range bounds don't change.
  let rangeStart = startOfDay(range.from);
  const rangeEnd = endOfDay(range.to);
  let earliestDate: Date | null = null;
  for (const medium of media) {
    for (const entry of medium.entries) {
      if (!entry.date) continue;
      const date = parseISO(entry.date);
      if (!isWithinInterval(date, { start: rangeStart, end: rangeEnd })) continue;
      daysPerCategory.get(medium.category)?.add(entry.date);
      consumedDays.add(entry.date);
      if (!earliestDate || date < earliestDate) earliestDate = date;
    }
  }
  // "Gesamter Zeitraum" starts at an arbitrary date, so it begins at the first tracked day instead.
  if (preset === 'allTime') rangeStart = earliestDate ? startOfDay(earliestDate) : rangeEnd;
  // Days in the future can't have consumption yet, so they don't count towards the period.
  const lastDay = rangeEnd < new Date() ? rangeEnd : new Date();
  const totalDays = Math.max(0, differenceInCalendarDays(lastDay, rangeStart) + 1);

  return {
    key: 'all',
    labels: ALL_CATEGORIES.map((cat) => CATEGORY_LABELS[cat]),
    values: ALL_CATEGORIES.map((cat) => daysPerCategory.get(cat)?.size ?? 0),
    valueLabel: 'Tage',
    dayCoverage: { consumed: consumedDays.size, total: Math.max(totalDays, consumedDays.size) },
  };
}

// Builds one bar-chart's worth of labels/values/totals for the given media, optionally under a sub-heading.
function buildMediaOverview(mediaGroup: Medium[], cat: Category, options: OverviewOptions, title?: string): ChartSection {
  const { range, preset, entryLimit, includeOthers, daysView } = options;
  // Computed once per call instead of once per entry below, since the range bounds don't change during the loop.
  const rangeStart = startOfDay(range.from);
  const rangeEnd = endOfDay(range.to);
  const allTotals = mediaGroup
    // One total (and set of consumed days) per medium, within the selected range
    .map((medium) => {
      const entriesInRange = medium.entries.filter(
        (entry) =>
          (entry.date && isWithinInterval(parseISO(entry.date), { start: rangeStart, end: rangeEnd })) ||
          // Legacy entries have no date, but with "Gesamter Zeitraum" that's irrelevant, so count them too.
          (preset === 'allTime' && entry.legacy !== undefined),
      );
      // Legacy entries have no date and therefore can't count as a consumed day.
      const days = new Set(entriesInRange.flatMap((entry) => (entry.date ? [entry.date] : [])));
      const total = daysView ? days.size : entriesInRange.reduce((sum, entry) => sum + entry.amount, 0);
      return { name: medium.name, total, days };
    })
    .filter((item) => item.total > 0)
    // Largest consumers first
    .sort((a, b) => b.total - a.total);

  // Media beyond the entry limit are either dropped or summed up as "Andere"
  const shown = allTotals.slice(0, entryLimit);
  const hasOthers = entryLimit !== undefined && allTotals.length > entryLimit;
  const includesOthers = hasOthers && includeOthers;
  const labels = shown.map((item) => item.name);
  const values = shown.map((item) => item.total);
  if (includesOthers) {
    labels.push(OTHERS_LABEL);
    values.push(allTotals.slice(entryLimit).reduce((sum, item) => sum + item.total, 0));
  }

  return {
    key: title ?? cat,
    title,
    labels,
    values,
    valueLabel: daysView ? 'Tage' : (title ?? valueLabelForCategory(cat, mediaGroup)),
    hasOthers,
    includesOthers,
    distinctDays: daysView ? new Set(shown.flatMap((item) => [...item.days])).size : undefined,
  };
}

/** Number of buckets the yearly chart is split into for a given year and granularity. */
function bucketCount(year: number, granularity: Granularity): number {
  if (granularity === 'month') return 12;
  if (granularity === 'week') return getISOWeeksInYear(new Date(year, 5, 1));
  return getDaysInYear(new Date(year, 0, 1));
}

/** Maps a date to its bucket index within its year, for the given granularity. */
function bucketIndex(date: Date, granularity: Granularity, bucketsInYear: number): number {
  if (granularity === 'month') return date.getMonth();
  // ISO weeks can straddle year boundaries; clamp so edge dates don't overflow the bucket array.
  if (granularity === 'week') return Math.min(getISOWeek(date) - 1, bucketsInYear - 1);
  return getDayOfYear(date) - 1;
}

/** Builds the x-axis labels for the yearly chart, one per bucket. */
export function bucketLabels(year: number, granularity: Granularity): string[] {
  if (granularity === 'month') return MONTH_LABELS;
  const count = bucketCount(year, granularity);
  if (granularity === 'week') return Array.from({ length: count }, (_, index) => `KW ${index + 1}`);
  return Array.from({ length: count }, (_, index) => format(addDays(new Date(year, 0, 1), index), 'dd.MM.'));
}

/** Calls `visit` for every dated entry of the given year, with its parsed date and bucket index. */
function forEachEntryInYear(
  media: Medium[],
  year: number,
  granularity: Granularity,
  bucketsInYear: number,
  visit: (medium: Medium, entryDate: string, amount: number, bucket: number) => void,
): void {
  for (const medium of media) {
    for (const entry of medium.entries) {
      if (!entry.date) continue;
      const date = parseISO(entry.date);
      if (date.getFullYear() !== year) continue;
      visit(medium, entry.date, entry.amount, bucketIndex(date, granularity, bucketsInYear));
    }
  }
}

/** Builds the yearly chart sections, bucketed by month/week/day for the given year. Books are split into
 * separate "Kapitel"/"Seiten" sections when both units occur, since their amounts aren't comparable. */
export function buildYearlySections(
  media: Medium[],
  category: Category | 'all',
  year: number,
  granularity: Granularity,
): YearlySection[] {
  const bucketsInYear = bucketCount(year, granularity);

  if (category === 'all') return [buildAllCategoriesYearly(media, year, granularity, bucketsInYear)];

  const filteredMedia = media.filter((medium) => medium.category === category);

  if (category === 'book') {
    const split = splitBooksByUnit(filteredMedia);
    if (split) {
      return [
        buildMediaYearly(split.chapters, category, year, granularity, bucketsInYear, 'Kapitel'),
        buildMediaYearly(split.pages, category, year, granularity, bucketsInYear, 'Seiten'),
      ];
    }
  }

  return [buildMediaYearly(filteredMedia, category, year, granularity, bucketsInYear)];
}

// Same reasoning as the "all" overview: amounts aren't comparable across categories, so
// this shows distinct days consumed per bucket, one series per category.
function buildAllCategoriesYearly(media: Medium[], year: number, granularity: Granularity, bucketsInYear: number): YearlySection {
  const daysPerCategoryBucket = new Map<Category, Set<string>[]>();
  for (const cat of ALL_CATEGORIES) {
    // One set of consumed days per bucket
    daysPerCategoryBucket.set(
      cat,
      Array.from({ length: bucketsInYear }, () => new Set<string>()),
    );
  }
  forEachEntryInYear(media, year, granularity, bucketsInYear, (medium, entryDate, _amount, bucket) => {
    daysPerCategoryBucket.get(medium.category)?.[bucket].add(entryDate);
  });

  return {
    key: 'all',
    datasets: ALL_CATEGORIES.map((cat) => ({
      label: CATEGORY_LABELS[cat],
      data: (daysPerCategoryBucket.get(cat) ?? []).map((days) => days.size),
      backgroundColor: CATEGORY_CHART_COLORS[cat],
    })),
    valueLabel: 'Tage',
  };
}

// Builds one bar-chart's worth of monthly/weekly/daily totals for the given media, optionally under a sub-heading.
function buildMediaYearly(
  mediaGroup: Medium[],
  cat: Category,
  year: number,
  granularity: Granularity,
  bucketsInYear: number,
  title?: string,
): YearlySection {
  const totalsByBucket = Array<number>(bucketsInYear).fill(0);
  // Sums the amounts of all entries into their bucket
  forEachEntryInYear(mediaGroup, year, granularity, bucketsInYear, (_medium, _entryDate, amount, bucket) => {
    totalsByBucket[bucket] += amount;
  });
  const valueLabel = title ?? valueLabelForCategory(cat, mediaGroup);
  return {
    key: title ?? cat,
    title,
    datasets: [{ label: valueLabel, data: totalsByBucket, backgroundColor: CATEGORY_CHART_COLORS[cat] }],
    valueLabel,
  };
}
