import { useState } from 'react';
import { Link } from 'react-router';

import {
  listCallerProfiles,
  listCalls,
  listResolvedCases,
  PAGE_SIZE_MAX,
} from '@shared/api/activity-api';
import { listPhoneNumbers } from '@shared/api/portal-api';
import type { Page } from '@shared/api/portal-api.interfaces';
import { useAsync } from '@shared/lib/use-async';
import {
  loadActivity,
  MAX_CHARTED_CALLS,
  RANGES,
} from '@pages/overview/model/activity';
import type { Activity, RangeDays } from '@pages/overview/model/activity';
import {
  agentChartHeight,
  averageLengthOptions,
  callsByAgentOptions,
  callsPerDayOptions,
  ChartCard,
} from '@pages/overview/ui/activity-charts';
import { EmptyState, LoadState, PageHeader } from '@shared/ui/page';

interface Stat {
  label: string;
  value: string;
  note: string;
  to: string;
}

// The API pages these lists and has no counts, so one full page tells the
// figure, or that there are more than a page holds.
function countOf(page: Page<unknown>): string {
  return `${page.items.length}${page.nextCursor ? '+' : ''}`;
}

function startOfMonth(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
}

async function loadStats(): Promise<Stat[]> {
  const [calls, numbers, profiles, cases] = await Promise.allSettled([
    listCalls({ from: startOfMonth(), limit: PAGE_SIZE_MAX }),
    listPhoneNumbers(),
    listCallerProfiles({ limit: PAGE_SIZE_MAX }),
    listResolvedCases({ limit: PAGE_SIZE_MAX }),
  ]);

  const active =
    numbers.status === 'fulfilled'
      ? numbers.value.filter((number) => !number.releasedAt)
      : null;
  const withoutAgent = active?.filter((number) => !number.agentId).length;

  return [
    {
      label: 'Calls this month',
      value: calls.status === 'fulfilled' ? countOf(calls.value) : '—',
      note: 'Across all agents',
      to: '/calls',
    },
    {
      label: 'Active numbers',
      value: active ? String(active.length) : '—',
      note: !active
        ? 'Could not be loaded'
        : active.length === 0
          ? 'Rent your first number'
          : withoutAgent
            ? `${withoutAgent} without an agent`
            : 'All answered by an agent',
      to: '/phone-numbers',
    },
    {
      label: 'Caller profiles',
      value: profiles.status === 'fulfilled' ? countOf(profiles.value) : '—',
      note: 'Returning callers recognised',
      to: '/caller-profiles',
    },
    {
      label: 'Resolved cases',
      value: cases.status === 'fulfilled' ? countOf(cases.value) : '—',
      note: 'Learned from calls',
      to: '/resolved-cases',
    },
  ];
}

export function OverviewPage() {
  const { data: stats } = useAsync(loadStats, []);
  const [range, setRange] = useState<RangeDays>(30);

  return (
    <>
      <PageHeader
        description="Your AI phone support at a glance"
        title="Overview"
      />
      <section
        aria-busy={!stats}
        aria-label="Key figures"
        className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]"
      >
        {(stats ?? PLACEHOLDERS).map((stat) => (
          <Link
            className="flex flex-col gap-1.5 rounded-xl border border-line px-5 py-[18px] transition hover:border-line-strong hover:bg-surface"
            key={stat.label}
            to={stat.to}
          >
            <span className="text-[13px] text-muted">{stat.label}</span>
            <span className="text-[28px] font-bold tracking-[-0.02em]">
              {stat.value}
            </span>
            <span className="text-xs text-muted">{stat.note}</span>
          </Link>
        ))}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Call activity</h2>
        <div
          aria-label="Time range"
          className="inline-flex rounded-lg border border-line-strong p-0.5"
          role="group"
        >
          {RANGES.map((days) => (
            <button
              aria-pressed={range === days}
              className={`h-8 rounded-md px-3 text-[13px] font-medium transition ${
                range === days
                  ? 'bg-accent-soft text-accent'
                  : 'text-body hover:bg-subtle hover:text-ink'
              }`}
              key={days}
              onClick={() => setRange(days)}
              type="button"
            >
              {days} days
            </button>
          ))}
        </div>
      </div>
      {/* Keyed by the range, so a new range starts from a clean load. */}
      <ActivitySection key={range} range={range} />
    </>
  );
}

function ActivitySection({ range }: { range: RangeDays }) {
  const activity = useAsync(() => loadActivity(range), []);

  if (!activity.data) {
    return <LoadState error={activity.error} onRetry={activity.reload} />;
  }
  return <ActivityCharts activity={activity.data} range={range} />;
}

function ActivityCharts({
  activity,
  range,
}: {
  activity: Activity;
  range: RangeDays;
}) {
  const noCalls = activity.total === 0 && (
    <EmptyState
      description="Charts fill in once your agents have answered calls."
      title={`No calls in the last ${range} days`}
    />
  );
  const timed = activity.days.filter((day) => day.avgMinutes !== null);

  return (
    <>
      {activity.capped && (
        <p className="text-[13px] text-muted" role="note">
          Charting your latest {MAX_CHARTED_CALLS.toLocaleString()} calls; the
          earliest days of this range include only some of theirs.
        </p>
      )}
      <ChartCard
        description={`${activity.total.toLocaleString()} calls in the last ${range} days`}
        empty={noCalls || undefined}
        options={callsPerDayOptions(activity.days)}
        table={{
          headers: ['Day', 'Calls'],
          rows: activity.days.map((day) => [day.label, String(day.calls)]),
        }}
        title="Calls per day"
      />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <ChartCard
          description="Who answered them, most first"
          empty={noCalls || undefined}
          height={agentChartHeight(activity.agents.length)}
          options={callsByAgentOptions(activity.agents)}
          table={{
            headers: ['Agent', 'Calls'],
            rows: activity.agents.map((a) => [a.agent, String(a.calls)]),
          }}
          title="Calls by agent"
        />
        <ChartCard
          description="Minutes per call, on days with calls"
          empty={
            noCalls ||
            (!timed.length && (
              <EmptyState
                description="No call in this range reported its length."
                title="No call lengths yet"
              />
            )) ||
            undefined
          }
          options={averageLengthOptions(activity.days)}
          table={{
            headers: ['Day', 'Average minutes'],
            rows: timed.map((day) => [day.label, String(day.avgMinutes)]),
          }}
          title="Average call length"
        />
      </div>
    </>
  );
}

const PLACEHOLDERS: Stat[] = [
  { label: 'Calls this month', value: '—', note: 'Loading…', to: '/calls' },
  {
    label: 'Active numbers',
    value: '—',
    note: 'Loading…',
    to: '/phone-numbers',
  },
  {
    label: 'Caller profiles',
    value: '—',
    note: 'Loading…',
    to: '/caller-profiles',
  },
  {
    label: 'Resolved cases',
    value: '—',
    note: 'Loading…',
    to: '/resolved-cases',
  },
];
