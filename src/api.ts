export const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export type Quote = {
  symbol: string; name: string; bid: string | null; ask: string | null; last: string;
  provider: string; execution_ready: boolean; execution_source: string; source_time: string; received_at: string;
};
export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type MarketStatus = {
  provider: string; primaryProvider: string | null; fallbackActive: boolean; connected: boolean;
  lastUpdate: string | null; message: string;
  sources: Record<string, { configured: boolean; lastUpdate: string | null }>;
};
export type Account = { id: string; account_type: "demo" | "live"; currency: string; leverage: number; status: string; created_at: string };
export type Position = {
  id: string; account_id: string; instrument: string; side: "buy" | "sell"; quantity: string;
  entry_price: string; stop_loss: string | null; take_profit: string | null; status: string;
  realized_pnl: string; closed_price: string | null; close_reason?: string | null; opened_at: string; closed_at: string | null;
  bid?: string | null; ask?: string | null; contract_size?: string;
};
export type InstrumentMeta = { symbol: string; name: string; asset_class: string; price_precision: number; quantity_precision: number; contract_size: string };
export type Order = {
  id: string; account_id: string; instrument: string; side: "buy" | "sell"; order_type: "market" | "limit" | "stop";
  quantity: string; requested_price: string | null; stop_loss: string | null; take_profit: string | null;
  status: "pending" | "filled" | "cancelled" | "rejected"; fill_price: string | null; created_at: string; filled_at: string | null;
};
export type AccountSummary = {
  account: Account; balance: string; equity: string; floatingPnl: string; usedMargin: string;
  freeMargin: string; marginLevel: string | null; positions: Position[];
};
export type FundingRequest = {
  id: string; account_id: string; direction: "deposit" | "withdrawal"; amount: string; currency: string;
  method: string; status: "pending" | "approved" | "rejected" | "cancelled"; reference?: string | null;
  provider_ref?: string | null; created_at: string; reviewed_at?: string | null; email?: string; display_name?: string;
};
export type LedgerEntry = { id: string; entry_type: string; amount: string; currency: string; reference_type: string; reference_id: string | null; metadata: Record<string, unknown>; created_at: string };
export type NotificationItem = { id: string; title: string; body: string; read_at: string | null; created_at: string };
export type KycSubmission = { id: string; status: string; review_note?: string | null; created_at: string; legal_name?: string; country_code?: string; document_type?: string; document_storage_key?: string; user_id?: string; email?: string; display_name?: string };
export type BacktestRun = {
  id: string; instrument: string; timeframe: string; from_time: string; to_time: string; status: string;
  metrics: Record<string, string | number>; created_at: string; completed_at: string | null;
};
export type Ticket = { id: string; subject: string; category: string; status: string; priority: string; created_at: string; updated_at: string; email?: string; display_name?: string };
export type TicketMessage = { id: string; sender_id: string; display_name: string; role?: string; body: string; created_at: string };
export type Me = { id: string; email: string; display_name: string; role: string; status: string; created_at: string };

const TOKEN_KEY = "tpfx_token";
let token: string | null = localStorage.getItem(TOKEN_KEY);

export function setToken(value: string | null) {
  token = value;
  if (value) localStorage.setItem(TOKEN_KEY, value);
  else localStorage.removeItem(TOKEN_KEY);
}
export function getToken() {
  return token;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json", ...(init.headers as Record<string, string> || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(API_BASE + path, { ...init, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      setToken(null);
      window.dispatchEvent(new CustomEvent("tpfx:unauthorized"));
    }
    throw new Error(data.error || `API error ${response.status}`);
  }
  return data as T;
}

export const get = <T>(path: string) => api<T>(path);
export const post = <T>(path: string, body?: unknown, extraHeaders?: Record<string, string>) =>
  api<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body), headers: extraHeaders });
export const patch = <T>(path: string, body?: unknown) => api<T>(path, { method: "PATCH", body: body === undefined ? undefined : JSON.stringify(body) });
export const del = <T>(path: string) => api<T>(path, { method: "DELETE" });

export type ChallengePlan = {
  id: string; code: string; name: string; phase: "evaluation" | "instant";
  account_size: number; price: number; currency: string;
  profit_target: number; max_daily_loss: number; daily_loss_type: "soft" | "hard";
  max_drawdown: number; drawdown_type: "static" | "trailing";
  min_trading_days: number; consistency_pct: number | null;
  max_lots: number; max_positions: number; profit_split_pct: number;
  payout_frequency: "anytime" | "daily" | "weekly"; min_payout: number;
  live_eligibility_payouts: number; enabled: boolean; sort: number;
};
export type PropPurchase = {
  id: string; plan_id: string; amount: string; currency: string; method: string;
  status: "pending" | "paid" | "failed" | "cancelled"; provider_ref: string;
  prop_account_id: string | null; created_at: string; plan_code?: string; plan_name?: string;
};
export type PropRisk = {
  equity: string; dayLoss: string; dailyLossUsedPct: string; dayLocked: boolean;
  drawdown: string; drawdownFloor: string; drawdownUsedPct: string;
  profit: string; profitProgressPct: string; consistencyPct: string | null; consistencyOk: boolean;
  tradingDays: number; tradingDaysMet: boolean;
  breach: { type: string; reason: string; amount: string } | null;
  passable: boolean; warnings: string[];
};
export type PropAccountView = {
  account: {
    id: string; planId: string; planCode: string | null; planName: string | null;
    tradingAccountId: string; leverage: number; phase: "evaluation" | "funded";
    status: "active" | "passed" | "failed" | "breached" | "completed";
    accountSize: string; startBalance: string; profitTarget: string; maxDailyLoss: string; dailyLossType: string;
    maxDrawdown: string; drawdownType: string; minTradingDays: number; consistencyPct: string | null;
    maxLots: string; maxPositions: number; profitSplitPct: string; payoutFrequency: string; minPayout: string;
    liveEligibilityPayouts: string; payoutTotal: string; breachReason: string | null;
    passedAt: string | null; failedAt: string | null; liveEligibleAt: string | null; createdAt: string;
  };
  metrics: {
    balance: string; equity: string; floatingPnl: string; openPositions: number; tradingDays: number;
    availableProfit: string; pendingPayouts: string; risk: PropRisk;
  };
};
export type PayoutRequest = {
  id: string; amount: string; trader_amount: string; currency: string; method: string;
  status: "pending" | "approved" | "rejected" | "paid"; note: string | null; provider_ref: string | null;
  created_at: string; reviewed_at: string | null; account_size?: string; email?: string; display_name?: string; plan_name?: string;
};
export type RiskEvent = { id: string; kind: string; severity: "info" | "warning" | "breach"; details: Record<string, unknown>; created_at: string };
export type JournalEntry = { id: string; title: string; body: string; tags: string[]; account_id: string | null; position_id: string | null; created_at: string; updated_at: string; account_type?: string | null };
