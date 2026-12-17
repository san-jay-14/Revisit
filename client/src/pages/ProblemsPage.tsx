import { useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { listProblems, listQuery } from "../api/problems";
import type { ProblemFilters as Filters } from "../api/types";
import { Icon } from "../components/Icon";
import { Pagination } from "../components/Pagination";
import { ProblemFilters } from "../components/ProblemFilters";
import { ProblemList } from "../components/ProblemList";
import { Section } from "../components/Section";
import { useAsync } from "../hooks/useAsync";

const FILTER_KEYS = ["topic", "difficulty", "platform", "q"] as const;

function readFilters(params: URLSearchParams): Filters {
  const page = Number.parseInt(params.get("page") ?? "", 10);
  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    topic: params.get("topic") ?? "",
    difficulty: params.get("difficulty") ?? "",
    platform: params.get("platform") ?? "",
    q: params.get("q") ?? "",
  };
}

/** The URL holds only what is set, so a default page looks like "/problems". */
function toSearchParams(filters: Filters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) if (filters[key] !== "") params.set(key, filters[key]);
  if (filters.page > 1) params.set("page", String(filters.page));
  return params;
}

export function ProblemsPage() {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const query = listQuery(filters);
  // Only the query string decides when to load again, not the identity of `filters`.
  const loader = useCallback(() => listProblems(filters), [query]);
  const problems = useAsync(loader);

  // Changing any filter goes back to page 1. Changing only the page keeps them.
  const change = (changes: Partial<Filters>) =>
    setParams(toSearchParams({ ...filters, page: 1, ...changes }));
  const clear = () => setParams(toSearchParams({ page: 1, topic: "", difficulty: "", platform: "", q: "" }));
  const isFiltered = FILTER_KEYS.some((key) => filters[key] !== "");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Problems</h1>
          <p className="muted">Everything you are tracking.</p>
        </div>
        <Link to="/problems/new" className="button primary">
          <Icon name="plus" size={18} />
          Add problem
        </Link>
      </div>
      <ProblemFilters
        key={`${filters.q}|${filters.topic}`}
        filters={filters}
        onChange={change}
        onClear={clear}
      />
      <Section
        title="Results"
        state={problems}
        isEmpty={(result) => result.total === 0}
        emptyMessage={isFiltered ? "No problems match these filters." : "No problems yet. Add one to start tracking."}
      >
        {(result) => (
          <>
            <ProblemList items={result.items} />
            <Pagination
              page={result.page}
              pageSize={result.pageSize}
              total={result.total}
              onPage={(page) => change({ page })}
            />
          </>
        )}
      </Section>
    </>
  );
}
