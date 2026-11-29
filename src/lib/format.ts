export function fmtNum(v: number | string | null | undefined, digits = 2): string {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtMoney(v: number | string | null | undefined, digits = 2): string {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function fmtSigned(v: number | string | null | undefined, digits = 2): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const fixed = Number(n.toFixed(digits));
  if (Math.abs(fixed) < Math.pow(10, -digits)) {
    return (0).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  return `${fixed > 0 ? "+" : ""}${fixed.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function fmtPrice(v: number | string | null | undefined, digits = 5): string {
  if (v === null || v === undefined) return "—";
  return fmtNum(v, digits);
}

export function fmtDateTime(v: string | number | null | undefined): string {
  if (!v) return "—";
  const d = typeof v === "number" ? new Date(v * 1000) : new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function fmtDate(v: string | number | null | undefined): string {
  if (!v) return "—";
  const d = typeof v === "number" ? new Date(v * 1000) : new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function timeAgo(v: string | number | null | undefined): string {
  if (!v) return "—";
  const t = typeof v === "number" ? v * 1000 : new Date(v).getTime();
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return fmtDate(v);
}

export function pnlClass(v: number | string | null | undefined): string {
  const n = Number(v);
  if (n > 0) return "positive";
  if (n < 0) return "negative";
  return "muted";
}

export function execLabel(source: string | undefined, provider: string | undefined): { label: string; tone: string } {
  if (source === "provider") return { label: `${provider || "provider"} bid/ask`, tone: "badge-green" };
  if (source === "paper_modeled") return { label: "modeled demo spread", tone: "badge-blue" };
  return { label: "no execution", tone: "badge-red" };
}

/** Mark-to-market P&L for an open position using the joined quote (bid for longs, ask for shorts). */
export function positionPnl(p: { side: string; entry_price: string; quantity: string; contract_size?: string; bid?: string | null; ask?: string | null }): number {
  const cs = Number(p.contract_size || 1);
  const mark = p.side === "buy" ? Number(p.bid) : Number(p.ask);
  const entry = Number(p.entry_price);
  const qty = Number(p.quantity);
  if (!Number.isFinite(mark) || !Number.isFinite(entry) || !Number.isFinite(qty)) return 0;
  const dir = p.side === "buy" ? 1 : -1;
  return (mark - entry) * dir * qty * cs;
}
