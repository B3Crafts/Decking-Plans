import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { Logo } from "../components/Layout";
import { Button, TextField } from "../components/ui";
import { api } from "../lib/api";
import { useSession, type User } from "../lib/session";

function AuthShell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-art">
        <Logo size={64} />
        <h1>Deck-It</h1>
        <p>Plan decks, print framing blueprints, build material lists and quotes. Same account as the Deck-It phone app.</p>
        <ul>
          <li>Rectangle, L, U, wraparound and custom outlines</li>
          <li>Framing, decking, footing and elevation drawings</li>
          <li>Team-shared builds, pricing and quotes</li>
        </ul>
      </div>
      <div className="auth-panel">
        <div className="auth-card">
          <h2 data-testid="auth-title">{title}</h2>
          <p className="muted">{sub}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

export function Login() {
  const { login } = useSession();
  const nav = useNavigate();
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!u.trim() || !p) return setErr("Enter your username and password.");
    setBusy(true);
    setErr(null);
    try {
      await login(u, p);
      nav("/");
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell title="Log in" sub="Use the same username and password as the app.">
      <form onSubmit={submit} className="stack">
        <TextField label="Username" value={u} onChange={setU} autoComplete="username" testId="login-username-input" />
        <TextField label="Password" type="password" value={p} onChange={setP} autoComplete="current-password" testId="login-password-input" />
        {err && <div className="error-box" data-testid="login-error">{err}</div>}
        <Button type="submit" disabled={busy} testId="login-submit-button">{busy ? "Logging in…" : "Log in"}</Button>
        <div className="row between">
          <Link to="/forgot" data-testid="forgot-link">Forgot password?</Link>
          <Link to="/signup" data-testid="signup-link">Create account</Link>
        </div>
      </form>
    </AuthShell>
  );
}

export function Signup() {
  const { register } = useSession();
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", business: "", username: "", password: "", confirm: "", promo: "" });
  const [access, setAccess] = useState<"leader" | "member" | "guest">("leader");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.name.trim() || !f.email.trim() || !f.username.trim() || !f.password) return setErr("Fill in name, email, username and password.");
    if (f.password.length < 6) return setErr("Password must be at least 6 characters.");
    if (f.password !== f.confirm) return setErr("Passwords don't match.");
    setBusy(true);
    setErr(null);
    try {
      const u = await register({ name: f.name, email: f.email, business: f.business, username: f.username, password: f.password, access, promo: access === "guest" ? "" : f.promo });
      nav(u.pending_payment ? "/subscribe" : "/?welcome=1");
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const ACCESS = [
    { v: "leader" as const, t: "Leader", d: "Run a team: share builds and set prices. $9.99/month." },
    { v: "member" as const, t: "Member", d: "Join a Leader's team and work on its builds. $9.99/month." },
    { v: "guest" as const, t: "Guest", d: "Free: rectangle decks and blueprints only." },
  ];
  return (
    <AuthShell title="Create account" sub="One account works on the website and the phone app.">
      <form onSubmit={submit} className="stack">
        <div className="grid2">
          <TextField label="Name" value={f.name} onChange={set("name")} testId="signup-name-input" maxLength={80} />
          <TextField label="Email" type="email" value={f.email} onChange={set("email")} testId="signup-email-input" maxLength={120} />
          <TextField label="Business (optional)" value={f.business} onChange={set("business")} testId="signup-business-input" maxLength={120} />
          <TextField label="Username" value={f.username} onChange={set("username")} testId="signup-username-input" autoComplete="username" maxLength={40} />
          <TextField label="Password" type="password" value={f.password} onChange={set("password")} testId="signup-password-input" autoComplete="new-password" />
          <TextField label="Confirm password" type="password" value={f.confirm} onChange={set("confirm")} testId="signup-confirm-input" autoComplete="new-password" />
        </div>
        <div className="field-label">Account type</div>
        <div className="choice-grid">
          {ACCESS.map((a) => (
            <button type="button" key={a.v} className={`choice${access === a.v ? " on" : ""}`} onClick={() => setAccess(a.v)} data-testid={`signup-access-${a.v}`}>
              <strong>{a.t}</strong>
              <span>{a.d}</span>
            </button>
          ))}
        </div>
        {access !== "guest" && <TextField label="Promo code (optional)" value={f.promo} onChange={set("promo")} testId="signup-promo-input" maxLength={40} hint="A valid code unlocks full access with no monthly fee." />}
        {err && <div className="error-box" data-testid="signup-error">{err}</div>}
        <Button type="submit" disabled={busy} testId="signup-submit-button">{busy ? "Creating…" : "Create account"}</Button>
        <p className="hint">By creating an account you agree to the <Link to="/legal/terms">Terms of Use</Link> and <Link to="/legal/privacy">Privacy Policy</Link>.</p>
        <Link to="/login">Already have an account? Log in</Link>
      </form>
    </AuthShell>
  );
}

export function Forgot() {
  const { startSession } = useSession();
  const nav = useNavigate();
  const [step, setStep] = useState<"ask" | "reset">("ask");
  const [u, setU] = useState("");
  const [code, setCode] = useState("");
  const [p, setP] = useState("");
  const [p2, setP2] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await api("/api/auth/forgot", { method: "POST", json: { username: u.trim().toLowerCase() } });
      setMsg("If that account has an email on file, a 6-digit code is on its way. Check your inbox and spam folder.");
      setStep("reset");
    } catch (x) {
      setErr((x as Error).message);
    }
  };
  const reset = async (e: FormEvent) => {
    e.preventDefault();
    if (p.length < 6) return setErr("Password must be at least 6 characters.");
    if (p !== p2) return setErr("Passwords don't match.");
    setErr(null);
    try {
      const d = await api<User & { access_token: string }>("/api/auth/reset", { method: "POST", json: { username: u.trim().toLowerCase(), code: code.trim(), password: p } });
      startSession(d);
      nav("/");
    } catch {
      setErr("That code is wrong or has expired.");
    }
  };
  return (
    <AuthShell title="Reset password" sub="We'll email a code to the address on your account.">
      {step === "ask" ? (
        <form onSubmit={send} className="stack">
          <TextField label="Username" value={u} onChange={setU} testId="forgot-username-input" />
          {err && <div className="error-box">{err}</div>}
          <Button type="submit" testId="forgot-send-button">Send code</Button>
          <Link to="/login">Back to log in</Link>
        </form>
      ) : (
        <form onSubmit={reset} className="stack">
          {msg && <div className="ok-box" data-testid="forgot-message">{msg}</div>}
          <TextField label="6-digit code" value={code} onChange={setCode} testId="reset-code-input" maxLength={6} />
          <TextField label="New password" type="password" value={p} onChange={setP} testId="reset-password-input" />
          <TextField label="Confirm new password" type="password" value={p2} onChange={setP2} testId="reset-confirm-input" />
          {err && <div className="error-box" data-testid="reset-error">{err}</div>}
          <Button type="submit" testId="reset-submit-button">Set new password</Button>
        </form>
      )}
    </AuthShell>
  );
}
