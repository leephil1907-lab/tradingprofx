import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Banknote, CreditCard, Landmark, Plus, Wallet } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Select, Spinner, statusTone } from "../../components/UI";
import { useAccounts } from "../../hooks/useAccount";
import { get, post, type FundingRequest } from "../../api";
import { fmtDateTime, fmtMoney } from "../../lib/format";
import { toast } from "../../lib/store";

const METHODS = [
  { id: "card", label: "Card", note: "Instant · $25–$50,000" },
  { id: "bank", label: "Bank wire", note: "1–2 business days" },
  { id: "crypto", label: "Crypto", note: "10–30 minutes" },
  { id: "ewallet", label: "E-wallet", note: "Instant" },
];

export default function FundingPage() {
  const { accounts, selected, refresh } = useAccounts();
  const [requests, setRequests] = useState<FundingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deposit, setDeposit] = useState({ amount: "500", method: "card" });
  const [withdraw, setWithdraw] = useState({ amount: "200", method: "bank", reference: "" });
  const [pendingRef, setPendingRef] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRequests(await get<FundingRequest[]>("/v1/funding/requests"));
    } catch {
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 8000);
    return () => clearInterval(t);
  }, [load]);

  const createAccount = async (accountType: "demo" | "live") => {
    setBusy(true);
    try {
      await post("/v1/accounts", { accountType });
      toast("success", "Account created", accountType === "demo" ? "A new $10,000 demo account is ready." : "Your live account is ready for funding.");
      await refresh();
    } catch (e) {
      toast("error", "Could not create account", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const startDeposit = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await post<FundingRequest & { note: string }>("/v1/funding/deposits/checkout", { accountId: selected.id, amount: deposit.amount, method: deposit.method });
      setPendingRef(res.provider_ref || null);
      toast("success", "Checkout created", res.note);
      setTimeout(() => void load(), 6500);
    } catch (e) {
      toast("error", "Deposit failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const requestWithdrawal = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await post("/v1/funding/requests", { accountId: selected.id, direction: "withdrawal", amount: withdraw.amount, method: withdraw.method, reference: withdraw.reference || undefined });
      toast("success", "Withdrawal requested", "Your request is queued for admin review.");
      setWithdraw({ ...withdraw, reference: "" });
      await load();
    } catch (e) {
      toast("error", "Withdrawal rejected", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const isLive = selected?.account_type === "live";

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">FUNDING</div>
          <h1>Deposits &amp; payouts</h1>
          <p>Funding workflows run on live accounts. Deposits credit only after a signature-verified provider callback.</p>
        </div>
      </div>

      <div className="grid-3" style={{ marginBottom: 16 }}>
        {accounts.map((a) => (
          <div className="panel" key={a.id} style={{ padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <span className="feature-icon" style={{ width: 34, height: 34 }}><Wallet size={15} /></span>
                <div>
                  <b style={{ fontSize: 12 }}>{a.account_type === "demo" ? "Demo account" : "Live account"}</b>
                  <div style={{ fontSize: 9, color: "#71808c", marginTop: 2 }}>1:{a.leverage} · {a.status}</div>
                </div>
              </div>
              {a.id === selected?.id ? <Badge tone="green">selected</Badge> : (
                <Button size="sm" variant="outline" onClick={() => { localStorage.setItem("tpfx_account", a.id); window.dispatchEvent(new CustomEvent("tpfx:account-change", { detail: a.id })); window.location.reload(); }}>Select</Button>
              )}
            </div>
          </div>
        ))}
        <div className="panel" style={{ padding: 18, display: "grid", gap: 10, alignContent: "center" }}>
          <div style={{ fontSize: 11, color: "#8c9aa5" }}>Open another account</div>
          <div style={{ display: "flex", gap: 8 }}>
            <Button size="sm" variant="outline" busy={busy} onClick={() => createAccount("demo")}><Plus size={12} /> Demo</Button>
            <Button size="sm" variant="outline" busy={busy} onClick={() => createAccount("live")}><Plus size={12} /> Live</Button>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-heading">
            <div><h2>Deposit funds</h2><p>{isLive ? "Checkout is confirmed by the demo payment provider via a verified webhook" : "Select a live account to deposit"}</p></div>
            <ArrowDownToLine size={16} style={{ color: "#b7e66b" }} />
          </div>
          <div className="form-stack" style={{ marginTop: 16 }}>
            <div className="order-grid">
              <Field label="Amount (USD)" hint="min $25"><Input value={deposit.amount} inputMode="decimal" onChange={(e) => setDeposit({ ...deposit, amount: e.target.value })} /></Field>
              <Field label="Method">
                <Select value={deposit.method} onChange={(e) => setDeposit({ ...deposit, method: e.target.value })}>
                  {METHODS.map((m) => <option key={m.id} value={m.id}>{m.label} · {m.note}</option>)}
                </Select>
              </Field>
            </div>
            <Button busy={busy} disabled={!isLive} onClick={startDeposit}><CreditCard size={13} /> Start deposit checkout</Button>
            {pendingRef ? (
              <div className="notice ok">
                Provider reference <b className="mono">{pendingRef}</b> — the demo provider will confirm within a few seconds and your
                ledger will be credited automatically.
              </div>
            ) : null}
            {!isLive ? <div className="notice">Demo accounts cannot be funded. Create or select a live account.</div> : null}
          </div>
        </div>

        <div className="panel">
          <div className="panel-heading">
            <div><h2>Request a withdrawal</h2><p>{isLive ? "Validated against available balance, then reviewed by the admin team" : "Select a live account to withdraw"}</p></div>
            <ArrowUpFromLine size={16} style={{ color: "#e58b82" }} />
          </div>
          <div className="form-stack" style={{ marginTop: 16 }}>
            <div className="order-grid">
              <Field label="Amount (USD)"><Input value={withdraw.amount} inputMode="decimal" onChange={(e) => setWithdraw({ ...withdraw, amount: e.target.value })} /></Field>
              <Field label="Payout method">
                <Select value={withdraw.method} onChange={(e) => setWithdraw({ ...withdraw, method: e.target.value })}>
                  {METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Payout details (optional)"><Input value={withdraw.reference} placeholder="IBAN / wallet address" onChange={(e) => setWithdraw({ ...withdraw, reference: e.target.value })} /></Field>
            <Button variant="outline" busy={busy} disabled={!isLive} onClick={requestWithdrawal}><Banknote size={13} /> Submit withdrawal request</Button>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-heading"><div><h2>Funding requests</h2><p>Deposits, withdrawals and their review outcomes</p></div></div>
        {loading ? <Spinner /> : requests.length === 0 ? (
          <EmptyState icon={<Landmark size={20} />} title="No funding requests" body="Deposits and withdrawals appear here with their live status." />
        ) : (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="data-table">
              <thead><tr><th>Created</th><th>Direction</th><th className="num">Amount</th><th>Method</th><th>Provider ref</th><th>Status</th><th>Reviewed</th></tr></thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td style={{ color: "#7d8b96" }}>{fmtDateTime(r.created_at)}</td>
                    <td><Badge tone={r.direction === "deposit" ? "green" : "red"}>{r.direction}</Badge></td>
                    <td className="num">{fmtMoney(r.amount)}</td>
                    <td style={{ textTransform: "capitalize" }}>{r.method}</td>
                    <td><span className="mono" style={{ color: "#7d8b96" }}>{r.provider_ref || "—"}</span></td>
                    <td><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                    <td style={{ color: "#7d8b96" }}>{r.reviewed_at ? fmtDateTime(r.reviewed_at) : "—"}</td>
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
