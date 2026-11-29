import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity, ArrowLeftRight, BarChart3, Bell, BookOpen, CandlestickChart, ChevronDown, CircleHelp, CreditCard, FileCheck2,
  FlaskConical, Gauge, HandCoins, LayoutDashboard, LifeBuoy, LogOut, Menu, NotebookPen, Rocket, Settings2, ShieldCheck,
  Target, TrendingUp, Wallet, X,
} from "lucide-react";
import { Badge, Button, cls, statusTone } from "./UI";
import { useAuth, toast } from "../lib/store";
import { get, post, type Account, type NotificationItem } from "../api";
import { timeAgo, pnlClass, fmtNum } from "../lib/format";
import { useMarketData } from "../hooks/useMarketData";

/* ================================================================ marketing */

const NAV: { label: string; items: { label: string; to: string; desc: string }[] }[] = [
  {
    label: "Funded Trader",
    items: [
      { label: "Funded Programme", to: "/funded-trader", desc: "Trade our capital, keep 80%" },
      { label: "Challenges", to: "/challenges", desc: "$10K–$50K accounts, evaluations & instant" },
      { label: "How It Works", to: "/how-it-works", desc: "From challenge to payout" },
      { label: "Trading Rules", to: "/rules", desc: "Targets, drawdown and payouts" },
      { label: "Platform", to: "/platform", desc: "The terminal funded accounts use" },
    ],
  },
  {
    label: "Accounts",
    items: [
      { label: "Account Types", to: "/accounts", desc: "Compare all account types" },
      { label: "Demo Account", to: "/accounts", desc: "$10,000 paper balance" },
      { label: "Live Account", to: "/accounts", desc: "Fund and trade" },
    ],
  },
  {
    label: "Markets",
    items: [
      { label: "Forex", to: "/markets", desc: "Majors and crosses" },
      { label: "Metals", to: "/markets", desc: "Gold and silver" },
      { label: "Indices", to: "/markets", desc: "US, EU benchmarks" },
      { label: "Crypto", to: "/markets", desc: "24/7 digital assets" },
      { label: "All Markets", to: "/markets", desc: "Live quotes and charts" },
    ],
  },
  {
    label: "Platforms",
    items: [
      { label: "Trading Terminal", to: "/app/terminal", desc: "Charts, orders, positions" },
      { label: "Backtesting Engine", to: "/app/backtests", desc: "SMA strategy research" },
      { label: "Client Portal", to: "/app", desc: "Accounts, funding, support" },
    ],
  },
  {
    label: "Tools",
    items: [
      { label: "Market Watch", to: "/markets", desc: "Live instrument prices" },
      { label: "Funding", to: "/app/funding", desc: "Deposits and withdrawals" },
      { label: "Economic Calendar", to: "/markets", desc: "Key events to watch" },
    ],
  },
  {
    label: "Education",
    items: [
      { label: "Learning Centre", to: "/education", desc: "Guides for every level" },
      { label: "Risk Management", to: "/education", desc: "Protect your capital" },
      { label: "Platform Guide", to: "/education", desc: "How to trade here" },
    ],
  },
  {
    label: "Company",
    items: [
      { label: "About Us", to: "/about", desc: "Who we are" },
      { label: "Contact", to: "/contact", desc: "Talk to support" },
      { label: "Legal", to: "/legal", desc: "Terms and risk disclosure" },
    ],
  },
];

export function Brand({ small }: { small?: boolean }) {
  return (
    <span className="brand" style={{ height: "auto", padding: 0 }}>
      <span className="brand-mark" style={{ width: small ? 26 : 29, height: small ? 26 : 29 }}>T</span>
      <span>trading<span className="brand-accent">pro</span><small>FX</small></span>
    </span>
  );
}

export function MarketingHeader() {
  const [open, setOpen] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const { user } = useAuth();
  const location = useLocation();
  useEffect(() => {
    setOpen(null);
    setMobile(false);
  }, [location.pathname]);
  return (
    <header className="mkt-header">
      <div className="mkt-nav">
        <Link to="/" style={{ textDecoration: "none" }}><Brand /></Link>
        <nav className="mkt-links" onMouseLeave={() => setOpen(null)}>
          {NAV.map((group) => (
            <div key={group.label} className="mkt-dropdown" onMouseEnter={() => setOpen(group.label)}>
              <button className="mkt-link">{group.label} <ChevronDown size={12} /></button>
              {open === group.label ? (
                <div className="mkt-menu">
                  {group.items.map((item) => (
                    <Link key={item.label + item.to} to={item.to}>
                      {item.label}
                      <small>{item.desc}</small>
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </nav>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {user ? (
            <Link to="/app"><Button size="sm">Client Portal</Button></Link>
          ) : (
            <>
              <Link to="/login" className="mkt-link" style={{ textDecoration: "none" }}>Sign in</Link>
              <Link to="/register"><Button size="sm">Open Account</Button></Link>
            </>
          )}
          <button className="mkt-burger" onClick={() => setMobile(!mobile)}>{mobile ? <X size={20} /> : <Menu size={20} />}</button>
        </div>
      </div>
      {mobile ? (
        <div style={{ padding: "10px 20px 20px", borderTop: "1px solid #1d2832" }}>
          {NAV.map((group) => (
            <div key={group.label} style={{ padding: "10px 0", borderBottom: "1px solid #17202a" }}>
              <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 6 }}>{group.label}</div>
              <div style={{ display: "grid", gap: 4 }}>
                {group.items.map((item) => (
                  <Link key={item.label + item.to} to={item.to} style={{ color: "#9aa7b4", textDecoration: "none", fontSize: 11, padding: "6px 0" }}>{item.label}</Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </header>
  );
}

export function TickerTape() {
  const { quotes } = useMarketData();
  const doubled = useMemo(() => (quotes.length ? [...quotes, ...quotes] : []), [quotes]);
  return (
    <div className="ticker-strip">
      <div className="ticker-track">
        {doubled.length === 0 ? <span className="tick"><span>Connecting to the market data feed…</span></span> : null}
        {doubled.map((q, i) => (
          <span className="tick" key={q.symbol + i}>
            <b>{q.symbol}</b>
            <span>{fmtNum(q.last, q.symbol.startsWith("BTC") ? 2 : q.symbol === "USDJPY" ? 3 : 5)}</span>
            <span className={pnlClass(q.ask && q.bid ? Number(q.last) : 0)}>{q.provider.toUpperCase()}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function MarketingFooter() {
  return (
    <footer className="mkt-footer">
      <div className="mkt-footer-inner">
        <div>
          <Brand />
          <p style={{ fontSize: 11, color: "#84939f", lineHeight: 1.7, marginTop: 14, maxWidth: 300 }}>
            A TradingPRO-inspired platform: React client portal, Fastify API, PostgreSQL persistence, an isolated paper-trading
            engine, backtesting and a Twelve Data market-data adapter with a public fallback feed.
          </p>
        </div>
        <div>
          <h4>Trading</h4>
          <Link to="/markets">Markets</Link>
          <Link to="/app/terminal">Terminal</Link>
          <Link to="/app/backtests">Backtesting</Link>
          <Link to="/app/orders">Orders</Link>
        </div>
        <div>
          <h4>Account</h4>
          <Link to="/accounts">Account types</Link>
          <Link to="/app/funding">Deposits &amp; withdrawals</Link>
          <Link to="/app/kyc">Verification</Link>
          <Link to="/app/support">Help centre</Link>
        </div>
        <div>
          <h4>Company</h4>
          <Link to="/about">About</Link>
          <Link to="/contact">Contact</Link>
          <Link to="/legal">Legal documents</Link>
        </div>
      </div>
      <div className="risk-note">
        <strong style={{ color: "#7d8b96" }}>Risk warning:</strong> Trading leveraged instruments carries a high level of risk.
        This deployment is a demo environment: execution is paper-only against live market data and no real-money trading,
        brokerage or payment processing is connected. Market data is sourced from Twelve Data when configured, with a public
        Kraken/Yahoo fallback feed; mid-only sources use an explicitly labelled modeled demo spread for paper fills.
      </div>
    </footer>
  );
}

export function MarketingShell() {
  return (
    <div>
      <MarketingHeader />
      <Outlet />
      <MarketingFooter />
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

const FUNDED_NAV = [
  { to: "/dashboard", label: "Trader dashboard", icon: Gauge, end: true },
  { to: "/dashboard/accounts", label: "Funded accounts", icon: Target },
  { to: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/dashboard/journal", label: "Journal", icon: NotebookPen },
  { to: "/dashboard/payouts", label: "Payouts", icon: HandCoins },
  { to: "/challenges", label: "Challenges", icon: Rocket },
];

export function FeedStatusPill() {
  const { status, connected } = useMarketData();
  return (
    <div className="environment-pill" title={status?.message}>
      <span style={{ background: connected ? "#a9dc61" : "#b77b63" }} />
      {connected ? (status?.fallbackActive ? "FALLBACK FEED" : "LIVE PROVIDER") : "FEED OFFLINE"}
    </div>
  );
}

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
        <Bell size={18} />
        {unread > 0 ? <i /> : null}
      </button>
      {open ? (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 40 }} onClick={() => setOpen(false)} />
          <div className="side-panel" style={{ position: "absolute", right: 0, top: "calc(100% + 10px)", width: 340, zIndex: 50, boxShadow: "0 24px 60px #0009" }}>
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
          </div>
        </>
      ) : null}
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
      <button className="subtle-btn" onClick={() => setOpen(!open)}>
        <Wallet size={13} /> {current.account_type.toUpperCase()} · 1:{current.leverage} <ChevronDown size={12} />
      </button>
      {open ? (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 40 }} onClick={() => setOpen(false)} />
          <div className="side-panel" style={{ position: "absolute", right: 0, top: "calc(100% + 10px)", width: 280, zIndex: 50, boxShadow: "0 24px 60px #0009" }}>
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
              <Button variant="outline" size="sm" block onClick={() => navigate("/app/funding")}>Manage accounts</Button>
            </div>
          </div>
        </>
      ) : null}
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
          <Link to="/" style={{ textDecoration: "none" }}><Brand /></Link>
          <button className="icon-btn mobile-close" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>
        <div className="workspace-label">TRADING WORKSPACE</div>
        <nav className="side-nav">
          {PORTAL_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => cls("nav-item", isActive && "active")}
              style={{ textDecoration: "none" }}
            >
              <item.icon size={17} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="workspace-label">FUNDED PROGRAMME</div>
        <nav className="side-nav">
          {FUNDED_NAV.map((item) => (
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
          <ArrowLeftRight size={17} /><span>Deposits &amp; payouts</span>
        </NavLink>
        <NavLink to="/app/kyc" className="nav-item" style={{ textDecoration: "none" }}>
          <FileCheck2 size={17} /><span>Identity verification</span>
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
          <Outlet />
        </div>
      </main>
    </div>
  );
}

/* ================================================================ admin */

const ADMIN_NAV = [
  { to: "/admin", label: "Overview", icon: Gauge, end: true },
  { to: "/admin/prop", label: "Funded programme", icon: Rocket },
  { to: "/admin/users", label: "Users", icon: Activity },
  { to: "/admin/funding", label: "Funding review", icon: CreditCard },
  { to: "/admin/kyc", label: "KYC review", icon: FileCheck2 },
  { to: "/admin/tickets", label: "Support queue", icon: CircleHelp },
  { to: "/admin/instruments", label: "Instruments", icon: TrendingUp },
  { to: "/admin/audit", label: "Audit log", icon: BookOpen },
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
          <Link to="/" style={{ textDecoration: "none" }}><Brand /></Link>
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
          <NavLink to="/app" className="nav-item" style={{ textDecoration: "none" }}><ArrowLeftRight size={17} /><span>Back to portal</span></NavLink>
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
          <Outlet />
        </div>
      </main>
    </div>
  );
}
