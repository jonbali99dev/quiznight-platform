"use client";
import { useEffect, useRef, useState } from "react";
import { client, recoveryClient } from "@/lib/supabase";
import { Brand, Notice } from "./ui";

type Recovery = { userId: string | null; invalid: boolean };
async function openRecovery(): Promise<Recovery> {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  // Remove credentials before doing any async work or rendering the form.
  window.history.replaceState(null, "", window.location.pathname);
  if (fragment.has("error")) return { userId: null, invalid: true };
  const access_token = fragment.get("access_token"),
    refresh_token = fragment.get("refresh_token");
  if (!access_token && !refresh_token)
    return { userId: null, invalid: fragment.get("type") === "recovery" };
  if (!access_token || !refresh_token || fragment.get("type") !== "recovery")
    return { userId: null, invalid: true };
  const { data, error } = await recoveryClient().auth.setSession({
    access_token,
    refresh_token,
  });
  if (error || !data.user || data.user.is_anonymous)
    return { userId: null, invalid: true };
  return { userId: data.user.id, invalid: false };
}
export function PasswordRecovery() {
  const [phase, setPhase] = useState<"loading" | "request" | "ready" | "done">(
      "loading",
    ),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const initial = useRef<Promise<Recovery> | null>(null),
    userId = useRef<string | null>(null),
    sending = useRef(false);
  const ending = useRef<{ access_token: string; refresh_token: string } | null>(
    null,
  );
  useEffect(() => {
    // Strict Mode may attach the effect twice; consume/refresh the link only once.
    initial.current ??= openRecovery();
    let active = true;
    // Opening a newer email in this same tab can change only the fragment.
    // Start a fresh, isolated recovery flow rather than retaining the old identity.
    const freshLink = () => {
      if (window.location.hash) window.location.reload();
    };
    window.addEventListener("hashchange", freshLink);
    void initial.current
      .then((result) => {
        if (!active) return;
        userId.current = result.userId;
        setPhase(result.userId ? "ready" : "request");
        if (result.invalid)
          setError(
            "This recovery link has expired or is incomplete. Request a new link below.",
          );
      })
      .catch(() => {
        if (active) {
          setPhase("request");
          setError(
            "Couldn’t verify this recovery link. Request a new one below.",
          );
        }
      });
    return () => {
      active = false;
      window.removeEventListener("hashchange", freshLink);
    };
  }, []);
  async function sendLink() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { error } = await recoveryClient().auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: `${window.location.origin}/reset-password` },
      );
      if (error) throw error;
      setMessage(
        "If this email has an account, a reset link is on its way. Open the newest email to continue.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  async function signOutSessions() {
    const auth = recoveryClient().auth;
    const { data: current } = await auth.getSession();
    if (current.session)
      ending.current = {
        access_token: current.session.access_token,
        refresh_token: current.session.refresh_token,
      };
    // Supabase clears local credentials even when its logout request fails.
    // Keep a tab-only copy until global revocation succeeds so Retry really retries.
    if (!current.session && ending.current) {
      const { error } = await auth.setSession(ending.current);
      if (error) throw error;
    }
    const { error } = await auth.signOut({ scope: "global" });
    if (error) throw error;
    ending.current = null;
    const host = client(),
      { data } = await host.auth.getSession();
    if (data.session?.user.id === userId.current)
      await host.auth.signOut({ scope: "local" });
  }
  async function updatePassword() {
    if (sending.current) return;
    if (password !== confirm) {
      setError("The passwords don’t match.");
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const { error } = await recoveryClient().auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      setConfirm("");
      try {
        await signOutSessions();
      } catch {
        setError(
          "Password updated, but existing sessions could not be signed out. Use the button below to retry.",
        );
      }
      setPhase("done");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="phone-shell">
      <Brand linked={false} />
      <section className="tasting-panel">
        <h1>
          {phase === "done"
            ? "Password updated"
            : phase === "ready"
              ? "Choose a new password"
              : "Reset password"}
        </h1>
        {phase === "loading" ? (
          <p role="status">Checking recovery link…</p>
        ) : phase === "done" ? (
          <div className="stack">
            <p>Sign in to Studio with your new password.</p>
            {error && (
              <>
                <Notice>{error}</Notice>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await signOutSessions();
                      setError("");
                    } catch {
                      setError(
                        "Couldn’t sign out existing sessions. Please try again.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Sign out existing sessions
                </button>
              </>
            )}
            <a className="button primary" href="/">
              Back to Studio
            </a>
          </div>
        ) : (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void (phase === "ready" ? updatePassword() : sendLink());
            }}
          >
            {phase === "ready" ? (
              <>
                <label>
                  New password
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <p className="small muted">Use at least 8 characters.</p>
                <label>
                  Confirm new password
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <label>
                Email
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            )}
            {error && <Notice>{error}</Notice>}
            {message && <Notice>{message}</Notice>}
            <button className="button primary" disabled={busy}>
              {busy
                ? "Please wait…"
                : phase === "ready"
                  ? "Save new password"
                  : "Send reset link"}
            </button>
            <a className="text-button" href="/">
              Back to Studio
            </a>
          </form>
        )}
      </section>
    </main>
  );
}
