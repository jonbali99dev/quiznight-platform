"use client";
import { useEffect, useRef, useState } from "react";
import { client } from "@/lib/supabase";
import { compactPhoto } from "@/lib/image-upload";
import { Notice } from "../ui";

export function LogoUpload({
  onUpload,
  onBusy,
}: {
  onUpload: (url: string, filename: string) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const callback = useRef(onUpload);
  const mounted = useRef(true);
  callback.current = onUpload;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function upload(file: File) {
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      const { data, error: authError } = await client().auth.getUser();
      if (authError || !data.user || data.user.is_anonymous)
        throw Error("Sign in as a host before uploading a logo.");
      const image = await compactPhoto(file, 480, 60000, true);
      const path = `${data.user.id}/${crypto.randomUUID()}.webp`;
      const bucket = client().storage.from("quiz-event-logos");
      const { error: uploadError } = await bucket.upload(path, image, {
        contentType: image.type,
        cacheControl: "31536000",
        upsert: false,
      });
      if (uploadError) throw uploadError;
      if (!mounted.current) return;
      callback.current(
        bucket.getPublicUrl(path).data.publicUrl,
        file.name.replace(/\.[^.]+$/, "").slice(0, 60),
      );
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) {
        setBusy(false);
        onBusy(false);
      }
    }
  }
  return (
    <div>
      <label className="upload-button">
        {busy ? "Uploading…" : "Upload image or SVG"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/svg+xml"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(file);
          }}
        />
      </label>
      {error && <Notice>{error}</Notice>}
    </div>
  );
}
