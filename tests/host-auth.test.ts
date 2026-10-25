import { afterEach, expect, it, vi } from "vitest";
const sdk = vi.hoisted(() => ({
  login: vi.fn(),
  signup: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: sdk.login,
      signUp: sdk.signup,
      admin: { updateUserById: sdk.update },
    },
  }),
}));
import {
  hostAuthentication,
  hostAuthConfiguration,
} from "../src/lib/host-auth-server";
const env = {
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "test-site",
  TURNSTILE_SECRET_KEY: "test-secret",
  SUPABASE_SERVICE_ROLE_KEY: "test-server-key",
  HOST_REGISTRATION_ENABLED: "true",
};
const body = {
  mode: "signup",
  email: "host@example.test",
  password: "long-test-password",
  token: "test-challenge",
  name: "Host",
};
function request(fields = {}, origin = "https://studio.example.test") {
  return new Request("https://studio.example.test/api/host-auth", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, ...fields }),
  });
}
function proof(fields = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        success: true,
        hostname: "studio.example.test",
        action: "host_signup",
        ...fields,
      }),
    ),
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("keeps signup closed without all server settings and an explicit switch", () => {
  expect(hostAuthConfiguration({})).toEqual({
    challengeRequired: false,
    signupAvailable: false,
  });
  expect(
    hostAuthConfiguration({ ...env, HOST_REGISTRATION_ENABLED: "false" })
      .signupAvailable,
  ).toBe(false);
  expect(
    hostAuthConfiguration({ ...env, SUPABASE_SERVICE_ROLE_KEY: "" })
      .signupAvailable,
  ).toBe(false);
  expect(hostAuthConfiguration(env).signupAvailable).toBe(true);
});
it("rejects cross-origin, malformed and oversized requests without calling Auth", async () => {
  expect(
    (await hostAuthentication(request({}, "https://other.example.test"), env))
      .status,
  ).toBe(403);
  expect((await hostAuthentication(request({ token: "" }), env)).status).toBe(
    400,
  );
  expect(
    (await hostAuthentication(request({ huge: "x".repeat(9000) }), env)).status,
  ).toBe(413);
  expect(
    (await hostAuthentication(request({ mode: ["signup"] }), env)).status,
  ).toBe(400);
  expect(sdk.signup).not.toHaveBeenCalled();
});
it.each([
  { success: false },
  { hostname: "wrong.example.test" },
  { action: "host_login" },
])("rejects invalid or misbound challenge %s", async (fields) => {
  proof(fields);
  expect((await hostAuthentication(request(), env)).status).toBe(403);
  expect(sdk.signup).not.toHaveBeenCalled();
  expect(sdk.update).not.toHaveBeenCalled();
});
it("marks only a verified server signup in protected app metadata", async () => {
  proof();
  sdk.signup.mockResolvedValue({
    data: { session: null, user: { id: "new-host", identities: [{}] } },
    error: null,
  });
  sdk.update.mockResolvedValue({ error: null });
  const result = await hostAuthentication(request(), env);
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(sdk.update).toHaveBeenCalledWith("new-host", {
    app_metadata: { host_registration_verified: true },
  });
  expect(sdk.signup.mock.calls[0][0].options).toEqual({
    data: { name: "Host" },
    emailRedirectTo: "https://studio.example.test",
  });
  expect(await result.text()).not.toContain("test-server-key");
});
it("does not approve an obfuscated duplicate-email signup", async () => {
  proof();
  sdk.signup.mockResolvedValue({
    data: { session: null, user: { id: "obfuscated", identities: [] } },
    error: null,
  });
  expect((await hostAuthentication(request(), env)).status).toBe(200);
  expect(sdk.update).not.toHaveBeenCalled();
});
it("fails closed when email confirmation is disabled", async () => {
  proof();
  sdk.signup.mockResolvedValue({
    data: { session: { access_token: "private" } },
    error: null,
  });
  const result = await hostAuthentication(request(), env);
  expect(result.status).toBe(503);
  expect(await result.text()).not.toContain("private");
  expect(sdk.update).not.toHaveBeenCalled();
});
it("checks host-login challenges server-side and returns only session tokens", async () => {
  proof({ action: "host_login" });
  sdk.login.mockResolvedValue({
    data: {
      session: {
        access_token: "access",
        refresh_token: "refresh",
        other: "omit",
      },
    },
    error: null,
  });
  const result = await hostAuthentication(request({ mode: "login" }), env);
  expect(await result.json()).toEqual({
    session: { access_token: "access", refresh_token: "refresh" },
  });
  expect(sdk.update).not.toHaveBeenCalled();
});
it("does not attempt signup when its switch is off", async () => {
  expect(
    (
      await hostAuthentication(request(), {
        ...env,
        HOST_REGISTRATION_ENABLED: "false",
      })
    ).status,
  ).toBe(503);
  expect(sdk.signup).not.toHaveBeenCalled();
});
