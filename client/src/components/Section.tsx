import type { ReactNode } from "react";

interface SectionProps<T> {
  title: string;
  state: { data: T | null; error: Error | null; loading: boolean; reload: () => void };
  isEmpty: (data: T) => boolean;
  emptyMessage: string;
  children: (data: T) => ReactNode;
}

/** A titled box that shows loading, an error with Retry, an empty message, or the data. */
export function Section<T>({ title, state, isEmpty, emptyMessage, children }: SectionProps<T>) {
  const { data, error, loading, reload } = state;

  function renderBody() {
    if (error) {
      return (
        <div role="alert">
          <p className="form-error">{error.message}</p>
          <button type="button" onClick={reload}>
            Retry
          </button>
        </div>
      );
    }
    if (loading || data === null) return <p>Loading…</p>;
    if (isEmpty(data)) return <p className="muted">{emptyMessage}</p>;
    return children(data);
  }

  return (
    <section className="section">
      <h2>{title}</h2>
      {renderBody()}
    </section>
  );
}
