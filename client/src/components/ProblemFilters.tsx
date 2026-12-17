import { useState, type FormEvent } from "react";
import { DIFFICULTY_OPTIONS, PLATFORM_OPTIONS } from "../api/options";
import type { ProblemFilters as Filters } from "../api/types";
import { FormField } from "./FormField";
import { SelectField } from "./SelectField";

interface ProblemFiltersProps {
  filters: Filters;
  /** Called with the changed filters; the page decides how to store them. */
  onChange: (changes: Partial<Filters>) => void;
  onClear: () => void;
}

/** Selects apply at once. The text fields apply when the form is submitted. */
export function ProblemFilters({ filters, onChange, onClear }: ProblemFiltersProps) {
  const [q, setQ] = useState(filters.q);
  const [topic, setTopic] = useState(filters.topic);
  const isFiltered = filters.q !== "" || filters.topic !== "" || filters.difficulty !== "" || filters.platform !== "";

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onChange({ q: q.trim(), topic: topic.trim().toLowerCase() });
  }

  return (
    <form className="filters card" onSubmit={handleSubmit} role="search" aria-label="Filter problems">
      <FormField name="q" label="Search title" value={q} onChange={setQ} />
      <FormField name="topic" label="Topic" value={topic} onChange={setTopic} />
      <SelectField
        name="difficulty"
        label="Difficulty"
        value={filters.difficulty}
        options={DIFFICULTY_OPTIONS}
        placeholder="All"
        onChange={(difficulty) => onChange({ difficulty })}
      />
      <SelectField
        name="platform"
        label="Platform"
        value={filters.platform}
        options={PLATFORM_OPTIONS}
        placeholder="All"
        onChange={(platform) => onChange({ platform })}
      />
      <div className="actions">
        <button type="submit" className="primary">Search</button>
        {isFiltered && (
          <button type="button" onClick={onClear}>
            Clear filters
          </button>
        )}
      </div>
    </form>
  );
}
