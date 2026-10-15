"use client";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "@/lib/supabase";
import type { SessionState } from "@/lib/model";
import { Modal, Notice } from "./ui";
import { TeamAvatar } from "./team-avatar";

export function TeamRoster({
  state,
  refresh,
}: {
  state: SessionState;
  refresh: () => Promise<void>;
}) {
  const [link, setLink] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function action(entryId: string, command: string, active?: boolean) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ token?: string }>("host_action", {
        id: state.id,
        command,
        entryId,
        active,
      });
      if (result.token) {
        setName(state.entries?.find((e) => e.id === entryId)?.name || "Team");
        setLink(
          `${location.origin}/join?code=${state.code}&recovery=${result.token}`,
        );
      }
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <details className="roster">
        <summary>Teams & device recovery</summary>
        {error && <Notice>{error}</Notice>}
        {state.entries?.map((entry) => (
          <section className="roster-team" key={entry.id}>
            <TeamAvatar avatar={entry.avatar} role="host" />
            <strong>{entry.name}</strong>
            <p>{entry.players.join(", ") || "Solo competitor"}</p>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={entry.active !== false}
                disabled={busy || state.status === "finished"}
                onChange={(e) =>
                  void action(entry.id, "entry_active", e.target.checked)
                }
              />
              Included in answer count
            </label>
            <button
              className="button secondary"
              disabled={busy || state.status === "finished"}
              onClick={() => void action(entry.id, "recover_entry")}
            >
              Move to another phone
            </button>
          </section>
        ))}
      </details>
      {link && (
        <Modal title={`Recover ${name}`} onClose={() => setLink("")}>
          <p>
            Scan on the replacement phone. This link works once and expires in
            10 minutes. The old phone loses access when the team moves.
          </p>
          <div className="recovery-qr">
            <QRCodeSVG value={link} size={190} />
          </div>
          <input
            aria-label="Team recovery link"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="button primary"
            onClick={() =>
              void navigator.clipboard
                .writeText(link)
                .catch(() => setError("Select and copy the link above."))
            }
          >
            Copy recovery link
          </button>
        </Modal>
      )}
    </>
  );
}
