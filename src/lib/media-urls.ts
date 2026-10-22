"use client";
import { client } from "./supabase";
import type { ClientRole } from "./request-timing";
type Waiter = {
  key: string;
  path: string;
  resolve: (url: string) => void;
  reject: (error: Error) => void;
};
const urls = new Map<string, { url: string; expires: number }>();
const pending = new Map<string, Promise<string>>();
const batches = new Map<
  string,
  { role: ClientRole; bucket: string; items: Waiter[] }
>();
async function flush(group: string) {
  const batch = batches.get(group);
  if (!batch) return;
  batches.delete(group);
  for (let i = 0; i < batch.items.length; i += 100) {
    const items = batch.items.slice(i, i + 100);
    try {
      const { data, error } = await client(batch.role)
        .storage.from(batch.bucket)
        .createSignedUrls(
          items.map((v) => v.path),
          3600,
        );
      if (error || !data)
        throw new Error(error?.message || "Picture unavailable");
      const byPath = new Map(data.map((v) => [v.path, v]));
      for (const item of items) {
        const result = byPath.get(item.path);
        if (result?.error || !result?.signedUrl) {
          item.reject(new Error(result?.error || "Picture unavailable"));
          continue;
        }
        urls.set(item.key, {
          url: result.signedUrl,
          expires: Date.now() + 3500000,
        });
        if (urls.size > 256) urls.delete(urls.keys().next().value!);
        item.resolve(result.signedUrl);
      }
    } catch (error) {
      for (const item of items)
        item.reject(
          error instanceof Error ? error : new Error("Picture unavailable"),
        );
    } finally {
      for (const item of items) pending.delete(item.key);
    }
  }
}
/** Coalesce a gallery's private image links while keeping roles/buckets separate. */
export function signedMediaUrl(
  role: ClientRole,
  bucket: string,
  path: string,
): Promise<string> {
  const key = JSON.stringify([role, bucket, path]);
  const cached = urls.get(key);
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.url);
  const existing = pending.get(key);
  if (existing) return existing;
  const group = JSON.stringify([role, bucket]);
  let item!: Waiter;
  const promise = new Promise<string>((resolve, reject) => {
    item = { key, path, resolve, reject };
  });
  pending.set(key, promise);
  const batch = batches.get(group);
  if (batch) batch.items.push(item);
  else {
    batches.set(group, { role, bucket, items: [item] });
    setTimeout(() => void flush(group), 10);
  }
  return promise;
}
