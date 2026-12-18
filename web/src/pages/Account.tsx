import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { Button, Card, PageHeader, Segmented, Spinner, TextField } from "../components/ui";
import { api, SITE_BASE } from "../lib/api";
import { useSession } from "../lib/session";

type Sub = { web: { active: boolean; status: string; current_period_end: string | null; cancel_at_period_end: boolean; has_customer: boolean }; mobile: { active: boolean; expires_at: string | null; source: string }; fee_exempt: boolean };
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) : "");

export async function startCheckout() {
  const d = await api<{ checkout_url: string }>("/api/payments/checkout", { method: "POST", json: { return_url: SITE_BASE } });
  window.location.href = d.checkout_url;
}

function useSub() {
  const [sub, setSub] = useState<Sub | null>(null);
  const load = useCallback(() => api<Sub>("/api/payments/subscription").then(setSub).catch(() => {}), []);
  useEffect(() => {
    load();
  }, [load]);
  return { sub, setSub, load };
}

// Pay page: new Leaders/Members land here until the first payment (or they cancel sign-up).
export function Subscribe() {
  const nav = useNavigate();
  const { user, needsPayment, needsFirstPayment, logout, refresh, admin } = useSession();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const pay = async () => {
    setBusy(true);
    setErr(null);
    try {
      await startCheckout();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  const cancelSignup = async () => {
    try {
      const r = await api<{ deleted?: boolean }>("/api/auth/cancel-signup", { method: "POST" });
      if (r.deleted) {
        logout();
        nav("/login");
      } else {
        await refresh();
        nav("/");
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="page narrow">
      <PageHeader title="Deck-It Pro" kicker={needsFirstPayment ? "One step left to finish your sign-up" : "Unlock every feature"} />
      <section className="plan-card" data-testid="subscribe-card">
        <div className="price"><strong className="mono">$9.99</strong><span>/ month</span></div>
        <ul>
          <li>L, U, wraparound, double wing and custom deck shapes</li>
          <li>Full material lists, order lists and dealer / customer / supplier quotes</li>
          <li>Saved builds shared with your team, on web and phone</li>
          <li>PDF blueprints with framing, decking, footing and elevation sheets</li>
        </ul>
        {!needsPayment && !admin ? (
          <div className="ok-box" data-testid="subscribe-already">Your account already has full access.</div>
        ) : admin || user?.fee_exempt ? (
          <div className="ok-box">Your account doesn't need a subscription.</div>
        ) : (
          <Button onClick={pay} disabled={busy} testId="subscribe-button">{busy ? "Opening secure checkout…" : "Subscribe with card · $9.99/month"}</Button>
        )}
        {err && <div className="error-box" data-testid="subscribe-error">{err}</div>}
        <p className="hint">Renews monthly until you cancel. Cancel any time from Account; you keep access until the end of the paid month. Already subscribed in the Deck-It phone app? Open the app once while signed in, then refresh this page and your access carries over. See the <Link to="/legal/terms">Terms</Link> and <Link to="/legal/privacy">Privacy Policy</Link>.</p>
      </section>
      {needsFirstPayment && (
        <div className="row gap center">
          {confirm ? (
            <><span className="muted">Cancel your sign-up?</span><Button small variant="ghost" onClick={() => setConfirm(false)}>No</Button><Button small variant="danger" onClick={cancelSignup} testId="cancel-signup-confirm">Yes, cancel</Button></>
          ) : (
            <Button variant="ghost" small onClick={() => setConfirm(true)} testId="cancel-signup-button">Cancel sign-up</Button>
          )}
          <Button variant="ghost" small onClick={() => { logout(); nav("/login"); }}>Log out</Button>
        </div>
      )}
    </div>
  );
}

export function PaymentSuccess() {
  const [sp] = useSearchParams();
  const { refresh } = useSession();
  const [state, setState] = useState<"checking" | "paid" | "pending" | "failed">("checking");
  useEffect(() => {
    const id = sp.get("session_id");
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const d = await api<{ payment_status: string }>(`/api/payments/status/${encodeURIComponent(id!)}`);
        if (d.payment_status === "paid") {
          setState("paid");
          refresh();
          return;
        }
        if (["failed", "expired"].includes(d.payment_status)) return setState("failed");
      } catch {
        return setState("failed");
      }
      if (++tries < 10) timer = setTimeout(poll, 2000);
      else setState("pending");
    };
    if (id) poll();
    else setState("failed");
    return () => clearTimeout(timer);
  }, [sp, refresh]);
  return (
    <div className="page narrow center-page" data-testid="payment-success">
      {state === "checking" && <><Spinner /><p>Confirming your payment…</p></>}
      {state === "paid" && <><h1>You're subscribed</h1><p>Every Deck-It feature is unlocked on the web.</p><Link className="btn btn-primary" to="/planner" data-testid="payment-continue">Start planning</Link></>}
      {state === "pending" && <><h1>Still processing</h1><p>Your payment is still being confirmed. Refresh this page in a minute.</p></>}
      {state === "failed" && <><h1>Payment not completed</h1><p>We couldn't confirm the payment. Nothing was charged if checkout didn't finish.</p><Link className="btn btn-primary" to="/subscribe">Try again</Link></>}
    </div>
  );
}

export function PaymentCancel() {
  return (
    <div className="page narrow center-page" data-testid="payment-cancel">
      <h1>Checkout cancelled</h1>
      <p>Nothing was charged.</p>
      <Link className="btn btn-primary" to="/subscribe">Back to plans</Link>
    </div>
  );
}

export function Account() {
  const nav = useNavigate();
  const { user, full, admin, needsPayment, refresh, logout } = useSession();
  const { sub, setSub, load } = useSub();
  const [msg, setMsg] = useState<string | null>(null);
  const [level, setLevel] = useState<"leader" | "member">("leader");
  const [promo, setPromo] = useState("");
  const [pw, setPw] = useState("");
  const [delOpen, setDelOpen] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const canUpgrade = !!user && user.tier !== "full" && !admin && (user.access_request === "none" || user.access_request === "denied");
  return (
    <div className="page">
      <PageHeader title="Account" kicker={`@${user?.username}`} />
      {msg && <div className="error-box" data-testid="account-error">{msg}</div>}
      <div className="grid2 top">
        <Card title="Subscription" testId="account-subscription">
          {!sub ? <Spinner /> : sub.fee_exempt ? (
            <p data-testid="sub-exempt">Your account has full access with no monthly fee.</p>
          ) : (
            <div className="stack">
              <div className="list-row"><div><strong>Website (card)</strong><small>{sub.web.active ? (sub.web.cancel_at_period_end ? `Cancelled · access until ${day(sub.web.current_period_end)}` : `Active · renews ${day(sub.web.current_period_end)}`) : sub.web.status ? `Status: ${sub.web.status}` : "Not subscribed"}</small></div><span className={`tag${sub.web.active ? " tag-on" : ""}`} data-testid="sub-web-status">{sub.web.active ? "ACTIVE" : "NONE"}</span></div>
              <div className="list-row"><div><strong>Phone app (App Store / Google Play)</strong><small>{sub.mobile.active ? `Active${sub.mobile.expires_at ? ` · until ${day(sub.mobile.expires_at)}` : ""}` : "Not subscribed (or not reported by the phone app yet)"}</small></div><span className={`tag${sub.mobile.active ? " tag-on" : ""}`} data-testid="sub-mobile-status">{sub.mobile.active ? "ACTIVE" : "NONE"}</span></div>
              <div className="row gap wrap">
                {!sub.web.active && user?.tier === "full" && <Button small onClick={() => run(startCheckout)} testId="account-subscribe-button">Subscribe · $9.99/month</Button>}
                {sub.web.active && !sub.web.cancel_at_period_end && <Button small variant="ghost" onClick={() => run(async () => { setSub(await api<Sub>("/api/payments/cancel", { method: "POST" })); refresh(); })} testId="account-cancel-sub">Cancel subscription</Button>}
                {sub.web.active && sub.web.cancel_at_period_end && <Button small onClick={() => run(async () => { setSub(await api<Sub>("/api/payments/resume", { method: "POST" })); refresh(); })} testId="account-resume-sub">Keep subscription</Button>}
                {sub.web.has_customer && <Button small variant="secondary" onClick={() => run(async () => { const d = await api<{ url: string }>("/api/payments/portal", { method: "POST", json: { return_url: SITE_BASE } }); window.location.href = d.url; })} testId="account-billing-portal">Card & invoices</Button>}
                <Button small variant="ghost" onClick={() => { load(); refresh(); }}>Refresh</Button>
              </div>
              {sub.mobile.active && <p className="hint">Phone subscriptions are managed in your App Store or Google Play account.</p>}
            </div>
          )}
        </Card>
        <Card title="Your access" testId="account-access">
          <p><strong>{admin ? "Admin" : user?.level === "member" ? "Member" : user?.level === "leader" ? "Leader" : "Guest"}</strong> · {full ? "all features unlocked" : needsPayment ? "subscription needed" : user?.access_request === "revoked" ? "full access was removed by the admin" : "rectangle decks only"}</p>
          {canUpgrade && (
            <div className="stack" data-testid="upgrade-form">
              <Segmented label="Upgrade to" value={level} onChange={setLevel} options={[{ label: "Leader", value: "leader" as const }, { label: "Member", value: "member" as const }]} testId="upgrade-level" />
              <TextField label="Promo code (optional)" value={promo} onChange={setPromo} maxLength={40} testId="upgrade-promo-input" />
              <Button small onClick={() => run(async () => { const u = await api<{ pending_payment: boolean }>("/api/auth/upgrade", { method: "POST", json: { level, promo } }); await refresh(); if (u.pending_payment) nav("/subscribe"); })} testId="upgrade-submit">Get full access</Button>
            </div>
          )}
          {needsPayment && <Button small onClick={() => nav("/subscribe")}>Subscribe</Button>}
        </Card>
        <Card title="Legal">
          <div className="row gap"><Link to="/legal/terms">Terms of Use</Link><Link to="/legal/privacy">Privacy Policy</Link></div>
        </Card>
        {!admin && (
          <Card title="Delete account" testId="account-delete">
            {!delOpen ? (
              <Button small variant="ghost" onClick={() => setDelOpen(true)} testId="delete-account-open">Delete my account</Button>
            ) : (
              <div className="stack">
                <p className="small">This permanently deletes your sign-in details, saved builds and team links. Cancel any subscription first so you aren't billed again.</p>
                <TextField label="Password" type="password" value={pw} onChange={setPw} testId="delete-account-password" />
                <div className="row gap">
                  <Button small variant="ghost" onClick={() => setDelOpen(false)}>Keep account</Button>
                  <Button small variant="danger" disabled={!pw} onClick={() => run(async () => { await api("/api/auth/delete-account", { method: "POST", json: { password: pw } }); logout(); nav("/login"); })} testId="delete-account-confirm">Delete forever</Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
