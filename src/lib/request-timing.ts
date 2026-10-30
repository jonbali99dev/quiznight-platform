export type ClientRole = "host" | "player" | "display";
/** Desynchronise clocks across phones; durations and points still use server time. */
export function stagger(ms: number, random = Math.random()) {
  return Math.round(ms * (0.8 + Math.max(0, Math.min(1, random)) * 0.4));
}
export function tastingPollMs(
  role: ClientRole,
  status?: string,
): number | null {
  if (role === "display" && status === "revealed") return 1000;
  if (role !== "player") return 5000;
  if (status === "revealed") return null; // Published results are immutable on phones.
  return status === "draft" ? 10000 : 15000;
}
export function quizPollMs(
  role: ClientRole,
  active: boolean,
  finished: boolean,
  realtime: boolean,
) {
  if (finished) return 30000;
  if (role === "player") return realtime ? 5000 : 2500;
  return active ? 1000 : role === "host" ? 2000 : 2500;
}
export function wakeDelay(role: ClientRole) {
  return role === "player" ? 100 + Math.round(Math.random() * 400) : 50;
}
