import { Link } from "react-router-dom";
import { formatDate } from "../api/format";
import { labelFor, PLATFORM_OPTIONS } from "../api/options";
import type { ProblemListItem } from "../api/types";
import { useAuth } from "../hooks/useAuth";

export function ProblemList({ items }: { items: ProblemListItem[] }) {
  const { user } = useAuth();
  const timezone = user?.timezone ?? "UTC";
  return (
    <ul className="queue">
      {items.map((problem) => (
        <li key={problem.id}>
          <Link to={`/problems/${problem.id}`}>{problem.title}</Link>
          <span className={`badge badge-${problem.difficulty}`}>{problem.difficulty}</span>
          <span className="muted">{labelFor(PLATFORM_OPTIONS, problem.platform)}</span>
          {problem.topics.length > 0 && <span className="muted">{problem.topics.join(", ")}</span>}
          <span className="muted">{problem.attemptCount === 1 ? "1 attempt" : `${problem.attemptCount} attempts`}</span>
          <span className="muted">Next review: {formatDate(problem.nextReviewAt, timezone)}</span>
        </li>
      ))}
    </ul>
  );
}
