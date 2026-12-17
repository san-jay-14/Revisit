import { formatDate } from "../api/format";
import { labelFor, OUTCOME_OPTIONS } from "../api/options";
import type { Attempt } from "../api/types";

interface AttemptHistoryProps {
  /** Newest first, as the server sends them. */
  attempts: Attempt[];
  timezone: string;
}

export function AttemptHistory({ attempts, timezone }: AttemptHistoryProps) {
  if (attempts.length === 0) return <p className="muted">No attempts yet.</p>;
  return (
    <ol className="attempts timeline">
      {attempts.map((attempt) => (
        <li key={attempt.attemptedAt} className={`outcome-${attempt.outcome}`}>
          <strong>{formatDate(attempt.attemptedAt, timezone)}</strong>
          <span className="outcome-tag">{labelFor(OUTCOME_OPTIONS, attempt.outcome)}</span>
          <span className="muted">{attempt.timeMinutes} min</span>
          <span className="muted">confidence {attempt.confidence}/5</span>
          {attempt.note && <span className="attempt-note">{attempt.note}</span>}
        </li>
      ))}
    </ol>
  );
}
