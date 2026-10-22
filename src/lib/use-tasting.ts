"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ensurePlayer } from "./supabase";
import type { TastingState } from "./tasting";
export function useTasting(
  payload: { id?: string; code?: string; token?: string },
  role: "host" | "player" | "display",
) {
  const [state, setState] = useState<TastingState | null>(null),
    [error, setError] = useState("");
  const snapshot = useRef<TastingState | null>(null),
    pending = useRef<Promise<void> | null>(null),
    generation = useRef(0),
    failures = useRef(0);
  const { id, code, token } = payload;
  const request = useCallback(
    (full = false): Promise<void> => {
      if (pending.current) return pending.current;
      const epoch = generation.current;
      const run = async () => {
        try {
          if (role !== "host") await ensurePlayer(role);
          const previous = snapshot.current;
          let next = await api<Partial<TastingState> & { submitted?: boolean }>(
            full || !previous ? "tasting_state" : "tasting_pulse",
            { id, code, ...(token ? { token } : {}) },
            role,
          );
          if (
            previous &&
            !next.config &&
            (next.status !== previous.status ||
              next.revision !== previous.revision ||
              next.submitted !== Boolean(previous.entry?.submittedAt) ||
              (role === "host" &&
                (next.entryCount !== previous.entryCount ||
                  next.submittedCount !== previous.submittedCount)))
          )
            next = await api<TastingState>(
              "tasting_state",
              { id, code, ...(token ? { token } : {}) },
              role,
            );
          if (epoch !== generation.current) return;
          const merged = { ...previous, ...next } as TastingState;
          snapshot.current = merged;
          setState(merged);
          setError("");
          failures.current = 0;
        } catch (e) {
          if (epoch === generation.current) {
            setError((e as Error).message);
            failures.current++;
          }
        }
      };
      const promise = run().finally(() => {
        if (pending.current === promise) pending.current = null;
      });
      pending.current = promise;
      return promise;
    },
    [id, code, token, role],
  );
  const refresh = useCallback(async () => {
    if (pending.current) await pending.current;
    await request(true);
  }, [request]);
  useEffect(() => {
    generation.current++;
    snapshot.current = null;
    pending.current = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped) return;
      if (navigator.onLine) await request();
      if (stopped) return;
      const s = snapshot.current;
      const delay = document.hidden
        ? 30000
        : failures.current
          ? Math.min(30000, 3000 * 2 ** failures.current)
          : role === "host" || role === "display" || s?.status === "draft"
            ? 5000
            : s?.status === "revealed"
              ? 60000
              : 15000;
      timer = setTimeout(tick, delay);
    };
    void tick();
    const wake = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        void request(true).then(() => {
          if (!stopped) {
            clearTimeout(timer);
            timer = setTimeout(tick, 5000);
          }
        });
      }
    };
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      generation.current++;
      clearTimeout(timer);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [request, role]);
  const deadline = state?.status === "open" ? state.deadline : null,
    serverTime = state?.serverTime;
  useEffect(() => {
    if (!deadline || !serverTime) return;
    const timer = setTimeout(
      () => void refresh(),
      Math.max(0, Date.parse(deadline) - Date.parse(serverTime)) + 50,
    );
    return () => clearTimeout(timer);
  }, [deadline, serverTime, refresh]);
  return { state, error, refresh };
}
