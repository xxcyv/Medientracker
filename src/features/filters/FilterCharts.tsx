// Chart components of the statistics page: theme-aware bar and pie charts and the overview and
// yearly chart sections (heading, summary line and chart) built on top of them.

import { Bar, Pie } from 'react-chartjs-2';
import { ArcElement, BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip, type ChartData } from 'chart.js';
import { useTheme } from '../../theme/useTheme';
import { ALL_CATEGORIES, formatMinutes, formatPercentage } from '../../utils/format';
import { CATEGORY_CHART_COLORS } from '../../utils/categoryColors';
import { OTHERS_LABEL, type ChartSection, type YearlySection } from './chartData';
import type { Category } from '../../sheets/types';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

export type ChartType = 'bar' | 'pie';

const OTHERS_COLOR = '#9aa0a6';
const ALL_CATEGORY_COLORS = ALL_CATEGORIES.map((cat) => CATEGORY_CHART_COLORS[cat]);

// Tooltip formatter shared by all pie charts, showing each slice's percentage share.
const PIE_TOOLTIP = {
  callbacks: { label: (context: { label?: string; parsed?: number }) => `${context.label}: ${formatPercentage(context.parsed ?? 0)}%` },
};

// Adds up all numbers of a list.
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Generates N evenly distinguishable colors (golden-angle hue rotation) for pie slices that don't already have a fixed category color. */
function generateSlicePalette(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `hsl(${Math.round((index * 137.508) % 360)}, 65%, 55%)`);
}

/** Converts raw values into percentages of their total, for the pie chart view. */
function toPercentages(values: number[], total: number): number[] {
  return values.map((value) => (total > 0 ? (value / total) * 100 : 0));
}

/** Lowercases only a leading adjective (e.g. "Aufrufe" -> "aufrufe") so the noun stays capitalized when the label is inlined into a sentence. */
function toInlineLabel(label: string): string {
  const [first, ...rest] = label.split(' ');
  return rest.length === 0 ? first : [first.toLowerCase(), ...rest].join(' ');
}

// Chart.js draws to a canvas, so it can't pick up CSS variables. Mutating ChartJS.defaults only
// affects charts at creation time, not already-rendered ones, so these colors are passed explicitly
// into every chart's options to keep labels readable when the theme is toggled.
// Returns the axis and grid colors matching the current theme.
function useChartColors() {
  const { theme } = useTheme();
  return {
    tickColor: theme === 'dark' ? '#eceef2' : '#1b1b1f',
    gridColor: theme === 'dark' ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.1)',
  };
}

interface ThemedBarProps {
  labels: string[];
  datasets: ChartData<'bar'>['datasets'];
  showLegend: boolean;
  /** Formats the y-axis and tooltips as "<h>:<mm>h" instead of plain numbers (for game time). */
  valuesAreMinutes: boolean;
}

// Bar chart with axis, grid and legend colors taken from the current theme.
function ThemedBar({ labels, datasets, showLegend, valuesAreMinutes }: ThemedBarProps) {
  const { tickColor, gridColor } = useChartColors();

  return (
    <Bar
      data={{ labels, datasets }}
      options={{
        responsive: true,
        color: tickColor,
        plugins: {
          legend: { display: showLegend, labels: { color: tickColor } },
          tooltip: valuesAreMinutes ? { callbacks: { label: (context) => formatMinutes(context.parsed.y ?? 0) } } : undefined,
        },
        scales: {
          x: { ticks: { color: tickColor }, grid: { color: gridColor } },
          y: {
            ticks: {
              color: tickColor,
              ...(valuesAreMinutes ? { callback: (value) => formatMinutes(Number(value)) } : {}),
            },
            grid: { color: gridColor },
          },
        },
      }}
    />
  );
}

interface ThemedPieProps {
  labels: string[];
  values: number[];
  colors: string[];
}

// Pie chart showing each value as its percentage share, with legend colors from the current theme.
function ThemedPie({ labels, values, colors }: ThemedPieProps) {
  const { tickColor } = useChartColors();

  return (
    <div className="filters-pie-wrapper">
      <Pie
        data={{ labels, datasets: [{ data: toPercentages(values, sum(values)), backgroundColor: colors }] }}
        options={{
          responsive: true,
          maintainAspectRatio: false,
          color: tickColor,
          plugins: { legend: { display: true, labels: { color: tickColor } }, tooltip: PIE_TOOLTIP },
        }}
      />
    </div>
  );
}

// Builds the text above an overview chart, depending on which kind of overview it is.
function overviewSummary(section: ChartSection, category: Category | 'all', summaryTotal: number): string {
  if (section.dayCoverage) return `${section.dayCoverage.consumed} von ${section.dayCoverage.total} Tagen insgesamt`;
  if (section.distinctDays !== undefined) return `${section.distinctDays} Tage insgesamt`;
  // Game time is shown as "<h>:<mm>h", everything else as a plain number
  const total = category === 'game' ? formatMinutes(summaryTotal) : summaryTotal;
  return `${total} ${toInlineLabel(section.valueLabel)} insgesamt`;
}

// Bar colors of an overview chart: one per category for "Alle", otherwise the category color
// with a neutral gray bar for "Andere".
function overviewBarColors(category: Category | 'all', section: ChartSection): string | string[] {
  if (category === 'all') return ALL_CATEGORY_COLORS;
  if (!section.includesOthers) return CATEGORY_CHART_COLORS[category];
  const lastIndex = section.values.length - 1;
  return section.values.map((_, index) => (index === lastIndex ? OTHERS_COLOR : CATEGORY_CHART_COLORS[category]));
}

// Slice colors of an overview pie chart: category colors for "Alle", otherwise a generated
// palette with a neutral gray slice for "Andere".
function overviewPieColors(category: Category | 'all', section: ChartSection): string[] {
  if (category === 'all') return ALL_CATEGORY_COLORS;
  if (!section.includesOthers) return generateSlicePalette(section.values.length);
  return [...generateSlicePalette(section.values.length - 1), OTHERS_COLOR];
}

interface OverviewChartSectionProps {
  section: ChartSection;
  category: Category | 'all';
  /** True while per-medium "days" counts (instead of amounts) are shown. */
  daysView: boolean;
  chartType: ChartType;
}

/** One overview chart (bar or pie) with its heading and summary line. */
export function OverviewChartSection({ section, category, daysView, chartType }: OverviewChartSectionProps) {
  const sectionTotal = sum(section.values);
  // "Andere" is the last value and is excluded from the displayed sum.
  const summaryTotal = section.includesOthers ? sectionTotal - section.values[section.values.length - 1] : sectionTotal;

  return (
    <div className="filters-chart-section">
      {section.title && <h3>{section.title}</h3>}
      <p className="filters-summary">
        {overviewSummary(section, category, summaryTotal)}
        {section.includesOthers && ` („${OTHERS_LABEL}“ ausgenommen)`}
      </p>

      {chartType === 'bar' ? (
        <ThemedBar
          labels={section.labels}
          datasets={[{ label: section.valueLabel, data: section.values, backgroundColor: overviewBarColors(category, section) }]}
          showLegend={false}
          valuesAreMinutes={category === 'game' && !daysView}
        />
      ) : (
        <ThemedPie labels={section.labels} values={section.values} colors={overviewPieColors(category, section)} />
      )}
    </div>
  );
}

interface YearlyChartSectionProps {
  section: YearlySection;
  category: Category | 'all';
  /** One label per bucket (month/week/day) of the year. */
  bucketLabels: string[];
  year: number;
  chartType: ChartType;
}

/** One yearly chart (bar or pie) with its heading and summary line. */
export function YearlyChartSection({ section, category, bucketLabels, year, chartType }: YearlyChartSectionProps) {
  const datasetTotals = section.datasets.map((dataset) => sum(dataset.data));
  // Total over all datasets, shown in the summary line
  const sectionTotal = sum(datasetTotals);
  // Pie view: with multiple datasets ("Alle" categories) each dataset becomes one slice (its yearly total);
  // otherwise each bucket (month/week/day) of the single dataset becomes one slice.
  const isMultiDataset = section.datasets.length > 1;
  const pieLabels = isMultiDataset ? section.datasets.map((dataset) => dataset.label) : bucketLabels;
  const pieValues = isMultiDataset ? datasetTotals : (section.datasets[0]?.data ?? []);
  const pieColors = isMultiDataset ? section.datasets.map((dataset) => dataset.backgroundColor) : generateSlicePalette(pieValues.length);

  return (
    <div className="filters-chart-section">
      {section.title && <h3>{section.title}</h3>}
      <p className="filters-summary">
        {category === 'game' ? formatMinutes(sectionTotal) : sectionTotal} {toInlineLabel(section.valueLabel)} in {year}
      </p>

      {chartType === 'bar' ? (
        <ThemedBar
          labels={bucketLabels}
          datasets={section.datasets}
          showLegend={category === 'all'}
          valuesAreMinutes={category === 'game'}
        />
      ) : (
        <ThemedPie labels={pieLabels} values={pieValues} colors={pieColors} />
      )}
    </div>
  );
}
