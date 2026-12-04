"use client";

import { useActionState, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { initialFormState, type FormState } from "../auth/input";
import { announceSessionBoundary, announceVerifiedOwner } from "../auth/session-boundary";
import { AppearancePicker } from "./appearance";

export type AuthField = {
  name: string;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  value?: string;
  help?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  options?: { value: string; label: string }[];
  supplierInterest?: boolean;
};

type AuthFormProps = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  fields?: AuthField[];
  hidden?: Record<string, string>;
  submit: string;
  pending: string;
  secondary?: boolean;
  sessionChange?: boolean;
  submitArtwork?: ReactNode;
};

const subscribeToHydration = () => () => {};

export function VerifiedSessionNotice({ owner }: { owner: string }) {
  useEffect(() => announceVerifiedOwner(owner), [owner]);
  return null;
}

export function AuthForm({ action, fields = [], hidden, submit, pending, secondary, sessionChange, submitArtwork }: AuthFormProps) {
  const [state, formAction, working] = useActionState(action, initialFormState);
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [values, setValues] = useState<Record<string, string>>({});
  const errorId = useId();
  const selected = values.experience ?? fields.find(field => field.name === "experience")?.value;
  const errorRef = useRef<HTMLDivElement>(null);
  const submitLabel = !hydrated ? "Loading form…" : working ? pending : submit;
  useEffect(() => {
    if (state.error) errorRef.current?.focus();
  }, [state]);

  return <form action={formAction} onSubmit={sessionChange ? announceSessionBoundary : undefined} className="auth-form" aria-busy={!hydrated || working}>
    {state.error && <div id={errorId} className="auth-message auth-error" tabIndex={-1} ref={errorRef} role="alert">
      {state.error}
    </div>}
    {Object.entries(hidden ?? {}).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
    {fields.map(field => {

      if (field.supplierInterest && selected !== "supplier") return null;
      const invalid = state.field === field.name;
      const props = {
        id: field.name,
        name: field.name,
        disabled: !hydrated,
        required: field.required ?? true,
        "aria-invalid": invalid || undefined,
        "aria-describedby": [invalid && errorId, field.help && field.name + "-help"].filter(Boolean).join(" ") || undefined,
      };
      return <div key={field.name} className="auth-field">
        <label htmlFor={field.name}>{field.label}</label>
        {field.options ? <select {...props} value={values[field.name] ?? field.value ?? ""}
          onChange={event => setValues(previous => ({ ...previous, [field.name]: event.target.value }))}>
          {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select> : <input {...props} type={field.type ?? "text"} autoComplete={field.autoComplete}
          minLength={field.minLength} maxLength={field.maxLength}
          {...(field.type === "password" ? {} : {
            value: values[field.name] ?? field.value ?? "",
            onChange: event => setValues(previous => ({ ...previous, [field.name]: event.target.value })),
          })} />}
        {field.help && <small id={field.name + "-help"}>{field.help}</small>}
      </div>;
    })}
    <button className={submitArtwork ? "button auth-provider" : secondary ? "button auth-secondary" : "button primary auth-primary"}
      aria-label={submitArtwork ? submitLabel : undefined} disabled={!hydrated || working} type="submit">
      {submitArtwork && hydrated && !working ? submitArtwork : submitLabel}
    </button>
  </form>;
}

export function AuthAppearance() {
  const [message, setMessage] = useState("");
  return <details className="auth-appearance">
    <summary>Appearance</summary>
    <div className="auth-appearance-panel">
      <AppearancePicker onSave={saved => setMessage(saved ? "" : "Appearance applies to this page only.")} />
      {message && <small role="status">{message}</small>}
    </div>
  </details>;
}
