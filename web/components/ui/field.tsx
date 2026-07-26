// design/DESIGN-SYSTEM.md v1.1 §2.3 — wires label + input + optional help +
// optional error together, so `aria-invalid`/`aria-describedby` are never
// forgotten. This is what makes inline form errors consistent — the audit
// found them present on 5 screens (import x3, login, signup) and absent on
// 4 (classes, students, report, invites).
import { useId } from "react";
import { cn } from "@/lib/utils";
import { INPUT_BASE } from "@/lib/styles";

interface FieldProps {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  autoComplete?: string;
  minLength?: number;
  help?: string;
  error?: string;
  className?: string;
}

export function Field({
  label,
  name,
  type = "text",
  defaultValue,
  placeholder,
  required,
  autoComplete,
  minLength,
  help,
  error,
  className,
}: FieldProps) {
  const id = useId();
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-sm text-foreground">
      {label}
      <input
        id={id}
        name={name}
        type={type}
        defaultValue={defaultValue}
        placeholder={placeholder}
        required={required}
        autoComplete={autoComplete}
        minLength={minLength}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={describedBy}
        className={cn(INPUT_BASE, className)}
      />
      {help && (
        <span id={helpId} className="text-xs text-subtle">
          {help}
        </span>
      )}
      {error && (
        <span id={errorId} className="text-xs text-danger">
          {error}
        </span>
      )}
    </label>
  );
}
