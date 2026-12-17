import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { formatDate } from "../api/format";
import { labelFor, PLATFORM_OPTIONS } from "../api/options";
import type { ProblemListItem } from "../api/types";
import { useAuth } from "../hooks/useAuth";

export function ProblemList({ items }: { items: ProblemListItem[] }) {
  const { user } = useAuth();
  const timezone = user?.timezone ?? "UTC";
  return (
    <ul className="rows">
      {items.map((problem, index) => (
        <li key={problem.id} className="row row-wide" style={{ "--i": Math.min(index, 12) } as CSSProperties}>
          <span className={`dot dot-${problem.difficulty}`} aria-hidden="true" />
          <div className="row-main">
            <Link to={`/problems/${problem.id}`} className="row-title">
              {problem.title}
            </Link>
            <span className="muted row-sub">
              {labelFor(PLATFORM_OPTIONS, problem.platform)}
              {problem.topics.length > 0 && ` · ${problem.topics.join(", ")}`}
            </span>
          </div>
          <span className={`badge badge-${problem.difficulty}`}>{problem.difficulty}</span>
          <span className="muted meta">{problem.attemptCount === 1 ? "1 attempt" : `${problem.attemptCount} attempts`}</span>
          <span className="muted meta">Next review: {formatDate(problem.nextReviewAt, timezone)}</span>
        </li>
      ))}
    </ul>
  );
}
