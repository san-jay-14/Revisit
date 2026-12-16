import type { DayCount, Summary } from "../api/types";

function percent(rate: number | null): string {
  return rate === null ? "–" : `${Math.round(rate * 100)}%`;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Seven bars, oldest to newest. Bar height is the day's share of the busiest day. */
function AttemptBars({ days }: { days: DayCount[] }) {
  const busiest = Math.max(1, ...days.map((day) => day.count));
  return (
    <ul className="bars" aria-label="Attempts in the last 7 days">
      {days.map((day) => (
        <li key={day.date} aria-label={`${day.date}: ${day.count} attempts`}>
          <span className="bar-count">{day.count}</span>
          <span className="bar-track">
            <span className="bar" style={{ height: `${(day.count / busiest) * 100}%` }} />
          </span>
          <span className="bar-date">{day.date.slice(5)}</span>
        </li>
      ))}
    </ul>
  );
}

export function SummaryCards({ summary }: { summary: Summary }) {
  return (
    <>
      <dl className="stats">
        <Stat label="Problems" value={summary.totalProblems} />
        <Stat label="Attempts" value={summary.totalAttempts} />
        <Stat label="Due today" value={summary.dueToday} />
        <Stat label="Overdue" value={summary.overdue} />
        <Stat label="Current streak" value={summary.currentStreak} />
        <Stat label="Longest streak" value={summary.longestStreak} />
        <Stat label="Solved alone" value={percent(summary.solvedAloneRate)} />
      </dl>
      <AttemptBars days={summary.attemptsLast7Days} />
    </>
  );
}
