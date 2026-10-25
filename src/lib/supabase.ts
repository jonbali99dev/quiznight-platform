"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { projectConfig } from "./public-project";
const connection = projectConfig({
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  integrationKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
  legacyKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
});
export const configured = connection.configured;
const clients: Record<string, SupabaseClient> = {};
let recovery: SupabaseClient | undefined;
// Recovery credentials belong to this tab, never the persistent host/player sessions.
export function recoveryClient() {
  if (!configured)
    throw new Error(
      "Connect this app to Supabase before resetting a password.",
    );
  return (recovery ??= createClient(connection.url, connection.key, {
    auth: {
      storageKey: "slurpsup-recovery",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }));
}
export function client(role: "host" | "player" | "display" = "host") {
  if (!configured)
    throw new Error(
      "Connect this app to Supabase to save decks and run live events.",
    );
  return (clients[role] ??= createClient(connection.url, connection.key, {
    auth: {
      storageKey: `slurpsup-${role}`,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: role === "host",
    },
  }));
}
export async function api<T>(
  action: string,
  payload: Record<string, unknown> = {},
  role: "host" | "player" | "display" = "host",
): Promise<T> {
  const { data, error } = await client(role)
    .rpc("quiz_api", { action, payload })
    .abortSignal(AbortSignal.timeout(12000));
  if (error) throw new Error(error.message);
  return data as T;
}
const playerSignIns = new Map<string, Promise<void>>();
const signInCooldowns = new Map<string, { until: number; message: string }>();
export function ensurePlayer(
  role: "player" | "display" = "player",
): Promise<void> {
  const pending = playerSignIns.get(role);
  if (pending) return pending;
  const operation = async () => {
    const c = client(role);
    const { data, error: sessionError } = await c.auth.getSession();
    if (sessionError)
      throw new Error(`Unable to restore your login: ${sessionError.message}`);
    if (data.session) return;
    const cooldown = signInCooldowns.get(role);
    if (cooldown && cooldown.until > Date.now())
      throw new Error(cooldown.message);
    const { error } = await c.auth.signInAnonymously();
    if (!error) {
      signInCooldowns.delete(role);
      return;
    }
    const message =
      error.status === 429
        ? "This network has reached its sign-in limit. Wait a minute and try again, or tell the host."
        : `Unable to join: ${error.message}`;
    if (error.status === 429)
      signInCooldowns.set(role, { until: Date.now() + 60000, message });
    throw new Error(message);
  };
  const promise = operation().finally(() => {
    if (playerSignIns.get(role) === promise) playerSignIns.delete(role);
  });
  playerSignIns.set(role, promise);
  return promise;
}
