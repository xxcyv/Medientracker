// Statistics page: lets the user pick category, time range and display options and shows the
// matching overview and yearly charts. Holds the selection state; the data preparation is in
// chartData.ts and the chart rendering in FilterCharts.tsx.

import { useMemo, useState } from 'react';
import { format, subDays } from 'date-fns';
import { useData } from '../../data/useData';
import { useCategoryFilter } from '../../state/useCategoryFilter';
import { ALL_CATEGORIES, CATEGORY_LABELS } from '../../utils/format';
import { asyncStateView } from '../../components/AsyncState';
import { yearOfIsoDate } from '../../sheets/dateUtils';
import type { Category } from '../../sheets/types';
import {
  bucketLabels,
  buildOverviewSections,
  buildYearlySections,
  resolveDateRange,
  type Granularity,
  type Preset,
} from './chartData';
import { OverviewChartSection, YearlyChartSection, type ChartType } from './FilterCharts';

type Statistic = 'overview' | 'yearly';
type EntryLimit = 5 | 10 | 15 | 'all' | 'custom';
// Options of the "Anzahl Einträge" dropdown, in display order
const ENTRY_LIMIT_OPTIONS: EntryLimit[] = [5, 10, 15, 'all', 'custom'];

const DAYS_VIEW_TOOLTIPS: Record<Category, string> = {
  game: 'Zeige die Anzahl Tage, an denen die Videospiele gespielt wurden',
  series: 'Zeige die Anzahl Tage, an denen die Serien geschaut wurden',
  book: 'Zeige die Anzahl Tage, an denen die Bücher gelesen wurden',
  movie: 'Zeige die Anzahl Tage, an denen die Filme geschaut wurden',
};

const MEDIA_VIEW_LABELS: Record<Category, string> = {
  game: 'Spielzeit',
  series: 'Geschaute Folgen',
  book: 'Gelesene Kapitel/Seiten',
  movie: 'Gesehene Male',
};

const MEDIA_VIEW_TOOLTIPS: Record<Category, string> = {
  game: 'Zeige Spielzeit pro Videospiel an',
  series: 'Zeige geschaute Folgen pro Serie an',
  book: 'Zeige gelesene Kapitel oder Seiten pro Buch an',
  movie: 'Zeige gesehene Male pro Film an',
};

// Category dropdown with an additional "Alle" option, shared by the overview and yearly controls.
function CategorySelect({ value, onChange }: { value: Category | 'all'; onChange: (category: Category | 'all') => void }) {
  return (
    <label>
      Kategorie
      <select value={value} onChange={(event) => onChange(event.target.value as Category | 'all')}>
        <option value="all">Alle</option>
        {ALL_CATEGORIES.map((cat) => (
          <option key={cat} value={cat}>
            {CATEGORY_LABELS[cat]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Lets the user filter tracked entries by category and time range and view the results as a chart. */
export function FiltersPage() {
  const { media, loading, error } = useData();
  const { overviewCategory: category, setOverviewCategory: setCategory, yearlyCategory, setYearlyCategory } =
    useCategoryFilter();
  const [statistic, setStatistic] = useState<Statistic>('overview');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [daysView, setDaysView] = useState(false);
  // The days view only applies while a specific category is selected.
  const overviewDaysView = category !== 'all' && daysView;

  const [preset, setPreset] = useState<Preset>('thisMonth');
  // The custom range starts as the last 7 days
  const [customFrom, setCustomFrom] = useState(() => format(subDays(new Date(), 6), 'yyyy-MM-dd'));
  const [customTo, setCustomTo] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [granularity, setGranularity] = useState<Granularity>('month');
  const [entryLimit, setEntryLimit] = useState<EntryLimit>(15);
  const [customEntryLimit, setCustomEntryLimit] = useState(20);
  const [includeOthers, setIncludeOthers] = useState(false);
  // Resolves the entry-limit selection into the actual number of shown media, with undefined meaning "no limit"
  // (also used for invalid custom input).
  const entryCountLimit =
    entryLimit === 'all' ? undefined : entryLimit === 'custom' ? (customEntryLimit > 0 ? customEntryLimit : undefined) : entryLimit;

  // Resolves the selected preset or custom dates into the date range used by the overview.
  const range = useMemo(() => resolveDateRange(preset, customFrom, customTo), [preset, customFrom, customTo]);

  // Keeps the end date from ever landing before the start date, whichever field the user edits.
  function handleCustomFromChange(value: string) {
    setCustomFrom(value);
    if (customTo < value) setCustomTo(value);
  }

  // Sets the end date, but never before the start date.
  function handleCustomToChange(value: string) {
    setCustomTo(value < customFrom ? customFrom : value);
  }

  // Collects all years with any tracked data, newest first, for the year preset/selector.
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    for (const medium of media) {
      for (const entry of medium.entries) {
        if (entry.date) years.add(yearOfIsoDate(entry.date));
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [media]);

  // Falls back to the most recent available year if the user hasn't picked one yet.
  const effectiveYear = selectedYear ?? availableYears[0] ?? new Date().getFullYear();

  // Overview chart data; recomputed only when the media or one of the options changes.
  const chartSections = useMemo(
    () =>
      buildOverviewSections(media, category, {
        range,
        preset,
        entryLimit: entryCountLimit,
        includeOthers,
        daysView: overviewDaysView,
      }),
    [media, category, range, preset, entryCountLimit, includeOthers, overviewDaysView],
  );

  // The "Andere" option only makes sense if the entry limit actually hides entries in at least one chart.
  const canIncludeOthers = category !== 'all' && chartSections.some((section) => section.hasOthers);

  // X-axis labels of the yearly view, one per month/week/day.
  const yearlyLabels = useMemo(() => bucketLabels(effectiveYear, granularity), [effectiveYear, granularity]);

  // Yearly chart data for the selected category, year and granularity.
  const yearlySections = useMemo(
    () => buildYearlySections(media, yearlyCategory, effectiveYear, granularity),
    [media, yearlyCategory, effectiveYear, granularity],
  );

  // Hooks above must run on every render, so this early return comes after them
  const asyncState = asyncStateView(loading, error);
  if (asyncState) return asyncState;

  return (
    <div className="filters-page">
      <div className="statistic-header">
        <div className="statistic-tabs" role="tablist">
          <button type="button" className={statistic === 'overview' ? 'active' : ''} onClick={() => setStatistic('overview')}>
            Übersicht
          </button>
          <button type="button" className={statistic === 'yearly' ? 'active' : ''} onClick={() => setStatistic('yearly')}>
            Jahresübersicht
          </button>
        </div>

        <button
          type="button"
          className="chart-type-button"
          aria-label={chartType === 'bar' ? 'Als Kreisdiagramm anzeigen' : 'Als Balkendiagramm anzeigen'}
          title={chartType === 'bar' ? 'Als Kreisdiagramm anzeigen' : 'Als Balkendiagramm anzeigen'}
          onClick={() => setChartType(chartType === 'bar' ? 'pie' : 'bar')}
        >
          {/* Shows the chart type that a click switches to. */}
          <svg className="chart-type-icon" viewBox="0 0 16 16" aria-hidden="true">
            {chartType === 'bar' ? (
              <>
                <path d="M8 2a6 6 0 1 0 6 6H8z" />
                <path d="M10 1.5A5.5 5.5 0 0 1 14.5 6H10z" />
              </>
            ) : (
              <path d="M3 13V8M8 13V3M13 13V6" />
            )}
          </svg>
        </button>
      </div>

      {statistic === 'overview' && (
        <>
          <div className="filters-controls">
            <CategorySelect value={category} onChange={setCategory} />
            <label>
              Zeitraum
              <select value={preset} onChange={(event) => setPreset(event.target.value as Preset)}>
                <option value="last7Days">Letzte 7 Tage</option>
                <option value="thisMonth">Dieser Monat</option>
                <option value="last3Months">Letzte 3 Monate</option>
                {availableYears.map((year) => (
                  <option key={year} value={`year-${year}`}>
                    {year}
                  </option>
                ))}
                <option value="allTime">Gesamter Zeitraum</option>
                <option value="custom">Eigener Zeitraum</option>
              </select>
            </label>
            {preset === 'custom' && (
              // Both date inputs limit each other so the range can't become invalid
              <>
                <label>
                  Von
                  <input
                    type="date"
                    value={customFrom}
                    max={customTo}
                    onChange={(event) => handleCustomFromChange(event.target.value)}
                  />
                </label>
                <label>
                  Bis
                  <input
                    type="date"
                    value={customTo}
                    min={customFrom}
                    onChange={(event) => handleCustomToChange(event.target.value)}
                  />
                </label>
              </>
            )}
            {category !== 'all' && (
              <label>
                Anzahl Einträge
                <select
                  value={entryLimit}
                  onChange={(event) =>
                    setEntryLimit(
                      (event.target.value === 'all' || event.target.value === 'custom'
                        ? event.target.value
                        : Number(event.target.value)) as EntryLimit,
                    )
                  }
                >
                  {ENTRY_LIMIT_OPTIONS.map((limit) => (
                    <option key={limit} value={limit}>
                      {limit === 'all' ? 'Alle' : limit === 'custom' ? 'Eigener Wert' : limit}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {category !== 'all' && entryLimit === 'custom' && (
              <label>
                Wert
                <input
                  type="number"
                  min={1}
                  value={customEntryLimit}
                  onChange={(event) => setCustomEntryLimit(Number(event.target.value))}
                />
              </label>
            )}
            {canIncludeOthers && (
              <label className="filters-checkbox">
                <input type="checkbox" checked={includeOthers} onChange={(event) => setIncludeOthers(event.target.checked)} />
                „Andere“ anzeigen
              </label>
            )}
            {category !== 'all' && (
              <button
                type="button"
                className="filters-toggle"
                title={overviewDaysView ? MEDIA_VIEW_TOOLTIPS[category] : DAYS_VIEW_TOOLTIPS[category]}
                onClick={() => setDaysView((value) => !value)}
              >
                {overviewDaysView ? MEDIA_VIEW_LABELS[category] : 'Anzahl Tage'}
              </button>
            )}
          </div>

          {chartSections.map((section) => (
            <OverviewChartSection
              key={section.key}
              section={section}
              category={category}
              daysView={overviewDaysView}
              chartType={chartType}
            />
          ))}
        </>
      )}

      {statistic === 'yearly' && (
        <>
          <div className="filters-controls">
            <CategorySelect value={yearlyCategory} onChange={setYearlyCategory} />
            <label>
              Jahr
              <select value={effectiveYear} onChange={(event) => setSelectedYear(Number(event.target.value))}>
                {availableYears.length === 0 && <option value={effectiveYear}>{effectiveYear}</option>}
                {availableYears.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Anzeige
              <select value={granularity} onChange={(event) => setGranularity(event.target.value as Granularity)}>
                <option value="month">Pro Monat</option>
                <option value="week">Pro Woche</option>
                <option value="day">Pro Tag</option>
              </select>
            </label>
          </div>

          {yearlySections.map((section) => (
            <YearlyChartSection
              key={section.key}
              section={section}
              category={yearlyCategory}
              bucketLabels={yearlyLabels}
              year={effectiveYear}
              chartType={chartType}
            />
          ))}
        </>
      )}
    </div>
  );
}
