"use client";
import { useEffect, useState } from "react";
import { signedMediaUrl } from "@/lib/media-urls";
import { safeImage } from "@/lib/model";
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
    const teamMedia = image.startsWith("team-media:");
    if (!image.startsWith("media:") && !teamMedia) {
      if (safeImage(image) || image.startsWith("blob:")) setUrl(image);
      return;
    }
    const path = image.slice(teamMedia ? 11 : 6),
      bucket = teamMedia ? "quiz-team-media" : "quiz-media";
    void signedMediaUrl(role, bucket, path)
      .then((url) => {
        if (alive) setUrl(url);
      })
      .catch(() => {
        if (alive) setError(true);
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
    <div
      className={`media-loading ${className}`}
      aria-label="Loading picture"
    />
  );
}
