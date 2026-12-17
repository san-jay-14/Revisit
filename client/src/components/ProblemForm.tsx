import type { FormEvent, ReactNode } from "react";
import { DIFFICULTY_OPTIONS, PLATFORM_OPTIONS } from "../api/options";
import type { Difficulty, Platform, Problem, ProblemInput } from "../api/types";
import { FormField } from "./FormField";
import { SelectField } from "./SelectField";
import { TextAreaField } from "./TextAreaField";

/** The problem form as typed. Topics are one comma separated string. */
export interface ProblemDraft {
  title: string;
  url: string;
  platform: string;
  difficulty: string;
  topics: string;
  notes: string;
}

export const PROBLEM_FIELDS = ["title", "url", "platform", "difficulty", "topics", "notes"];

export function emptyProblemDraft(): ProblemDraft {
  return { title: "", url: "", platform: "other", difficulty: "easy", topics: "", notes: "" };
}

export function draftFromProblem(problem: Problem): ProblemDraft {
  return {
    title: problem.title,
    url: problem.url ?? "",
    platform: problem.platform,
    difficulty: problem.difficulty,
    topics: problem.topics.join(", "),
    notes: problem.notes ?? "",
  };
}

function splitTopics(topics: string): string[] {
  return topics
    .split(",")
    .map((topic) => topic.trim())
    .filter((topic) => topic !== "");
}

/** For a new problem: empty url and notes are left out. */
export function toCreateInput(draft: ProblemDraft): Omit<ProblemInput, "firstAttempt"> {
  return {
    title: draft.title,
    ...(draft.url.trim() !== "" && { url: draft.url }),
    platform: draft.platform as Platform,
    difficulty: draft.difficulty as Difficulty,
    topics: splitTopics(draft.topics),
    ...(draft.notes !== "" && { notes: draft.notes }),
  };
}

/** For an edit: every field is sent, so an empty url or notes clears it. */
export function toPatchInput(draft: ProblemDraft): Omit<ProblemInput, "firstAttempt"> {
  return {
    title: draft.title,
    url: draft.url,
    platform: draft.platform as Platform,
    difficulty: draft.difficulty as Difficulty,
    topics: splitTopics(draft.topics),
    notes: draft.notes,
  };
}

interface ProblemFormProps {
  value: ProblemDraft;
  onChange: (value: ProblemDraft) => void;
  errors: Record<string, string>;
  /** Shown above the form when the error belongs to no field. */
  formError: string | null;
  submitLabel: string;
  submitting: boolean;
  onSubmit: () => void;
  onCancel?: () => void;
  /** Extra form sections, shown before the buttons. */
  children?: ReactNode;
}

export function ProblemForm({
  value,
  onChange,
  errors,
  formError,
  submitLabel,
  submitting,
  onSubmit,
  onCancel,
  children,
}: ProblemFormProps) {
  const set = (field: keyof ProblemDraft) => (next: string) => onChange({ ...value, [field]: next });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      {formError && (
        <p className="form-error banner banner-error" role="alert">
          {formError}
        </p>
      )}
      <FormField name="title" label="Title" value={value.title} onChange={set("title")} error={errors.title} />
      <FormField name="url" label="URL (optional)" type="url" value={value.url} onChange={set("url")} error={errors.url} />
      <SelectField
        name="platform"
        label="Platform"
        value={value.platform}
        options={PLATFORM_OPTIONS}
        onChange={set("platform")}
        error={errors.platform}
      />
      <SelectField
        name="difficulty"
        label="Difficulty"
        value={value.difficulty}
        options={DIFFICULTY_OPTIONS}
        onChange={set("difficulty")}
        error={errors.difficulty}
      />
      <FormField
        name="topics"
        label="Topics (comma separated, up to 8)"
        value={value.topics}
        onChange={set("topics")}
        error={errors.topics}
      />
      <TextAreaField name="notes" label="Notes (optional)" value={value.notes} onChange={set("notes")} error={errors.notes} />
      {children}
      <div className="actions end">
        <button type="submit" className="primary" disabled={submitting}>
          {submitting ? "Saving…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={submitting}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
