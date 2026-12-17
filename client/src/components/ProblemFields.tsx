import type { ReactNode } from "react";
import { formatDate } from "../api/format";
import { DIFFICULTY_OPTIONS, labelFor, PLATFORM_OPTIONS } from "../api/options";
import type { Problem } from "../api/types";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd className="plain">{children}</dd>
    </div>
  );
}

/** The read-only view of a problem and its schedule. */
export function ProblemFields({ problem, timezone }: { problem: Problem; timezone: string }) {
  return (
    <dl className="stats details">
      <Row label="Difficulty">{labelFor(DIFFICULTY_OPTIONS, problem.difficulty)}</Row>
      <Row label="Platform">{labelFor(PLATFORM_OPTIONS, problem.platform)}</Row>
      <Row label="Topics">{problem.topics.length > 0 ? problem.topics.join(", ") : "–"}</Row>
      {problem.url && (
        <Row label="URL">
          <a href={problem.url} target="_blank" rel="noreferrer">
            {problem.url}
          </a>
        </Row>
      )}
      {problem.notes && <Row label="Notes">{problem.notes}</Row>}
      <Row label="Next review">{formatDate(problem.nextReviewAt, timezone)}</Row>
      <Row label="Last reviewed">{formatDate(problem.lastReviewedAt, timezone)}</Row>
      <Row label="Interval">{problem.intervalDays === 1 ? "1 day" : `${problem.intervalDays} days`}</Row>
      <Row label="Ease">{problem.ease}</Row>
    </dl>
  );
}
