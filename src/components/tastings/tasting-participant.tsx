"use client";
import { eventThemeProps } from "@/lib/event-themes";
import { useEffect, useState } from "react";
import { api, ensurePlayer } from "@/lib/supabase";
import { useTasting } from "@/lib/use-tasting";
import { Brand, Notice } from "../ui";
import { TastingForm } from "./tasting-form";
import { TastingIconPicker } from "./tasting-icon-picker";
function RegisteredTasting({ code }: { code: string }) {
  const { state, error, refresh } = useTasting({ code }, "player");
  return (
    <main
      className="tasting-page event-themed"
      {...eventThemeProps(state?.config.eventTheme)}
    >
      <Brand linked={false} />
      {error && <Notice>{error}</Notice>}
      {state ? (
        <TastingForm
          key={`${state.id}:${state.entry?.id}`}
          state={state}
          refresh={refresh}
        />
      ) : (
        <p>Opening tasting…</p>
      )}
    </main>
  );
}
export function TastingParticipant({ code }: { code: string }) {
  const [info, setInfo] = useState<{
      eventTheme?: string;
      title: string;
      instructions: string;
      status: string;
      participantIcons?: boolean;
    } | null>(null),
    [joined, setJoined] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [avatar, setAvatar] = useState("halloween-01");
  useEffect(() => {
    let active = true;
    setReady(false);
    void (async () => {
      try {
        await ensurePlayer();
        const query = new URLSearchParams(location.search);
        const token = query.get("recover");
        if (token) {
          await api("tasting_recover", { code, token }, "player");
          localStorage.setItem(`tasting-joined:${code}`, "yes");
          query.delete("recover");
          history.replaceState({}, "", `${location.pathname}?${query}`);
        }
        if (localStorage.getItem(`tasting-joined:${code}`) === "yes") {
          if (active) {
            setJoined(true);
            setReady(true);
          }
          return;
        }
        const result = await api<{
          eventTheme?: string;
          title: string;
          instructions: string;
          status: string;
          participantIcons?: boolean;
        }>("tasting_info", { code }, "player");
        if (active) {
          setInfo(result);
          setJoined(localStorage.getItem(`tasting-joined:${code}`) === "yes");
          setReady(true);
        }
      } catch (e) {
        if (active) {
          setError((e as Error).message);
          setReady(true);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [code]);
  if (joined && ready) return <RegisteredTasting code={code} />;
  return (
    <main
      className="tasting-page tasting-registration event-themed"
      {...eventThemeProps(info?.eventTheme)}
    >
      <Brand linked={false} />
      <section className="tasting-panel">
        <span className="eyebrow">TASTING · {code}</span>
        <h1>{info?.title || "Join a tasting"}</h1>
        {info?.instructions && (
          <p className="tasting-instructions">{info.instructions}</p>
        )}
        {error && <Notice>{error}</Notice>}
        {!ready ? (
          <p>Opening tasting…</p>
        ) : (
          info && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                if (busy) return;
                setBusy(true);
                setError("");
                void (async () => {
                  try {
                    await api(
                      "tasting_join",
                      {
                        code,
                        name,
                        email,
                        ...(info.participantIcons ? { avatar } : {}),
                      },
                      "player",
                    );
                    localStorage.setItem(`tasting-joined:${code}`, "yes");
                    setJoined(true);
                  } catch (err) {
                    setError((err as Error).message);
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              <label>
                Name
                <input
                  required
                  maxLength={60}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Email
                <input
                  required
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {info.participantIcons && (
                <TastingIconPicker value={avatar} onChange={setAvatar} />
              )}
              <p className="small muted">
                No email verification. Your email is visible only to you and the
                organiser. Your name appears in results.
              </p>
              <button className="button primary" disabled={busy}>
                {busy ? "Joining…" : "Join tasting"}
              </button>
            </form>
          )
        )}
        <a className="tasting-back" href="/join">
          Use a different code
        </a>
      </section>
    </main>
  );
}
