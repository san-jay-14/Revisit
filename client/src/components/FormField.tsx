import type { ChangeEvent } from "react";

interface FormFieldProps {
  name: string;
  label: string;
  type?: "text" | "email" | "password" | "number" | "url";
  value: string;
  onChange: (value: string) => void;
  error?: string;
  autoComplete?: string;
}

/** A labelled input with its error message underneath. */
export function FormField({ name, label, type = "text", value, onChange, error, autoComplete }: FormFieldProps) {
  const errorId = `${name}-error`;
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
      />
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
