import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError } from "../api/http";
import { deleteProblem, getProblem } from "../api/problems";
import { AttemptHistory } from "../components/AttemptHistory";
import { EditProblemForm } from "../components/EditProblemForm";
import { LogAttemptDialog } from "../components/LogAttemptDialog";
import { ProblemFields } from "../components/ProblemFields";
import { useAsync } from "../hooks/useAsync";
import { useAuth } from "../hooks/useAuth";

const DELETE_CONFIRMATION = "Delete this problem and all its attempts? This cannot be undone.";

export function ProblemDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const timezone = user?.timezone ?? "UTC";

  const loader = useCallback(() => getProblem(id), [id]);
  const { data: problem, error, reload } = useAsync(loader);
  const [editing, setEditing] = useState(false);
  const [logging, setLogging] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete() {
    if (!window.confirm(DELETE_CONFIRMATION)) return;
    setDeleteError(null);
    try {
      await deleteProblem(id);
      navigate("/problems");
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : "Could not delete the problem");
    }
  }

  function handleSaved() {
    setEditing(false);
    reload();
  }

  function handleLogged() {
    setLogging(false);
    reload();
  }

  if (error) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <div role="alert">
        <p className="form-error">{notFound ? "Problem not found." : error.message}</p>
        {notFound ? <Link to="/problems">Back to problems</Link> : <button type="button" onClick={reload}>Retry</button>}
      </div>
    );
  }
  if (!problem) return <p>Loading…</p>;

  return (
    <>
      <h1>{problem.title}</h1>
      {editing ? (
        <EditProblemForm problem={problem} onSaved={handleSaved} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <ProblemFields problem={problem} timezone={timezone} />
          <div className="actions">
            <button type="button" onClick={() => setLogging(true)}>
              Log attempt
            </button>
            <button type="button" onClick={() => setEditing(true)}>
              Edit
            </button>
            <button type="button" onClick={() => void handleDelete()}>
              Delete
            </button>
          </div>
          {deleteError && (
            <p className="form-error" role="alert">
              {deleteError}
            </p>
          )}
        </>
      )}

      <section className="section">
        <h2>Attempts</h2>
        <AttemptHistory attempts={problem.attempts} timezone={timezone} />
      </section>

      <LogAttemptDialog
        problemId={id}
        open={logging}
        onClose={() => setLogging(false)}
        onLogged={handleLogged}
        onConflict={reload}
      />
    </>
  );
}
