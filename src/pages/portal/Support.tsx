import { useCallback, useEffect, useState } from "react";
import { LifeBuoy, Plus, Send } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Select, Spinner, Textarea, statusTone } from "../../components/UI";
import { get, post, type Ticket, type TicketMessage } from "../../api";
import { fmtDateTime, timeAgo } from "../../lib/format";
import { toast, useAuth } from "../../lib/store";

export default function SupportPage() {
  const { user } = useAuth();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ subject: "", category: "general", message: "" });

  const load = useCallback(async () => {
    try {
      setTickets(await get<Ticket[]>("/v1/support/tickets"));
    } catch {
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const open = useCallback(async (id: string) => {
    setOpenId(id);
    setMessages([]);
    try {
      setMessages(await get<TicketMessage[]>(`/v1/support/tickets/${id}/messages`));
    } catch {
      setMessages([]);
    }
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      const t = await post<Ticket>("/v1/support/tickets", form);
      toast("success", "Ticket created", "Our team typically responds within a few hours.");
      setCreating(false);
      setForm({ subject: "", category: "general", message: "" });
      await load();
      void open(t.id);
    } catch (e) {
      toast("error", "Could not create ticket", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async () => {
    if (!openId || reply.trim().length < 1) return;
    setBusy(true);
    try {
      await post(`/v1/support/tickets/${openId}/messages`, { message: reply.trim() });
      setReply("");
      await open(openId);
      await load();
    } catch (e) {
      toast("error", "Message not sent", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const current = tickets.find((t) => t.id === openId);

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">HELP &amp; SUPPORT</div>
          <h1>Support tickets</h1>
          <p>Threaded conversations with the support team, tracked with notifications.</p>
        </div>
        <Button onClick={() => setCreating(!creating)}><Plus size={14} /> New ticket</Button>
      </div>

      {creating ? (
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-heading"><div><h2>Open a ticket</h2><p>We reply in-thread and via notifications</p></div></div>
          <div className="form-stack" style={{ marginTop: 14 }}>
            <div className="order-grid">
              <Field label="Subject"><Input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Brief summary" /></Field>
              <Field label="Category">
                <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {["general", "account", "payments", "technical", "verification"].map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Message"><Textarea rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Describe your issue…" /></Field>
            <div style={{ display: "flex", gap: 10 }}>
              <Button busy={busy} disabled={form.subject.length < 4 || form.message.length < 5} onClick={create}>Submit ticket</Button>
              <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid-2" style={{ gridTemplateColumns: "360px 1fr", alignItems: "start" }}>
        <div className="side-panel">
          <div className="side-panel-head"><h2>Your tickets</h2><span style={{ fontSize: 9, color: "#6d7b86" }}>{tickets.length}</span></div>
          {loading ? <Spinner /> : tickets.length === 0 ? (
            <EmptyState icon={<LifeBuoy size={20} />} title="No tickets" body="Open a ticket and it will appear here." />
          ) : (
            tickets.map((t) => (
              <button key={t.id} className="nav-item" style={{ height: "auto", padding: "12px 14px", borderRadius: 0, borderBottom: "1px solid #202b34", width: "100%", display: "grid", gap: 5, background: openId === t.id ? "#18242b" : undefined }} onClick={() => void open(t.id)}>
                <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                  <b style={{ fontSize: 11, color: "#e4ebf0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.subject}</b>
                  <Badge tone={statusTone(t.status)}>{t.status}</Badge>
                </span>
                <span style={{ fontSize: 9, color: "#71808c", textTransform: "capitalize" }}>{t.category} · {timeAgo(t.updated_at)}</span>
              </button>
            ))
          )}
        </div>

        <div className="panel">
          {!current ? (
            <EmptyState icon={<LifeBuoy size={20} />} title="Select a ticket" body="Choose a conversation on the left, or open a new ticket." />
          ) : (
            <>
              <div className="panel-heading">
                <div><h2>{current.subject}</h2><p style={{ textTransform: "capitalize" }}>{current.category} · opened {fmtDateTime(current.created_at)}</p></div>
                <Badge tone={statusTone(current.status)}>{current.status}</Badge>
              </div>
              <div style={{ display: "grid", gap: 10, marginTop: 16, maxHeight: 420, overflowY: "auto" }}>
                {messages.map((m) => (
                  <div key={m.id} style={{ justifySelf: m.sender_id === user?.id ? "start" : "end", maxWidth: "82%" }}>
                    <div style={{ background: m.sender_id === user?.id ? "#141e26" : "#1b2a1c", border: "1px solid #26313a", borderRadius: 10, padding: "10px 13px" }}>
                      <div style={{ fontSize: 8.5, letterSpacing: ".8px", textTransform: "uppercase", color: "#7d8b96", marginBottom: 5 }}>
                        {m.sender_id === user?.id ? "You" : m.role === "admin" ? "Support (staff)" : "Support"}
                      </div>
                      <div style={{ fontSize: 11.5, lineHeight: 1.65, color: "#dbe3e9" }}>{m.body}</div>
                      <div style={{ fontSize: 9, color: "#5f6d78", marginTop: 6 }}>{fmtDateTime(m.created_at)}</div>
                    </div>
                  </div>
                ))}
              </div>
              {!["resolved", "closed"].includes(current.status) ? (
                <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                  <Input value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Type your reply…" onKeyDown={(e) => e.key === "Enter" && sendReply()} />
                  <Button busy={busy} disabled={reply.trim().length < 1} onClick={sendReply}><Send size={13} /> Send</Button>
                </div>
              ) : (
                <div className="notice" style={{ marginTop: 16 }}>This ticket is {current.status}. Open a new ticket if you need more help.</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
