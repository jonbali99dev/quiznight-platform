"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { stagger, tastingPollMs, wakeDelay } from "./request-timing";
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
          // A remount or event change may finish authentication for an obsolete
          // request. Stop before issuing a second form read for that generation.
          if (epoch !== generation.current) return;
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
  const refresh = useCallback(
    async (full = true) => {
      if (pending.current) await pending.current;
      await request(full);
    },
    [request],
  );
  useEffect(() => {
    generation.current++;
    snapshot.current = null;
    pending.current = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped) return;
      if (navigator.onLine && !document.hidden) await request();
      if (stopped) return;
      const s = snapshot.current;
      const interval = tastingPollMs(role, s?.status);
      if (interval === null && !failures.current) return;
      const delay = document.hidden
        ? 30000
        : failures.current
          ? Math.min(30000, 3000 * 2 ** failures.current)
          : interval!;
      timer = setTimeout(tick, stagger(delay));
    };
    void tick();
    let waking: ReturnType<typeof setTimeout>;
    const wake = () => {
      if (!document.hidden && navigator.onLine) {
        clearTimeout(timer);
        clearTimeout(waking);
        waking = setTimeout(() => {
          if (stopped) return;
          void request(true).then(() => {
            if (!stopped) {
              clearTimeout(timer);
              const interval = tastingPollMs(role, snapshot.current?.status);
              if (interval !== null || failures.current)
                timer = setTimeout(tick, stagger(interval || 15000));
            }
          });
        }, wakeDelay(role));
      }
    };
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      generation.current++;
      clearTimeout(timer);
      clearTimeout(waking);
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
      () => {
        if (!document.hidden) void refresh();
      },
      Math.max(0, Date.parse(deadline) - Date.parse(serverTime)) +
        50 +
        (role === "player" ? Math.round(Math.random() * 300) : 0),
    );
    return () => clearTimeout(timer);
  }, [deadline, serverTime, refresh, role]);
  return { state, error, refresh };
}
