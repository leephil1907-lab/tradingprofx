import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity, ArrowRight, ArrowUpRight, BookOpen, CandlestickChart, ChevronDown, CircleHelp, CreditCard, FileCheck2, Target,
  FlaskConical, Gauge, Globe2, LayoutDashboard, LifeBuoy, LogOut, Menu, Settings2, ShieldCheck, TrendingUp, Wallet, X,
} from "lucide-react";
import { Badge, cls, statusTone } from "./UI";
import { EASE } from "./Motion";
import { useAuth, toast } from "../lib/store";
import { get, post, type Account, type NotificationItem } from "../api";
import { timeAgo, pnlClass, fmtNum } from "../lib/format";
import { useMarketData } from "../hooks/useMarketData";

/* ================================================================ brand */

export function Brand({ small, tagline }: { small?: boolean; tagline?: boolean }) {
  const s = small ? 26 : 30;
  return (
    <span className="brand" style={{ height: "auto", padding: 0 }}>
      <span className="brand-mark" style={{ width: s, height: s }}>
        <svg width={s * 0.62} height={s * 0.62} viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M4 16.5L9.2 9.4l3.6 4 7.2-9" stroke="#10170a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="20" cy="4.5" r="2.2" fill="#10170a" />
        </svg>
      </span>
      <span>
        trading<span className="brand-accent">pro</span>
        <small>FX</small>
      </span>
      {tagline ? <em className="brand-tag">MARKET INTELLIGENCE</em> : null}
    </span>
  );
}

/* ================================================================ navigation model */

interface MegaColumn {
  title: string;
  links: { label: string; to: string; desc?: string; icon?: React.ComponentType<{ size?: number | string }> }[];
}

interface NavEntry {
  label: string;
  to: string;
  columns: MegaColumn[];
  feature: { title: string; body: string; to: string; cta: string };
}

const NAV: NavEntry[] = [
  { label: "Funded", to: "/challenges", columns: [{ title: "Prop trading", links: [{ label: "Challenge accounts", to: "/challenges", desc: "Evaluation plans and account sizes", icon: Target }, { label: "Programme rules", to: "/challenges", desc: "Profit targets and risk parameters", icon: ShieldCheck }] }], feature: { title: "Prove your edge", body: "Explore simulated evaluation accounts with clear programme parameters.", to: "/challenges", cta: "Explore challenges" } },
  {
    label: "Markets",
    to: "/markets",
    columns: [
      {
        title: "Asset classes",
        links: [
          { label: "Forex", to: "/markets", desc: "Majors and crosses, 24/5", icon: TrendingUp },
          { label: "Metals", to: "/markets", desc: "Gold, silver — safe havens", icon: Activity },
          { label: "Indices", to: "/markets", desc: "US, EU benchmarks", icon: Gauge },
          { label: "Crypto", to: "/markets", desc: "24/7 digital assets", icon: Globe2 },
          { label: "Energy", to: "/markets", desc: "WTI crude and gas", icon: Activity },
        ],
      },
      {
        title: "Market tools",
        links: [
          { label: "Live market watch", to: "/markets", desc: "Real-time quotes table" },
          { label: "Charts", to: "/markets", desc: "6 timeframes, candles + volume" },
          { label: "Provider status", to: "/status", desc: "Feed health and sources" },
        ],
      },
      {
        title: "Go trading",
        links: [
          { label: "Open the terminal", to: "/app/terminal", desc: "Charts, orders, positions" },
          { label: "Backtesting lab", to: "/app/backtests", desc: "SMA strategy research" },
          { label: "Create free account", to: "/register", desc: "$10,000 paper balance" },
        ],
      },
    ],
    feature: { title: "Live prices, honestly labelled", body: "Every quote shows its provider and execution source — Kraken bid/ask, Twelve Data, or the labelled public fallback.", to: "/markets", cta: "Explore markets" },
  },
  {
    label: "Platforms",
    to: "/platforms",
    columns: [
      {
        title: "Trading",
        links: [
          { label: "Web terminal", to: "/app/terminal", desc: "Order ticket, pending orders, SL/TP", icon: CandlestickChart },
          { label: "Backtesting lab", to: "/app/backtests", desc: "Historical strategy research", icon: FlaskConical },
        ],
      },
      {
        title: "Account management",
        links: [
          { label: "Client portal", to: "/app", desc: "Balances, positions, history", icon: LayoutDashboard },
          { label: "Funding workflows", to: "/app/funding", desc: "Deposits, payouts, live accounts", icon: CreditCard },
          { label: "Identity verification", to: "/app/kyc", desc: "KYC upload and review", icon: FileCheck2 },
        ],
      },
      {
        title: "For operators",
        links: [
          { label: "Admin panel", to: "/admin", desc: "Users, funding, KYC, audit", icon: ShieldCheck },
          { label: "Platform overview", to: "/platforms", desc: "Everything in one place" },
        ],
      },
    ],
    feature: { title: "One account, every screen", body: "The portal and terminal share the same PostgreSQL-backed account, positions and history — nothing is mocked.", to: "/platforms", cta: "See the platform" },
  },
  {
    label: "Tools",
    to: "/tools",
    columns: [
      {
        title: "Calculators",
        links: [
          { label: "Position size", to: "/tools", desc: "Risk-based sizing", icon: Gauge },
          { label: "Pip value", to: "/tools", desc: "Per-lot pip worth" },
          { label: "Margin required", to: "/tools", desc: "Notional / leverage" },
          { label: "Profit & loss", to: "/tools", desc: "Projected outcomes" },
        ],
      },
      {
        title: "Reference",
        links: [
          { label: "Market hours", to: "/tools", desc: "Sessions and closures", icon: Activity },
          { label: "Economic calendar", to: "/tools", desc: "Key events to watch" },
          { label: "Glossary", to: "/education", desc: "Trading terms, simply" },
        ],
      },
      {
        title: "Account",
        links: [
          { label: "Deposits & payouts", to: "/app/funding", desc: "Live account funding" },
          { label: "Notifications", to: "/app/settings", desc: "Email and portal alerts" },
        ],
      },
    ],
    feature: { title: "Calculators on live prices", body: "Position sizing, pip value, margin and P&L calculators all run against the current market feed.", to: "/tools", cta: "Open the toolkit" },
  },
  {
    label: "Accounts",
    to: "/accounts",
    columns: [
      {
        title: "Account types",
        links: [
          { label: "Demo account", to: "/accounts", desc: "$10,000 paper balance, instant", icon: Wallet },
          { label: "Live account", to: "/accounts", desc: "Funding and payouts", icon: CreditCard },
        ],
      },
      {
        title: "Getting started",
        links: [
          { label: "Create account", to: "/register", desc: "Free, no card required" },
          { label: "Sign in", to: "/login", desc: "Return to your workspace" },
          { label: "Sample demo data", to: "/login", desc: "One-click demo client" },
        ],
      },
      {
        title: "Compliance",
        links: [
          { label: "Verification (KYC)", to: "/app/kyc", desc: "Unlock funding limits" },
          { label: "Risk disclosure", to: "/legal", desc: "Read before you trade" },
        ],
      },
    ],
    feature: { title: "Start with paper money", body: "Every registration creates a demo account with a $10,000 ledger-backed balance on live market data.", to: "/register", cta: "Open free account" },
  },
  {
    label: "Education",
    to: "/education",
    columns: [
      {
        title: "Learn",
        links: [
          { label: "Platform guide", to: "/education", desc: "How the engine works", icon: BookOpen },
          { label: "Risk management", to: "/education", desc: "Survive first, profit second" },
          { label: "Order types", to: "/education", desc: "Market, limit, stop" },
        ],
      },
      {
        title: "Reference",
        links: [
          { label: "Trading glossary", to: "/education", desc: "Terms in plain language" },
          { label: "Reading charts", to: "/education", desc: "Candles and volume" },
        ],
      },
      {
        title: "Help",
        links: [
          { label: "Support tickets", to: "/app/support", desc: "Threaded conversations", icon: LifeBuoy },
          { label: "Contact", to: "/contact", desc: "Reach the team" },
        ],
      },
    ],
    feature: { title: "Education tied to the product", body: "Every guide maps to what you can actually click: the engine, the calculator, the funding flow.", to: "/education", cta: "Start learning" },
  },
  {
    label: "Company",
    to: "/about",
    columns: [
      {
        title: "Company",
        links: [
          { label: "About us", to: "/about", desc: "What this platform is" },
          { label: "Contact", to: "/contact", desc: "Support and enquiries" },
          { label: "Platform status", to: "/status", desc: "Feed and API health" },
        ],
      },
      {
        title: "Legal",
        links: [
          { label: "Terms of use", to: "/legal", desc: "Demo environment terms" },
          { label: "Risk disclosure", to: "/legal", desc: "Leverage and loss risk" },
          { label: "Privacy", to: "/legal", desc: "How data is handled" },
        ],
      },
      {
        title: "For staff",
        links: [
          { label: "Admin panel", to: "/admin", desc: "Operational controls", icon: ShieldCheck },
        ],
      },
    ],
    feature: { title: "A verified reconstruction", body: "Build, migrations, orders, funding and backtests are covered by an automated end-to-end suite.", to: "/about", cta: "About the project" },
  },
];

/* ================================================================ header */

function FeedDot() {
  const { status, connected } = useMarketData();
  return (
    <span title={status?.message}>
      <span className={cls("dot", !connected && "off")} />
      {connected ? (status?.fallbackActive ? "Fallback feed active" : "Twelve Data live") : "Feed offline"}
    </span>
  );
}

export function FeedStatusPill() {
  const { status, connected } = useMarketData();
  return (
    <div className="environment-pill" title={status?.message}>
      <span style={{ background: connected ? "#a9dc61" : "#b77b63" }} />
      {connected ? (status?.fallbackActive ? "FALLBACK FEED" : "LIVE PROVIDER") : "FEED OFFLINE"}
    </div>
  );
}

export function GlobalHeader() {
  const [open, setOpen] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const { user } = useAuth();
  const location = useLocation();
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    setOpen(null);
    setDrawer(false);
  }, [location.pathname]);

  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(null), 160);
  };
  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };
  const active = NAV.find((n) => n.label === open);

  return (
    <header className="g-header" onMouseLeave={scheduleClose}>
      <div className="g-utility">
        <div className="g-utility-inner">
          <FeedDot />
          <span className="g-hide-xs" style={{ color: "#4d5a66" }}>|</span>
          <span className="g-hide-xs">Demo environment · paper execution only</span>
          <span className="spacer" />
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Globe2 size={11} /> EN</span>
          {user ? (
            <Link to="/app">Client portal</Link>
          ) : (
            <>
              <Link to="/login">Sign in</Link>
              <Link to="/register">Open account</Link>
            </>
          )}
        </div>
      </div>
      <div className="g-nav">
        <Link to="/" style={{ textDecoration: "none" }} aria-label="TradingProFX home">
          <Brand />
        </Link>
        <nav className="g-links">
          {NAV.map((entry) => (
            <div key={entry.label} onMouseEnter={() => { cancelClose(); setOpen(entry.label); }}>
              <Link to={entry.to} className={cls("g-link", location.pathname.startsWith(entry.to) && entry.to !== "/" && "active")}>
                {entry.label}
                <ChevronDown size={12} style={{ opacity: 0.6 }} />
              </Link>
            </div>
          ))}
        </nav>
        <div className="g-actions">
          {user ? (
            <Link to="/app"><button className="primary-btn btn-sm">Client portal <ArrowRight size={13} /></button></Link>
          ) : (
            <>
              <Link to="/login" className="g-hide-sm"><button className="subtle-btn btn-sm">Sign in</button></Link>
              <Link to="/register"><button className="primary-btn btn-sm">Open account</button></Link>
            </>
          )}
          <button className="g-burger icon-btn" aria-label="Menu" onClick={() => setDrawer(true)}>
            <Menu size={20} />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {active ? (
          <div className="g-mega-wrap" onMouseEnter={cancelClose}>
            <motion.div
              className="g-mega"
              initial={reduced ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: EASE }}
            >
              {active.columns.map((col) => (
                <div key={col.title}>
                  <h5>{col.title}</h5>
                  {col.links.map((l) => (
                    <Link key={l.label + l.to} to={l.to} onClick={() => setOpen(null)}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                        {l.icon ? <l.icon size={13} /> : null}
                        {l.label}
                      </span>
                      {l.desc ? <small>{l.desc}</small> : null}
                    </Link>
                  ))}
                </div>
              ))}
              <div className="g-mega-feature">
                <Badge tone="green">featured</Badge>
                <b>{active.feature.title}</b>
                <p>{active.feature.body}</p>
                <Link to={active.feature.to} onClick={() => setOpen(null)} className="feature-link" style={{ marginTop: "auto" }}>
                  {active.feature.cta} <ArrowRight size={12} />
                </Link>
              </div>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {drawer ? (
          <div className="g-drawer">
            <motion.div className="g-drawer-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside
              className="g-drawer-panel"
              initial={reduced ? false : { x: 60, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 60, opacity: 0 }}
              transition={{ duration: 0.3, ease: EASE }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <Brand small />
                <button className="icon-btn" onClick={() => setDrawer(false)} aria-label="Close menu"><X size={18} /></button>
              </div>
              {NAV.map((entry, i) => (
                <motion.div
                  key={entry.label}
                  initial={reduced ? false : { opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.05 + i * 0.045, duration: 0.28, ease: EASE }}
                >
                  <h5>{entry.label}</h5>
                  {entry.columns[0].links.slice(0, 3).map((l) => (
                    <Link key={l.label} to={l.to} onClick={() => setDrawer(false)}>
                      <span>{l.label}</span>
                      <ArrowUpRight size={13} style={{ opacity: 0.5 }} />
                    </Link>
                  ))}
                </motion.div>
              ))}
              <div style={{ display: "grid", gap: 10, marginTop: 22 }}>
                {user ? (
                  <Link to="/app" onClick={() => setDrawer(false)}><button className="primary-btn btn-block">Open client portal</button></Link>
                ) : (
                  <>
                    <Link to="/register" onClick={() => setDrawer(false)}><button className="primary-btn btn-block">Open free account</button></Link>
                    <Link to="/login" onClick={() => setDrawer(false)}><button className="outline-btn btn-block">Sign in</button></Link>
                  </>
                )}
              </div>
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </header>
  );
}

/* ================================================================ ticker */

function Tick({ symbol, name, last, provider, prev }: { symbol: string; name: string; last: string; provider: string; prev?: number }) {
  const value = Number(last);
  const flash = prev !== undefined && Number.isFinite(prev) && value !== prev ? (value > prev ? "flash-up" : "flash-down") : "";
  return (
    <span className={cls("tick", flash)}>
      <b>{symbol}</b>
      <span className="px">{fmtNum(last, symbol === "BTCUSD" ? 2 : symbol === "USDJPY" ? 3 : symbol === "XAUUSD" ? 2 : 5)}</span>
      <span className="src">{provider}</span>
    </span>
  );
}

export function TickerTape() {
  const { quotes } = useMarketData();
  const prevRef = useRef<Record<string, number>>({});
  const doubled = useMemo(() => (quotes.length ? [...quotes, ...quotes] : []), [quotes]);
  useEffect(() => {
    for (const q of quotes) prevRef.current[q.symbol] = Number(q.last);
  }, [quotes]);
  return (
    <div className="tick-strip" aria-label="Live market prices">
      <div className="tick-track">
        {doubled.length === 0 ? <span className="tick"><span className="px">Connecting to the market data feed…</span></span> : null}
        {doubled.map((q, i) => (
          <Tick key={q.symbol + i} symbol={q.symbol} name={q.name} last={q.last} provider={q.provider} prev={i >= quotes.length ? prevRef.current[q.symbol] : undefined} />
        ))}
      </div>
    </div>
  );
}

/* ================================================================ footer */

export function GlobalFooter() {
  const { status, connected } = useMarketData();
  return (
    <footer className="g-footer">
      <div className="g-footer-inner">
        <div>
          <Brand />
          <p className="brand-blurb">
            TradingProFX pairs a React client portal with a Fastify API, PostgreSQL persistence, an isolated paper-trading
            engine, a backtesting lab and a multi-source market-data layer.
          </p>
          <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, fontSize: 10, color: "#7d8b96" }}>
            <span className={cls("dot", !connected && "off")} style={{ width: 6, height: 6, borderRadius: "50%", background: connected ? "#a9dc61" : "#d28a70", display: "inline-block" }} />
            {status?.message || "Connecting to the feed…"}
          </div>
        </div>
        <div>
          <h4>Markets</h4>
          <Link to="/markets">Market watch</Link>
          <Link to="/markets">Charts</Link>
          <Link to="/app/terminal">Trading terminal</Link>
          <Link to="/app/backtests">Backtesting</Link>
        </div>
        <div>
          <h4>Account</h4>
          <Link to="/accounts">Account types</Link>
          <Link to="/app/funding">Deposits &amp; payouts</Link>
          <Link to="/app/kyc">Verification</Link>
          <Link to="/app/support">Help &amp; support</Link>
        </div>
        <div>
          <h4>Platform</h4>
          <Link to="/platforms">Platform overview</Link>
          <Link to="/tools">Calculators</Link>
          <Link to="/status">System status</Link>
          <Link to="/admin">Admin panel</Link>
        </div>
        <div className="g-col-5">
          <h4>Company</h4>
          <Link to="/about">About us</Link>
          <Link to="/contact">Contact</Link>
          <Link to="/education">Education</Link>
          <Link to="/legal">Legal documents</Link>
        </div>
      </div>
      <div className="g-footer-bottom">
        <span>© {new Date().getFullYear()} TradingProFX · demo environment, paper execution only</span>
        <span style={{ maxWidth: 720 }}>
          Risk warning: leveraged trading carries a high risk of loss. This deployment cannot deposit or withdraw real funds;
          all balances are simulated and market data is provided by third parties without warranty.
        </span>
      </div>
    </footer>
  );
}

export function MarketingShell() {
  return (
    <div>
      <GlobalHeader />
      <Outlet />
      <GlobalFooter />
    </div>
  );
}

/* ================================================================ portal */

const PORTAL_NAV = [
  { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/app/terminal", label: "Trading terminal", icon: CandlestickChart },
  { to: "/app/orders", label: "Orders", icon: BookOpen },
  { to: "/app/history", label: "History & ledger", icon: Activity },
  { to: "/app/backtests", label: "Backtesting", icon: FlaskConical },
  { to: "/app/funding", label: "Funding", icon: CreditCard },
  { to: "/app/kyc", label: "Verification", icon: FileCheck2 },
  { to: "/app/support", label: "Help & support", icon: LifeBuoy },
  { to: "/app/settings", label: "Settings", icon: Settings2 },
];

function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const load = () => {
    if (!localStorage.getItem("tpfx_token")) return;
    get<{ notifications: NotificationItem[]; unread: number }>("/v1/notifications")
      .then((d) => { setItems(d.notifications.slice(0, 10)); setUnread(d.unread); })
      .catch(() => undefined);
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, []);
  const markAll = async () => {
    await post("/v1/notifications/read", {}).catch(() => undefined);
    load();
  };
  return (
    <div style={{ position: "relative" }}>
      <button className="icon-btn notification" onClick={() => { setOpen(!open); if (!open) load(); }} aria-label="Notifications">
        <Activity size={18} />
        {unread > 0 ? <i /> : null}
      </button>
      <AnimatePresence>
        {open ? (
          <>
            <div style={{ position: "fixed", inset: 0, zIndex: 44 }} onClick={() => setOpen(false)} />
            <motion.div
              className="side-panel"
              style={{ position: "absolute", right: 0, top: "calc(100% + 10px)", width: 340, zIndex: 50, boxShadow: "0 24px 60px #0009" }}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: EASE }}
            >
              <div className="side-panel-head">
                <h2>Notifications</h2>
                <button className="link-btn" onClick={markAll}>Mark all read</button>
              </div>
              <div style={{ maxHeight: 360, overflowY: "auto" }}>
                {items.length === 0 ? <div style={{ padding: 18, fontSize: 11, color: "#7d8b96" }}>No notifications yet.</div> : null}
                {items.map((n) => (
                  <div key={n.id} style={{ padding: "12px 15px", borderBottom: "1px solid #202b34" }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      {!n.read_at ? <span className="status-dot" style={{ margin: 0 }} /> : null}
                      <strong style={{ fontSize: 11 }}>{n.title}</strong>
                    </div>
                    <div style={{ fontSize: 10, color: "#8c9aa5", marginTop: 4, lineHeight: 1.55 }}>{n.body}</div>
                    <div style={{ fontSize: 9, color: "#5f6d78", marginTop: 5 }}>{timeAgo(n.created_at)}</div>
                  </div>
                ))}
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function AccountSwitcher() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (!localStorage.getItem("tpfx_token")) return;
    get<Account[]>("/v1/accounts").then(setAccounts).catch(() => undefined);
  }, []);
  const current = accounts.find((a) => a.id === localStorage.getItem("tpfx_account")) || accounts[0];
  if (!current) return null;
  return (
    <div style={{ position: "relative" }}>
      <button className="subtle-btn btn-sm" onClick={() => setOpen(!open)}>
        <Wallet size={13} /> {current.account_type.toUpperCase()} · 1:{current.leverage} <ChevronDown size={12} />
      </button>
      <AnimatePresence>
        {open ? (
          <>
            <div style={{ position: "fixed", inset: 0, zIndex: 44 }} onClick={() => setOpen(false)} />
            <motion.div
              className="side-panel"
              style={{ position: "absolute", right: 0, top: "calc(100% + 10px)", width: 280, zIndex: 50, boxShadow: "0 24px 60px #0009" }}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: EASE }}
            >
              {accounts.map((a) => (
                <button
                  key={a.id}
                  className="nav-item"
                  style={{ height: "auto", padding: "12px 14px", borderRadius: 0, borderBottom: "1px solid #202b34", width: "100%" }}
                  onClick={() => {
                    localStorage.setItem("tpfx_account", a.id);
                    setOpen(false);
                    window.dispatchEvent(new CustomEvent("tpfx:account-change", { detail: a.id }));
                    navigate(0);
                  }}
                >
                  <Wallet size={14} />
                  <span style={{ flex: 1, textAlign: "left" }}>
                    <span style={{ display: "block", fontSize: 11, fontWeight: 600 }}>{a.account_type === "demo" ? "Demo account" : "Live account"}</span>
                    <span style={{ display: "block", fontSize: 9, color: "#71808c" }}>leverage 1:{a.leverage} · {a.status}</span>
                  </span>
                  {a.id === current.id ? <Badge tone="green">current</Badge> : null}
                </button>
              ))}
              <div style={{ padding: 10 }}>
                <button className="outline-btn btn-sm btn-block" onClick={() => navigate("/app/funding")}>Manage accounts</button>
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export function PortalLayout() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => setMobileOpen(false), [location.pathname]);
  if (!user) return null;
  return (
    <div className="app-shell">
      <aside className={cls("sidebar", mobileOpen && "sidebar-open")}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Link to="/" style={{ textDecoration: "none" }}><Brand small /></Link>
          <button className="icon-btn mobile-close" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>
        <div className="workspace-label">TRADING WORKSPACE</div>
        <nav className="side-nav">
          {PORTAL_NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cls("nav-item", isActive && "active")} style={{ textDecoration: "none" }}>
              <item.icon size={17} />
              <span>{item.label}</span>
            </NavLink>
          ))}
          {user.role === "admin" ? (
            <NavLink to="/admin" className="nav-item" style={{ textDecoration: "none" }}>
              <ShieldCheck size={17} />
              <span>Admin panel</span>
            </NavLink>
          ) : null}
        </nav>
        <div className="sidebar-divider" />
        <div className="workspace-label">ACCOUNT</div>
        <NavLink to="/app/funding" className="nav-item" style={{ textDecoration: "none" }}>
          <CreditCard size={17} /><span>Deposits &amp; payouts</span>
        </NavLink>
        <NavLink to="/app/support" className="nav-item" style={{ textDecoration: "none" }}>
          <CircleHelp size={17} /><span>Help &amp; support</span>
        </NavLink>
        <div className="sidebar-bottom">
          <div className="account-mini">
            <div className="avatar">{(user.display_name || "TP").slice(0, 2).toUpperCase()}</div>
            <div>
              <strong>{user.display_name}</strong>
              <span>{user.role === "admin" ? "Administrator" : "Client account"}</span>
            </div>
          </div>
          <button
            className="nav-item"
            onClick={() => {
              logout();
              toast("info", "Signed out", "Your session has ended.");
              navigate("/login");
            }}
          >
            <LogOut size={17} /><span>Sign out</span>
          </button>
        </div>
      </aside>
      {mobileOpen ? <button className="scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" /> : null}
      <main className="main-area">
        <header className="topbar">
          <div className="top-left">
            <button className="icon-btn menu-toggle" onClick={() => setMobileOpen(true)}><Menu size={20} /></button>
            <div className="breadcrumb">Workspace <span>/</span> <strong>{PORTAL_NAV.find((n) => n.to === location.pathname)?.label || "Trading"}</strong></div>
          </div>
          <div className="top-actions">
            <FeedStatusPill />
            <AccountSwitcher />
            <NotificationsBell />
            <div className="top-avatar">{(user.display_name || "TP").slice(0, 2).toUpperCase()}</div>
          </div>
        </header>
        <div className="page-content">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: EASE }}>
            <Outlet />
          </motion.div>
        </div>
      </main>
    </div>
  );
}

/* ================================================================ admin */

const ADMIN_NAV = [
  { to: "/admin", label: "Overview", icon: Gauge, end: true },
  { to: "/admin/users", label: "Users", icon: Activity },
  { to: "/admin/funding", label: "Funding review", icon: CreditCard },
  { to: "/admin/prop", label: "Prop challenges", icon: Target },
  { to: "/admin/kyc", label: "KYC review", icon: FileCheck2 },
  { to: "/admin/tickets", label: "Support queue", icon: CircleHelp },
  { to: "/admin/emails", label: "Email outbox", icon: BookOpen },
  { to: "/admin/instruments", label: "Instruments", icon: TrendingUp },
  { to: "/admin/audit", label: "Audit log", icon: ShieldCheck },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  if (!user || user.role !== "admin") return null;
  return (
    <div className="app-shell">
      <aside className={cls("sidebar", mobileOpen && "sidebar-open")}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Link to="/" style={{ textDecoration: "none" }}><Brand small /></Link>
          <button className="icon-btn mobile-close" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>
        <div className="workspace-label">ADMINISTRATION<span className="admin-badge">ADMIN</span></div>
        <nav className="side-nav">
          {ADMIN_NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cls("nav-item", isActive && "active")} style={{ textDecoration: "none" }}>
              <item.icon size={17} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <NavLink to="/app" className="nav-item" style={{ textDecoration: "none" }}><LayoutDashboard size={17} /><span>Back to portal</span></NavLink>
          <button className="nav-item" onClick={() => { logout(); navigate("/login"); }}><LogOut size={17} /><span>Sign out</span></button>
        </div>
      </aside>
      {mobileOpen ? <button className="scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" /> : null}
      <main className="main-area">
        <header className="topbar">
          <div className="top-left">
            <button className="icon-btn menu-toggle" onClick={() => setMobileOpen(true)}><Menu size={20} /></button>
            <div className="breadcrumb">Admin <span>/</span> <strong>{ADMIN_NAV.find((n) => n.to === location.pathname)?.label || "Panel"}</strong></div>
          </div>
          <div className="top-actions">
            <FeedStatusPill />
            <Badge tone="amber">staff access</Badge>
            <div className="top-avatar">{(user.display_name || "AD").slice(0, 2).toUpperCase()}</div>
          </div>
        </header>
        <div className="page-content">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: EASE }}>
            <Outlet />
          </motion.div>
        </div>
      </main>
    </div>
  );
}
