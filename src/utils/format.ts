// Display formatting: category labels and German texts for amounts, statistics and percentages.

import { CRITICAL_ROLE_NAME, type Category, type DailyEntry, type Medium, type MediumStats } from '../sheets/types';
import { yearOfIsoDate } from '../sheets/dateUtils';

// All supported categories, in the fixed order used for tabs, filters and legends throughout the UI.
export const ALL_CATEGORIES: Category[] = ['game', 'series', 'book', 'movie'];

// Human-readable German labels for each category, used throughout the UI.
export const CATEGORY_LABELS: Record<Category, string> = {
  game: 'Videospiele',
  series: 'Serien',
  book: 'Bücher',
  movie: 'Filme',
};

/** Formats a number with a fixed number of decimals, using a comma as the decimal separator. */
export function formatDecimal(value: number, digits: number): string {
  return value.toFixed(digits).replace('.', ',');
}

/** Formats a pie chart percentage to two decimals, showing "<0,01" for positive values that would otherwise round to 0. */
export function formatPercentage(value: number): string {
  return value > 0 && value < 0.01 ? '<0,01' : formatDecimal(value, 2);
}

/** Formats a minute count as "<h>:<mm>", matching the spreadsheet's own time notation. */
function formatHoursMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = Math.round(totalMinutes % 60);
  // Minutes are zero-padded to two digits
  return `${hours}:${minutes.toString().padStart(2, '0')}`;
}

/** Formats a minute count as "<h>:<mm>h", matching the spreadsheet's own time notation. */
export function formatMinutes(totalMinutes: number): string {
  return `${formatHoursMinutes(totalMinutes)}h`;
}

/** Returns the singular form for a count of exactly 1, otherwise the plural form. */
function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}

// "Folge"/"Folgen" for the given count.
function episodeWord(count: number): string {
  return pluralize(count, 'Folge', 'Folgen');
}

// The unit word for a book's tracked unit; chapters are always shown as "Kapitel" (same singular and plural).
function bookUnitWord(count: number, unit: string | undefined): string {
  return unit === 'pages' ? pluralize(count, 'Seite', 'Seiten') : 'Kapitel';
}

/** Renders the headline statistic for a medium, using the unit that matches its category. */
export function formatMainStat(medium: Medium, stats: MediumStats): string {
  switch (medium.category) {
    case 'game':
      return formatMinutes(stats.mainValue);
    case 'series':
      return `${stats.mainValue} ${episodeWord(stats.mainValue)}`;
    case 'book':
      return `${stats.mainValue} ${bookUnitWord(stats.mainValue, medium.bookUnit)}`;
    case 'movie':
      return `${stats.mainValue}× gesehen`;
  }
}

/** Renders one medium's total statistic for the export file, per the category-specific wording. */
export function formatExportStat(medium: Medium, stats: MediumStats): string {
  switch (medium.category) {
    case 'game':
      return formatMinutes(stats.mainValue);
    case 'series':
      return `${stats.mainValue} ${episodeWord(stats.mainValue)} geschaut`;
    case 'book':
      return `${stats.mainValue} ${bookUnitWord(stats.mainValue, medium.bookUnit)} gelesen`;
    case 'movie':
      return `${stats.mainValue} Mal geschaut`;
  }
}

/** Renders the amount consumed of one medium on a single day, for the calendar view. */
export function formatDailyAmount(mediumName: string, category: Category, entry: DailyEntry): string {
  switch (category) {
    case 'game':
      return formatMinutes(entry.amount);
    case 'series':
      // Critical Role episodes span multiple days, so the amount itself carries no useful count.
      if (mediumName === CRITICAL_ROLE_NAME) {
        return entry.episodeNumber !== undefined ? `Episode ${entry.episodeNumber}` : 'Episode unbekannt';
      }
      return `${entry.amount} ${episodeWord(entry.amount)}`;
    case 'book':
      return `${entry.amount} ${bookUnitWord(entry.amount, entry.unit)}`;
    case 'movie':
      return 'Gesehen';
  }
}

/** Returns the distinct years (ascending) in which a medium was consumed, based on its dated entries. */
export function getConsumedYears(medium: Medium): number[] {
  const years = new Set<number>();
  for (const entry of medium.entries) {
    if (entry.date !== null) years.add(yearOfIsoDate(entry.date));
    // Legacy entries have no date but list their years explicitly
    if (entry.legacy) for (const year of entry.legacy.years) years.add(year);
  }
  return [...years].sort((a, b) => a - b);
}

/** Renders the average-per-consumed-day secondary statistic, using the same unit as the main stat. */
export function formatAverage(medium: Medium, average: number): string {
  switch (medium.category) {
    case 'game':
      return formatMinutes(average);
    case 'series':
      // The plural form is chosen from the rounded value that is actually displayed
      return `${formatDecimal(average, 2)} ${episodeWord(Number(average.toFixed(2)))}/Tag`;
    case 'book':
      return `${formatDecimal(average, 2)} ${bookUnitWord(Number(average.toFixed(2)), medium.bookUnit)}/Tag`;
    case 'movie':
      return '';
  }
}
