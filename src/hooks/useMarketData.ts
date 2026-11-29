import { useEffect, useState } from "react";
import { API_BASE, api, type MarketStatus, type Quote } from "../api";

let cache: Quote[] = [];
let statusCache: MarketStatus | null = null;
const listeners = new Set<() => void>();
let started = false;
let socket: WebSocket | undefined;
let retry: number | undefined;

function emit() {
  for (const l of listeners) l();
}

function connectSocket() {
  const base = API_BASE || window.location.origin;
  const url = base.replace(/^http/, "ws") + "/v1/market/stream";
  try {
    socket = new WebSocket(url);
    socket.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === "quote") {
          cache = [msg.data, ...cache.filter((q) => q.symbol !== msg.data.symbol)];
          emit();
        }
      } catch {
        /* ignore malformed frames */
      }
    };
    socket.onclose = () => {
      if (retry) window.clearTimeout(retry);
      retry = window.setTimeout(connectSocket, 4000);
    };
    socket.onerror = () => socket?.close();
  } catch {
    /* ignore */
  }
}

async function load() {
  try {
    const data = await api<{ provider: MarketStatus; quotes: Quote[] }>("/v1/market/quotes");
    cache = data.quotes;
    statusCache = data.provider;
    emit();
  } catch {
    statusCache = null;
    emit();
  }
}

function start() {
  if (started) return;
  started = true;
  void load();
  connectSocket();
  window.setInterval(load, 30000);
}

export function useMarketData() {
  const [, force] = useState(0);
  useEffect(() => {
    start();
    const listener = () => force((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return { quotes: cache, status: statusCache, connected: Boolean(statusCache?.connected) };
}
