import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toFormErrors, type FormErrors } from "../api/http";
import { AuthShell } from "../components/AuthShell";
import { FormField } from "../components/FormField";
import { useAuth } from "../hooks/useAuth";

const FIELDS = ["email", "password"];
const NO_ERRORS: FormErrors = { fields: {}, form: null };

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setErrors(NO_ERRORS);
    try {
      await login({ email, password });
    } catch (error) {
      setErrors(toFormErrors(error, FIELDS));
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Log in"
      subtitle="Pick up where you left off."
      footer={
        <>
          No account? <Link to="/register">Register</Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate>
        {errors.form && (
          <p className="form-error banner banner-error" role="alert">
            {errors.form}
          </p>
        )}
        <FormField name="email" label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={errors.fields.email} />
        <FormField
          name="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          error={errors.fields.password}
        />
        <button type="submit" className="primary block" disabled={submitting}>
          {submitting ? "Logging in…" : "Log in"}
        </button>
      </form>
    </AuthShell>
  );
}
