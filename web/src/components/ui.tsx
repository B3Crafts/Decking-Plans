import { ReactNode } from "react";

export function Card({ title, children, actions, testId, pad = true }: { title?: string; children: ReactNode; actions?: ReactNode; testId?: string; pad?: boolean }) {
  return (
    <section className="card" data-testid={testId}>
      {(title || actions) && (
        <header className="card-head">
          {title && <h3>{title}</h3>}
          {actions && <div className="card-actions">{actions}</div>}
        </header>
      )}
      <div className={pad ? "card-body" : ""}>{children}</div>
    </section>
  );
}

export function Segmented<T extends string | number | boolean>({ label, value, options, onChange, testId, wrap }: { label?: string; value: T; options: { label: string; value: T }[]; onChange: (v: T) => void; testId?: string; wrap?: boolean }) {
  return (
    <div className="field" data-testid={testId}>
      {label && <div className="field-label">{label}</div>}
      <div className={`seg${wrap ? " seg-wrap" : ""}`} role="radiogroup">
        {options.map((o) => (
          <button type="button" key={String(o.value)} role="radio" aria-checked={o.value === value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)} data-testid={`${testId}-${String(o.value)}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export type Dim = { ft: string; in: string };
export const toIn = (d: Dim) => (Number(d.ft) || 0) * 12 + (Number(d.in) || 0);
export const splitIn = (v: string | number | undefined): Dim => {
  const n = Number(v) || 0;
  return { ft: String(Math.floor(n / 12)), in: String(Math.round((n % 12) * 100) / 100) };
};

export function DimInput({ label, value, onChange, error, testId, inputRef }: { label: string; value: Dim; onChange: (d: Dim) => void; error?: boolean; testId?: string; inputRef?: (el: HTMLInputElement | null) => void }) {
  const clean = (v: string) => v.replace(/[^0-9.]/g, "").slice(0, 6);
  return (
    <div className={`field dim${error ? " has-error" : ""}`} data-testid={testId}>
      <div className="field-label">{label}</div>
      <div className="dim-row">
        <label className="dim-box">
          <input ref={inputRef} inputMode="decimal" value={value.ft} onChange={(e) => onChange({ ...value, ft: clean(e.target.value) })} data-testid={`${testId}-ft`} aria-label={`${label} feet`} />
          <span>ft</span>
        </label>
        <label className="dim-box">
          <input inputMode="decimal" value={value.in} onChange={(e) => onChange({ ...value, in: clean(e.target.value) })} data-testid={`${testId}-in`} aria-label={`${label} inches`} />
          <span>in</span>
        </label>
      </div>
    </div>
  );
}

export function Button({ children, onClick, variant = "primary", disabled, testId, type = "button", small }: { children: ReactNode; onClick?: () => void; variant?: "primary" | "secondary" | "ghost" | "danger"; disabled?: boolean; testId?: string; type?: "button" | "submit"; small?: boolean }) {
  return (
    <button type={type} className={`btn btn-${variant}${small ? " btn-sm" : ""}`} onClick={onClick} disabled={disabled} data-testid={testId}>
      {children}
    </button>
  );
}

export function Banner({ title, text, action, onAction, testId, tone = "brand" }: { title: string; text?: string; action?: string; onAction?: () => void; testId?: string; tone?: "brand" | "warn" | "error" }) {
  return (
    <div className={`banner banner-${tone}`} data-testid={testId}>
      <div className="banner-text">
        <strong>{title}</strong>
        {text && <p>{text}</p>}
      </div>
      {action && (
        <Button small onClick={onAction} testId={testId ? `${testId}-action` : undefined}>
          {action}
        </Button>
      )}
    </div>
  );
}

export function TextField({ label, value, onChange, type = "text", placeholder, testId, autoComplete, maxLength, hint, error }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; testId?: string; autoComplete?: string; maxLength?: number; hint?: string; error?: boolean }) {
  return (
    <label className={`text-field${error ? " has-error" : ""}`}>
      <span className="field-label">{label}</span>
      <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} data-testid={testId} autoComplete={autoComplete} maxLength={maxLength} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function PageHeader({ title, kicker, actions }: { title: string; kicker?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1 data-testid="page-title">{title}</h1>
        {kicker && <p className="kicker">{kicker}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Toast({ msg }: { msg: string | null }) {
  return msg ? (
    <div className="toast" role="status" data-testid="toast">
      {msg}
    </div>
  ) : null;
}

export function Spinner() {
  return <div className="spinner" aria-label="Loading" />;
}
