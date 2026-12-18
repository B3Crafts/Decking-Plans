import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

import { Layout } from "./components/Layout";
import { Spinner } from "./components/ui";
import { SessionProvider, useSession } from "./lib/session";
import { Account, PaymentCancel, PaymentSuccess, Subscribe } from "./pages/Account";
import Admin from "./pages/Admin";
import { Forgot, Login, Signup } from "./pages/Auth";
import Blueprint from "./pages/Blueprint";
import Calculators from "./pages/Calculators";
import Colors from "./pages/Colors";
import Home from "./pages/Home";
import Legal from "./pages/Legal";
import Planner from "./pages/Planner";
import Pricing from "./pages/Pricing";
import Saved from "./pages/Saved";
import Team from "./pages/Team";
import "./styles.css";

function Gate({ children, need }: { children: React.ReactNode; need?: "full" | "leader" | "admin" }) {
  const { status, full, admin, user, needsFirstPayment } = useSession();
  const loc = useLocation();
  if (status === "loading") return <div className="center-page"><Spinner /></div>;
  if (status === "signedOut") return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (needsFirstPayment && loc.pathname !== "/subscribe") return <Navigate to="/subscribe" replace />;
  if (need === "full" && !full) return <Navigate to="/" replace />;
  if (need === "leader" && !(full && user?.level === "leader")) return <Navigate to="/" replace />;
  if (need === "admin" && !admin) return <Navigate to="/" replace />;
  return <Layout>{children}</Layout>;
}

function Public({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  if (status === "loading") return <div className="center-page"><Spinner /></div>;
  if (status === "user") return <Navigate to="/" replace />;
  return <>{children}</>;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<Public><Login /></Public>} />
      <Route path="/signup" element={<Public><Signup /></Public>} />
      <Route path="/forgot" element={<Public><Forgot /></Public>} />
      <Route path="/legal/:doc" element={<Legal />} />
      <Route path="/payment/success" element={<PaymentSuccess />} />
      <Route path="/payment/cancel" element={<PaymentCancel />} />
      <Route path="/" element={<Gate><Home /></Gate>} />
      <Route path="/planner" element={<Gate><Planner /></Gate>} />
      <Route path="/colors" element={<Gate><Colors /></Gate>} />
      <Route path="/blueprint" element={<Gate><Blueprint /></Gate>} />
      <Route path="/saved" element={<Gate need="full"><Saved /></Gate>} />
      <Route path="/team" element={<Gate need="full"><Team /></Gate>} />
      <Route path="/pricing" element={<Gate need="leader"><Pricing /></Gate>} />
      <Route path="/calculators" element={<Gate><Calculators /></Gate>} />
      <Route path="/admin" element={<Gate need="admin"><Admin /></Gate>} />
      <Route path="/account" element={<Gate><Account /></Gate>} />
      <Route path="/subscribe" element={<Gate><Subscribe /></Gate>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
