import { Link, useParams } from "react-router-dom";

import { LEGAL, LEGAL_UPDATED } from "@/src/legal";

export default function Legal() {
  const { doc = "terms" } = useParams();
  const d = (LEGAL as Record<string, { title: string; intro: string; sections: { h: string; p: string[] }[] }>)[doc] ?? LEGAL.terms;
  const other = doc === "terms" ? "privacy" : "terms";
  return (
    <div className="page narrow legal" data-testid="legal-page">
      <Link to="/">← Deck-It</Link>
      <h1>{d.title}</h1>
      <p className="muted">Last updated {LEGAL_UPDATED}</p>
      <p>{d.intro}</p>
      {d.sections.map((s) => (
        <section key={s.h}>
          <h3>{s.h}</h3>
          {s.p.map((p, i) => <p key={i}>{p}</p>)}
        </section>
      ))}
      <Link to={`/legal/${other}`}>Read the {other === "terms" ? "Terms of Use" : "Privacy Policy"}</Link>
    </div>
  );
}
