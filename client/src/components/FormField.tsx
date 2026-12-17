import { useState, type ChangeEvent } from "react";
import { Icon } from "./Icon";

interface FormFieldProps {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "number" | "url";
  value: string;
  onChange: (value: string) => void;
  error?: string;
  autoComplete?: string;
  hint?: string;
}

/** A labelled input with its error message underneath. Password fields get a show/hide button. */
export function FormField({ name, label, type = "text", value, onChange, error, autoComplete, hint }: FormFieldProps) {
  const [revealed, setRevealed] = useState(false);
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  const isPassword = type === "password";
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`field${error ? " has-error" : ""}`}>
      <label htmlFor={name}>{label}</label>
      <div className="input-wrap">
        <input
          id={name}
          name={name}
          type={isPassword && revealed ? "text" : type}
          value={value}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
        />
        {isPassword && (
          <button
            type="button"
            className="icon-button reveal"
            aria-label={revealed ? "Hide password text" : "Show password text"}
            aria-pressed={revealed}
            onClick={() => setRevealed((current) => !current)}
          >
            <Icon name={revealed ? "eyeOff" : "eye"} size={18} />
          </button>
        )}
      </div>
      {hint && !error && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
