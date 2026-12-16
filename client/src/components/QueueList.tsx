import { Link } from "react-router-dom";
import type { QueueItem } from "../api/types";

function dueLabel(daysOverdue: number): string {
  if (daysOverdue === 0) return "due today";
  return daysOverdue === 1 ? "1 day overdue" : `${daysOverdue} days overdue`;
}

export function QueueList({ items }: { items: QueueItem[] }) {
  return (
    <ul className="queue">
      {items.map((item) => (
        <li key={item.id}>
          <Link to={`/problems/${item.id}`}>{item.title}</Link>
          <span className={`badge badge-${item.difficulty}`}>{item.difficulty}</span>
          {item.topics.length > 0 && <span className="muted">{item.topics.join(", ")}</span>}
          <span className={item.daysOverdue > 0 ? "overdue" : "muted"}>{dueLabel(item.daysOverdue)}</span>
        </li>
      ))}
    </ul>
  );
}
