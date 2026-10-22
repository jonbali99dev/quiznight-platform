import { afterEach, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInAnonymously: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth }) }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
  auth.getSession.mockReset();
  auth.signInAnonymously.mockReset();
});
it("coalesces concurrent calls in one browser into one signup", async () => {
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  auth.signInAnonymously.mockResolvedValue({ data: {}, error: null });
  const { ensurePlayer } = await import("../src/lib/supabase");
  await Promise.all(Array.from({ length: 50 }, () => ensurePlayer()));
  expect(auth.getSession).toHaveBeenCalledTimes(1);
  expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
});
it("reuses a stored login without another signup", async () => {
  auth.getSession.mockResolvedValue({
    data: { session: { user: { id: "p" } } },
    error: null,
  });
  const { ensurePlayer } = await import("../src/lib/supabase");
  await ensurePlayer();
  expect(auth.signInAnonymously).not.toHaveBeenCalled();
});
it("does not hammer sign-in after a 429, but allows a later retry", async () => {
  vi.spyOn(Date, "now").mockReturnValue(100000);
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  auth.signInAnonymously
    .mockResolvedValueOnce({ error: { status: 429, message: "Rate limit" } })
    .mockResolvedValue({ error: null });
  const { ensurePlayer } = await import("../src/lib/supabase");
  await expect(ensurePlayer()).rejects.toThrow("sign-in limit");
  await expect(ensurePlayer()).rejects.toThrow("sign-in limit");
  expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
  vi.spyOn(Date, "now").mockReturnValue(161000);
  await ensurePlayer();
  expect(auth.signInAnonymously).toHaveBeenCalledTimes(2);
});
