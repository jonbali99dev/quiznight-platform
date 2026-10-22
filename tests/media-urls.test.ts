import { afterEach, expect, it, vi } from "vitest";
const storage = vi.hoisted(() => ({ sign: vi.fn() }));
vi.mock("../src/lib/supabase", () => ({
  client: (role: string) => ({
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: (paths: string[], seconds: number) =>
          storage.sign(role, bucket, paths, seconds),
      }),
    },
  }),
}));
afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
  storage.sign.mockReset();
});
it("batches fifty images and deduplicates overlapping consumers in one browser", async () => {
  vi.useFakeTimers();
  storage.sign.mockImplementation(async (_role, _bucket, paths) => ({
    data: paths.map((path: string) => ({
      path,
      error: null,
      signedUrl: `https://example.test/${path}`,
    })),
    error: null,
  }));
  const { signedMediaUrl } = await import("../src/lib/media-urls");
  const requests = Array.from({ length: 50 }, (_, i) =>
    signedMediaUrl("player", "quiz-team-media", `${i}.webp`),
  );
  const duplicate = signedMediaUrl("player", "quiz-team-media", "0.webp");
  expect(duplicate).toBe(requests[0]);
  await vi.advanceTimersByTimeAsync(10);
  expect(await Promise.all(requests)).toHaveLength(50);
  expect(storage.sign).toHaveBeenCalledTimes(1);
  expect(await signedMediaUrl("player", "quiz-team-media", "0.webp")).toBe(
    "https://example.test/0.webp",
  );
  expect(storage.sign).toHaveBeenCalledTimes(1);
});
it("separates roles and buckets and recovers from per-file errors", async () => {
  vi.useFakeTimers();
  storage.sign.mockImplementation(async (_role, _bucket, paths) => ({
    data: paths.map((path: string) => ({
      path,
      error: null,
      signedUrl: `https://example.test/${path}`,
    })),
    error: null,
  }));
  const { signedMediaUrl } = await import("../src/lib/media-urls");
  const all = Promise.all([
    signedMediaUrl("host", "quiz-media", "logo"),
    signedMediaUrl("player", "quiz-media", "logo"),
    signedMediaUrl("player", "quiz-team-media", "logo"),
  ]);
  await vi.advanceTimersByTimeAsync(10);
  await all;
  expect(storage.sign).toHaveBeenCalledTimes(3);
  storage.sign.mockResolvedValueOnce({
    data: [{ path: "bad", error: "Denied", signedUrl: null }],
    error: null,
  });
  const rejected = expect(
    signedMediaUrl("player", "quiz-media", "bad"),
  ).rejects.toThrow("Denied");
  await vi.advanceTimersByTimeAsync(10);
  await rejected;
  const retried = signedMediaUrl("player", "quiz-media", "bad");
  await vi.advanceTimersByTimeAsync(10);
  expect(await retried).toBe("https://example.test/bad");
});
