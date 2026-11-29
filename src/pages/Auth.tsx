import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { Button, Field, Input } from "../components/UI";
import { Brand } from "../components/Layout";
import { useAuth, toast } from "../lib/store";

function AuthShell({ children, title, subtitle, footer }: { children: React.ReactNode; title: string; subtitle: string; footer: React.ReactNode }) {
  return (
    <div className="auth-screen">
      <div className="auth-card">
        <Link to="/" style={{ textDecoration: "none" }}><div className="auth-brand"><Brand /></div></Link>
        <div className="eyebrow">TRADINGPROFX CLIENT PORTAL</div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
        {children}
        <div className="auth-switch">{footer}</div>
        <div className="auth-note"><ShieldCheck size={14} /> Demo environment · paper execution only</div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email, password);
      toast("success", "Welcome back", "You are signed in to your workspace.");
      navigate("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };
  const oneClick = async (kind: "demo" | "admin") => {
    setBusy(true);
    setError("");
    try {
      await login(kind === "demo" ? "demo@tradingprofx.local" : "admin@tradingprofx.local", kind === "demo" ? "Demo12345!" : "Admin12345!");
      toast("success", kind === "demo" ? "Sample client loaded" : "Admin workspace loaded", kind === "demo" ? "Demo account with sample positions, history and funding." : "You are signed in with administrator access.");
      navigate(kind === "demo" ? "/app" : "/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to access your dashboard, terminal and account management."
      footer={<span>New to TradingProFX? <Link to="/register" className="link-btn">Create an account</Link></span>}
    >
      <form className="auth-form" onSubmit={submit}>
        <label>Email address<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
        <label>Password<input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" /></label>
        {error ? <div className="error-message">{error}</div> : null}
        <button className="primary-btn auth-submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <div className="notice" style={{ marginTop: 18 }}>
        <div style={{ fontSize: 9, letterSpacing: 1.2, textTransform: "uppercase", color: "#647382", marginBottom: 8 }}>Pre-approved sample access</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="outline-btn btn-sm" disabled={busy} onClick={() => oneClick("demo")}>Open sample client</button>
          <button className="outline-btn btn-sm" disabled={busy} onClick={() => oneClick("admin")}>Open admin panel</button>
        </div>
        <div style={{ fontSize: 9.5, color: "#6d7b86", marginTop: 8 }}>demo@tradingprofx.local / Demo12345! · admin@tradingprofx.local / Admin12345!</div>
      </div>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const [form, setForm] = useState({ email: "", password: "", displayName: "", ref: params.get("ref") || "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await register(form.email, form.password, form.displayName, form.ref || undefined);
      toast("success", "Account created", "Your $10,000 demo account is ready.");
      navigate("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthShell
      title="Create your trading account"
      subtitle="Instant access to a $10,000 paper account, live market data and the full terminal."
      footer={<span>Already registered? <Link to="/login" className="link-btn">Sign in</Link></span>}
    >
      <form className="auth-form" onSubmit={submit}>
        <label>Full name<input required minLength={2} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} placeholder="Your name" /></label>
        <label>Email address<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@example.com" /></label>
        <label>Password<input required type="password" minLength={10} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 10 characters" /></label>
        {form.ref ? (
          <div className="notice" style={{ fontSize: 10 }}>Referral code applied: <b>{form.ref.toUpperCase()}</b></div>
        ) : null}
        {error ? <div className="error-message">{error}</div> : null}
        <button className="primary-btn auth-submit" disabled={busy}>{busy ? "Creating account…" : "Create demo account"}</button>
      </form>
    </AuthShell>
  );
}

export function FieldDemo() {
  return (
    <Field label="demo">
      <Input />
    </Field>
  );
}
