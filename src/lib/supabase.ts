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
      detectSessionInUrl: false,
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
export async function ensurePlayer(role: "player" | "display" = "player") {
  const c = client(role);
  const { data } = await c.auth.getSession();
  if (!data.session) {
    const { error } = await c.auth.signInAnonymously();
    if (error)
      throw new Error(
        `Unable to join: ${error.message}. The host may need to enable anonymous sign-ins.`,
      );
  }
}
