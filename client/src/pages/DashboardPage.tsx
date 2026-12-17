import { Link } from "react-router-dom";
import { getQueue, getSummary, getTopics } from "../api/stats";
import { Icon } from "../components/Icon";
import { QueueList } from "../components/QueueList";
import { Section } from "../components/Section";
import { SummaryCards } from "../components/SummaryCards";
import { WeakTopics, weakestTopics } from "../components/WeakTopics";
import { useAsync } from "../hooks/useAsync";

// Module level so each loader keeps one identity and useAsync only reloads on Retry.
const loadWeakTopics = () => getTopics().then(weakestTopics);

function AddProblemLink({ label }: { label: string }) {
  return (
    <Link to="/problems/new" className="button primary">
      <Icon name="plus" size={18} />
      {label}
    </Link>
  );
}

export function DashboardPage() {
  const queue = useAsync(getQueue);
  const summary = useAsync(getSummary);
  const topics = useAsync(loadWeakTopics);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">What to revisit today, and how your memory is holding up.</p>
        </div>
        <AddProblemLink label="Add problem" />
      </div>
      <Section
        title="Today's queue"
        state={queue}
        isEmpty={(items) => items.length === 0}
        emptyMessage="Nothing to revisit today."
        aside={queue.data && queue.data.length > 0 ? <span className="count-chip">{queue.data.length}</span> : undefined}
      >
        {(items) => <QueueList items={items} />}
      </Section>
      <Section
        title="Summary"
        state={summary}
        isEmpty={(value) => value.totalProblems === 0}
        emptyMessage="No problems yet. Add one to start tracking."
        emptyAction={<AddProblemLink label="Add your first problem" />}
      >
        {(value) => <SummaryCards summary={value} />}
      </Section>
      <Section
        title="Weakest topics"
        state={topics}
        isEmpty={(items) => items.length === 0}
        emptyMessage="Not enough data yet. A topic shows up once 3 of its problems have been attempted."
      >
        {(items) => <WeakTopics topics={items} />}
      </Section>
    </>
  );
}
