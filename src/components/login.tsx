"use client";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { client } from "@/lib/supabase";
import { Notice } from "./ui";
export function Login({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        void (async () => {
          try {
            const { error } = await client().auth.signInWithPassword({
              email,
              password,
            });
            if (error) throw error;
            await onSuccess();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        })();
      }}
    >
      <p className="muted">
        Your private studio. Competitors join separately by event code.
      </p>
      <label>
        Email
        <input
          type="email"
          required
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label>
        Password
        <input
          required
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && <Notice>{error}</Notice>}
      <button className="button primary" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
        <ArrowRight size={18} />
      </button>
      <a className="text-button" href="/reset-password">
        Forgot password?
      </a>
    </form>
  );
}
