import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, toFormErrors, type FormErrors } from "../api/http";
import { createProblem } from "../api/problems";
import { useToast } from "../hooks/useToast";
import {
  ATTEMPT_FIELDS,
  AttemptFields,
  emptyAttemptDraft,
  toAttemptInput,
} from "../components/AttemptFields";
import { emptyProblemDraft, PROBLEM_FIELDS, ProblemForm, toCreateInput } from "../components/ProblemForm";

const FIRST_ATTEMPT_PREFIX = "firstAttempt.";
const FIELD_NAMES = [...PROBLEM_FIELDS, ...ATTEMPT_FIELDS.map((field) => `${FIRST_ATTEMPT_PREFIX}${field}`)];
const NO_ERRORS: FormErrors = { fields: {}, form: null };

/** A duplicate URL is the user's input problem, so it is shown under the URL field. */
function toErrors(error: unknown): FormErrors {
  if (error instanceof ApiError && error.status === 409) return { fields: { url: error.message }, form: null };
  return toFormErrors(error, FIELD_NAMES);
}

export function AddProblemPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [draft, setDraft] = useState(emptyProblemDraft);
  const [withAttempt, setWithAttempt] = useState(false);
  const [attempt, setAttempt] = useState(emptyAttemptDraft);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setSubmitting(true);
    setErrors(NO_ERRORS);
    try {
      const problem = await createProblem({
        ...toCreateInput(draft),
        ...(withAttempt && { firstAttempt: toAttemptInput(attempt) }),
      });
      toast.success("Problem added");
      navigate(`/problems/${problem.id}`);
    } catch (error) {
      setErrors(toErrors(error));
      toast.error("Could not add the problem. Check the highlighted fields.");
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Add problem</h1>
          <p className="muted">Track a problem so Revisit can schedule its reviews.</p>
        </div>
      </div>
      <div className="card form-card">
      <ProblemForm
        value={draft}
        onChange={setDraft}
        errors={errors.fields}
        formError={errors.form}
        submitLabel="Add problem"
        submitting={submitting}
        onSubmit={handleSubmit}
      >
        <fieldset className="attempt-section">
          <legend>First attempt</legend>
          <div className="field-inline">
            <input
              id="withAttempt"
              type="checkbox"
              checked={withAttempt}
              onChange={(event) => setWithAttempt(event.target.checked)}
            />
            <label htmlFor="withAttempt">Log a first attempt now</label>
          </div>
          {withAttempt && (
            <AttemptFields value={attempt} onChange={setAttempt} errors={errors.fields} prefix={FIRST_ATTEMPT_PREFIX} />
          )}
        </fieldset>
      </ProblemForm>
      </div>
    </>
  );
}
