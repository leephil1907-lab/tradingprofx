import { useMemo, useState } from "react";
import { Activity, ArrowDownLeft, ArrowUpRight, Bell, CandlestickChart, ChevronDown, CircleHelp, Command, CreditCard, Gauge, LayoutDashboard, Menu, Search, Settings2, ShieldCheck, SlidersHorizontal, Wallet, X } from "lucide-react";

type Market = { symbol: string; name: string; price: string; change: string; positive: boolean };
const markets: Market[] = [
  { symbol: "EURUSD", name: "Euro / US Dollar", price: "1.08426", change: "+0.18%", positive: true },
  { symbol: "GBPUSD", name: "British Pound / US Dollar", price: "1.27148", change: "-0.07%", positive: false },
  { symbol: "USDJPY", name: "US Dollar / Japanese Yen", price: "149.382", change: "+0.31%", positive: true },
  { symbol: "XAUUSD", name: "Gold / US Dollar", price: "2,341.80", change: "+0.62%", positive: true },
  { symbol: "USOIL", name: "WTI Crude Oil", price: "78.42", change: "-0.24%", positive: false },
];

const nav = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Markets", icon: Activity },
  { label: "Trading terminal", icon: CandlestickChart },
  { label: "Portfolio", icon: Gauge },
  { label: "Transactions", icon: CreditCard },
];

function App() {
  const [active, setActive] = useState("Overview");
  const [selected, setSelected] = useState("EURUSD");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => markets.filter(m => (m.symbol + m.name).toLowerCase().includes(query.toLowerCase())), [query]);
  const current = markets.find(m => m.symbol === selected) ?? markets[0];

  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-mark">T</div><span>trading<span className="brand-accent">pro</span><small>FX</small></span><button className="icon-btn mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={18}/></button></div>
      <div className="workspace-label">TRADING WORKSPACE</div>
      <nav className="side-nav">{nav.map(item => <button key={item.label} className={active === item.label ? "nav-item active" : "nav-item"} onClick={() => { setActive(item.label); setMobileOpen(false); }}><item.icon size={18}/><span>{item.label}</span>{item.label === "Trading terminal" && <span className="nav-live-dot"/>}</button>)}</nav>
      <div className="sidebar-divider"/>
      <div className="workspace-label">ACCOUNT</div>
      <button className="nav-item"><Wallet size={18}/><span>My accounts</span></button>
      <button className="nav-item"><ShieldCheck size={18}/><span>Verification</span></button>
      <button className="nav-item"><CircleHelp size={18}/><span>Help & support</span></button>
      <div className="sidebar-bottom"><div className="account-mini"><div className="avatar">CH</div><div><strong>Client account</strong><span>Demo workspace</span></div><ChevronDown size={15}/></div><button className="nav-item"><Settings2 size={18}/><span>Settings</span></button></div>
    </aside>

    <main className="main-area">
      <header className="topbar">
        <div className="top-left"><button className="icon-btn menu-toggle" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={20}/></button><div className="breadcrumb">Workspace <span>/</span> <strong>{active}</strong></div></div>
        <div className="top-actions"><div className="environment-pill"><span/> Demo environment</div><button className="icon-btn" aria-label="Search"><Search size={18}/></button><button className="icon-btn notification" aria-label="Notifications"><Bell size={18}/><i/></button><div className="top-avatar">CH</div></div>
      </header>

      <div className="page-content">
        <section className="welcome-row"><div><div className="eyebrow">SATURDAY, 29 NOVEMBER 2026</div><h1>{active === "Overview" ? "Market overview" : active}</h1><p>Your trading workspace at a glance.</p></div><button className="primary-btn"><Command size={16}/> Open terminal</button></section>

        <section className="stat-grid">
          <article className="stat-card"><div className="stat-top"><span>Account balance</span><Wallet size={17}/></div><div className="stat-value">— <small>USD</small></div><div className="stat-foot"><span className="muted">Connect an account to load balance</span></div></article>
          <article className="stat-card"><div className="stat-top"><span>Equity</span><Gauge size={17}/></div><div className="stat-value">— <small>USD</small></div><div className="stat-foot"><span className="muted">Live account data unavailable</span></div></article>
          <article className="stat-card"><div className="stat-top"><span>Open positions</span><Activity size={17}/></div><div className="stat-value">—</div><div className="stat-foot"><span className="muted">No trading account connected</span></div></article>
          <article className="stat-card"><div className="stat-top"><span>Today's P&amp;L</span><ArrowUpRight size={17}/></div><div className="stat-value">— <small>USD</small></div><div className="stat-foot"><span className="muted">Awaiting account connection</span></div></article>
        </section>

        <section className="content-grid">
          <article className="panel market-panel"><div className="panel-heading"><div><h2>Market watch</h2><p>Instrument overview · indicative layout</p></div><button className="subtle-btn"><SlidersHorizontal size={15}/> Filters</button></div><div className="market-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search instruments"/></div><div className="market-table"><div className="table-head"><span>INSTRUMENT</span><span>LAST PRICE</span><span>24H CHANGE</span></div>{filtered.map(m => <button key={m.symbol} className={selected === m.symbol ? "market-row selected" : "market-row"} onClick={() => setSelected(m.symbol)}><span className="instrument"><b>{m.symbol}</b><small>{m.name}</small></span><strong>{m.price}</strong><span className={m.positive ? "positive" : "negative"}>{m.change}</span></button>)}</div><div className="data-note"><span className="status-dot"/> Sample display values · not live quotes</div></article>

          <article className="panel chart-panel"><div className="panel-heading"><div><h2>{current.symbol}</h2><p>{current.name}</p></div><span className="chart-badge">Market preview</span></div><div className="chart-toolbar"><div className="timeframes"><button>1m</button><button>5m</button><button className="chosen">1H</button><button>4H</button><button>1D</button></div><button className="icon-btn"><SlidersHorizontal size={16}/></button></div><div className="chart-placeholder"><div className="chart-watermark">TRADINGPROFX</div><svg viewBox="0 0 640 250" preserveAspectRatio="none" role="img" aria-label="Illustrative chart placeholder"><defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#b5e56a" stopOpacity=".22"/><stop offset="100%" stopColor="#b5e56a" stopOpacity="0"/></linearGradient></defs>{[40,90,140,190,240].map(y=><line key={y} x1="0" x2="640" y1={y} y2={y} stroke="#27323c" strokeDasharray="3 5"/>)}<path d="M0 170 C35 150 45 182 75 145 S125 130 150 148 S190 100 225 122 S265 165 295 128 S340 92 370 112 S410 70 440 95 S485 115 510 80 S550 60 575 84 S610 35 640 48 L640 250 L0 250Z" fill="url(#area)"/><path d="M0 170 C35 150 45 182 75 145 S125 130 150 148 S190 100 225 122 S265 165 295 128 S340 92 370 112 S410 70 440 95 S485 115 510 80 S550 60 575 84 S610 35 640 48" fill="none" stroke="#b5e56a" strokeWidth="2.5"/></svg><div className="chart-disclaimer">Connect a market-data provider to enable historical and streaming charts.</div></div><div className="chart-footer"><span>Instrument <b>{current.symbol}</b></span><span>Feed <b>Not connected</b></span><span>Timeframe <b>1 hour</b></span></div></article>
        </section>

        <section className="panel positions-panel"><div className="panel-heading"><div><h2>Positions &amp; orders</h2><p>Monitor your active trading activity</p></div><button className="subtle-btn">View history <ArrowUpRight size={14}/></button></div><div className="empty-state"><div className="empty-icon"><CandlestickChart size={22}/></div><strong>No trading account connected</strong><span>Connect an authorized broker account to see positions, pending orders and trade history.</span><button className="outline-btn">Explore account setup</button></div></section>

        <footer className="footer"><span>© 2026 TradingProFX</span><span><ShieldCheck size={13}/> Secure workspace architecture</span><span>Market data status: <b>Disconnected</b></span></footer>
      </div>
    </main>
    {mobileOpen && <button className="scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation"/>}
  </div>;
}

export default App;