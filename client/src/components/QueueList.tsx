import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { QueueItem } from "../api/types";

function dueLabel(daysOverdue: number): string {
  if (daysOverdue === 0) return "due today";
  return daysOverdue === 1 ? "1 day overdue" : `${daysOverdue} days overdue`;
}

export function QueueList({ items }: { items: QueueItem[] }) {
  return (
    <ul className="rows queue">
      {items.map((item) => (
        <li key={item.id} className="row" style={{ "--i": Math.min(items.indexOf(item), 12) } as CSSProperties}>
          <span className={`dot dot-${item.difficulty}`} aria-hidden="true" />
          <div className="row-main">
            <Link to={`/problems/${item.id}`} className="row-title">
              {item.title}
            </Link>
            {item.topics.length > 0 && <span className="muted row-sub">{item.topics.join(", ")}</span>}
          </div>
          <span className={`badge badge-${item.difficulty}`}>{item.difficulty}</span>
          <span className={`pill ${item.daysOverdue > 0 ? "pill-late overdue" : "pill-today muted"}`}>{dueLabel(item.daysOverdue)}</span>
        </li>
      ))}
    </ul>
  );
}
