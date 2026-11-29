import type { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { X } from "lucide-react";
import { useToasts } from "../lib/store";

export function cls(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "subtle" | "danger" | "ghost"; size?: "md" | "sm"; block?: boolean; busy?: boolean };

export function Button({ variant = "primary", size = "md", block, busy, className, children, disabled, ...rest }: BtnProps) {
  const base = variant === "primary" ? "primary-btn" : variant === "outline" ? "outline-btn" : variant === "subtle" ? "subtle-btn" : variant === "danger" ? "btn-danger" : "btn-ghost";
  return (
    <button className={cls(base, size === "sm" && "btn-sm", block && "btn-block", className)} disabled={disabled || busy} {...rest}>
      {busy ? <span className="spinner" style={{ width: 13, height: 13, borderWidth: 2 }} /> : null}
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      {label ? <span>{label}{hint ? <em className="hint"> {hint}</em> : null}</span> : null}
      {children}
    </label>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cls("input", props.className)} />;
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cls("input", props.className)} />;
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cls("input", props.className)} />;
}

export function Badge({ tone = "muted", children }: { tone?: "green" | "red" | "amber" | "blue" | "muted"; children: ReactNode }) {
  return <span className={cls("badge", `badge-${tone}`)}>{children}</span>;
}

export function statusTone(status: string): "green" | "red" | "amber" | "blue" | "muted" {
  if (["approved", "filled", "active", "open", "completed"].includes(status)) return "green";
  if (["rejected", "cancelled", "suspended", "failed"].includes(status)) return "red";
  if (["pending", "needs_information", "processing"].includes(status)) return "amber";
  if (["closed", "resolved", "paused"].includes(status)) return "muted";
  return "blue";
}

export function Spinner() {
  return <div className="spinner center" />;
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="empty-state mini">
      {icon ? <div className="empty-icon">{icon}</div> : null}
      <strong>{title}</strong>
      {body ? <span>{body}</span> : null}
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children, width }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: number }) {
  if (!open) return null;
  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" style={width ? { width: "min(100%, " + width + "px)" } : undefined}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Tabs({ tabs, active, onChange }: { tabs: { id: string; label: ReactNode }[]; active: string; onChange: (id: string) => void }) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <button key={t.id} className={cls("tab", active === t.id && "active")} onClick={() => onChange(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}

export function Toasts() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={cls("toast", t.kind === "error" && "error", t.kind === "info" && "info")}>
          <div style={{ flex: 1 }}>
            <strong>{t.title}</strong>
            {t.body ? <span>{t.body}</span> : null}
          </div>
          <button className="icon-btn" onClick={() => dismiss(t.id)}><X size={13} /></button>
        </div>
      ))}
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  return (
    <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(text).then(() => undefined)}>
      {label}
    </Button>
  );
}

export function Sparkline({ data, width = 120, height = 34, tone }: { data: number[]; width?: number; height?: number; tone?: "up" | "down" | "auto" }) {
  if (!data || data.length < 2) return <div style={{ width, height }} />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const points = data.map((v, i) => `${(i / (data.length - 1)) * width},${height - ((v - min) / range) * (height - 4) - 2}`).join(" ");
  const positive = tone === "up" || (tone !== "down" && data[data.length - 1] >= data[0]);
  return (
    <svg width={width} height={height}>
      <polyline points={points} fill="none" stroke={positive ? "#a9db70" : "#e58b82"} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
