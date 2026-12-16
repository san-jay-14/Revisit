import { getQueue, getSummary, getTopics } from "../api/stats";
import { QueueList } from "../components/QueueList";
import { Section } from "../components/Section";
import { SummaryCards } from "../components/SummaryCards";
import { WeakTopics, weakestTopics } from "../components/WeakTopics";
import { useAsync } from "../hooks/useAsync";

// Module level so each loader keeps one identity and useAsync only reloads on Retry.
const loadWeakTopics = () => getTopics().then(weakestTopics);

export function DashboardPage() {
  const queue = useAsync(getQueue);
  const summary = useAsync(getSummary);
  const topics = useAsync(loadWeakTopics);

  return (
    <>
      <h1>Dashboard</h1>
      <Section
        title="Today's queue"
        state={queue}
        isEmpty={(items) => items.length === 0}
        emptyMessage="Nothing to revisit today."
      >
        {(items) => <QueueList items={items} />}
      </Section>
      <Section
        title="Summary"
        state={summary}
        isEmpty={(value) => value.totalProblems === 0}
        emptyMessage="No problems yet. Add one to start tracking."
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
