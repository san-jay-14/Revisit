import type { CSSProperties } from "react";
import type { TopicStat } from "../api/types";

export const MAX_WEAK_TOPICS = 5;

/** Topics with enough data, keeping the server's order (lowest mastery first), at most five. */
export function weakestTopics(topics: TopicStat[]): TopicStat[] {
  return topics.filter((topic) => topic.enoughData).slice(0, MAX_WEAK_TOPICS);
}

export function WeakTopics({ topics }: { topics: TopicStat[] }) {
  return (
    <ol className="rows topics">
      {topics.map((topic, index) => (
        <li key={topic.topic} className="row topic-row" style={{ "--i": index } as CSSProperties}>
          <div className="topic-head">
            <strong>{topic.topic}</strong>
            <span>{topic.masteryPercent === null ? "–" : `${topic.masteryPercent}% mastered`}</span>
            <span className="muted">{topic.attemptedProblems} problems attempted</span>
          </div>
          <span className="meter" aria-hidden="true">
            <span className="meter-fill" style={{ width: `${topic.masteryPercent ?? 0}%` }} />
          </span>
        </li>
      ))}
    </ol>
  );
}
