import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity, ArrowRight, BarChart3, CandlestickChart, CheckCircle2, CreditCard, FileCheck2, FlaskConical,
  Gauge, LayoutDashboard, LifeBuoy, Lock, Mail, Server, ShieldCheck, TrendingUp, Wallet,
} from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Select, Textarea, cls } from "../components/UI";
import { TickerTape } from "../components/Layout";
import MarketChart from "../components/MarketChart";
import { useMarketData } from "../hooks/useMarketData";
import { useAuth, toast } from "../lib/store";
import { post } from "../api";
import { execLabel, fmtNum, timeAgo } from "../lib/format";

/* ---------------------------------------------------------------- landing */

export function LandingPage() {
  const { quotes, status, connected } = useMarketData();
  const top = useMemo(() => quotes.filter((q) => ["EURUSD", "GBPUSD", "XAUUSD", "BTCUSD", "US500"].includes(q.symbol)), [quotes]);
  return (
    <div>
      <section className="hero">
        <div>
          <div className="eyebrow">TRADINGPROFX · MULTI-ASSET TRADING PLATFORM</div>
          <h1>
            Built around traders,<br />
            powered by <span className="accent">live market data</span>
          </h1>
          <p className="lead">
            Trade forex, metals, energy, indices and crypto on a professional platform with a real paper-trading engine,
            PostgreSQL-backed accounts, pending orders, risk controls and a historical backtesting lab.
          </p>
          <div className="hero-cta">
            <Link to="/register"><Button>Open free demo account <ArrowRight size={14} /></Button></Link>
            <Link to="/markets"><Button variant="outline">Explore markets</Button></Link>
          </div>
          <div className="hero-stats">
            <div><b>{quotes.length || "16"}</b><span>Instruments</span></div>
            <div><b>{connected ? "Live" : "Offline"}</b><span>Market feed</span></div>
            <div><b>6</b><span>Timeframes</span></div>
            <div><b>1:100</b><span>Demo leverage</span></div>
          </div>
        </div>
        <div className="hero-panel">
          <div className="panel-heading">
            <div>
              <h2>Market watch</h2>
              <p>{status?.message || "Connecting to the feed…"}</p>
            </div>
            <Badge tone={connected ? (status?.fallbackActive ? "blue" : "green") : "red"}>
              {connected ? (status?.fallbackActive ? "fallback" : "twelve data") : "offline"}
            </Badge>
          </div>
          <div>
            {top.map((q) => (
              <div className="quote-row" key={q.symbol}>
                <span><b>{q.symbol}</b><small>{q.name}</small></span>
                <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmtNum(q.bid, q.symbol === "BTCUSD" ? 2 : 5)}</span>
                <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{fmtNum(q.ask, q.symbol === "BTCUSD" ? 2 : 5)}</span>
                <span style={{ textAlign: "right" }} className="quote-provider">{q.provider}</span>
              </div>
            ))}
            {top.length === 0 ? <EmptyState title="Waiting for quotes" body="The market data feed starts automatically when the API is running." /> : null}
          </div>
          <div style={{ marginTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 9, color: "#6d7b86" }}>Updated {status?.lastUpdate ? timeAgo(status.lastUpdate) : "—"} · paper execution only</span>
            <Link to="/markets" className="feature-link" style={{ marginTop: 0 }}>All markets <ArrowRight size={12} /></Link>
          </div>
        </div>
      </section>
      <TickerTape />

      <section className="section">
        <div className="section-head">
          <div className="eyebrow">WHY TRADINGPROFX</div>
          <h2>A complete trading workflow, not a mock-up</h2>
          <p>Every feature runs against the live database and the live market feed: orders fill on fresh quotes, balances are ledger-derived, and history persists across sessions.</p>
        </div>
        <div className="feature-grid">
          {[
            { icon: CandlestickChart, title: "Professional charts", body: "Lightweight Charts candlesticks with volume, six timeframes and historical candles fetched from the active market-data provider." },
            { icon: FlaskConical, title: "Backtesting engine", body: "Run SMA-crossover backtests over historical candles with fees, drawdown and profit-factor metrics saved to your account." },
            { icon: ShieldCheck, title: "Risk-managed execution", body: "Margin checks on every order, stop-loss and take-profit triggers evaluated on fresh quotes, immutable ledger postings." },
            { icon: CreditCard, title: "Funding workflows", body: "Live-account deposit checkout with a verified provider callback path, withdrawal requests with balance validation and admin review." },
            { icon: FileCheck2, title: "KYC and support", body: "Document upload, review workflow with reviewer notes, notifications, and a threaded support ticket system." },
            { icon: Gauge, title: "Admin control panel", body: "User management, funding and KYC review queues, instrument controls, and a full audit log of every administrative action." },
          ].map((f) => (
            <div className="feature-card" key={f.title}>
              <div className="feature-icon"><f.icon size={18} /></div>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section tight">
        <div className="split">
          <div>
            <div className="eyebrow">THE PLATFORM</div>
            <h2 style={{ font: "800 28px Manrope", letterSpacing: "-1px", margin: "10px 0 14px" }}>One account, every screen</h2>
            <p style={{ fontSize: 13, color: "#8c9aa5", lineHeight: 1.8, margin: 0 }}>
              The client portal and the trading terminal share the same account, positions and history. Open a trade on the
              terminal, watch it in your portfolio, close it from the orders page — the paper engine keeps everything consistent
              in PostgreSQL.
            </p>
            <div style={{ display: "grid", gap: 10, marginTop: 22 }}>
              {["Demo accounts funded with a $10,000 paper balance", "Live accounts for funding and payout workflows", "Pending limit and stop orders with cancellation", "Stop-loss and take-profit with live trigger checks"].map((t) => (
                <div key={t} style={{ display: "flex", gap: 9, alignItems: "center", fontSize: 12, color: "#a9b6c1" }}>
                  <CheckCircle2 size={15} style={{ color: "#b7e66b" }} /> {t}
                </div>
              ))}
            </div>
            <div className="hero-cta">
              <Link to="/register"><Button>Create your account</Button></Link>
              <Link to="/accounts"><Button variant="outline">Compare account types</Button></Link>
            </div>
          </div>
          <div className="feature-card" style={{ padding: 22 }}>
            <div className="panel-heading">
              <div><h2>EURUSD · live chart</h2><p>Candles stream from the active provider</p></div>
              <Badge tone="blue">H1</Badge>
            </div>
            <MarketChart symbol="EURUSD" interval="1h" height={280} />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="feature-card" style={{ background: "linear-gradient(120deg,#101820,#1d1a10)", border: "1px solid #6b5730", padding: 34 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 24, flexWrap: "wrap", alignItems: "center" }}>
            <div style={{ maxWidth: 620 }}>
              <div className="eyebrow" style={{ color: "#e8c47c" }}>FUNDED TRADER PROGRAMME</div>
              <h2 style={{ font: "800 26px Manrope", letterSpacing: "-1px", margin: "10px 0 10px" }}>Trade our capital, keep 80% of the profit</h2>
              <p style={{ fontSize: 12.5, color: "#93a1ad", lineHeight: 1.8, margin: 0 }}>
                Evaluation and instant-funding accounts from $10,000 to $50,000 with static drawdown, server-enforced risk limits,
                a trader dashboard and payouts you can request any time.
              </p>
              <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
                <Link to="/funded-trader"><Button>Explore the programme <ArrowRight size={14} /></Button></Link>
                <Link to="/challenges"><Button variant="outline">See challenges</Button></Link>
              </div>
            </div>
            <div className="grid-2" style={{ gap: 10, minWidth: 280 }}>
              {[["80%", "Profit split"], ["Static", "Drawdown model"], ["Anytime", "Payout requests"], ["$10K–$50K", "Account sizes"]].map(([v, l]) => (
                <div key={l} style={{ padding: "14px 16px", background: "#0c1319", border: "1px solid #1d2832", borderRadius: 10 }}>
                  <div style={{ font: "800 17px Manrope", color: "#e8c47c" }}>{v}</div>
                  <div style={{ fontSize: 9, letterSpacing: "1px", textTransform: "uppercase", color: "#71808c", marginTop: 4 }}>{l}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="feature-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20, flexWrap: "wrap", background: "linear-gradient(120deg,#101820,#16241a)" }}>
          <div>
            <h3 style={{ font: "800 22px Manrope", margin: 0 }}>Start with a $10,000 demo account</h3>
            <p style={{ fontSize: 12, color: "#93a1ad", margin: "8px 0 0" }}>No card required. Trade the live feed with paper money and test the full workflow.</p>
          </div>
          <Link to="/register"><Button>Open account <ArrowRight size={14} /></Button></Link>
        </div>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- markets */

export function MarketsPage() {
  const { quotes, status, connected } = useMarketData();
  const [symbol, setSymbol] = useState("EURUSD");
  const [interval, setInterval] = useState("1h");
  const [search, setSearch] = useState("");
  const filtered = quotes.filter((q) => (q.symbol + q.name).toLowerCase().includes(search.toLowerCase()));
  const selected = quotes.find((q) => q.symbol === symbol);
  const exec = execLabel(selected?.execution_source, selected?.provider);
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">MARKETS</div>
          <h1>Live market watch</h1>
          <p>{status?.message || "Connecting…"}</p>
        </div>
        <Badge tone={connected ? (status?.fallbackActive ? "blue" : "green") : "red"}>
          {connected ? (status?.fallbackActive ? "public fallback feed" : "twelve data") : "feed offline"}
        </Badge>
      </div>
      <div className="grid-2" style={{ gridTemplateColumns: "1fr 1.15fr" }}>
        <div className="panel" style={{ padding: 0 }}>
          <div style={{ padding: "15px 15px 0" }}>
            <div className="market-search" style={{ margin: "4px 0 12px" }}>
              <Activity size={15} />
              <input placeholder="Search instruments" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Instrument</th><th className="num">Bid</th><th className="num">Ask</th><th>Source</th><th>Updated</th></tr>
              </thead>
              <tbody>
                {filtered.map((q) => (
                  <tr key={q.symbol} style={{ cursor: "pointer" }} onClick={() => setSymbol(q.symbol)}>
                    <td><b>{q.symbol}</b><div style={{ fontSize: 9, color: "#71808c", marginTop: 2 }}>{q.name}</div></td>
                    <td className="num">{fmtNum(q.bid, q.symbol === "BTCUSD" ? 2 : 5)}</td>
                    <td className="num">{fmtNum(q.ask, q.symbol === "BTCUSD" ? 2 : 5)}</td>
                    <td><span className="quote-provider">{q.provider}</span></td>
                    <td style={{ color: "#71808c" }}>{timeAgo(q.received_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 ? <EmptyState title="No quotes yet" body="Instruments appear as soon as the market feed delivers prices." /> : null}
          </div>
        </div>
        <div className="panel">
          <div className="panel-heading">
            <div><h2>{symbol}</h2><p>{selected?.name || "Waiting for quote"}</p></div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Badge tone="blue">{exec.label}</Badge>
            </div>
          </div>
          <div className="chart-toolbar">
            <div className="timeframes">
              {["1m", "5m", "15m", "1h", "4h", "1d"].map((t) => (
                <button key={t} className={interval === t ? "chosen" : ""} onClick={() => setInterval(t)}>{t}</button>
              ))}
            </div>
          </div>
          <MarketChart symbol={symbol} interval={interval} height={300} />
          <div className="chart-footer">
            <span>Bid <b>{fmtNum(selected?.bid, 5)}</b></span>
            <span>Ask <b>{fmtNum(selected?.ask, 5)}</b></span>
            <span>Provider <b>{selected?.provider || "—"}</b></span>
            <span>Execution <b>{exec.label}</b></span>
          </div>
          <div style={{ marginTop: 14 }}>
            <Link to={`/app/terminal?symbol=${symbol}`}><Button size="sm">Trade {symbol} <ArrowRight size={13} /></Button></Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- accounts */

const ACCOUNT_TYPES = [
  { key: "demo", name: "Demo Account", min: "Free", leverage: "1:100", best: "Practising strategies and testing the platform", features: ["$10,000 paper balance on registration", "Full terminal, orders and backtesting", "No funding required", "Unlimited reset by opening a new demo account"] },
  { key: "live", name: "Live Account", min: "$25 deposit", leverage: "1:100", best: "Funding, withdrawals and account workflows", features: ["Deposit checkout with verified provider callback", "Withdrawal requests with balance validation", "Admin-reviewed funding and payouts", "KYC unlocks full account limits"] },
];

export function AccountsPage() {
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="page-head">
        <div>
          <div className="eyebrow">ACCOUNTS</div>
          <h1>Choose your account</h1>
          <p>Start on the demo account in seconds; open a live account when you are ready for funding workflows.</p>
        </div>
        <Link to="/register"><Button>Open account</Button></Link>
      </div>
      <div className="grid-2">
        {ACCOUNT_TYPES.map((a) => (
          <div className="panel" key={a.key}>
            <div className="panel-heading">
              <div><h2>{a.name}</h2><p>Best for: {a.best}</p></div>
              <Badge tone={a.key === "demo" ? "green" : "blue"}>{a.key === "demo" ? "instant" : "funded"}</Badge>
            </div>
            <div className="kv total"><span>Minimum</span><b>{a.min}</b></div>
            <div className="kv"><span>Leverage</span><b>{a.leverage}</b></div>
            <div className="kv"><span>Execution</span><b>Paper engine on live quotes</b></div>
            <div style={{ marginTop: 14, display: "grid", gap: 9 }}>
              {a.features.map((f) => (
                <div key={f} style={{ display: "flex", gap: 9, alignItems: "center", fontSize: 11.5, color: "#a9b6c1" }}>
                  <CheckCircle2 size={14} style={{ color: "#b7e66b" }} /> {f}
                </div>
              ))}
            </div>
            <div style={{ marginTop: 18 }}>
              <Link to="/register"><Button size="sm" variant={a.key === "demo" ? "primary" : "outline"}>Get started</Button></Link>
            </div>
          </div>
        ))}
      </div>
      <div className="notice warn" style={{ marginTop: 18 }}>
        This deployment does not connect to a live broker. All execution is paper-only against live market data, and funding
        workflows use a demo payment provider with a verified callback path.
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- platforms */

export function PlatformsPage() {
  const cards = [
    { icon: CandlestickChart, title: "Trading Terminal", to: "/app/terminal", body: "Candlestick charts with volume, timeframes, a live watchlist, market/limit/stop order ticket, pending order management and position tools with stop-loss and take-profit modification." },
    { icon: FlaskConical, title: "Backtesting Lab", to: "/app/backtests", body: "Run SMA-crossover research over cached historical candles for any instrument and timeframe, with fees, win rate, drawdown and profit factor persisted to your account." },
    { icon: LayoutDashboard, title: "Client Portal", to: "/app", body: "Ledger-derived balances, equity and margin metrics, funding and payout requests, KYC document upload, notifications and threaded support tickets." },
    { icon: ShieldCheck, title: "Admin Panel", to: "/admin", body: "Staff-only workspace for user management, funding and KYC review queues, support triage, instrument enablement and a complete audit trail." },
  ];
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="section-head" style={{ marginBottom: 28 }}>
        <div className="eyebrow">PLATFORMS</div>
        <h2>Everything you need, in the browser</h2>
        <p>No downloads. The terminal, portal and admin workspace all run against the same API and database.</p>
      </div>
      <div className="feature-grid">
        {cards.map((c) => (
          <div className="feature-card" key={c.title}>
            <div className="feature-icon"><c.icon size={18} /></div>
            <h3>{c.title}</h3>
            <p>{c.body}</p>
            <Link to={c.to} className="feature-link">Open <ArrowRight size={12} /></Link>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- education */

const LESSONS = [
  {
    title: "How the paper engine works",
    body: "Orders are validated against a fresh quote (less than 60 seconds old), margin is checked against your ledger-derived balance, and fills are recorded as orders plus positions in PostgreSQL. Closing a position posts a realized P&L ledger entry. Nothing is simulated away: your balance, equity and margin always reconcile with the ledger.",
  },
  {
    title: "Market vs limit vs stop orders",
    body: "A market order fills immediately at the current ask (buys) or bid (sells). A limit order waits for a better price and fills at your requested level when the market reaches it. A stop order waits for a worse price and triggers a fill at the market when the level trades. Pending orders can be cancelled at any time before they fill.",
  },
  {
    title: "Risk management basics",
    body: "Position size determines survival. Decide the maximum you are willing to lose per trade (commonly 1–2% of equity), place the stop-loss where the trade idea is invalidated, and size the position from that distance. The engine enforces margin, but it cannot enforce discipline — that part is yours.",
  },
  {
    title: "Reading the chart",
    body: "Candlesticks show the open, high, low and close of each interval. Long bodies mean conviction; wicks show rejected prices. Volume confirms moves. Use the timeframe buttons to zoom between the trend (4h, 1d) and the entry (15m, 1h) — the chart always loads history from the active market-data provider.",
  },
  {
    title: "Backtesting with SMA crossovers",
    body: "The research lab buys when a fast moving average crosses above a slow one and exits on the reverse cross, applying fees per trade. Metrics include win rate, net return, max drawdown and profit factor. Treat results as a hypothesis, not a promise: no slippage is modelled and past performance never guarantees future results.",
  },
  {
    title: "Funding and verification",
    body: "Deposits on live accounts run through a checkout that only credits your ledger after a signature-verified provider callback. Withdrawals validate available balance (including pending requests) and are reviewed by the admin team. KYC submissions store your document reference for review and unlock full account limits.",
  },
];

export function EducationPage() {
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="section-head" style={{ marginBottom: 28 }}>
        <div className="eyebrow">EDUCATION</div>
        <h2>Learning centre</h2>
        <p>Short, practical guides to the mechanics behind this platform.</p>
      </div>
      <div className="feature-grid">
        {LESSONS.map((l) => (
          <div className="feature-card" key={l.title}>
            <h3 style={{ marginTop: 0 }}>{l.title}</h3>
            <p>{l.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- about / legal / contact */

export function AboutPage() {
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="split">
        <div>
          <div className="eyebrow">ABOUT</div>
          <h2 style={{ font: "800 30px Manrope", letterSpacing: "-1.2px", margin: "10px 0 14px" }}>A TradingPRO-inspired platform reconstruction</h2>
          <p style={{ fontSize: 13, color: "#93a1ad", lineHeight: 1.85, margin: 0 }}>
            TradingProFX pairs a React client portal with a Fastify API, PostgreSQL persistence, an isolated paper-trading
            engine, a historical backtesting lab and a Twelve Data market-data adapter that falls back to public Kraken and
            Yahoo endpoints when no API key is configured.
          </p>
          <div style={{ display: "grid", gap: 10, marginTop: 20 }}>
            {[
              { icon: Server, text: "Fastify API · PostgreSQL · WebSocket quote stream" },
              { icon: Lock, text: "bcrypt password hashing · signed JWT sessions · rate limiting" },
              { icon: TrendingUp, text: "Decimal.js financial math · immutable ledger postings" },
              { icon: Wallet, text: "Demo payment provider with signature-verified callbacks" },
            ].map((r) => (
              <div key={r.text} style={{ display: "flex", gap: 9, alignItems: "center", fontSize: 12, color: "#a9b6c1" }}>
                <r.icon size={15} style={{ color: "#b7e66b" }} /> {r.text}
              </div>
            ))}
          </div>
        </div>
        <div className="feature-card">
          <h3 style={{ marginTop: 0 }}>What this deployment is not</h3>
          <p>
            It is not a live brokerage. There is no real-money execution, no card or bank processing, and no investment advice.
            All trading is paper-only against live market data, and every price is labelled with its provider so you always know
            what you are looking at. Use it to evaluate workflows, not as financial infrastructure.
          </p>
          <Link to="/legal" className="feature-link">Read the legal documents <ArrowRight size={12} /></Link>
        </div>
      </div>
    </div>
  );
}

export function LegalPage() {
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="section-head" style={{ marginBottom: 24 }}>
        <div className="eyebrow">LEGAL</div>
        <h2>Terms, risk disclosure and privacy</h2>
        <p>Plain-language documents for this demonstration environment.</p>
      </div>
      <div className="grid-3">
        {[
          { title: "Risk disclosure", body: "Trading leveraged instruments carries a high level of risk and can result in the loss of all capital. This platform executes paper trades only: no real money can be won or lost here. Nothing on this site is investment advice." },
          { title: "Terms of use", body: "This is a demonstration environment provided as-is for evaluation. Do not enter real personal data beyond what the workflows require. Accounts may be reset or removed at any time. Market data is provided by third parties without warranty of accuracy or availability." },
          { title: "Privacy", body: "Account data you submit (email, display name, KYC references) is stored in the platform database for the purpose of operating the demo workflows. Passwords are stored as bcrypt hashes. No data is shared with third parties." },
        ].map((d) => (
          <div className="feature-card" key={d.title}>
            <h3 style={{ marginTop: 0 }}>{d.title}</h3>
            <p>{d.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ContactPage() {
  const { user } = useAuth();
  const [form, setForm] = useState({ subject: "", category: "general", message: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await post("/v1/support/tickets", form);
      setSent(true);
      toast("success", "Ticket created", "Track the conversation under Help & support.");
    } catch (e) {
      toast("error", "Could not create ticket", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="section" style={{ paddingTop: 40 }}>
      <div className="split">
        <div>
          <div className="eyebrow">CONTACT</div>
          <h2 style={{ font: "800 28px Manrope", letterSpacing: "-1px", margin: "10px 0 14px" }}>Talk to support</h2>
          <p style={{ fontSize: 13, color: "#93a1ad", lineHeight: 1.8 }}>
            The fastest route is a support ticket — it is threaded, notified and tracked in your portal. Average first response
            in this demo environment is within a few hours during working sessions.
          </p>
          <div style={{ display: "grid", gap: 12, marginTop: 20 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, color: "#a9b6c1" }}><LifeBuoy size={15} style={{ color: "#b7e66b" }} /> Support tickets — 24/7 queue</div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, color: "#a9b6c1" }}><Mail size={15} style={{ color: "#b7e66b" }} /> support@tradingprofx.demo</div>
          </div>
          {!user ? <div className="notice" style={{ marginTop: 18 }}>Sign in to open a ticket — <Link to="/login" className="link-btn">go to sign in</Link>.</div> : null}
        </div>
        <div className="panel">
          <div className="panel-heading"><div><h2>Open a ticket</h2><p>We reply to your portal and notifications</p></div></div>
          {sent ? (
            <div className="notice ok" style={{ marginTop: 14 }}>Thanks — your ticket was created. Track it under Help &amp; support in your portal.</div>
          ) : (
            <div className="form-stack" style={{ marginTop: 14 }}>
              <Field label="Subject"><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Brief summary" /></Field>
              <Field label="Category">
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {["general", "account", "payments", "technical", "verification"].map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </Field>
              <Field label="Message"><Textarea rows={5} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Describe your question…" /></Field>
              <Button busy={busy} disabled={!user || form.subject.length < 4 || form.message.length < 5} onClick={submit}>Submit ticket</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- shared bits used by portal pages */

export function StatCard({ label, value, foot, tone, icon }: { label: string; value: React.ReactNode; foot?: string; tone?: "pos" | "neg"; icon?: React.ReactNode }) {
  return (
    <article className="stat-card">
      <div className="stat-top"><span>{label}</span>{icon}</div>
      <div className={cls("stat-value", tone === "pos" && "positive", tone === "neg" && "negative")}>{value}</div>
      {foot ? <div className="stat-foot muted">{foot}</div> : null}
    </article>
  );
}

export function ChartIcon() {
  return <BarChart3 size={16} />;
}
