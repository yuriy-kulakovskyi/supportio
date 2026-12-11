import { listCalls, PAGE_SIZE_MAX } from '@shared/api/activity-api';
import type { CallSummary } from '@shared/api/portal-api.interfaces';
import { listAgents } from '@shared/api/telephony-api';

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

// Enough for a busy month; past it the oldest days are undercounted, and
// the page says so.
const MAX_PAGES = 10;
export const MAX_CHARTED_CALLS = MAX_PAGES * PAGE_SIZE_MAX;
// Agents past this many fold into "Other", so the bars stay readable.
const TOP_AGENTS = 7;

export interface DayPoint {
  key: string;
  label: string;
  calls: number;
  // Null on a day without calls, so the line breaks instead of dropping to 0.
  avgMinutes: number | null;
}

export interface AgentPoint {
  agent: string;
  calls: number;
}

export interface Activity {
  days: DayPoint[];
  agents: AgentPoint[];
  total: number;
  capped: boolean;
}

const dayLabel = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function fetchCalls(
  from: Date,
): Promise<{ calls: CallSummary[]; capped: boolean }> {
  const calls: CallSummary[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await listCalls({
      from: from.toISOString(),
      limit: PAGE_SIZE_MAX,
      cursor,
    });
    calls.push(...result.items);
    if (!result.nextCursor) return { calls, capped: false };
    cursor = result.nextCursor;
  }
  return { calls, capped: true };
}

export async function loadActivity(range: RangeDays): Promise<Activity> {
  const today = new Date();
  const from = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - (range - 1),
  );
  const [{ calls, capped }, agents] = await Promise.all([
    fetchCalls(from),
    listAgents(),
  ]);

  // Every day in the range, so quiet days show as gaps, not missing bars.
  const days = new Map<
    string,
    { label: string; calls: number; seconds: number; timed: number }
  >();
  for (let i = 0; i < range; i += 1) {
    const date = new Date(
      from.getFullYear(),
      from.getMonth(),
      from.getDate() + i,
    );
    days.set(dayKey(date), {
      label: dayLabel.format(date),
      calls: 0,
      seconds: 0,
      timed: 0,
    });
  }

  const names = new Map(agents.map((agent) => [agent.id, agent.name]));
  const perAgent = new Map<string, number>();

  for (const call of calls) {
    const day = days.get(dayKey(new Date(call.calledAt)));
    if (day) {
      day.calls += 1;
      if (call.durationSeconds !== null) {
        day.seconds += call.durationSeconds;
        day.timed += 1;
      }
    }
    // A deleted agent keeps its calls; they count under "Deleted agent".
    const name = names.get(call.agentId) ?? 'Deleted agent';
    perAgent.set(name, (perAgent.get(name) ?? 0) + 1);
  }

  const ranked = [...perAgent.entries()]
    .map(([agent, count]) => ({ agent, calls: count }))
    .sort((a, b) => b.calls - a.calls);
  const top = ranked.slice(0, TOP_AGENTS);
  const rest = ranked.slice(TOP_AGENTS).reduce((sum, a) => sum + a.calls, 0);
  if (rest) top.push({ agent: 'Other', calls: rest });

  return {
    days: [...days.entries()].map(([key, day]) => ({
      key,
      label: day.label,
      calls: day.calls,
      avgMinutes: day.timed
        ? Math.round((day.seconds / day.timed / 60) * 10) / 10
        : null,
    })),
    agents: top,
    total: calls.length,
    capped,
  };
}
