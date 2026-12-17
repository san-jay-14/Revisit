import type { ReactNode } from "react";
import { Icon } from "./Icon";

interface SectionProps<T> {
  title: string;
  state: { data: T | null; error: Error | null; loading: boolean; reload: () => void };
  isEmpty: (data: T) => boolean;
  emptyMessage: string;
  /** Shown under the empty message, for example a link to add the first item. */
  emptyAction?: ReactNode;
  /** Shown to the right of the title. */
  aside?: ReactNode;
  children: (data: T) => ReactNode;
}

function Skeleton() {
  return (
    <div className="skeleton" role="status">
      <span className="visually-hidden">Loading…</span>
      <span className="skeleton-line" />
      <span className="skeleton-line" />
      <span className="skeleton-line short" />
    </div>
  );
}

/** A titled card that shows loading, an error with Retry, an empty message, or the data. */
export function Section<T>({ title, state, isEmpty, emptyMessage, emptyAction, aside, children }: SectionProps<T>) {
  const { data, error, loading, reload } = state;

  function renderBody() {
    if (error) {
      return (
        <div role="alert" className="state state-error">
          <Icon name="alert" size={26} />
          <p className="form-error">{error.message}</p>
          <button type="button" onClick={reload}>
            Retry
          </button>
        </div>
      );
    }
    if (loading || data === null) return <Skeleton />;
    if (isEmpty(data)) {
      return (
        <div className="state">
          <Icon name="inbox" size={26} />
          <p className="muted">{emptyMessage}</p>
          {emptyAction}
        </div>
      );
    }
    return children(data);
  }

  return (
    <section className="section card">
      <div className="section-head">
        <h2>{title}</h2>
        {aside}
      </div>
      {renderBody()}
    </section>
  );
}
