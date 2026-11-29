import { useCallback, useEffect, useState } from "react";
import { get, type Account, type AccountSummary } from "../api";

const SELECTED_KEY = "tpfx_account";

export function useAccounts() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      const list = await get<Account[]>("/v1/accounts");
      setAccounts(list);
      if (list.length && !list.some((a) => a.id === localStorage.getItem(SELECTED_KEY))) {
        localStorage.setItem(SELECTED_KEY, list[0].id);
      }
    } catch {
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const handler = () => void refresh();
    window.addEventListener("tpfx:account-change", handler);
    return () => window.removeEventListener("tpfx:account-change", handler);
  }, [refresh]);
  const selected = accounts.find((a) => a.id === localStorage.getItem(SELECTED_KEY)) || accounts[0] || null;
  return { accounts, selected, loading, refresh };
}

export function useAccountSummary(accountId: string | null | undefined, pollMs = 5000) {
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (!accountId) return;
    try {
      const data = await get<AccountSummary>(`/v1/accounts/${accountId}/summary`);
      setSummary(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load account");
    }
  }, [accountId]);
  useEffect(() => {
    setSummary(null);
    void refresh();
    if (!pollMs) return;
    const t = setInterval(() => void refresh(), pollMs);
    return () => clearInterval(t);
  }, [accountId, refresh, pollMs]);
  return { summary, error, refresh };
}
