"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, client } from "./supabase";
import type { SessionState } from "./model";
export function useSession(
  id: string,
  role: "host" | "player" | "display",
  token?: string,
) {
  const [state, setState] = useState<SessionState | null>(null);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const busy = useRef(false);
  const refresh = useCallback(async () => {
    if (!id || busy.current) return;
    busy.current = true;
    try {
      const s = await api<SessionState>("state", { id, token }, role);
      setState(s);
      setError("");
      setConnected(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to reconnect");
      setConnected(false);
    } finally {
      busy.current = false;
    }
  }, [id, role, token]);
  useEffect(() => {
    void refresh();
    const interval = setInterval(
      () => void refresh(),
      role === "host" ? 2000 : 2500,
    );
    const wake = () => void refresh();
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    let dispose = () => {};
    if (role !== "display") {
      try {
        const c = client(role);
        const channel = c
          .channel(`quiz:${id}`, { config: { private: true } })
          .on("broadcast", { event: "changed" }, wake)
          .subscribe();
        dispose = () => {
          void c.removeChannel(channel);
        };
      } catch {}
    }
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      dispose();
    };
  }, [id, role, refresh]);
  const transitionAt =
    state?.phase === "countdown"
      ? state.openedAt
      : state?.phase === "revealing"
        ? state.revealAt
        : null;
  const serverTime = state?.serverTime;
  useEffect(() => {
    if (!transitionAt || !serverTime) return;
    const delay = Math.max(
      0,
      Date.parse(transitionAt) - Date.parse(serverTime),
    );
    const timer = setTimeout(() => void refresh(), delay + 30);
    return () => clearTimeout(timer);
  }, [transitionAt, serverTime, refresh]);
  return { state, error, connected, refresh };
}
