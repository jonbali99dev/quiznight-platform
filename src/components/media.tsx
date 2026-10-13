"use client";
import { useEffect, useState } from "react";
import { client } from "@/lib/supabase";
import { safeImage } from "@/lib/model";
const urls = new Map<string, { url: string; expires: number }>();
export function Media({
  image,
  alt,
  role = "host",
  className = "slide-image",
}: {
  className?: string;
  image: string;
  alt: string;
  role?: "host" | "player" | "display";
}) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    setError(false);
    setUrl("");
    if (!image.startsWith("media:")) {
      if (safeImage(image)) setUrl(image);
      return;
    }
    const path = image.slice(6),
      key = `${role}:${path}`,
      cached = urls.get(key);
    if (cached && cached.expires > Date.now()) {
      setUrl(cached.url);
      return;
    }
    void client(role)
      .storage.from("quiz-media")
      .createSignedUrl(path, 3600)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error || !data) {
          setError(true);
          return;
        }
        urls.set(key, { url: data.signedUrl, expires: Date.now() + 3500000 });
        setUrl(data.signedUrl);
      });
    return () => {
      alive = false;
    };
  }, [image, role]);
  return error ? (
    <p className="muted">Picture unavailable. The host can check the upload.</p>
  ) : url ? (
    <img className={className} src={url} alt={alt} />
  ) : (
    <div className="media-loading">Loading picture…</div>
  );
}
