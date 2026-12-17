import type { DayCount, Summary } from "../api/types";
import { Icon, type IconName } from "./Icon";

function percent(rate: number | null): string {
  return rate === null ? "–" : `${Math.round(rate * 100)}%`;
}

function Stat({ label, value, icon, tone }: { label: string; value: string | number; icon: IconName; tone?: "warn" | "good" }) {
  return (
    <div className={`stat${tone ? ` stat-${tone}` : ""}`}>
      <span className="stat-icon">
        <Icon name={icon} size={18} />
      </span>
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
      {days.map((day, index) => (
        <li key={day.date} aria-label={`${day.date}: ${day.count} attempts`} title={`${day.date}: ${day.count}`}>
          <span className="bar-count">{day.count}</span>
          <span className="bar-track">
            <span
              className={`bar${index === days.length - 1 ? " bar-today" : ""}`}
              style={{ height: `${(day.count / busiest) * 100}%`, animationDelay: `${index * 45}ms` }}
            />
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
        <Stat label="Problems" value={summary.totalProblems} icon="layers" />
        <Stat label="Attempts" value={summary.totalAttempts} icon="check" />
        <Stat label="Due today" value={summary.dueToday} icon="clock" tone={summary.dueToday > 0 ? "good" : undefined} />
        <Stat label="Overdue" value={summary.overdue} icon="alert" tone={summary.overdue > 0 ? "warn" : undefined} />
        <Stat label="Current streak" value={summary.currentStreak} icon="flame" />
        <Stat label="Longest streak" value={summary.longestStreak} icon="flame" />
        <Stat label="Solved alone" value={percent(summary.solvedAloneRate)} icon="target" />
      </dl>
      <h3 className="subhead">Last 7 days</h3>
      <AttemptBars days={summary.attemptsLast7Days} />
    </>
  );
}
