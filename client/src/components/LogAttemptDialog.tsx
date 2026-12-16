import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, toFormErrors, type FormErrors } from "../api/http";
import { logAttempt } from "../api/problems";
import { ATTEMPT_FIELDS, AttemptFields, emptyAttemptDraft, toAttemptInput } from "./AttemptFields";

const CONFLICT_MESSAGE = "Problem changed, try again";
const NO_ERRORS: FormErrors = { fields: {}, form: null };

interface LogAttemptDialogProps {
  problemId: string;
  open: boolean;
  onClose: () => void;
  /** The attempt was saved. */
  onLogged: () => void;
  /** Another change got in first (409). The dialog stays open so the user can submit again. */
  onConflict: () => void;
}

/** A native modal dialog. Focus is trapped and Escape closes it, both by the browser. */
export function LogAttemptDialog({ problemId, open, onClose, onLogged, onConflict }: LogAttemptDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(emptyAttemptDraft);
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setErrors(NO_ERRORS);
    try {
      await logAttempt(problemId, toAttemptInput(draft));
      setDraft(emptyAttemptDraft());
      onLogged();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setErrors({ fields: {}, form: CONFLICT_MESSAGE });
        onConflict();
      } else {
        setErrors(toFormErrors(error, ATTEMPT_FIELDS));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog ref={dialogRef} aria-labelledby="log-attempt-title" onClose={onClose}>
      <h2 id="log-attempt-title">Log attempt</h2>
      <form onSubmit={handleSubmit} noValidate>
        {errors.form && (
          <p className="form-error" role="alert">
            {errors.form}
          </p>
        )}
        <AttemptFields value={draft} onChange={setDraft} errors={errors.fields} />
        <div className="actions">
          <button type="submit" disabled={submitting}>
            {submitting ? "Saving…" : "Log attempt"}
          </button>
          <button type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
