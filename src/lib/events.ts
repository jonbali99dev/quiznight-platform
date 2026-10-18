import type { Deck, SessionSummary } from "./model";
import type { TastingSetupSummary, TastingSummary } from "./tasting";
export type EventType = "quiz" | "match" | "identify";
export const eventTypeLabels: Record<EventType, string> = {
  quiz: "Presentation quiz",
  match: "Coffee matching",
  identify: "Processing identification",
};
export type EventLibrary = {
  decks: Deck[];
  sessions: SessionSummary[];
  tastings?: TastingSetupSummary[];
  tastingRuns?: TastingSummary[];
};
export type HostedEvent = {
  id: string;
  title: string;
  code: string;
  type: EventType;
  status: "live" | "completed";
  phase: string;
  createdAt: string;
  href: string;
};
export function hostedEvents(
  library: Pick<EventLibrary, "sessions" | "tastingRuns">,
): HostedEvent[] {
  return [
    ...library.sessions.map((s) => ({
      id: s.id,
      title: s.title,
      code: s.code,
      type: "quiz" as const,
      status:
        s.status === "finished" ? ("completed" as const) : ("live" as const),
      phase: s.status,
      createdAt: s.created_at,
      href: `/host/${s.id}`,
    })),
    ...(library.tastingRuns || []).map((s) => ({
      id: s.id,
      title: s.title,
      code: s.code,
      type: s.mode,
      status:
        s.status === "revealed" ? ("completed" as const) : ("live" as const),
      phase: s.status,
      createdAt: s.created_at,
      href: `/tastings/${s.id}`,
    })),
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
export function eventDate(value: string) {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
