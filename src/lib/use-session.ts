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
  const snapshot = useRef<SessionState | null>(null);
  const busy = useRef<Promise<void> | null>(null);
  const generation = useRef(0);
  const failures = useRef(0);
  const request = useCallback(
    (full: boolean): Promise<void> => {
      if (!id) return Promise.resolve();
      if (busy.current) return busy.current;
      const epoch = generation.current;
      const operation = async () => {
        try {
          const previous = snapshot.current;
          let next: Partial<SessionState>;
          // Old deployments remain usable during the additive backend rollout.
          if (
            full ||
            !previous ||
            !previous.autoFlow ||
            previous.slide.kind === "preference"
          ) {
            next = await api<SessionState>(
              "state",
              { id, token, compact: Boolean(previous?.slides) },
              role,
            );
          } else {
            next = await api<Partial<SessionState>>(
              "pulse",
              { id, token },
              role,
            );
            if (
              next.index !== previous.index ||
              next.attempt !== previous.attempt ||
              next.phase !== previous.phase ||
              (role === "host" &&
                next.roundRevision !== previous.roundRevision) ||
              (next.status !== undefined && next.status !== previous.status) ||
              (role === "host" &&
                (next.answeredCount !== previous.answeredCount ||
                  next.entryCount !== previous.entryCount))
            ) {
              next = await api<SessionState>(
                "state",
                { id, token, compact: Boolean(previous.slides) },
                role,
              );
            }
          }
          if (epoch !== generation.current) return;
          const merged = { ...previous, ...next } as SessionState;
          snapshot.current = merged;
          setState(merged);
          setError("");
          setConnected(true);
          failures.current = 0;
        } catch (e) {
          if (epoch !== generation.current) return;
          failures.current++;
          setError(e instanceof Error ? e.message : "Unable to reconnect");
          setConnected(false);
        }
      };
      const promise = operation().finally(() => {
        if (busy.current === promise) busy.current = null;
      });
      busy.current = promise;
      return promise;
    },
    [id, role, token],
  );
  const refresh = useCallback(() => request(true), [request]);
  useEffect(() => {
    generation.current++;
    snapshot.current = null;
    busy.current = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped) return;
      if (navigator.onLine) await request(false);
      if (stopped) return;
      const s = snapshot.current;
      const active =
        s &&
        ["answering", "countdown", "celebrating", "revealing"].includes(
          s.phase,
        );
      const delay = document.hidden
        ? 15000
        : failures.current
          ? Math.min(15000, 1000 * 2 ** failures.current)
          : active && s.autoFlow
            ? 1000
            : s?.status === "finished"
              ? 15000
              : role === "host"
                ? 2000
                : 2500;
      timer = setTimeout(tick, delay);
    };
    void tick();
    const wake = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        void request(true).then(() => {
          if (!stopped) {
            clearTimeout(timer);
            timer = setTimeout(tick, 1000);
          }
        });
      }
    };
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    let dispose = () => {};
    if (role !== "display") {
      const c = client(role);
      const channel = c
        .channel(`quiz:${id}`, { config: { private: true } })
        .on("broadcast", { event: "changed" }, wake)
        .subscribe();
      dispose = () => {
        void c.removeChannel(channel);
      };
    }
    return () => {
      stopped = true;
      generation.current++;
      clearTimeout(timer);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", wake);
      dispose();
    };
  }, [id, role, request]);
  const transitionAt =
    state?.transitionAt ??
    (state?.phase === "countdown"
      ? state.openedAt
      : state?.phase === "revealing"
        ? state.revealAt
        : state?.phase === "answering"
          ? state.deadline
          : null);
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
