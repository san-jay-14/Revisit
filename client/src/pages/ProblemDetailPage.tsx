import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { formatDate } from "../api/format";
import { ApiError } from "../api/http";
import { deleteProblem, getProblem } from "../api/problems";
import type { ProblemDetail } from "../api/types";
import { AttemptHistory } from "../components/AttemptHistory";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EditProblemForm } from "../components/EditProblemForm";
import { Icon } from "../components/Icon";
import { LogAttemptDialog } from "../components/LogAttemptDialog";
import { ProblemFields } from "../components/ProblemFields";
import { useAsync } from "../hooks/useAsync";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";

const DELETE_CONFIRMATION = "This removes the problem and all its attempts. You cannot undo it.";

export function ProblemDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const timezone = user?.timezone ?? "UTC";

  const loader = useCallback(() => getProblem(id), [id]);
  const { data: problem, error, reload } = useAsync(loader);
  const [editing, setEditing] = useState(false);
  const [logging, setLogging] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteProblem(id);
      toast.success("Problem deleted");
      navigate("/problems");
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Could not delete the problem";
      setDeleteError(message);
      setConfirmingDelete(false);
      setDeleting(false);
      toast.error(message);
    }
  }

  function handleSaved() {
    setEditing(false);
    toast.success("Changes saved");
    reload();
  }

  function handleLogged(updated: ProblemDetail) {
    setLogging(false);
    toast.success(`Attempt logged. Next review ${formatDate(updated.nextReviewAt, timezone)}`);
    reload();
  }

  function handleConflict() {
    toast.error("This problem changed in another tab. It was reloaded: check the values and submit again.");
    reload();
  }

  if (error) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <div role="alert" className="card state state-error">
        <Icon name="alert" size={28} />
        <p className="form-error">{notFound ? "Problem not found." : error.message}</p>
        {notFound ? (
          <Link to="/problems" className="button">
            Back to problems
          </Link>
        ) : (
          <button type="button" onClick={reload}>
            Retry
          </button>
        )}
      </div>
    );
  }
  if (!problem) {
    return (
      <div className="skeleton" role="status">
        <span className="visually-hidden">Loading…</span>
        <span className="skeleton-line title" />
        <span className="skeleton-line" />
        <span className="skeleton-line short" />
      </div>
    );
  }

  return (
    <>
      <Link to="/problems" className="back-link">
        ← Problems
      </Link>
      <div className="page-head">
        <div>
          <h1>{problem.title}</h1>
          <div className="head-badges">
            <span className={`badge badge-${problem.difficulty}`}>{problem.difficulty}</span>
            <span className="muted">
              {problem.attempts.length === 1 ? "1 attempt" : `${problem.attempts.length} attempts`}
            </span>
          </div>
        </div>
        {!editing && (
          <div className="actions">
            <button type="button" className="primary" onClick={() => setLogging(true)}>
              <Icon name="plus" size={18} />
              Log attempt
            </button>
            <button type="button" onClick={() => setEditing(true)}>
              <Icon name="edit" size={18} />
              Edit
            </button>
            <button type="button" className="danger-ghost" onClick={() => setConfirmingDelete(true)}>
              <Icon name="trash" size={18} />
              Delete
            </button>
          </div>
        )}
      </div>

      {deleteError && (
        <p className="form-error banner banner-error" role="alert">
          {deleteError}
        </p>
      )}

      {editing ? (
        <div className="card">
          <EditProblemForm problem={problem} onSaved={handleSaved} onCancel={() => setEditing(false)} />
        </div>
      ) : (
        <ProblemFields problem={problem} timezone={timezone} />
      )}

      <section className="section card">
        <div className="section-head">
          <h2>Attempts</h2>
        </div>
        <AttemptHistory attempts={problem.attempts} timezone={timezone} />
      </section>

      <LogAttemptDialog
        problemId={id}
        open={logging}
        onClose={() => setLogging(false)}
        onLogged={handleLogged}
        onConflict={handleConflict}
      />
      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this problem?"
        message={DELETE_CONFIRMATION}
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmingDelete(false)}
      />
    </>
  );
}
