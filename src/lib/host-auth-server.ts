import { createClient } from "@supabase/supabase-js";
import { projectConfig } from "./public-project";

export function hostAuthConfiguration(
  env: Record<string, string | undefined> = process.env,
) {
  const challengeRequired = Boolean(
    env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY,
  );
  return {
    challengeRequired,
    signupAvailable:
      challengeRequired &&
      env.HOST_REGISTRATION_ENABLED === "true" &&
      Boolean(env.SUPABASE_SERVICE_ROLE_KEY),
  };
}

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Host forms only. Participant anonymous Auth never calls this handler. */
export async function hostAuthentication(
  request: Request,
  env: Record<string, string | undefined> = process.env,
) {
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin)
    return reply({ error: "Open the host form on this website." }, 403);
  const config = hostAuthConfiguration(env);
  if (!config.challengeRequired)
    return reply({ error: "Host protection is not configured yet." }, 503);
  let input: Record<string, unknown>;
  try {
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: "Complete the host form." }, 400);
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 8192) {
        await reader.cancel();
        return reply({ error: "The form is too large." }, 413);
      }
      chunks.push(value);
    }
    input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!input || Array.isArray(input) || typeof input !== "object")
      throw Error();
  } catch {
    return reply({ error: "Complete the host form." }, 400);
  }
  const { mode, email, password, token, name } = input;
  if (
    typeof mode !== "string" ||
    !["login", "signup"].includes(mode) ||
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof password !== "string" ||
    password.length > 256 ||
    !password ||
    typeof token !== "string" ||
    !token ||
    token.length > 2048 ||
    (mode === "signup" &&
      (password.length < 12 ||
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 60))
  )
    return reply({ error: "Check the details in the host form." }, 400);
  if (mode === "signup" && !config.signupAvailable)
    return reply({ error: "Host registration is not open yet." }, 503);
  try {
    const verification = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: new URLSearchParams({
          secret: env.TURNSTILE_SECRET_KEY!,
          response: token,
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!verification.ok)
      return reply(
        { error: "Bot protection is unavailable. Try again shortly." },
        503,
      );
    const proof = await verification.json();
    if (
      proof.success !== true ||
      proof.hostname !== new URL(origin).hostname ||
      proof.action !== `host_${mode}`
    )
      return reply({ error: "Please complete the bot check again." }, 403);
    const connection = projectConfig({
      url: env.NEXT_PUBLIC_SUPABASE_URL,
      key: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      integrationKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
      legacyKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    });
    const options = {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    };
    const auth = createClient(connection.url, connection.key, options).auth;
    if (mode === "login") {
      const { data, error } = await auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.session)
        return reply(
          { error: "Could not sign in. Check your details and try again." },
          400,
        );
      return reply({
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        },
      });
    }
    const { data, error } = await auth.signUp({
      email,
      password,
      options: { data: { name: String(name).trim() }, emailRedirectTo: origin },
    });
    if (error)
      return reply(
        { error: "Could not create the account. Please try again shortly." },
        400,
      );
    if (data.session)
      return reply(
        { error: "Host registration needs email confirmation enabled." },
        503,
      );
    // Existing confirmed emails receive the same generic response. Never mark an
    // obfuscated signup response or user-editable metadata as host approval.
    if (data.user?.identities?.length) {
      const admin = createClient(
        connection.url,
        env.SUPABASE_SERVICE_ROLE_KEY!,
        options,
      ).auth.admin;
      const result = await admin.updateUserById(data.user.id, {
        app_metadata: { host_registration_verified: true },
      });
      if (result.error)
        return reply(
          { error: "Could not finish registration. Please retry." },
          502,
        );
    }
    return reply({ confirmationSent: true });
  } catch {
    return reply(
      {
        error: "Host authentication is unavailable. Please try again shortly.",
      },
      503,
    );
  }
}
