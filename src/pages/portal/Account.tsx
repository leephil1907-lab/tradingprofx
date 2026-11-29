import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Copy, FileCheck2, Lock, ShieldCheck, Upload } from "lucide-react";
import { Badge, Button, EmptyState, Field, Input, Select, Spinner, statusTone } from "../../components/UI";
import { useAuth, toast } from "../../lib/store";
import { get, post, type KycSubmission, type NotificationItem } from "../../api";
import { fmtDateTime, timeAgo } from "../../lib/format";

/* ---------------------------------------------------------------- KYC */

const DOC_TYPES = [
  { id: "passport", label: "Passport" },
  { id: "national_id", label: "National ID card" },
  { id: "drivers_license", label: "Driver's licence" },
  { id: "proof_of_address", label: "Proof of address" },
];

export function KycPage() {
  const [status, setStatus] = useState<{ id?: string; status: string; review_note?: string | null; created_at?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ legalName: "", countryCode: "GB", documentType: "passport" });
  const [file, setFile] = useState<{ name: string; base64: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await get("/v1/kyc/status"));
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 6 * 1024 * 1024) {
      toast("error", "File too large", "Maximum upload size is 6 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setFile({ name: f.name, base64: String(reader.result) });
    reader.readAsDataURL(f);
  };

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const uploaded = await post<{ storageKey: string }>("/v1/kyc/uploads", { fileName: file.name, fileBase64: file.base64 });
      await post("/v1/kyc/submissions", { legalName: form.legalName, countryCode: form.countryCode, documentType: form.documentType, documentStorageKey: uploaded.storageKey });
      toast("success", "Documents submitted", "Your verification is now in the review queue.");
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      await load();
    } catch (e) {
      toast("error", "Submission failed", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const verified = status?.status === "approved";

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">COMPLIANCE</div>
          <h1>Identity verification</h1>
          <p>Upload an identity document for review. Verified accounts unlock full funding and payout limits.</p>
        </div>
        {status ? <Badge tone={statusTone(status.status)}>{status.status.replace(/_/g, " ")}</Badge> : null}
      </div>

      {loading ? <Spinner /> : verified ? (
        <div className="panel" style={{ textAlign: "center", padding: 42 }}>
          <div className="empty-icon" style={{ margin: "0 auto", width: 52, height: 52 }}><ShieldCheck size={24} /></div>
          <h2 style={{ font: "700 18px Manrope", margin: "16px 0 8px" }}>Your identity is verified</h2>
          <p style={{ fontSize: 11.5, color: "#8c9aa5" }}>Reviewed {status?.created_at ? fmtDateTime(status.created_at) : ""}. All funding features are unlocked.</p>
        </div>
      ) : (
        <div className="grid-2">
          <div className="panel">
            <div className="panel-heading"><div><h2>Submit documents</h2><p>Typical review: same working session</p></div><FileCheck2 size={16} style={{ color: "#b7e66b" }} /></div>
            {status && status.status !== "not_submitted" ? (
              <div className="notice" style={{ marginTop: 14 }}>
                Latest submission: <b>{status.status.replace(/_/g, " ")}</b>{status.review_note ? <> — “{status.review_note}”</> : null}
              </div>
            ) : null}
            <div className="form-stack" style={{ marginTop: 16 }}>
              <Field label="Legal full name"><Input value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} placeholder="As shown on your document" /></Field>
              <div className="order-grid">
                <Field label="Country code"><Input maxLength={2} value={form.countryCode} onChange={(e) => setForm({ ...form, countryCode: e.target.value.toUpperCase() })} /></Field>
                <Field label="Document type">
                  <Select value={form.documentType} onChange={(e) => setForm({ ...form, documentType: e.target.value })}>
                    {DOC_TYPES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                  </Select>
                </Field>
              </div>
              <Field label="Document upload" hint="JPG, PNG or PDF · max 6 MB">
                <label className="notice" style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }}>
                  <Upload size={15} style={{ color: "#b7e66b" }} />
                  <span>{file ? file.name : "Choose a file…"}</span>
                  <input ref={inputRef} type="file" accept="image/*,.pdf" style={{ display: "none" }} onChange={onFile} />
                </label>
              </Field>
              <Button busy={busy} disabled={!file || form.legalName.trim().length < 3} onClick={submit}>Submit for review</Button>
            </div>
          </div>
          <div className="panel">
            <div className="panel-heading"><div><h2>What happens next</h2><p>Review workflow</p></div></div>
            <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
              {[
                "Your document is stored with a private reference key; only the compliance reviewer can open it.",
                "An administrator reviews the submission and approves, rejects or requests more information.",
                "You receive a portal notification with the outcome and any reviewer note.",
                "Approved accounts unlock full funding and payout workflows.",
              ].map((t) => (
                <div key={t} style={{ display: "flex", gap: 9, alignItems: "flex-start", fontSize: 11.5, color: "#a9b6c1", lineHeight: 1.65 }}>
                  <CheckCircle2 size={14} style={{ color: "#b7e66b", marginTop: 2, flexShrink: 0 }} /> {t}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- settings */

export function SettingsPage() {
  const { user, logout } = useAuth();
  const [referral, setReferral] = useState<{ referralCode: string | null; referredCount: number; referredDeposits: string } | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      get<{ referralCode: string | null; referredCount: number; referredDeposits: string }>("/v1/referrals/summary").catch(() => null),
      get<{ notifications: NotificationItem[] }>("/v1/notifications").catch(() => ({ notifications: [] })),
    ]).then(([r, n]) => {
      setReferral(r);
      setNotifications(n?.notifications?.slice(0, 8) || []);
      setLoading(false);
    });
  }, []);

  const referralLink = referral?.referralCode ? `${window.location.origin}/register?ref=${referral.referralCode}` : null;

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">ACCOUNT</div>
          <h1>Settings</h1>
          <p>Your profile, referral programme and recent account activity.</p>
        </div>
      </div>
      <div className="grid-2">
        <div className="panel">
          <div className="panel-heading"><div><h2>Profile</h2><p>Account details</p></div><Lock size={15} style={{ color: "#7d8b96" }} /></div>
          <div style={{ marginTop: 14 }}>
            <div className="kv"><span>Display name</span><b>{user?.display_name}</b></div>
            <div className="kv"><span>Email</span><b>{user?.email}</b></div>
            <div className="kv"><span>Role</span><b style={{ textTransform: "capitalize" }}>{user?.role}</b></div>
            <div className="kv"><span>Account status</span><b><Badge tone={user?.status === "active" ? "green" : "red"}>{user?.status}</Badge></b></div>
            <div className="kv"><span>Member since</span><b>{user ? fmtDateTime(user.created_at) : "—"}</b></div>
          </div>
          <div style={{ marginTop: 16 }}>
            <Button variant="outline" onClick={() => { logout(); window.location.href = "/login"; }}>Sign out</Button>
          </div>
        </div>

        <div className="panel">
          <div className="panel-heading"><div><h2>Referral programme</h2><p>Invite traders with your link</p></div></div>
          {loading ? <Spinner /> : referral?.referralCode ? (
            <div className="form-stack" style={{ marginTop: 14 }}>
              <div className="kv"><span>Your code</span><b>{referral.referralCode}</b></div>
              <div className="copy-row">
                <Input readOnly value={referralLink || ""} />
                <Button variant="outline" onClick={() => referralLink && navigator.clipboard.writeText(referralLink).then(() => toast("success", "Link copied"))}><Copy size={13} /> Copy</Button>
              </div>
              <div className="kv"><span>Referred users</span><b>{referral.referredCount}</b></div>
              <div className="kv"><span>Their approved deposits</span><b>${Number(referral.referredDeposits).toFixed(2)}</b></div>
            </div>
          ) : (
            <EmptyState title="No referral code" body="A referral code is generated when your account is created." />
          )}
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-heading"><div><h2>Recent notifications</h2><p>Order fills, funding updates and reviews</p></div></div>
        {notifications.length === 0 ? (
          <EmptyState title="No notifications" body="Activity on your account appears here." />
        ) : (
          <div style={{ marginTop: 8 }}>
            {notifications.map((n) => (
              <div key={n.id} className="kv" style={{ padding: "11px 0", borderBottom: "1px solid #1c2630", alignItems: "flex-start" }}>
                <span style={{ display: "grid", gap: 3 }}>
                  <b style={{ color: "#dbe3e9" }}>{n.title}</b>
                  <small style={{ fontSize: 10, color: "#8c9aa5", whiteSpace: "normal" }}>{n.body}</small>
                </span>
                <span style={{ fontSize: 9, color: "#6d7b86", flexShrink: 0 }}>{timeAgo(n.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
