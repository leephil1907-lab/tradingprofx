import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight, BadgeCheck, BarChart3, CheckCircle2, Clock, CreditCard, FileText, Gauge, LayoutDashboard,
  LineChart, Lock, Percent, Rocket, ShieldCheck, Target, TrendingDown, TrendingUp, Wallet, Zap,
} from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Modal, Select, Spinner, cls } from "../components/UI";
import { get, post, type ChallengePlan, type PropPurchase } from "../api";
import { useAuth, toast } from "../lib/store";
import { fmtMoney, fmtNum, timeAgo } from "../lib/format";

export function usePlans() {
  const [plans, setPlans] = useState<ChallengePlan[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    get<{ plans: ChallengePlan[] }>("/v1/prop/plans")
      .then((d) => setPlans(d.plans))
      .catch(() => setPlans([]))
      .finally(() => setLoading(false));
  }, []);
  return { plans, loading };
}

export function PhaseBadge({ phase }: { phase: string }) {
  return <Badge tone={phase === "instant" ? "amber" : "blue"}>{phase === "instant" ? "instant funding" : "1-step evaluation"}</Badge>;
}

export function PlanCard({ plan, onStart }: { plan: ChallengePlan; onStart: (plan: ChallengePlan) => void }) {
  const specs: [string, string][] = [
    ["Profit target", plan.profit_target > 0 ? fmtMoney(plan.profit_target, 0) : "None — trade instantly"],
    [`${plan.drawdown_type === "trailing" ? "Trailing" : "Static"} drawdown`, fmtMoney(plan.max_drawdown, 0)],
    ["Daily loss limit", `${fmtMoney(plan.max_daily_loss, 0)} · ${plan.daily_loss_type}`],
    ["Profit split", `${fmtNum(plan.profit_split_pct, 0)}%`],
    ["Max volume", `${fmtNum(plan.max_lots, 2)} lots`],
    ["Min payout", fmtMoney(plan.min_payout, 0)],
  ];
  return (
    <div className={cls("plan-card", plan.phase === "instant" && "plan-card-instant")}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div className="plan-size">{fmtMoney(plan.account_size, 0)}</div>
          <div className="plan-name">{plan.name}</div>
        </div>
        <PhaseBadge phase={plan.phase} />
      </div>
      <div className="plan-price">
        <b>{fmtMoney(plan.price, 0)}</b>
        <span>one-time · demo provider</span>
      </div>
      <div className="plan-specs">
        {specs.map(([k, v]) => (
          <div className="kv" key={k}><span>{k}</span><b>{v}</b></div>
        ))}
      </div>
      <Button block onClick={() => onStart(plan)}>
        {plan.phase === "instant" ? "Get funded instantly" : "Start evaluation"} <ArrowRight size={14} />
      </Button>
      <div className="plan-foot">No minimum trading days · Payouts any time once funded</div>
    </div>
  );
}

export function CheckoutModal({ plan, onClose }: { plan: ChallengePlan | null; onClose: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [method, setMethod] = useState("card");
  const [busy, setBusy] = useState(false);
  const [purchase, setPurchase] = useState<PropPurchase | null>(null);
  const [paid, setPaid] = useState(false);

  useEffect(() => {
    if (!purchase) return;
    const t = setInterval(async () => {
      try {
        const d = await get<{ purchases: PropPurchase[] }>("/v1/prop/purchases");
        const fresh = d.purchases.find((p) => p.id === purchase.id);
        if (fresh && fresh.status === "paid") {
          setPaid(true);
          clearInterval(t);
        }
      } catch {
        /* keep polling */
      }
    }, 2500);
    return () => clearInterval(t);
  }, [purchase]);

  const start = async () => {
    if (!plan) return;
    if (!user) {
      navigate(`/register?next=/challenges`);
      return;
    }
    setBusy(true);
    try {
      const d = await post<{ purchase: PropPurchase }>("/v1/prop/checkout", { planId: plan.id, method });
      setPurchase(d.purchase);
      toast("success", "Checkout created", "The demo payment provider is confirming your purchase…");
    } catch (e) {
      toast("error", "Checkout failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!plan} onClose={onClose} title={plan ? `${plan.name} — ${fmtMoney(plan.account_size, 0)} account` : ""}>
      {plan ? (
        paid ? (
          <div className="form-stack" style={{ textAlign: "center" }}>
            <div className="empty-icon" style={{ margin: "0 auto", width: 54, height: 54 }}><CheckCircle2 size={26} /></div>
            <h3 style={{ font: "700 17px Manrope", margin: 0 }}>Account activated</h3>
            <p style={{ fontSize: 11.5, color: "#8c9aa5", margin: 0 }}>
              Your {fmtMoney(plan.account_size, 0)} {plan.phase === "instant" ? "funded" : "evaluation"} account is ready. Trade it from the terminal and track your progress in the funded dashboard.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <Button onClick={() => navigate("/dashboard")}><LayoutDashboard size={14} /> Open dashboard</Button>
              <Button variant="outline" onClick={onClose}>Close</Button>
            </div>
          </div>
        ) : (
          <div className="form-stack">
            <div className="notice">
              <b>{plan.name}</b> · account size {fmtMoney(plan.account_size, 0)} ·{" "}
              {plan.phase === "instant" ? "instant funding, no evaluation" : `profit target ${fmtMoney(plan.profit_target, 0)}`} ·{" "}
              {plan.profit_split_pct}% profit split
            </div>
            <Field label="Payment method" hint="Demo payment provider — callbacks are signature-verified">
              <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="card">Card</option>
                <option value="crypto">Crypto</option>
                <option value="bank">Bank transfer</option>
                <option value="ewallet">E-wallet</option>
              </Select>
            </Field>
            <div className="kv total"><span>Total due today</span><b>{fmtMoney(plan.price, 0)}</b></div>
            {purchase ? (
              <div className="notice ok">
                Reference <b className="mono">{purchase.provider_ref}</b> — waiting for provider confirmation. This usually takes a few seconds.
              </div>
            ) : null}
            <Button block busy={busy} onClick={start} disabled={!!purchase}>
              <CreditCard size={14} /> {purchase ? "Confirming payment…" : `Pay ${fmtMoney(plan.price, 0)} (demo)`}
            </Button>
            <div style={{ fontSize: 9, color: "#6d7b86", lineHeight: 1.7 }}>
              Demo environment: no real charge is made. In production this checkout would be handled by your payment service provider and the account is
              only activated after a signature-verified callback — never from an unverified source.
            </div>
          </div>
        )
      ) : null}
    </Modal>
  );
}

/* ---------------------------------------------------------------- funded trader intro */

export function FundedTraderPage() {
  const { plans } = usePlans();
  const [checkout, setCheckout] = useState<ChallengePlan | null>(null);
  const navigate = useNavigate();
  const start = (plan: ChallengePlan) => {
    const token = localStorage.getItem("tpfx_token");
    if (!token) navigate("/register?next=/challenges");
    else setCheckout(plan);
  };
  const featured = useMemo(() => plans.filter((p) => p.account_size === 10000).concat(plans.filter((p) => p.account_size === 25000).slice(0, 1)).slice(0, 2), [plans]);
  return (
    <div>
      <section className="hero" style={{ paddingBottom: 40 }}>
        <div>
          <div className="eyebrow">FUNDED TRADER PROGRAMME</div>
          <h1>
            Trade our capital.<br />
            Keep <span className="accent">{plans[0] ? fmtNum(plans[0].profit_split_pct, 0) : "80"}%</span> of the profit.
          </h1>
          <p className="lead">
            Choose a funded account from {plans.length ? fmtMoney(Math.min(...plans.map((p) => p.account_size)), 0) : "$10,000"} to{" "}
            {plans.length ? fmtMoney(Math.max(...plans.map((p) => p.account_size)), 0) : "$50,000"}. Pass a short evaluation or take instant funding,
            then trade forex, gold, indices and crypto with hard risk limits and payouts you can request any time.
          </p>
          <div className="hero-cta">
            <Link to="/challenges"><Button>View challenges <ArrowRight size={14} /></Button></Link>
            <Link to="/how-it-works"><Button variant="outline">How it works</Button></Link>
          </div>
          <div className="hero-stats">
            <div><b>{plans.length || 6}</b><span>Account plans</span></div>
            <div><b>80%</b><span>Profit split</span></div>
            <div><b>1:100</b><span>Leverage</span></div>
            <div><b>Anytime</b><span>Payout requests</span></div>
          </div>
        </div>
        <div className="hero-panel">
          <div className="panel-heading">
            <div><h2>Featured challenges</h2><p>Popular account sizes</p></div>
            <Badge tone="blue">demo pricing</Badge>
          </div>
          <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
            {featured.map((plan) => (
              <div key={plan.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", background: "#0c1319", border: "1px solid #1d2832", borderRadius: 10 }}>
                <div>
                  <b style={{ fontSize: 14 }}>{fmtMoney(plan.account_size, 0)}</b>
                  <div style={{ fontSize: 9.5, color: "#71808c", marginTop: 3 }}>{plan.name} · {plan.phase === "instant" ? "instant funding" : `target ${fmtMoney(plan.profit_target, 0)}`}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <b style={{ fontSize: 14 }}>{fmtMoney(plan.price, 0)}</b>
                  <div style={{ fontSize: 9.5, color: "#71808c", marginTop: 3 }}>one-time</div>
                </div>
              </div>
            ))}
            <Link to="/challenges" className="feature-link" style={{ marginTop: 4 }}>Compare all plans <ArrowRight size={12} /></Link>
          </div>
        </div>
      </section>

      <section className="section tight">
        <div className="feature-grid">
          {[
            { icon: Target, title: "Clear targets", body: "One profit target, a daily loss limit and a maximum drawdown. Static drawdown — your floor never trails the market against you." },
            { icon: ShieldCheck, title: "Rules enforced server-side", body: "Risk limits are checked on every order and every position change by the backend engine — not by the browser. What you see is what the account really allows." },
            { icon: Wallet, title: "Real payouts workflow", body: "Request payouts any time once funded; the team reviews and approves, and your split is calculated from the plan (80% to you on standard plans)." },
            { icon: BarChart3, title: "Trader analytics", body: "Equity curve, daily P&L, win rate, consistency and drawdown — everything you need to see why an account passed or breached." },
            { icon: FileText, title: "Trading journal", body: "Log your reasoning, tag setups and attach notes to closed trades. Your journal lives next to the accounts it describes." },
            { icon: Rocket, title: "Instant funding", body: "Skip the evaluation entirely on Instant plans and start trading a funded account immediately, subject to the same risk limits." },
          ].map((f) => (
            <div className="feature-card" key={f.title}>
              <div className="feature-icon"><f.icon size={18} /></div>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="feature-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20, flexWrap: "wrap", background: "linear-gradient(120deg,#101820,#16241a)" }}>
          <div>
            <h3 style={{ font: "800 22px Manrope", margin: 0 }}>Ready to trade a funded account?</h3>
            <p style={{ fontSize: 12, color: "#93a1ad", margin: "8px 0 0" }}>Pick a plan, pay through the demo provider and your account is live in seconds.</p>
          </div>
          <Link to="/challenges"><Button>Choose your challenge <ArrowRight size={14} /></Button></Link>
        </div>
      </section>
      <CheckoutModal plan={checkout} onClose={() => setCheckout(null)} />
    </div>
  );
}

/* ---------------------------------------------------------------- challenges */

export function ChallengesPage() {
  const { plans, loading } = usePlans();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<"all" | "evaluation" | "instant">("all");
  const [checkout, setCheckout] = useState<ChallengePlan | null>(null);
  const [purchases, setPurchases] = useState<PropPurchase[]>([]);

  useEffect(() => {
    if (!user) return;
    get<{ purchases: PropPurchase[] }>("/v1/prop/purchases").then((d) => setPurchases(d.purchases)).catch(() => undefined);
  }, [user]);

  const shown = plans.filter((p) => filter === "all" || p.phase === filter);
  const start = (plan: ChallengePlan) => {
    if (!user) navigate("/register?next=/challenges");
    else setCheckout(plan);
  };

  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">CHALLENGES</div>
          <h1>Funded account plans</h1>
          <p>Every plan is fully configurable by the platform team. Rules below are enforced by the backend risk engine.</p>
        </div>
        <div className="pill-row">
          {(["all", "evaluation", "instant"] as const).map((f) => (
            <button key={f} className={cls("chip", filter === f && "active")} onClick={() => setFilter(f)}>
              {f === "all" ? "All plans" : f === "evaluation" ? "Evaluations" : "Instant funding"}
            </button>
          ))}
        </div>
      </div>
      {loading ? <Spinner /> : (
        <div className="grid-3">
          {shown.map((plan) => <PlanCard key={plan.id} plan={plan} onStart={start} />)}
        </div>
      )}
      {purchases.length > 0 ? (
        <div className="panel" style={{ marginTop: 22 }}>
          <div className="panel-heading"><div><h2>Your purchases</h2><p>Challenge purchases and their status</p></div></div>
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="data-table">
              <thead><tr><th>Date</th><th>Plan</th><th className="num">Amount</th><th>Method</th><th>Reference</th><th>Status</th></tr></thead>
              <tbody>
                {purchases.map((p) => (
                  <tr key={p.id}>
                    <td style={{ color: "#7d8b96" }}>{timeAgo(p.created_at)}</td>
                    <td><b>{p.plan_name}</b></td>
                    <td className="num">{fmtMoney(p.amount, 0)}</td>
                    <td style={{ textTransform: "capitalize" }}>{p.method}</td>
                    <td><span className="mono" style={{ color: "#7d8b96" }}>{p.provider_ref}</span></td>
                    <td><Badge tone={p.status === "paid" ? "green" : p.status === "pending" ? "amber" : "red"}>{p.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <div className="notice" style={{ marginTop: 20 }}>
        Trading is simulated against live market data. Challenge fees are processed by the demo payment provider; no real charge is made and funded
        accounts trade paper capital in this deployment.
      </div>
      <CheckoutModal plan={checkout} onClose={() => setCheckout(null)} />
    </div>
  );
}

/* ---------------------------------------------------------------- rules */

export function RulesPage() {
  const { plans, loading } = usePlans();
  const ruleSections = [
    { icon: Target, title: "Profit target", body: "Evaluation accounts pass when profit reaches the plan target. Instant funding plans have no target — they start funded." },
    { icon: TrendingDown, title: "Daily loss limit", body: "Loss measured from the day's starting equity. Soft limits lock new orders for the rest of the day; hard limits breach the account. Payouts never count as losses." },
    { icon: Gauge, title: "Maximum drawdown", body: "Static drawdown is measured from your starting balance and never trails. Trailing plans move the floor with your high-water equity. Breaching closes positions automatically." },
    { icon: Percent, title: "Consistency", body: "Plans may require that your largest winning day is no more than a set share of total profit. Where configured, the rule is checked before an evaluation can pass." },
    { icon: Clock, title: "Trading days", body: "Some plans require a minimum number of trading days before passing. A trading day counts the first time you fill an order on a UTC date." },
    { icon: Wallet, title: "Payouts", body: "Funded accounts can request payouts any time up to available profit above the account balance. The team reviews each request; approved payouts are paid at your plan's split." },
    { icon: Lock, title: "Prohibited practices", body: "Latency exploitation, price-error abuse, account sharing and hedging across accounts to bypass risk limits are prohibited and may void results." },
    { icon: BadgeCheck, title: "Enforcement", body: "All rules are evaluated server-side on every order, every position change and continuously while the market feed runs. The client cannot influence pass or fail decisions." },
  ];
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="section-head" style={{ marginBottom: 26 }}>
        <div className="eyebrow">TRADING RULES</div>
        <h2>Transparent rules, enforced automatically</h2>
        <p>No hidden traps. Every limit below is applied by the backend risk engine and visible in your dashboard in real time.</p>
      </div>
      <div className="feature-grid">
        {ruleSections.map((r) => (
          <div className="feature-card" key={r.title}>
            <div className="feature-icon"><r.icon size={18} /></div>
            <h3>{r.title}</h3>
            <p>{r.body}</p>
          </div>
        ))}
      </div>
      <div className="panel" style={{ marginTop: 22 }}>
        <div className="panel-heading"><div><h2>Rules by plan</h2><p>Live configuration from the platform</p></div></div>
        {loading ? <Spinner /> : (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="data-table">
              <thead>
                <tr><th>Plan</th><th>Phase</th><th className="num">Size</th><th className="num">Price</th><th className="num">Target</th><th className="num">Daily loss</th><th className="num">Max drawdown</th><th className="num">Min days</th><th className="num">Split</th><th className="num">Min payout</th></tr>
              </thead>
              <tbody>
                {plans.map((p) => (
                  <tr key={p.id}>
                    <td><b>{p.name}</b></td>
                    <td><PhaseBadge phase={p.phase} /></td>
                    <td className="num">{fmtMoney(p.account_size, 0)}</td>
                    <td className="num">{fmtMoney(p.price, 0)}</td>
                    <td className="num">{p.profit_target > 0 ? fmtMoney(p.profit_target, 0) : "—"}</td>
                    <td className="num">{fmtMoney(p.max_daily_loss, 0)} <span style={{ color: "#71808c" }}>({p.daily_loss_type})</span></td>
                    <td className="num">{fmtMoney(p.max_drawdown, 0)} <span style={{ color: "#71808c" }}>({p.drawdown_type})</span></td>
                    <td className="num">{p.min_trading_days || "—"}</td>
                    <td className="num">{fmtNum(p.profit_split_pct, 0)}%</td>
                    <td className="num">{fmtMoney(p.min_payout, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- how it works */

export function HowItWorksPage() {
  const steps = [
    { n: "01", icon: CreditCard, title: "Choose your account", body: "Pick an evaluation from $10,000 to $50,000, or take instant funding and skip the evaluation entirely. Checkout runs through the demo payment provider with signature-verified confirmation." },
    { n: "02", icon: LineChart, title: "Trade the live market", body: "Your account opens in the terminal with live prices on forex, gold, indices and crypto. Order, risk and payout rules are enforced by the backend on every fill." },
    { n: "03", icon: Target, title: "Hit the target, respect the limits", body: "Reach the profit target without exceeding the daily loss or maximum drawdown. The dashboard shows exactly how much of every budget is used, updated continuously." },
    { n: "04", icon: Wallet, title: "Get funded and paid", body: "Passing promotes your account to funded status with your plan's profit split. Request payouts any time from available profit — the team reviews and approves them." },
  ];
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="section-head" style={{ marginBottom: 30 }}>
        <div className="eyebrow">HOW IT WORKS</div>
        <h2>From challenge to payout in four steps</h2>
        <p>The full journey is visible in your dashboard — progress bars for the target, the daily loss budget and the drawdown budget, all computed from your real ledger.</p>
      </div>
      <div className="grid-2">
        {steps.map((s) => (
          <div className="feature-card" key={s.n} style={{ display: "flex", gap: 16 }}>
            <div style={{ font: "800 26px Manrope", color: "#2c4257", letterSpacing: "-1px" }}>{s.n}</div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                <s.icon size={16} style={{ color: "#b7e66b" }} />
                <h3 style={{ margin: 0 }}>{s.title}</h3>
              </div>
              <p style={{ marginTop: 8 }}>{s.body}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="grid-2" style={{ marginTop: 20 }}>
        <div className="panel">
          <div className="panel-heading"><div><h2>Evaluation vs Instant</h2><p>Which fits your style</p></div></div>
          <div style={{ marginTop: 10 }}>
            <div className="kv"><span>Evaluation</span><b>Lower fee · prove your edge first</b></div>
            <div className="kv"><span>Instant funding</span><b>Higher fee · start funded immediately</b></div>
            <div className="kv"><span>Same risk limits</span><b>Daily loss + max drawdown on both</b></div>
            <div className="kv"><span>Same split</span><b>80% to the trader on standard plans</b></div>
          </div>
          <Link to="/challenges" className="feature-link">Compare plans <ArrowRight size={12} /></Link>
        </div>
        <div className="panel">
          <div className="panel-heading"><div><h2>What happens when rules break</h2><p>Server-side, automatic, consistent</p></div></div>
          <div style={{ marginTop: 10, display: "grid", gap: 10 }}>
            {[
              "Soft daily loss: new orders lock until the next trading day; positions stay yours to manage.",
              "Hard daily loss or drawdown breach: positions are closed automatically and the account is marked breached.",
              "You are notified in the portal immediately, with the exact reason and the amount involved.",
              "Failed accounts can be reset or a new challenge started at any time.",
            ].map((t) => (
              <div key={t} style={{ display: "flex", gap: 9, alignItems: "flex-start", fontSize: 11.5, color: "#a9b6c1", lineHeight: 1.65 }}>
                <ShieldCheck size={14} style={{ color: "#b7e66b", marginTop: 2, flexShrink: 0 }} /> {t}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- platform page */

export function PlatformPage() {
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="section-head" style={{ marginBottom: 28 }}>
        <div className="eyebrow">PLATFORM</div>
        <h2>The terminal your funded account trades on</h2>
        <p>One workspace for market data, execution, risk and analytics — the same engine powers brokerage and funded accounts.</p>
      </div>
      <div className="feature-grid">
        {[
          { icon: LineChart, title: "Live charts", body: "Candlesticks with volume across six timeframes on forex, gold, indices and crypto, streamed from the active market-data provider." },
          { icon: Zap, title: "Fast execution", body: "Market, limit and stop orders with stop-loss and take-profit, filled against fresh quotes with margin validation on every order." },
          { icon: Gauge, title: "Risk panel", body: "Funded accounts show the daily loss budget, drawdown floor and profit target in real time — the same numbers the backend enforces." },
          { icon: Wallet, title: "Positions & history", body: "Open positions marked live, protective orders handled automatically, and a full ledger-backed history for every account." },
          { icon: BarChart3, title: "Analytics", body: "Equity curve, daily P&L, win rate, profit factor and consistency for each funded account." },
          { icon: FileText, title: "Journal", body: "Keep a structured trading journal beside your accounts — notes, tags and lessons tied to your real trades." },
        ].map((f) => (
          <div className="feature-card" key={f.title}>
            <div className="feature-icon"><f.icon size={18} /></div>
            <h3>{f.title}</h3>
            <p>{f.body}</p>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 26 }}>
        <Link to="/challenges"><Button>Start a challenge</Button></Link>
        <Link to="/app/terminal"><Button variant="outline">Open the terminal</Button></Link>
      </div>
    </div>
  );
}

export function FundedTicker() {
  const { plans } = usePlans();
  if (!plans.length) return null;
  return (
    <span className="tick">
      <b>FUNDED</b>
      <span>{plans.length} plans · {fmtMoney(plans[0].account_size, 0)}–{fmtMoney(plans[plans.length - 1].account_size, 0)} · 80% split</span>
    </span>
  );
}
