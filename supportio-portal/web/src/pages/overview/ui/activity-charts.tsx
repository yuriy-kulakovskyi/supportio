import type { ReactNode } from 'react';
import {
  BarSeriesModule,
  CartesianChartModule,
  CategoryAxisModule,
  LineSeriesModule,
  ModuleRegistry,
  NumberAxisModule,
} from 'ag-charts-community';
import type { AgCartesianChartOptions } from 'ag-charts-community';
import { AgCharts } from 'ag-charts-react';

import type { AgentPoint, DayPoint } from '@pages/overview/model/activity';
import { Panel } from '@shared/ui/page';

ModuleRegistry.registerModules([
  CartesianChartModule,
  BarSeriesModule,
  LineSeriesModule,
  CategoryAxisModule,
  NumberAxisModule,
]);

// One series per chart, so one colour: the design's accent (validated
// against the white surface). Axes and grid stay recessive.
const ACCENT = '#2563EB';
const FONT = 'Inter, ui-sans-serif, system-ui, sans-serif';
const MUTED = '#6B7280';
const HAIRLINE = '#EEF0F3';

const base = {
  background: { fill: '#FFFFFF' },
  padding: { top: 8, right: 8, bottom: 0, left: 0 },
  legend: { enabled: false },
  theme: { params: { fontFamily: FONT, textColor: MUTED } },
} satisfies Partial<AgCartesianChartOptions>;

const axisLabel = { color: MUTED, fontSize: 12, fontFamily: FONT };
const gridLine = { style: [{ stroke: HAIRLINE, lineDash: [] as number[] }] };

// A day axis labels every day for a week, then thins out so labels never
// collide: every 3rd day for a month, every 10th for a quarter.
function dayAxisLabel(days: DayPoint[]) {
  const step = days.length <= 7 ? 1 : days.length <= 31 ? 3 : 10;
  const last = days.length - 1;
  const shown = new Set(
    days
      .filter((_, index) => (last - index) % step === 0)
      .map((day) => day.label),
  );
  return {
    ...axisLabel,
    rotation: 0,
    formatter: ({ value }: { value: unknown }) =>
      shown.has(String(value)) ? String(value) : '',
  };
}

// Bars stay ~24px thick: the agent chart's height follows its bar count.
export function agentChartHeight(count: number): number {
  return Math.max(96, count * 36 + 60);
}

export function callsPerDayOptions(days: DayPoint[]): AgCartesianChartOptions {
  return {
    ...base,
    data: days,
    series: [
      {
        type: 'bar',
        xKey: 'label',
        yKey: 'calls',
        yName: 'Calls',
        fill: ACCENT,
        cornerRadius: 4,
      },
    ],
    axes: {
      x: {
        type: 'category',
        position: 'bottom',
        paddingInner: 0.35,
        label: dayAxisLabel(days),
        line: { stroke: HAIRLINE },
      },
      y: {
        type: 'number',
        position: 'left',
        min: 0,
        label: { ...axisLabel, format: '#{.0f}' },
        gridLine,
        line: { enabled: false },
      },
    },
  };
}

export function callsByAgentOptions(
  agents: AgentPoint[],
): AgCartesianChartOptions {
  return {
    ...base,
    data: agents,
    series: [
      {
        type: 'bar',
        direction: 'horizontal',
        xKey: 'agent',
        yKey: 'calls',
        yName: 'Calls',
        fill: ACCENT,
        cornerRadius: 4,
      },
    ],
    axes: {
      x: {
        type: 'category',
        position: 'left',
        paddingInner: 0.45,
        paddingOuter: 0.2,
        label: { ...axisLabel, color: '#4B5563' },
        line: { enabled: false },
      },
      y: {
        type: 'number',
        position: 'bottom',
        min: 0,
        label: { ...axisLabel, format: '#{.0f}' },
        gridLine,
        line: { enabled: false },
      },
    },
  };
}

export function averageLengthOptions(
  days: DayPoint[],
): AgCartesianChartOptions {
  return {
    ...base,
    data: days,
    series: [
      {
        type: 'line',
        xKey: 'label',
        yKey: 'avgMinutes',
        yName: 'Average minutes',
        stroke: ACCENT,
        strokeWidth: 2,
        marker: {
          enabled: true,
          size: 8,
          fill: ACCENT,
          stroke: '#FFFFFF',
          strokeWidth: 2,
        },
      },
    ],
    axes: {
      x: {
        type: 'category',
        position: 'bottom',
        label: dayAxisLabel(days),
        line: { stroke: HAIRLINE },
      },
      y: {
        type: 'number',
        position: 'left',
        min: 0,
        title: { enabled: false },
        label: { ...axisLabel, format: '#{.1f}' },
        gridLine,
        line: { enabled: false },
      },
    },
  };
}

// A chart with its numbers one click away, so nothing hides behind hover.
export function ChartCard({
  title,
  description,
  options,
  table,
  empty,
  height = 256,
}: {
  title: string;
  description: string;
  options: AgCartesianChartOptions;
  table: { headers: [string, string]; rows: [string, string][] };
  empty?: ReactNode;
  height?: number;
}) {
  return (
    <Panel description={description} title={title}>
      {empty ?? (
        <>
          <div style={{ height }}>
            <AgCharts className="h-full w-full" options={options} />
          </div>
          <details className="mt-3 text-[13px]">
            <summary className="w-fit cursor-pointer font-medium text-muted hover:text-ink">
              Show data
            </summary>
            <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-line">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-surface">
                  <tr>
                    {table.headers.map((header) => (
                      <th
                        className="border-b border-line px-3 py-2 text-xs font-medium text-muted"
                        key={header}
                        scope="col"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map(([label, value]) => (
                    <tr
                      className="border-b border-line last:border-0"
                      key={label}
                    >
                      <td className="px-3 py-2 text-body">{label}</td>
                      <td className="px-3 py-2 tabular-nums text-ink">
                        {value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </Panel>
  );
}
