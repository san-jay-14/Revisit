import { OUTCOME_OPTIONS, type Option } from "../api/options";
import type { AttemptInput, Outcome } from "../api/types";
import { FormField } from "./FormField";
import { SelectField } from "./SelectField";
import { TextAreaField } from "./TextAreaField";

/** The attempt form as typed: everything is a string until it is sent. */
export interface AttemptDraft {
  outcome: string;
  timeMinutes: string;
  confidence: string;
  note: string;
}

export const ATTEMPT_FIELDS = ["outcome", "timeMinutes", "confidence", "note"];

const CONFIDENCE_OPTIONS: Option<string>[] = ["1", "2", "3", "4", "5"].map((value) => ({ value, label: value }));

export function emptyAttemptDraft(): AttemptDraft {
  return { outcome: "solved_alone", timeMinutes: "", confidence: "3", note: "" };
}

export function toAttemptInput(draft: AttemptDraft): AttemptInput {
  const note = draft.note.trim();
  return {
    outcome: draft.outcome as Outcome,
    timeMinutes: Number(draft.timeMinutes),
    confidence: Number(draft.confidence),
    ...(note !== "" && { note }),
  };
}

interface AttemptFieldsProps {
  value: AttemptDraft;
  onChange: (value: AttemptDraft) => void;
  /** Error messages keyed by `${prefix}${field}`. */
  errors: Record<string, string>;
  /** Prepended to field names and ids, for example "firstAttempt." */
  prefix?: string;
}

export function AttemptFields({ value, onChange, errors, prefix = "" }: AttemptFieldsProps) {
  const set = (field: keyof AttemptDraft) => (next: string) => onChange({ ...value, [field]: next });
  return (
    <>
      <SelectField
        name={`${prefix}outcome`}
        label="Outcome"
        value={value.outcome}
        options={OUTCOME_OPTIONS}
        onChange={set("outcome")}
        error={errors[`${prefix}outcome`]}
      />
      <FormField
        name={`${prefix}timeMinutes`}
        label="Time (minutes)"
        type="number"
        value={value.timeMinutes}
        onChange={set("timeMinutes")}
        error={errors[`${prefix}timeMinutes`]}
      />
      <SelectField
        name={`${prefix}confidence`}
        label="Confidence (1 to 5)"
        value={value.confidence}
        options={CONFIDENCE_OPTIONS}
        onChange={set("confidence")}
        error={errors[`${prefix}confidence`]}
      />
      <TextAreaField
        name={`${prefix}note`}
        label="Note (optional)"
        value={value.note}
        onChange={set("note")}
        error={errors[`${prefix}note`]}
      />
    </>
  );
}
