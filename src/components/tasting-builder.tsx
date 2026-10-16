"use client";
import { useEffect, useState } from "react";
import { api, client } from "@/lib/supabase";
import {
  newTastingConfig,
  publicTastingConfig,
  tastingConfigSchema,
  type TastingConfig,
  type TastingEvent,
  type TastingState,
} from "@/lib/tasting";
import { Modal, Notice } from "./ui";
import { Login } from "./login";
import { TastingForm } from "./tasting-form";
import { TastingSettings } from "./tasting-settings";
export function TastingBuilder({ id }: { id?: string }) {
  const [config, setConfig] = useState<TastingConfig | null>(null),
    [eventId, setEventId] = useState(""),
    [title, setTitle] = useState("Untitled tasting"),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [login, setLogin] = useState(false),
    [preview, setPreview] = useState(false),
    [previewState, setPreviewState] = useState<TastingState | null>(null),
    [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (id) {
          const s = await api<TastingState>("tasting_state", { id });
          if (!s.owner || !s.hostConfig)
            throw Error("Only the organiser can edit this tasting.");
          if (s.status !== "draft")
            throw Error(
              "This tasting has started. Duplicate it from its dashboard to make changes.",
            );
          if (active) {
            setConfig(s.hostConfig);
            setTitle(s.title);
            setRevision(s.revision);
            setEventId(s.id);
          }
        } else {
          let draft: null | {
            config: TastingConfig;
            title: string;
            id: string;
          } = null;
          try {
            const raw = JSON.parse(
              localStorage.getItem("tasting-new-setup") || "null",
            );
            if (raw && tastingConfigSchema.safeParse(raw.config).success)
              draft = raw;
          } catch {}
          if (active) {
            const requested = new URLSearchParams(location.search).get("mode");
            setConfig(
              draft
                ? {
                    ...draft.config,
                    ...(requested === "match" || requested === "identify"
                      ? { mode: requested }
                      : {}),
                  }
                : newTastingConfig(
                    requested === "match" ? "match" : "identify",
                  ),
            );
            setTitle(draft?.title || "Untitled tasting");
            setEventId(draft?.id || crypto.randomUUID());
          }
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);
  useEffect(() => {
    if (!id && ready && config)
      try {
        localStorage.setItem(
          "tasting-new-setup",
          JSON.stringify({ id: eventId, title, config }),
        );
      } catch {}
  }, [id, ready, config, eventId, title]);
  async function save() {
    if (!config) return;
    setBusy(true);
    setError("");
    try {
      const result = tastingConfigSchema.safeParse(config);
      if (!result.success) throw Error(result.error.issues[0].message);
      const { data } = await client().auth.getUser();
      if (!data.user || data.user.is_anonymous) {
        setLogin(true);
        return;
      }
      const saved = await api<TastingEvent>("tasting_save", {
        event: { id: eventId, title, revision, config: result.data },
      });
      if (!id) localStorage.removeItem("tasting-new-setup");
      location.href = `/tastings/${saved.id}`;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function openPreview() {
    if (!config) return;
    const now = Date.now();
    setPreviewState({
      id: eventId,
      title,
      code: "PREVIEW",
      mode: config.mode,
      status: "open",
      revision,
      serverTime: new Date(now).toISOString(),
      openedAt: new Date(now).toISOString(),
      deadline: new Date(now + config.durationMinutes * 60000).toISOString(),
      config: publicTastingConfig(config),
      entryCount: 1,
      submittedCount: 0,
      standings: [],
      entry: {
        id: "preview",
        name: "Preview participant",
        email: "",
        submittedAt: null,
        answers: [],
      },
    });
    setPreview(true);
  }
  return (
    <main className="tasting-builder">
      <header className="tasting-toolbar">
        <a href={id ? `/tastings/${id}` : "/"} className="button secondary">
          Back
        </a>
        <h1>Tasting setup</h1>
        <button
          className="button secondary"
          disabled={!config}
          onClick={openPreview}
        >
          Preview phone
        </button>
        <button
          className="button primary"
          disabled={busy || !config}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save tasting"}
        </button>
      </header>
      {error && <Notice>{error}</Notice>}
      {!ready ? (
        <p>Loading setup…</p>
      ) : (
        config && (
          <TastingSettings
            config={config}
            title={title}
            onTitle={setTitle}
            onChange={setConfig}
          />
        )
      )}
      {login && (
        <Modal title="Host sign in" onClose={() => setLogin(false)}>
          <Login
            onSuccess={async () => {
              setLogin(false);
              await save();
            }}
          />
        </Modal>
      )}
      {preview && previewState && (
        <Modal title="Participant preview" onClose={() => setPreview(false)}>
          <div className="tasting-phone-preview">
            <TastingForm
              key={previewState.id + previewState.openedAt}
              state={previewState}
              refresh={async () => {}}
              storagePrefix="tasting-preview"
              previewSubmit={async (answers) =>
                setPreviewState((s) =>
                  s
                    ? {
                        ...s,
                        submittedCount: 1,
                        entry: {
                          ...s.entry!,
                          answers,
                          submittedAt: new Date().toISOString(),
                        },
                      }
                    : s,
                )
              }
            />
          </div>
        </Modal>
      )}
    </main>
  );
}
