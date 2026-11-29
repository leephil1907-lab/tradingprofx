import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Activity, CreditCard, FileCheck2, Search, ShieldCheck, Users } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Modal, Select, Spinner, Tabs, Textarea, cls, statusTone } from "../../components/UI";
import { get, patch, post, type FundingRequest, type KycSubmission, type Ticket, type TicketMessage } from "../../api";
import { fmtDateTime, fmtMoney, fmtNum, timeAgo } from "../../lib/format";
import { toast } from "../../lib/store";

/* ---------------------------------------------------------------- overview */

export function AdminOverview() {
  const [data, setData] = useState<any>(null);
  const [audit, setAudit] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      const [o, a] = await Promise.all([get<any>("/v1/admin/overview"), get<any[]>("/v1/admin/audit?limit=12")]);
      setData(o);
      setAudit(a);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [load]);
  if (loading || !data) return <Spinner />;
  const demo = data.accounts.find((a: any) => a.account_type === "demo")?.count || 0;
  const live = data.accounts.find((a: any) => a.account_type === "live")?.count || 0;
  const filled = data.orders.find((o: any) => o.status === "filled")?.count || 0;
  const pending = data.orders.find((o: any) => o.status === "pending")?.count || 0;
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">ADMINISTRATION</div>
          <h1>Platform overview</h1>
          <p>Live operational snapshot from the database and market feed.</p>
        </div>
        <Badge tone={data.marketData.connected ? (data.marketData.fallbackActive ? "blue" : "green") : "red"}>
          {data.marketData.connected ? `feed: ${data.marketData.provider}` : "feed offline"}
        </Badge>
      </div>
      <section className="stat-grid">
        <article className="stat-card"><div className="stat-top"><span>Users</span><Users size={16} /></div><div className="stat-value">{data.users.total}</div><div className="stat-foot muted">{data.users.new_week} new this week</div></article>
        <article className="stat-card"><div className="stat-top"><span>Trading accounts</span><Activity size={16} /></div><div className="stat-value">{demo + live}</div><div className="stat-foot muted">{demo} demo · {live} live</div></article>
        <article className="stat-card"><div className="stat-top"><span>Open positions</span><Activity size={16} /></div><div className="stat-value">{data.positions.open}</div><div className="stat-foot muted">paper positions across accounts</div></article>
        <article className="stat-card"><div className="stat-top"><span>Orders</span><CreditCard size={16} /></div><div className="stat-value">{filled}</div><div className="stat-foot muted">{pending} pending</div></article>
      </section>
      <section className="stat-grid">
        <article className="stat-card"><div className="stat-top"><span>Pending funding</span></div><div className="stat-value">{data.funding.pending}</div><div className="stat-foot muted">approved deposits ${Number(data.funding.deposits).toFixed(2)}</div></article>
        <article className="stat-card"><div className="stat-top"><span>Pending KYC</span></div><div className="stat-value">{data.kycPending}</div><div className="stat-foot muted">submissions awaiting review</div></article>
        <article className="stat-card"><div className="stat-top"><span>Open tickets</span></div><div className="stat-value">{data.openTickets}</div><div className="stat-foot muted">support queue</div></article>
        <article className="stat-card"><div className="stat-top"><span>Live quotes</span></div><div className="stat-value">{data.liveQuotes}</div><div className="stat-foot muted">received in the last 2 minutes</div></article>
      </section>
      <div className="grid-2">
        <div className="panel">
          <div className="panel-heading"><div><h2>Market data sources</h2><p>{data.marketData.message}</p></div></div>
          <div style={{ marginTop: 12 }}>
            {Object.entries(data.marketData.sources).map(([name, s]: [string, any]) => (
              <div className="kv" key={name}>
                <span style={{ textTransform: "capitalize" }}>{name}</span>
                <b>
                  {s.configured ? "configured" : "not configured"} · {s.lastUpdate ? timeAgo(s.lastUpdate) : "no data"}
                </b>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-heading"><div><h2>Recent audit events</h2><p>Every administrative and money action is recorded</p></div><Link to="/admin/audit" className="subtle-btn" style={{ textDecoration: "none" }}>Full log</Link></div>
          <div style={{ marginTop: 8 }}>
            {audit.slice(0, 8).map((a) => (
              <div className="kv" key={a.id} style={{ borderBottom: "1px solid #1c2630", padding: "8px 0" }}>
                <span style={{ display: "grid", gap: 2 }}>
                  <b style={{ color: "#c9d3da" }}>{a.action}</b>
                  <small style={{ fontSize: 9, color: "#6d7b86" }}>{a.actor_email || "system"} · {timeAgo(a.created_at)}</small>
                </span>
                <span style={{ fontSize: 9, color: "#71808c" }}>{a.resource_type}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- users */

export function AdminUsers() {
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      setUsers(await get<any[]>(`/v1/admin/users${search ? `?search=${encodeURIComponent(search)}` : ""}`));
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, [search]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);
  const setStatus = async (id: string, status: string) => {
    try {
      await post(`/v1/admin/users/${id}/status`, { status });
      toast("success", `User ${status}`, "The user has been notified.");
      void load();
    } catch (e) {
      toast("error", "Action failed", e instanceof Error ? e.message : undefined);
    }
  };
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">USER MANAGEMENT</div>
          <h1>Users</h1>
          <p>Search, inspect and moderate accounts.</p>
        </div>
        <div className="market-search" style={{ margin: 0, width: 280 }}>
          <Search size={14} />
          <input placeholder="Search email or name" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      <div className="panel">
        {loading ? <Spinner /> : users.length === 0 ? (
          <EmptyState title="No users found" body="Try a different search." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>User</th><th>Role</th><th>Status</th><th>Joined</th><th></th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.display_name || "—"}</b><div style={{ fontSize: 9, color: "#71808c", marginTop: 2 }}>{u.email}</div></td>
                    <td><Badge tone={u.role === "admin" ? "amber" : "muted"}>{u.role}</Badge></td>
                    <td><Badge tone={u.status === "active" ? "green" : "red"}>{u.status}</Badge></td>
                    <td style={{ color: "#7d8b96" }}>{fmtDateTime(u.created_at)}</td>
                    <td style={{ display: "flex", gap: 6 }}>
                      <Link to={`/admin/users/${u.id}`}><Button size="sm" variant="outline">Open</Button></Link>
                      {u.status === "active" ? (
                        <Button size="sm" variant="outline" onClick={() => setStatus(u.id, "suspended")}>Suspend</Button>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => setStatus(u.id, "active")}>Activate</Button>
                      )}
                    </td>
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

export function AdminUserDetail() {
  const { id } = useParams();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!id) return;
    try {
      setData(await get(`/v1/admin/users/${id}`));
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  if (loading) return <Spinner />;
  if (!data) return <EmptyState title="User not found" />;
  const { user, accounts, funding, kyc, tickets, orders } = data;
  const act = async (path: string, body: unknown, label: string) => {
    try {
      await post(path, body);
      toast("success", label, "Action recorded in the audit log.");
      void load();
    } catch (e) {
      toast("error", "Action failed", e instanceof Error ? e.message : undefined);
    }
  };
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">USER DETAIL</div>
          <h1>{user.display_name || user.email}</h1>
          <p>{user.email} · joined {fmtDateTime(user.created_at)}{user.referred_by ? ` · referred by ${user.referred_by}` : ""}</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Select value={user.role} onChange={(e) => act(`/v1/admin/users/${user.id}/role`, { role: e.target.value }, "Role updated")} style={{ width: 140 }}>
            {["client", "admin", "support", "risk"].map((r) => <option key={r} value={r}>{r}</option>)}
          </Select>
          {user.status === "active" ? (
            <Button variant="outline" onClick={() => act(`/v1/admin/users/${user.id}/status`, { status: "suspended" }, "User suspended")}>Suspend</Button>
          ) : (
            <Button onClick={() => act(`/v1/admin/users/${user.id}/status`, { status: "active" }, "User activated")}>Activate</Button>
          )}
        </div>
      </div>
      <div className="grid-2">
        <div className="panel">
          <div className="panel-heading"><div><h2>Trading accounts</h2><p>Ledger-derived balances</p></div></div>
          <div style={{ marginTop: 8 }}>
            {accounts.map((a: any) => (
              <div className="kv" key={a.id} style={{ borderBottom: "1px solid #1c2630", padding: "9px 0" }}>
                <span><Badge tone={a.account_type === "demo" ? "blue" : "green"}>{a.account_type}</Badge> <span style={{ marginLeft: 8 }}>1:{a.leverage} · {a.status}</span></span>
                <b>{fmtMoney(a.balance)}</b>
              </div>
            ))}
            {accounts.length === 0 ? <EmptyState title="No accounts" /> : null}
          </div>
        </div>
        <div className="panel">
          <div className="panel-heading"><div><h2>Funding requests</h2><p>Most recent first</p></div></div>
          <div style={{ marginTop: 8 }}>
            {funding.map((f: any) => (
              <div className="kv" key={f.id} style={{ borderBottom: "1px solid #1c2630", padding: "9px 0" }}>
                <span><Badge tone={f.direction === "deposit" ? "green" : "red"}>{f.direction}</Badge> <span style={{ marginLeft: 8, color: "#8c9aa5" }}>{f.method}</span></span>
                <span style={{ display: "flex", gap: 10, alignItems: "center" }}><b>{fmtMoney(f.amount)}</b><Badge tone={statusTone(f.status)}>{f.status}</Badge></span>
              </div>
            ))}
            {funding.length === 0 ? <EmptyState title="No funding requests" /> : null}
          </div>
        </div>
      </div>
      <div className="grid-2" style={{ marginTop: 16 }}>
        <div className="panel">
          <div className="panel-heading"><div><h2>KYC submissions</h2><p>Verification history</p></div></div>
          <div style={{ marginTop: 8 }}>
            {kyc.map((k: any) => (
              <div className="kv" key={k.id} style={{ borderBottom: "1px solid #1c2630", padding: "9px 0" }}>
                <span>{k.legal_name} · {k.country_code} · {k.document_type.replace(/_/g, " ")}</span>
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <a className="link-btn" href={`/v1/admin/kyc/${k.id}/document`} target="_blank" rel="noreferrer">document</a>
                  <Badge tone={statusTone(k.status)}>{k.status}</Badge>
                </span>
              </div>
            ))}
            {kyc.length === 0 ? <EmptyState title="No KYC submissions" /> : null}
          </div>
        </div>
        <div className="panel">
          <div className="panel-heading"><div><h2>Recent orders</h2><p>Across this user's accounts</p></div></div>
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table className="data-table">
              <thead><tr><th>Placed</th><th>Instrument</th><th>Type</th><th>Side</th><th className="num">Qty</th><th>Status</th></tr></thead>
              <tbody>
                {orders.map((o: any) => (
                  <tr key={o.id}>
                    <td style={{ color: "#7d8b96" }}>{timeAgo(o.created_at)}</td>
                    <td><b>{o.instrument}</b></td>
                    <td>{o.order_type}</td>
                    <td><Badge tone={o.side === "buy" ? "green" : "red"}>{o.side}</Badge></td>
                    <td className="num">{o.quantity}</td>
                    <td><Badge tone={statusTone(o.status)}>{o.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {orders.length === 0 ? <EmptyState title="No orders" /> : null}
          </div>
          {tickets.length > 0 ? <div className="notice" style={{ marginTop: 12 }}>{tickets.length} support ticket(s) — see the support queue.</div> : null}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- funding */

export function AdminFunding() {
  const [tab, setTab] = useState("pending");
  const [requests, setRequests] = useState<FundingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejecting, setRejecting] = useState<FundingRequest | null>(null);
  const [note, setNote] = useState("");
  const load = useCallback(async () => {
    try {
      const qs = tab === "pending" ? "?status=pending" : tab === "all" ? "" : `?status=${tab}`;
      setRequests(await get<FundingRequest[]>(`/v1/admin/funding/requests${qs}`));
    } catch {
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 12000);
    return () => clearInterval(t);
  }, [load]);
  const review = async (id: string, decision: "approved" | "rejected", note?: string) => {
    try {
      await post(`/v1/admin/funding/requests/${id}/review`, { decision, note });
      toast("success", `Request ${decision}`, decision === "approved" ? "Ledger updated and user notified." : "User notified.");
      void load();
    } catch (e) {
      toast("error", "Review failed", e instanceof Error ? e.message : undefined);
    }
  };
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">PAYMENTS</div>
          <h1>Funding review</h1>
          <p>Approving a deposit credits the ledger; approving a withdrawal posts the debit. Rejections notify the user.</p>
        </div>
      </div>
      <div className="panel">
        <Tabs active={tab} onChange={setTab} tabs={[{ id: "pending", label: "Pending" }, { id: "approved", label: "Approved" }, { id: "rejected", label: "Rejected" }, { id: "all", label: "All" }]} />
        {loading ? <Spinner /> : requests.length === 0 ? (
          <EmptyState icon={<CreditCard size={20} />} title="Nothing to review" body="Funding requests appear here as users submit them." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Created</th><th>User</th><th>Direction</th><th className="num">Amount</th><th>Method</th><th>Provider ref</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td style={{ color: "#7d8b96" }}>{fmtDateTime(r.created_at)}</td>
                    <td><b>{r.display_name || "—"}</b><div style={{ fontSize: 9, color: "#71808c" }}>{r.email}</div></td>
                    <td><Badge tone={r.direction === "deposit" ? "green" : "red"}>{r.direction}</Badge></td>
                    <td className="num">{fmtMoney(r.amount)}</td>
                    <td style={{ textTransform: "capitalize" }}>{r.method}</td>
                    <td><span className="mono" style={{ color: "#7d8b96" }}>{r.provider_ref || "—"}</span></td>
                    <td><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                    <td>
                      {r.status === "pending" ? (
                        <div style={{ display: "flex", gap: 6 }}>
                          <Button size="sm" onClick={() => review(r.id, "approved")}>Approve</Button>
                          <Button size="sm" variant="outline" onClick={() => { setRejecting(r); setNote(""); }}>Reject</Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Modal open={!!rejecting} onClose={() => setRejecting(null)} title="Reject funding request">
        <div className="form-stack">
          <div className="notice">{rejecting ? <>{rejecting.direction} of <b>{fmtMoney(rejecting.amount)}</b> for {rejecting.email}</> : null}</div>
          <Field label="Reason (shown to the user)"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. failed compliance review" /></Field>
          <Button variant="danger" onClick={() => { if (rejecting) review(rejecting.id, "rejected", note || undefined); setRejecting(null); }}>Confirm rejection</Button>
        </div>
      </Modal>
    </div>
  );
}

/* ---------------------------------------------------------------- kyc */

export function AdminKyc() {
  const [tab, setTab] = useState("pending");
  const [records, setRecords] = useState<KycSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewing, setReviewing] = useState<KycSubmission | null>(null);
  const [decision, setDecision] = useState<"approved" | "rejected" | "needs_information">("approved");
  const [note, setNote] = useState("");
  const load = useCallback(async () => {
    try {
      setRecords(await get<KycSubmission[]>(`/v1/admin/kyc${tab === "all" ? "" : `?status=${tab}`}`));
    } catch {
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [load]);
  const submit = async () => {
    if (!reviewing) return;
    try {
      await post(`/v1/admin/kyc/${reviewing.id}/review`, { decision, note: note || undefined });
      toast("success", `KYC ${decision.replace(/_/g, " ")}`, "The user has been notified.");
      setReviewing(null);
      void load();
    } catch (e) {
      toast("error", "Review failed", e instanceof Error ? e.message : undefined);
    }
  };
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">COMPLIANCE</div>
          <h1>KYC review queue</h1>
          <p>Open the uploaded document, then approve, reject or request more information.</p>
        </div>
      </div>
      <div className="panel">
        <Tabs active={tab} onChange={setTab} tabs={[{ id: "pending", label: "Pending" }, { id: "approved", label: "Approved" }, { id: "rejected", label: "Rejected" }, { id: "needs_information", label: "Needs info" }, { id: "all", label: "All" }]} />
        {loading ? <Spinner /> : records.length === 0 ? (
          <EmptyState icon={<FileCheck2 size={20} />} title="Queue empty" body="KYC submissions appear here for review." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Submitted</th><th>User</th><th>Legal name</th><th>Document</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id}>
                    <td style={{ color: "#7d8b96" }}>{fmtDateTime(r.created_at)}</td>
                    <td><b>{r.display_name || "—"}</b><div style={{ fontSize: 9, color: "#71808c" }}>{r.email}</div></td>
                    <td>{r.legal_name} <span style={{ color: "#71808c" }}>({r.country_code})</span></td>
                    <td>
                      <a className="link-btn" href={`/v1/admin/kyc/${r.id}/document`} target="_blank" rel="noreferrer">{r.document_type?.replace(/_/g, " ")}</a>
                    </td>
                    <td><Badge tone={statusTone(r.status)}>{r.status.replace(/_/g, " ")}</Badge></td>
                    <td>
                      {["pending", "needs_information"].includes(r.status) ? (
                        <Button size="sm" variant="outline" onClick={() => { setReviewing(r); setDecision("approved"); setNote(""); }}>Review</Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Modal open={!!reviewing} onClose={() => setReviewing(null)} title="Review KYC submission">
        <div className="form-stack">
          <div className="notice">{reviewing ? <>{reviewing.legal_name} ({reviewing.country_code}) · {reviewing.document_type?.replace(/_/g, " ")} — <a className="link-btn" href={`/v1/admin/kyc/${reviewing.id}/document`} target="_blank" rel="noreferrer">open document</a></> : null}</div>
          <Field label="Decision">
            <Select value={decision} onChange={(e) => setDecision(e.target.value as typeof decision)}>
              <option value="approved">Approve</option>
              <option value="rejected">Reject</option>
              <option value="needs_information">Request more information</option>
            </Select>
          </Field>
          <Field label="Note to the user (optional)"><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <Button onClick={submit}>Submit decision</Button>
        </div>
      </Modal>
    </div>
  );
}

/* ---------------------------------------------------------------- tickets */

export function AdminTickets() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [thread, setThread] = useState<{ ticket: Ticket; messages: TicketMessage[] } | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setTickets(await get<Ticket[]>("/v1/admin/tickets"));
    } catch {
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const open = async (id: string) => {
    setOpenId(id);
    try {
      setThread(await get(`/v1/admin/tickets/${id}`));
    } catch {
      setThread(null);
    }
  };
  const send = async () => {
    if (!openId || !reply.trim()) return;
    setBusy(true);
    try {
      await post(`/v1/admin/tickets/${openId}/reply`, { message: reply.trim() });
      setReply("");
      await open(openId);
      await load();
      toast("success", "Reply sent", "The client has been notified.");
    } catch (e) {
      toast("error", "Reply failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };
  const setStatus = async (status: string) => {
    if (!openId) return;
    await post(`/v1/admin/tickets/${openId}/status`, { status }).catch(() => undefined);
    await open(openId);
    await load();
  };
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">SUPPORT</div>
          <h1>Support queue</h1>
          <p>Reply to clients in-thread; they are notified on every staff response.</p>
        </div>
      </div>
      <div className="grid-2" style={{ gridTemplateColumns: "360px 1fr", alignItems: "start" }}>
        <div className="side-panel">
          <div className="side-panel-head"><h2>Tickets</h2><span style={{ fontSize: 9, color: "#6d7b86" }}>{tickets.length}</span></div>
          {loading ? <Spinner /> : tickets.length === 0 ? <EmptyState title="No tickets" /> : tickets.map((t) => (
            <button key={t.id} className="nav-item" style={{ height: "auto", padding: "12px 14px", borderRadius: 0, borderBottom: "1px solid #202b34", width: "100%", display: "grid", gap: 5, background: openId === t.id ? "#18242b" : undefined }} onClick={() => void open(t.id)}>
              <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <b style={{ fontSize: 11, color: "#e4ebf0" }}>{t.subject}</b>
                <Badge tone={statusTone(t.status)}>{t.status}</Badge>
              </span>
              <span style={{ fontSize: 9, color: "#71808c" }}>{t.display_name || t.email} · {timeAgo(t.updated_at)}</span>
            </button>
          ))}
        </div>
        <div className="panel">
          {!thread ? (
            <EmptyState icon={<ShieldCheck size={20} />} title="Select a ticket" body="Choose a conversation to view and reply." />
          ) : (
            <>
              <div className="panel-heading">
                <div><h2>{thread.ticket.subject}</h2><p>{thread.ticket.email} · {thread.ticket.category} · {thread.ticket.priority} priority</p></div>
                <div style={{ display: "flex", gap: 8 }}>
                  <Badge tone={statusTone(thread.ticket.status)}>{thread.ticket.status}</Badge>
                  {thread.ticket.status !== "closed" ? <Button size="sm" variant="outline" onClick={() => setStatus("closed")}>Close</Button> : <Button size="sm" variant="outline" onClick={() => setStatus("open")}>Reopen</Button>}
                </div>
              </div>
              <div style={{ display: "grid", gap: 10, marginTop: 16, maxHeight: 400, overflowY: "auto" }}>
                {thread.messages.map((m) => (
                  <div key={m.id} style={{ justifySelf: m.role === "client" ? "start" : "end", maxWidth: "82%" }}>
                    <div style={{ background: m.role === "client" ? "#141e26" : "#1b2a1c", border: "1px solid #26313a", borderRadius: 10, padding: "10px 13px" }}>
                      <div style={{ fontSize: 8.5, letterSpacing: ".8px", textTransform: "uppercase", color: "#7d8b96", marginBottom: 5 }}>{m.role === "client" ? "Client" : "Staff"} · {m.display_name}</div>
                      <div style={{ fontSize: 11.5, lineHeight: 1.65, color: "#dbe3e9" }}>{m.body}</div>
                      <div style={{ fontSize: 9, color: "#5f6d78", marginTop: 6 }}>{fmtDateTime(m.created_at)}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                <Input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to the client…" onKeyDown={(e) => e.key === "Enter" && send()} />
                <Button busy={busy} disabled={!reply.trim()} onClick={send}>Send reply</Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- instruments */

export function AdminInstruments() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [margin, setMargin] = useState("");
  const load = useCallback(async () => {
    try {
      setRows(await get("/v1/admin/instruments"));
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 20000);
    return () => clearInterval(t);
  }, [load]);
  const toggle = async (row: any) => {
    try {
      await patch(`/v1/admin/instruments/${row.symbol}`, { enabled: !row.enabled });
      toast("success", row.enabled ? "Instrument disabled" : "Instrument enabled", "Trading controls applied immediately.");
      void load();
    } catch (e) {
      toast("error", "Update failed", e instanceof Error ? e.message : undefined);
    }
  };
  const saveMargin = async () => {
    if (!editing) return;
    try {
      await patch(`/v1/admin/instruments/${editing.symbol}`, { margin_rate: margin });
      toast("success", "Instrument updated", `${editing.symbol} margin rate set to ${margin}.`);
      setEditing(null);
      void load();
    } catch (e) {
      toast("error", "Update failed", e instanceof Error ? e.message : undefined);
    }
  };
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">TRADING CONTROLS</div>
          <h1>Instruments</h1>
          <p>Enable or disable trading per instrument and adjust margin requirements. Quotes come from the active feed.</p>
        </div>
      </div>
      <div className="panel">
        {loading ? <Spinner /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Symbol</th><th>Class</th><th className="num">Precision</th><th className="num">Contract</th><th className="num">Margin rate</th><th className="num">Mid</th><th>Provider</th><th>Enabled</th><th></th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.symbol}>
                    <td><b>{r.symbol}</b><div style={{ fontSize: 9, color: "#71808c" }}>{r.name}</div></td>
                    <td style={{ textTransform: "capitalize" }}>{r.asset_class}</td>
                    <td className="num">{r.price_precision}</td>
                    <td className="num">{fmtNum(r.contract_size, 0)}</td>
                    <td className="num">{Number(r.margin_rate).toFixed(4)}</td>
                    <td className="num">{fmtNum(r.mid, r.price_precision)}</td>
                    <td>{r.provider ? <Badge tone={r.provider === "kraken" ? "green" : r.provider === "yahoo" ? "blue" : "muted"}>{r.provider}</Badge> : <span style={{ color: "#5f6d78" }}>no quote</span>}</td>
                    <td><Badge tone={r.enabled ? "green" : "red"}>{r.enabled ? "enabled" : "disabled"}</Badge></td>
                    <td style={{ display: "flex", gap: 6 }}>
                      <Button size="sm" variant="outline" onClick={() => toggle(r)}>{r.enabled ? "Disable" : "Enable"}</Button>
                      <Button size="sm" variant="outline" onClick={() => { setEditing(r); setMargin(String(r.margin_rate)); }}>Margin</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Margin rate · ${editing?.symbol}`}>
        <div className="form-stack">
          <Field label="Margin rate" hint="e.g. 0.01 = 1% initial margin (1:100)"><Input value={margin} onChange={(e) => setMargin(e.target.value)} /></Field>
          <Button onClick={saveMargin}>Save</Button>
        </div>
      </Modal>
    </div>
  );
}

/* ---------------------------------------------------------------- audit */

export function AdminAudit() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    get<any[]>("/v1/admin/audit?limit=200")
      .then(setLogs)
      .catch(() => setLogs([]))
      .finally(() => setLoading(false));
  }, []);
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">GOVERNANCE</div>
          <h1>Audit log</h1>
          <p>Every administrative action, order, payment and position event, newest first.</p>
        </div>
      </div>
      <div className="panel">
        {loading ? <Spinner /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Resource</th><th>Metadata</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td style={{ color: "#7d8b96" }}>{fmtDateTime(l.created_at)}</td>
                    <td>{l.actor_email || <span style={{ color: "#5f6d78" }}>system</span>}</td>
                    <td><Badge tone={l.action.startsWith("admin") ? "amber" : l.action.includes("payment") || l.action.includes("funding") ? "green" : "muted"}>{l.action}</Badge></td>
                    <td style={{ color: "#8c9aa5" }}>{l.resource_type}{l.resource_id ? <span className="mono"> · {String(l.resource_id).slice(0, 10)}…</span> : null}</td>
                    <td><span className="mono" style={{ color: "#6d7b86" }}>{JSON.stringify(l.metadata).slice(0, 80)}</span></td>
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

/* ---------------------------------------------------------------- funded programme */

const emptyPlan = {
  code: "", name: "", phase: "evaluation", account_size: "10000", price: "99",
  profit_target: "1000", max_daily_loss: "300", daily_loss_type: "soft",
  max_drawdown: "500", drawdown_type: "static", min_trading_days: 0, consistency_pct: "",
  max_lots: "5", max_positions: 10, profit_split_pct: "80", payout_frequency: "anytime",
  min_payout: "200", live_eligibility_payouts: "12000", enabled: true, sort: 99,
};

export function AdminProp() {
  const [tab, setTab] = useState("overview");
  const [overview, setOverview] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingPlan, setEditingPlan] = useState<any>(null);
  const [planForm, setPlanForm] = useState<any>(emptyPlan);
  const [accountFilter, setAccountFilter] = useState({ status: "", phase: "", search: "" });
  const [payoutFilter, setPayoutFilter] = useState("pending");
  const [reviewing, setReviewing] = useState<any>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [o, pl, pa, py] = await Promise.all([
        get<any>("/v1/admin/prop/overview"),
        get<{ plans: any[] }>("/v1/admin/prop/plans"),
        get<{ accounts: any[] }>(`/v1/admin/prop/accounts?status=${accountFilter.status}&phase=${accountFilter.phase}&search=${encodeURIComponent(accountFilter.search)}`),
        get<{ payouts: any[] }>(`/v1/admin/prop/payouts${payoutFilter ? `?status=${payoutFilter}` : ""}`),
      ]);
      setOverview(o);
      setPlans(pl.plans);
      setAccounts(pa.accounts);
      setPayouts(py.payouts);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [accountFilter.status, accountFilter.phase, accountFilter.search, payoutFilter]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => void load(), 20000);
    return () => clearInterval(t);
  }, [load]);

  const accountAction = async (id: string, action: string) => {
    setBusy(true);
    try {
      const res = await post<any>(`/v1/admin/prop/accounts/${id}/action`, { action });
      toast("success", `Action: ${action}`, res?.transitions?.length ? `Transitions: ${res.transitions.join(", ")}` : "Applied and logged to the audit trail.");
      await load();
    } catch (e) {
      toast("error", "Action failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const savePlan = async () => {
    setBusy(true);
    try {
      const payload: any = {
        ...planForm,
        min_trading_days: Number(planForm.min_trading_days),
        max_positions: Number(planForm.max_positions),
        sort: Number(planForm.sort),
        consistency_pct: planForm.consistency_pct === "" ? null : planForm.consistency_pct,
      };
      if (editingPlan?.id) {
        delete payload.code;
        await patch(`/v1/admin/prop/plans/${editingPlan.id}`, payload);
        toast("success", "Plan updated", "New accounts use the updated rules.");
      } else {
        await post("/v1/admin/prop/plans", payload);
        toast("success", "Plan created", "The plan is live on the public challenges page.");
      }
      setEditingPlan(null);
      await load();
    } catch (e) {
      toast("error", "Could not save plan", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const reviewPayout = async (id: string, decision: "approved" | "rejected") => {
    setBusy(true);
    try {
      const res = await post<any>(`/v1/admin/prop/payouts/${id}/review`, { decision, note: reviewNote || undefined });
      toast("success", `Payout ${decision}`, res?.providerRef ? `Paid with reference ${res.providerRef} (trader receives ${fmtMoney(res.traderAmount)}).` : "The trader has been notified.");
      setReviewing(null);
      setReviewNote("");
      await load();
    } catch (e) {
      toast("error", "Review failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const accountStatusTone = (status: string) =>
    status === "active" ? "green" : status === "breached" || status === "failed" ? "red" : "amber";

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">FUNDED PROGRAMME</div>
          <h1>Prop trading administration</h1>
          <p>Plans, challenge accounts, risk outcomes and payout review — every action is audited.</p>
        </div>
        <Button size="sm" onClick={() => { setEditingPlan({}); setPlanForm(emptyPlan); }}>New plan</Button>
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "plans", label: `Plans (${plans.length})` },
          { id: "accounts", label: `Accounts (${accounts.length})` },
          { id: "payouts", label: `Payouts (${payouts.length})` },
        ]}
      />

      {loading && !overview ? <Spinner /> : null}

      {tab === "overview" && overview ? (
        <>
          <section className="stat-grid">
            <article className="stat-card">
              <div className="stat-top"><span>Challenge purchases</span></div>
              <div className="stat-value">{overview.purchases.paid}</div>
              <div className="stat-foot muted">revenue {fmtMoney(overview.purchases.revenue)}</div>
            </article>
            <article className="stat-card">
              <div className="stat-top"><span>Pending payouts</span></div>
              <div className="stat-value">{overview.payouts.pending}</div>
              <div className="stat-foot muted">paid to traders {fmtMoney(overview.payouts.paid_trader)}</div>
            </article>
            <article className="stat-card">
              <div className="stat-top"><span>Accounts by phase</span></div>
              <div className="stat-value" style={{ fontSize: 17 }}>
                {(overview.accounts || []).map((a: any) => `${a.phase}:${a.count}`).join(" · ") || "—"}
              </div>
              <div className="stat-foot muted">active and historical</div>
            </article>
            <article className="stat-card">
              <div className="stat-top"><span>Risk events (7d)</span></div>
              <div className="stat-value">{overview.recentRiskEvents.reduce((s: number, e: any) => s + e.count, 0)}</div>
              <div className="stat-foot muted">{overview.recentRiskEvents.slice(0, 2).map((e: any) => `${e.kind}:${e.count}`).join(" · ") || "none"}</div>
            </article>
          </section>
          <div className="panel">
            <div className="panel-heading"><div><h2>Accounts by status</h2><p>Live snapshot of the funded programme</p></div></div>
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table className="data-table">
                <thead><tr><th>Phase</th><th>Status</th><th className="num">Accounts</th></tr></thead>
                <tbody>
                  {(overview.accounts || []).map((a: any) => (
                    <tr key={`${a.phase}-${a.status}`}>
                      <td><Badge tone={a.phase === "funded" ? "green" : "blue"}>{a.phase}</Badge></td>
                      <td><Badge tone={accountStatusTone(a.status) as never}>{a.status}</Badge></td>
                      <td className="num">{a.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}

      {tab === "plans" ? (
        <div className="panel">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Code</th><th>Name</th><th>Phase</th><th className="num">Size</th><th className="num">Price</th><th className="num">Target</th><th className="num">DLL</th><th className="num">DD</th><th className="num">Split</th><th>Enabled</th><th></th></tr>
              </thead>
              <tbody>
                {plans.map((p) => (
                  <tr key={p.id}>
                    <td><span className="mono">{p.code}</span></td>
                    <td><b>{p.name}</b></td>
                    <td><Badge tone={p.phase === "instant" ? "amber" : "blue"}>{p.phase}</Badge></td>
                    <td className="num">{fmtMoney(p.account_size, 0)}</td>
                    <td className="num">{fmtMoney(p.price, 0)}</td>
                    <td className="num">{p.profit_target > 0 ? fmtMoney(p.profit_target, 0) : "—"}</td>
                    <td className="num">{fmtMoney(p.max_daily_loss, 0)} <span style={{ color: "#71808c" }}>({p.daily_loss_type})</span></td>
                    <td className="num">{fmtMoney(p.max_drawdown, 0)} <span style={{ color: "#71808c" }}>({p.drawdown_type})</span></td>
                    <td className="num">{fmtNum(p.profit_split_pct, 0)}%</td>
                    <td><Badge tone={p.enabled ? "green" : "red"}>{p.enabled ? "on" : "off"}</Badge></td>
                    <td>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingPlan(p);
                          setPlanForm({
                            ...p,
                            account_size: String(p.account_size), price: String(p.price),
                            profit_target: String(p.profit_target), max_daily_loss: String(p.max_daily_loss),
                            max_drawdown: String(p.max_drawdown), consistency_pct: p.consistency_pct === null ? "" : String(p.consistency_pct),
                            max_lots: String(p.max_lots), profit_split_pct: String(p.profit_split_pct),
                            min_payout: String(p.min_payout), live_eligibility_payouts: String(p.live_eligibility_payouts),
                          });
                        }}
                      >
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === "accounts" ? (
        <>
          <div style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
            <Select value={accountFilter.status} onChange={(e) => setAccountFilter({ ...accountFilter, status: e.target.value })} style={{ width: 150 }}>
              <option value="">All statuses</option>
              {["active", "breached", "failed", "passed", "completed"].map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
            <Select value={accountFilter.phase} onChange={(e) => setAccountFilter({ ...accountFilter, phase: e.target.value })} style={{ width: 150 }}>
              <option value="">All phases</option>
              <option value="evaluation">evaluation</option>
              <option value="funded">funded</option>
            </Select>
            <Input placeholder="Search email" value={accountFilter.search} onChange={(e) => setAccountFilter({ ...accountFilter, search: e.target.value })} style={{ width: 220 }} />
          </div>
          <div className="panel">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Trader</th><th>Plan</th><th>Phase</th><th>Status</th><th className="num">Equity</th><th className="num">Balance</th><th className="num">Float P&L</th><th className="num">Days</th><th className="num">Payouts</th><th>Created</th><th></th></tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.id}>
                      <td><b>{a.display_name || "—"}</b><div style={{ fontSize: 9, color: "#71808c" }}>{a.email}</div></td>
                      <td>{a.plan_name}<div style={{ fontSize: 9, color: "#71808c" }}>{fmtMoney(a.account_size, 0)}</div></td>
                      <td><Badge tone={a.phase === "funded" ? "green" : "blue"}>{a.phase}</Badge></td>
                      <td><Badge tone={accountStatusTone(a.status) as never}>{a.status}</Badge></td>
                      <td className="num">{fmtMoney(a.equity)}</td>
                      <td className="num">{fmtMoney(a.balance)}</td>
                      <td className={`num ${Number(a.floatingPnl) >= 0 ? "positive" : "negative"}`}>{fmtMoney(a.floatingPnl)}</td>
                      <td className="num">{a.trading_days}</td>
                      <td className="num">{fmtMoney(a.payout_total)}</td>
                      <td style={{ color: "#7d8b96" }}>{timeAgo(a.created_at)}</td>
                      <td>
                        <div style={{ display: "flex", gap: 5 }}>
                          <Button size="sm" variant="outline" busy={busy} onClick={() => accountAction(a.id, "evaluate")}>Evaluate</Button>
                          {a.status !== "active" ? <Button size="sm" variant="outline" busy={busy} onClick={() => accountAction(a.id, "reset")}>Reset</Button> : null}
                          {a.phase === "evaluation" && a.status === "active" ? <Button size="sm" variant="outline" busy={busy} onClick={() => accountAction(a.id, "pass")}>Force pass</Button> : null}
                          {a.status === "active" ? <Button size="sm" variant="outline" busy={busy} onClick={() => accountAction(a.id, "fail")}>Fail</Button> : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {accounts.length === 0 ? <EmptyState title="No funded accounts match" body="Adjust the filters above." /> : null}
            </div>
          </div>
        </>
      ) : null}

      {tab === "payouts" ? (
        <>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            {["pending", "paid", "rejected", ""].map((s) => (
              <button key={s || "all"} className={cls("chip", payoutFilter === s && "active")} onClick={() => setPayoutFilter(s)}>
                {s === "" ? "All" : s}
              </button>
            ))}
          </div>
          <div className="panel">
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Requested</th><th>Trader</th><th>Plan</th><th className="num">Gross</th><th className="num">Trader share</th><th>Method</th><th>Status</th><th>Reference</th><th></th></tr></thead>
                <tbody>
                  {payouts.map((p) => (
                    <tr key={p.id}>
                      <td style={{ color: "#7d8b96" }}>{timeAgo(p.created_at)}</td>
                      <td><b>{p.display_name || "—"}</b><div style={{ fontSize: 9, color: "#71808c" }}>{p.email}</div></td>
                      <td>{p.plan_name}<div style={{ fontSize: 9, color: "#71808c" }}>{fmtMoney(p.account_size, 0)}</div></td>
                      <td className="num">{fmtMoney(p.amount)}</td>
                      <td className="num positive">{fmtMoney(p.trader_amount)}</td>
                      <td style={{ textTransform: "capitalize" }}>{p.method}</td>
                      <td><Badge tone={p.status === "paid" ? "green" : p.status === "pending" ? "amber" : "red"}>{p.status}</Badge></td>
                      <td><span className="mono" style={{ color: "#7d8b96" }}>{p.provider_ref || "—"}</span></td>
                      <td>
                        {p.status === "pending" ? (
                          <div style={{ display: "flex", gap: 5 }}>
                            <Button size="sm" onClick={() => reviewPayout(p.id, "approved")} busy={busy}>Approve & pay</Button>
                            <Button size="sm" variant="outline" onClick={() => setReviewing(p)}>Reject</Button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {payouts.length === 0 ? <EmptyState title="Nothing to review" body="Payout requests from funded traders appear here." /> : null}
            </div>
          </div>
        </>
      ) : null}

      {/* plan editor */}
      <Modal open={!!editingPlan} onClose={() => setEditingPlan(null)} title={editingPlan?.id ? `Edit plan · ${editingPlan.code}` : "Create challenge plan"} width={620}>
        <div className="form-stack">
          <div className="order-grid">
            {!editingPlan?.id ? (
              <Field label="Code"><Input value={planForm.code} onChange={(e) => setPlanForm({ ...planForm, code: e.target.value.toUpperCase() })} placeholder="EVAL-100K" /></Field>
            ) : null}
            <Field label="Name"><Input value={planForm.name} onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} placeholder="100K Evaluation" /></Field>
            <Field label="Phase">
              <Select value={planForm.phase} onChange={(e) => setPlanForm({ ...planForm, phase: e.target.value })}>
                <option value="evaluation">evaluation</option>
                <option value="instant">instant</option>
              </Select>
            </Field>
          </div>
          <div className="order-grid">
            <Field label="Account size"><Input value={planForm.account_size} onChange={(e) => setPlanForm({ ...planForm, account_size: e.target.value })} /></Field>
            <Field label="Price"><Input value={planForm.price} onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })} /></Field>
            <Field label="Profit target"><Input value={planForm.profit_target} onChange={(e) => setPlanForm({ ...planForm, profit_target: e.target.value })} /></Field>
          </div>
          <div className="order-grid">
            <Field label="Max daily loss"><Input value={planForm.max_daily_loss} onChange={(e) => setPlanForm({ ...planForm, max_daily_loss: e.target.value })} /></Field>
            <Field label="Daily loss type">
              <Select value={planForm.daily_loss_type} onChange={(e) => setPlanForm({ ...planForm, daily_loss_type: e.target.value })}>
                <option value="soft">soft (lock day)</option>
                <option value="hard">hard (breach)</option>
              </Select>
            </Field>
            <Field label="Max drawdown"><Input value={planForm.max_drawdown} onChange={(e) => setPlanForm({ ...planForm, max_drawdown: e.target.value })} /></Field>
          </div>
          <div className="order-grid">
            <Field label="Drawdown type">
              <Select value={planForm.drawdown_type} onChange={(e) => setPlanForm({ ...planForm, drawdown_type: e.target.value })}>
                <option value="static">static</option>
                <option value="trailing">trailing</option>
              </Select>
            </Field>
            <Field label="Min trading days"><Input type="number" value={planForm.min_trading_days} onChange={(e) => setPlanForm({ ...planForm, min_trading_days: e.target.value })} /></Field>
            <Field label="Consistency % (blank = off)"><Input value={planForm.consistency_pct} onChange={(e) => setPlanForm({ ...planForm, consistency_pct: e.target.value })} /></Field>
          </div>
          <div className="order-grid">
            <Field label="Max total volume (lots)"><Input value={planForm.max_lots} onChange={(e) => setPlanForm({ ...planForm, max_lots: e.target.value })} /></Field>
            <Field label="Max positions"><Input type="number" value={planForm.max_positions} onChange={(e) => setPlanForm({ ...planForm, max_positions: e.target.value })} /></Field>
            <Field label="Profit split %"><Input value={planForm.profit_split_pct} onChange={(e) => setPlanForm({ ...planForm, profit_split_pct: e.target.value })} /></Field>
          </div>
          <div className="order-grid">
            <Field label="Payout frequency">
              <Select value={planForm.payout_frequency} onChange={(e) => setPlanForm({ ...planForm, payout_frequency: e.target.value })}>
                <option value="anytime">anytime</option>
                <option value="daily">daily</option>
                <option value="weekly">weekly</option>
              </Select>
            </Field>
            <Field label="Min payout"><Input value={planForm.min_payout} onChange={(e) => setPlanForm({ ...planForm, min_payout: e.target.value })} /></Field>
            <Field label="Live eligibility (payout total)"><Input value={planForm.live_eligibility_payouts} onChange={(e) => setPlanForm({ ...planForm, live_eligibility_payouts: e.target.value })} /></Field>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <Badge tone={planForm.enabled ? "green" : "red"}>{planForm.enabled ? "enabled" : "disabled"}</Badge>
            <Button size="sm" variant="outline" onClick={() => setPlanForm({ ...planForm, enabled: !planForm.enabled })}>Toggle visibility</Button>
          </div>
          <Button busy={busy} disabled={!planForm.name || (!editingPlan?.id && !planForm.code)} onClick={savePlan}>
            {editingPlan?.id ? "Save plan" : "Create plan"}
          </Button>
        </div>
      </Modal>

      {/* payout rejection */}
      <Modal open={!!reviewing} onClose={() => setReviewing(null)} title="Reject payout request">
        <div className="form-stack">
          <div className="notice">{reviewing ? <>{reviewing.display_name} · gross {fmtMoney(reviewing.amount)} (trader share {fmtMoney(reviewing.trader_amount)})</> : null}</div>
          <Field label="Reason (shown to the trader)"><Input value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="e.g. open positions pending close" /></Field>
          <Button variant="danger" busy={busy} onClick={() => reviewing && reviewPayout(reviewing.id, "rejected")}>Confirm rejection</Button>
        </div>
      </Modal>
    </div>
  );
}
