"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { client } from "@/lib/supabase";
import { Notice } from "./ui";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export function Login({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [protection, setProtection] = useState<{
    challengeRequired: boolean;
    signupAvailable: boolean;
  } | null>(null);
  useEffect(() => {
    let active = true;
    void fetch("/api/host-auth", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((config) => {
        if (active) setProtection(config);
      })
      .catch(() => {
        if (active)
          setError("Could not load sign-in settings. Refresh and try again.");
      });
    return () => {
      active = false;
    };
  }, []);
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
            if (!protection) throw Error("Sign-in settings are still loading.");
            if (protection.challengeRequired || creating) {
              const response = await fetch("/api/host-auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  mode: creating ? "signup" : "login",
                  email,
                  password,
                  name: name.trim(),
                  token: captchaToken,
                }),
              });
              const result = await response.json();
              if (!response.ok)
                throw Error(result.error || "Could not finish authentication.");
              if (creating) setSent(true);
              else {
                const { error } = await client().auth.setSession(
                  result.session,
                );
                if (error) throw error;
                await onSuccess();
              }
              return;
            }
            const { error } = await client().auth.signInWithPassword({
              email,
              password,
            });
            if (error) throw error;
            await onSuccess();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            if (creating || protection?.challengeRequired) {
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
          ? "Create a host account. Confirm your email before signing in."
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
      {creating && !protection?.signupAvailable && (
        <Notice>
          Host registration is being set up. Existing hosts can still sign in.
        </Notice>
      )}
      {protection?.challengeRequired && turnstileSiteKey && (
        <Turnstile
          key={creating ? "signup" : "login"}
          ref={challenge}
          siteKey={turnstileSiteKey}
          options={{ action: creating ? "host_signup" : "host_login" }}
          onSuccess={setCaptchaToken}
          onExpire={() => setCaptchaToken("")}
          onError={() => setCaptchaToken("")}
        />
      )}
      {error && <Notice>{error}</Notice>}
      <button
        className="button primary"
        disabled={
          busy ||
          !protection ||
          (creating && !protection.signupAvailable) ||
          (protection.challengeRequired && !captchaToken)
        }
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
      {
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
            : "Create a host account"}
        </button>
      }
      {!creating && (
        <a className="text-button" href="/reset-password">
          Forgot password?
        </a>
      )}
    </form>
  );
}
