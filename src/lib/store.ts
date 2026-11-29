import { create } from "zustand";
import { api, get, setToken, getToken, type Me } from "../api";

interface AuthState {
  user: Me | null;
  ready: boolean;
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string, ref?: string) => Promise<void>;
  logout: () => void;
  setUser: (user: Me | null) => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  ready: false,
  init: async () => {
    if (!getToken()) {
      set({ ready: true });
      return;
    }
    try {
      const me = await get<Me>("/v1/me");
      set({ user: me, ready: true });
    } catch {
      setToken(null);
      set({ user: null, ready: true });
    }
  },
  login: async (email, password) => {
    const d = await api<{ user: Me; token: string }>("/v1/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    setToken(d.token);
    const me = await get<Me>("/v1/me").catch(() => null);
    set({ user: me || ({ ...d.user, status: "active", created_at: new Date().toISOString() } as Me) });
  },
  register: async (email, password, displayName, ref) => {
    const d = await api<{ user: Me; token: string }>("/v1/auth/register", { method: "POST", body: JSON.stringify({ email, password, displayName, ref: ref || undefined }) });
    setToken(d.token);
    const me = await get<Me>("/v1/me").catch(() => null);
    set({ user: me || ({ ...d.user, status: "active", created_at: new Date().toISOString() } as Me) });
  },
  logout: () => {
    setToken(null);
    set({ user: null });
  },
  setUser: (user) => set({ user }),
}));

window.addEventListener("tpfx:unauthorized", () => {
  useAuth.setState({ user: null });
});

// ------------------------------------------------------------------ toasts
export interface Toast {
  id: number;
  kind: "success" | "error" | "info";
  title: string;
  body?: string;
}
interface ToastState {
  toasts: Toast[];
  push: (kind: Toast["kind"], title: string, body?: string) => void;
  dismiss: (id: number) => void;
}
let seq = 1;
export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (kind, title, body) => {
    const id = seq++;
    set((s) => ({ toasts: [...s.toasts, { id, kind, title, body }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === "error" ? 7000 : 4500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = (kind: Toast["kind"], title: string, body?: string) => useToasts.getState().push(kind, title, body);
