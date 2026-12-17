import type { Option } from "../api/options";

interface SelectFieldProps {
  name: string;
  label: string;
  value: string;
  options: Option<string>[];
  onChange: (value: string) => void;
  /** Adds a first option with an empty value, for example "All". */
  placeholder?: string;
  error?: string;
}

/** A labelled select with its error message underneath. */
export function SelectField({ name, label, value, options, onChange, placeholder, error }: SelectFieldProps) {
  const errorId = `${name}-error`;
  return (
    <div className={`field${error ? " has-error" : ""}`}>
      <label htmlFor={name}>{label}</label>
      <select
        id={name}
        name={name}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
