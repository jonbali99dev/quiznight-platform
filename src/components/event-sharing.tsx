"use client";
import { useState } from "react";
import { api } from "@/lib/supabase";
import { Notice } from "./ui";
export function EventSharing({
  id,
  type,
  token,
  initialNames = false,
  onChange,
}: {
  id: string;
  type: "quiz" | "tasting";
  token?: string;
  initialNames?: boolean;
  onChange?: () => Promise<void>;
}) {
  const [names, setNames] = useState(initialNames),
    [link, setLink] = useState(
      token
        ? `${typeof location !== "undefined" ? location.origin : ""}/results/${token}`
        : "",
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function share(revoke = false) {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ token?: string }>("share_results", {
        id,
        type,
        showNames: names,
        command: revoke ? "revoke" : "publish",
      });
      setLink(r.token ? `${location.origin}/results/${r.token}` : "");
      await onChange?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tasting-panel">
      <h2>Share results</h2>
      <label className="inline-check">
        <input
          type="checkbox"
          checked={names}
          onChange={(e) => setNames(e.target.checked)}
        />
        Include participant names
      </label>
      <p className="small muted">
        Names are hidden by default. Emails, private notes and individual
        answers are never shared.
      </p>
      {error && <Notice>{error}</Notice>}
      <button
        className="button secondary"
        disabled={busy}
        onClick={() => void share()}
      >
        {link ? "Update results link" : "Create results link"}
      </button>
      {link && (
        <>
          <a
            className="tasting-back"
            href={link}
            target="_blank"
            rel="noreferrer"
          >
            Open shared results
          </a>
          <input aria-label="Shared results link" readOnly value={link} />
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => void share(true)}
          >
            Revoke link
          </button>
        </>
      )}
    </section>
  );
}
