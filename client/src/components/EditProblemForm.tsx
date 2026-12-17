import { useState } from "react";
import { ApiError, toFormErrors, type FormErrors } from "../api/http";
import { updateProblem } from "../api/problems";
import { useToast } from "../hooks/useToast";
import type { Problem } from "../api/types";
import { draftFromProblem, PROBLEM_FIELDS, ProblemForm, toPatchInput } from "./ProblemForm";

const NO_ERRORS: FormErrors = { fields: {}, form: null };

interface EditProblemFormProps {
  problem: Problem;
  onSaved: () => void;
  onCancel: () => void;
}

export function EditProblemForm({ problem, onSaved, onCancel }: EditProblemFormProps) {
  const toast = useToast();
  const [draft, setDraft] = useState(() => draftFromProblem(problem));
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setSubmitting(true);
    setErrors(NO_ERRORS);
    try {
      await updateProblem(problem.id, toPatchInput(draft));
      onSaved();
    } catch (error) {
      const duplicate = error instanceof ApiError && error.status === 409;
      setErrors(duplicate ? { fields: { url: error.message }, form: null } : toFormErrors(error, PROBLEM_FIELDS));
      setSubmitting(false);
      toast.error("Could not save the changes. Check the highlighted fields.");
    }
  }

  return (
    <ProblemForm
      value={draft}
      onChange={setDraft}
      errors={errors.fields}
      formError={errors.form}
      submitLabel="Save changes"
      submitting={submitting}
      onSubmit={handleSubmit}
      onCancel={onCancel}
    />
  );
}
