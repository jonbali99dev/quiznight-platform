"use client";
import { useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { client } from "@/lib/supabase";
import { Notice } from "./ui";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export function Login({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const challenge = useRef<TurnstileInstance>(undefined);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [creating, setCreating] = useState(false),
    [captchaToken, setCaptchaToken] = useState(""),
    [sent, setSent] = useState(false),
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
            const { data, error } = creating
              ? await client().auth.signUp({
                  email,
                  password,
                  options: {
                    data: { name: name.trim() },
                    captchaToken,
                    emailRedirectTo: window.location.origin,
                  },
                })
              : await client().auth.signInWithPassword({ email, password });
            if (error) throw error;
            if (creating) {
              if (data.session) {
                await client().auth.signOut();
                throw new Error(
                  "Email confirmation must be enabled in Supabase Auth before studio registration can open.",
                );
              }
              setSent(true);
            } else await onSuccess();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            if (creating) {
              challenge.current?.reset();
              setCaptchaToken("");
            }
            setBusy(false);
          }
        })();
      }}
    >
      <p className="muted">
        {creating
          ? "Create a studio account. Confirm your email before signing in."
          : "Your private studio. Competitors join separately by event code."}
      </p>
      {sent && (
        <Notice>
          Check your email for a confirmation link, then sign in here.
        </Notice>
      )}
      {creating && (
        <label>
          Name
          <input
            required
            maxLength={60}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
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
          autoComplete={creating ? "new-password" : "current-password"}
          minLength={creating ? 12 : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {creating && turnstileSiteKey && (
        <Turnstile
          ref={challenge}
          siteKey={turnstileSiteKey}
          onSuccess={setCaptchaToken}
          onExpire={() => setCaptchaToken("")}
          onError={() => setCaptchaToken("")}
        />
      )}
      {error && <Notice>{error}</Notice>}
      <button
        className="button primary"
        disabled={busy || (creating && !captchaToken)}
      >
        {busy
          ? creating
            ? "Creating…"
            : "Signing in…"
          : creating
            ? "Create account"
            : "Sign in"}
        <ArrowRight size={18} />
      </button>
      {turnstileSiteKey && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setCreating(!creating);
            setError("");
            setSent(false);
            setCaptchaToken("");
          }}
        >
          {creating
            ? "Already have an account? Sign in"
            : "Create a studio account"}
        </button>
      )}
      {!creating && (
        <a className="text-button" href="/reset-password">
          Forgot password?
        </a>
      )}
    </form>
  );
}
