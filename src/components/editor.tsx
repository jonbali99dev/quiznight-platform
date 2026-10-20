"use client";
import { useEffect, useRef, useState } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Check,
  Copy,
  GripVertical,
  ImagePlus,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import {
  kinds,
  newSlide,
  roundWorkflow,
  slideSchema,
  type Deck,
  type Slide,
  type SlideKind,
} from "@/lib/model";
import { client } from "@/lib/supabase";
import { EventThemePicker } from "./event-theme-picker";
import {
  dockedIds,
  duplicateSlideGroup,
  insertSlidesAfter,
  moveSlideGroup,
  moveSlideStep,
} from "@/lib/slide-order";
import { SlideView } from "./slide-view";
import { PresentationPreview } from "./presentation-preview";
import {
  BackgroundSettings,
  TextSettings,
  GraphSettings,
  SlideAppearance,
  ImageSettings,
  SlideTextSettings,
} from "./appearance";
import { countries } from "./country-map";
import { Modal, Notice } from "./ui";
import { RoundSettings } from "./round-settings";
import { SponsorSettings } from "./sponsor-settings";
import { compactPhoto } from "@/lib/image-upload";
const labels: Record<SlideKind, string> = {
  title: "Title",
  content: "Text & image",
  round: "Round intro",
  question: "Quiz question",
  preference: "Favourite vote",
  leaderboard: "Leaderboard",
  join: "Join the game",
  map: "Country map quiz",
  form: "Sensory · answer form",
  "form-reveal": "Sensory · answer reveal",
  "round-results": "Sensory · results",
  "pour-submit": "Pour · photo submissions",
  "pour-vote": "Pour · ranked voting",
  "pour-results": "Pour · results",
};
function Thumbnail({
  slide,
  index,
  active,
  onSelect,
}: {
  slide: Slide;
  index: number;
  active: boolean;
  onSelect: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
  } = useSortable({ id: slide.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`thumbnail ${active ? "active" : ""} ${slide.roundId && slide.kind !== "round" && !slide.undocked ? "round-child" : ""}`}
    >
      <button
        ref={setActivatorNodeRef}
        className="drag-handle"
        {...attributes}
        {...listeners}
        aria-label={`Move slide ${index + 1}`}
      >
        <GripVertical size={15} />
      </button>
      <button className="thumbnail-select" onClick={onSelect}>
        <span>{String(index + 1).padStart(2, "0")}</span>
        <div>
          <strong>{slide.title}</strong>
          <small>{labels[slide.kind]}</small>
        </div>
      </button>
    </div>
  );
}
export function Editor({
  deck,
  onClose,
  onSave,
  loggedIn,
  onLogin,
  loginDialog,
}: {
  deck: Deck;
  onClose: () => void;
  onSave: (deck: Deck) => Promise<Deck>;
  loggedIn: boolean;
  onLogin: () => void;
  loginDialog: React.ReactNode;
}) {
  const [draft, setDraft] = useState(deck),
    [index, setIndex] = useState(0),
    [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [saving, setSaving] = useState(false),
    [dirty, setDirty] = useState(deck.revision === 0);
  const [preview, setPreview] = useState(false),
    [deckStyle, setDeckStyle] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const revision = useRef(deck.revision),
    version = useRef(0),
    savingRef = useRef(false),
    draftRef = useRef(draft),
    failedVersion = useRef(-1);
  draftRef.current = draft;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  function change(next: Deck) {
    version.current++;
    draftRef.current = next;
    setDraft(next);
    setDirty(true);
    setStatus("Unsaved changes");
    localStorage.setItem("slurpsup-draft", JSON.stringify(next));
  }
  function move(direction: number) {
    const selected = draft.slides[index].id;
    const slides = moveSlideStep(draft.slides, index, direction);
    change({ ...draft, slides });
    setIndex(slides.findIndex((s) => s.id === selected));
  }
  function patch(fields: Partial<Slide>) {
    change({
      ...draft,
      slides: draft.slides.map((s, i) =>
        i === index ? { ...s, ...fields } : s,
      ),
    });
  }
  function addRound(kind: "sensory" | "pour") {
    change({
      ...draft,
      slides: insertSlidesAfter(draft.slides, index, roundWorkflow(kind)),
    });
    setIndex(index + 1);
  }
  async function save() {
    if (!loggedIn) {
      onLogin();
      return;
    }
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    const current = version.current;
    try {
      if (!draftRef.current.title.trim())
        throw new Error("Give your deck a name.");
      draftRef.current.slides.forEach((s) => slideSchema.parse(s));
      const saved = await onSave({
        ...draftRef.current,
        revision: revision.current,
      });
      revision.current = saved.revision;
      setStatus("All changes saved");
      if (current === version.current) setDirty(false);
    } catch (e) {
      failedVersion.current = current;
      setError((e as Error).message);
      setStatus("Could not save");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  useEffect(() => {
    if (
      !dirty ||
      !loggedIn ||
      saving ||
      failedVersion.current === version.current
    )
      return;
    const t = setTimeout(() => void save(), 1600);
    return () => clearTimeout(t);
  }, [draft, dirty, loggedIn, saving]);
  useEffect(() => {
    const fn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [dirty]);
  function drag(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = draft.slides.findIndex((s) => s.id === e.active.id),
      to = draft.slides.findIndex((s) => s.id === e.over!.id);
    const selected = draft.slides[index].id;
    const slides = moveSlideGroup(draft.slides, from, to);
    change({ ...draft, slides });
    setIndex(slides.findIndex((s) => s.id === selected));
  }
  async function upload(
    file: File,
    target:
      | "image"
      | "backgroundImage"
      | "deck"
      | "logo-left"
      | "logo-right" = "image",
  ) {
    const selectedId = draft.slides[index].id;
    try {
      if (!loggedIn) {
        onLogin();
        return;
      }
      if (
        ![
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/gif",
          ...(target.startsWith("logo-") ? ["image/svg+xml"] : []),
        ].includes(file.type) ||
        file.size > 8 * 1024 * 1024
      )
        throw new Error("Choose a JPEG, PNG, WebP or GIF under 8 MB.");
      const { data } = await client().auth.getUser();
      if (!data.user) throw new Error("Sign in first.");
      if (
        target.startsWith("logo-") &&
        (draftRef.current.settings?.logos?.length || 0) >= 4
      )
        throw new Error("Use up to four partner logos.");
      const path = `${data.user.id}/${crypto.randomUUID()}.${target.startsWith("logo-") ? "webp" : file.type.split("/")[1]}`;
      const content = target.startsWith("logo-")
        ? await compactPhoto(file, 320, 60000, true)
        : file;
      const { error } = await client()
        .storage.from("quiz-media")
        .upload(path, content, {
          contentType: content.type,
          cacheControl: "3600",
        });
      if (error) throw error;
      const fresh = draftRef.current;
      change(
        target.startsWith("logo-")
          ? {
              ...fresh,
              settings: {
                ...fresh.settings,
                logos: [
                  ...(fresh.settings?.logos || []),
                  {
                    id: crypto.randomUUID(),
                    image: `media:${path}`,
                    name: "Partner",
                    position: target === "logo-left" ? "left" : "right",
                    shape: "rounded",
                  },
                ],
              },
            }
          : target === "deck"
            ? {
                ...fresh,
                settings: {
                  ...fresh.settings,
                  backgroundImage: `media:${path}`,
                },
              }
            : {
                ...fresh,
                slides: fresh.slides.map((s) =>
                  s.id === selectedId ? { ...s, [target]: `media:${path}` } : s,
                ),
              },
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    const canvas = document.querySelector<HTMLElement>(
      ".editor-canvas .slide-canvas",
    );
    if (!canvas) return;
    const content = Array.from(
      canvas.querySelectorAll<HTMLElement>(
        "h1,.slide-body,.slide-options,.standings,.preference-results,.slide-join",
      ),
    );
    const check = () => {
      const bounds = canvas.getBoundingClientRect();
      setOverflow(
        content.some((el) => {
          if (!el.getClientRects().length) return false;
          // Font line boxes can have a larger scrollHeight without clipping.
          // A text range also catches text spilling out of a flex-shrunk box.
          const range = document.createRange();
          range.selectNodeContents(el);
          return [
            el.getBoundingClientRect(),
            range.getBoundingClientRect(),
          ].some(
            (rect) =>
              rect.width > 0 &&
              rect.height > 0 &&
              (rect.top < bounds.top - 2 ||
                rect.bottom > bounds.bottom + 2 ||
                rect.left < bounds.left - 2 ||
                rect.right > bounds.right + 2),
          );
        }),
      );
    };
    const observer = new ResizeObserver(check);
    observer.observe(canvas);
    content.forEach((el) => observer.observe(el));
    document.fonts.addEventListener("loadingdone", check);
    check();
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", check);
    };
  }, [draft, index]);
  const slide = draft.slides[index];
  const selectedIds = dockedIds(draft.slides, index);
  return (
    <div className="editor">
      <header className="editor-header">
        <button
          className="button secondary"
          onClick={() => {
            if (
              !dirty ||
              confirm(
                "Leave the editor? Your local draft is kept in this browser.",
              )
            )
              onClose();
          }}
        >
          <ArrowLeft size={17} />
          My decks
        </button>
        <input
          className="deck-title"
          aria-label="Deck title"
          value={draft.title}
          maxLength={160}
          onChange={(e) => change({ ...draft, title: e.target.value })}
        />
        <button className="button secondary" onClick={() => setPreview(true)}>
          Preview
        </button>
        <button className="button secondary" onClick={() => setDeckStyle(true)}>
          Deck style
        </button>
        <span className="save-status">
          {saving ? "Saving…" : status || "Ready to edit"}
        </span>
        <button
          className="button primary"
          onClick={() => void save()}
          disabled={saving}
        >
          <Save size={16} />
          {loggedIn ? "Save deck" : "Sign in to save"}
        </button>
      </header>
      <div className="editor-body">
        <aside className="slide-rail">
          <div className="section-heading">
            <h3>Your slides</h3>
            <span className="badge">{draft.slides.length}</span>
          </div>
          <DndContext sensors={sensors} onDragEnd={drag}>
            <SortableContext
              items={draft.slides.map((s) => s.id)}
              strategy={verticalListSortingStrategy}
            >
              {draft.slides.map((s, i) => (
                <Thumbnail
                  slide={s}
                  index={i}
                  active={selectedIds.has(s.id)}
                  key={s.id}
                  onSelect={() => setIndex(i)}
                />
              ))}
            </SortableContext>
          </DndContext>
          <button
            className="button secondary wide"
            onClick={() => {
              change({ ...draft, slides: [...draft.slides, newSlide()] });
              setIndex(draft.slides.length);
            }}
          >
            <Plus size={16} />
            Add slide
          </button>
          <button className="text-button" onClick={() => addRound("sensory")}>
            + Sensory round
          </button>
          <button className="text-button" onClick={() => addRound("pour")}>
            + Pour competition
          </button>
          <button
            className="text-button"
            onClick={() => {
              const stored = localStorage.getItem("slurpsup-draft");
              if (stored && confirm("Restore your last local draft?")) {
                try {
                  const d = JSON.parse(stored) as Deck;
                  d.slides.forEach((s) => slideSchema.parse(s));
                  change({ ...d, id: deck.id, revision: revision.current });
                  setIndex(0);
                } catch {
                  setError("The saved draft could not be restored.");
                }
              }
            }}
          >
            Restore local draft
          </button>
        </aside>
        <main className="editor-canvas">
          <div className="mobile-slide-controls">
            <select
              aria-label="Select slide"
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            >
              {draft.slides.map((s, i) => (
                <option key={s.id} value={i}>
                  {i + 1}. {s.title}
                </option>
              ))}
            </select>
            <button
              className="button secondary"
              onClick={() => {
                change({ ...draft, slides: [...draft.slides, newSlide()] });
                setIndex(draft.slides.length);
              }}
            >
              <Plus size={16} />
              Add slide
            </button>
          </div>
          <div className="canvas-heading">
            <span className="eyebrow">
              SLIDE {String(index + 1).padStart(2, "0")} · {labels[slide.kind]}
            </span>
            <div>
              <button
                className="icon-button"
                aria-label="Move slide earlier"
                disabled={index === 0}
                onClick={() => move(-1)}
              >
                <ArrowUp size={17} />
              </button>
              <button
                className="icon-button"
                aria-label="Move slide later"
                disabled={index === draft.slides.length - 1}
                onClick={() => move(1)}
              >
                <ArrowDown size={17} />
              </button>
              <button
                className="icon-button"
                aria-label="Duplicate slide"
                onClick={() => {
                  const slides = duplicateSlideGroup(draft.slides, index);
                  change({ ...draft, slides });
                  setIndex(
                    Math.max(
                      ...draft.slides.map((s, i) =>
                        selectedIds.has(s.id) ? i : -1,
                      ),
                    ) + 1,
                  );
                }}
              >
                <Copy size={17} />
              </button>
              <button
                className="icon-button"
                disabled={selectedIds.size === draft.slides.length}
                aria-label="Delete slide"
                onClick={() => {
                  if (
                    selectedIds.size > 1 &&
                    !confirm(
                      `Delete this round and its ${selectedIds.size - 1} docked slides?`,
                    )
                  )
                    return;
                  const slides = draft.slides.filter(
                    (s) => !selectedIds.has(s.id),
                  );
                  change({
                    ...draft,
                    slides,
                  });
                  setIndex(Math.min(slides.length - 1, Math.max(0, index - 1)));
                }}
              >
                <Trash2 size={17} />
              </button>
            </div>
          </div>
          <SlideView slide={slide} settings={draft.settings} />
          {error && <Notice>{error}</Notice>}
          {overflow && (
            <Notice>
              Content extends outside this slide. Reduce the text size, padding
              or amount of text.
            </Notice>
          )}
          <fieldset className="settings-section">
            <legend>Host notes</legend>
            <label>
              Private host notes
              <textarea
                rows={4}
                value={slide.notes}
                onChange={(e) => patch({ notes: e.target.value })}
              />
            </label>
          </fieldset>
          <p className="preview-caption">
            Venue preview · Questions also adapt to competitors’ phones.
          </p>
          {!loggedIn && (
            <Notice>
              Your draft is kept in this browser. Sign in to save it to your
              private library and host a night.
            </Notice>
          )}
        </main>
        <aside className="slide-settings">
          <h3>Slide settings</h3>
          <label>
            Slide type
            <select
              value={slide.kind}
              onChange={(e) => {
                const kind = e.target.value as SlideKind;
                patch(
                  kind === "map"
                    ? {
                        kind,
                        mapCountries: ["340", "320", "222", "484"],
                        options: ["A", "B", "C", "D"],
                        correct: [0],
                      }
                    : { kind },
                );
              }}
            >
              {kinds
                .filter(
                  (k) =>
                    ![
                      "form",
                      "form-reveal",
                      "round-results",
                      "pour-submit",
                      "pour-vote",
                      "pour-results",
                    ].includes(k) || k === slide.kind,
                )
                .map((k) => (
                  <option value={k} key={k}>
                    {labels[k]}
                  </option>
                ))}
            </select>
          </label>
          {[
            "form",
            "form-reveal",
            "round-results",
            "pour-submit",
            "pour-vote",
            "pour-results",
          ].includes(slide.kind) && (
            <RoundSettings slide={slide} patch={patch} />
          )}
          {["question", "map", "preference"].includes(slide.kind) && (
            <fieldset className="settings-section">
              <legend>Quiz & parameters</legend>
              {["question", "map", "preference"].includes(slide.kind) && (
                <>
                  {slide.kind === "map" &&
                    slide.options.map((_, i) => (
                      <label key={i}>
                        Country {String.fromCharCode(65 + i)}
                        <select
                          value={slide.mapCountries?.[i] || ""}
                          onChange={(e) =>
                            patch({
                              mapCountries: slide.options.map((_, n) =>
                                n === i
                                  ? e.target.value
                                  : slide.mapCountries?.[n] || "",
                              ),
                            })
                          }
                        >
                          <option value="">Choose country</option>
                          {countries.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  <div className="settings-divider" />
                  <h4>Answer options</h4>
                  {slide.options.map((option, i) => (
                    <div className="option-editor" key={i}>
                      {["question", "map"].includes(slide.kind) && (
                        <button
                          title="Mark correct"
                          className={`correct-toggle ${slide.correct.includes(i) ? "active" : ""}`}
                          onClick={() =>
                            patch({
                              correct: slide.correct.includes(i)
                                ? slide.correct.filter((n) => n !== i)
                                : [...slide.correct, i],
                            })
                          }
                          aria-label={`Mark option ${i + 1} correct`}
                        >
                          <Check size={14} />
                        </button>
                      )}
                      <input
                        aria-label={`Option ${i + 1}`}
                        value={option}
                        maxLength={300}
                        onChange={(e) =>
                          patch({
                            options: slide.options.map((o, n) =>
                              n === i ? e.target.value : o,
                            ),
                          })
                        }
                      />
                      <button
                        className="icon-button"
                        disabled={slide.options.length <= 2}
                        aria-label={`Remove option ${i + 1}`}
                        onClick={() =>
                          patch({
                            options: slide.options.filter((_, n) => n !== i),
                            mapCountries: slide.mapCountries?.filter(
                              (_, n) => n !== i,
                            ),
                            correct: slide.correct
                              .filter((n) => n !== i)
                              .map((n) => (n > i ? n - 1 : n)),
                          })
                        }
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                  <button
                    className="text-button"
                    disabled={slide.options.length >= 12}
                    onClick={() =>
                      patch({
                        mapCountries:
                          slide.kind === "map"
                            ? [...(slide.mapCountries || []), ""]
                            : slide.mapCountries,
                        options: [
                          ...slide.options,
                          `Option ${slide.options.length + 1}`,
                        ],
                      })
                    }
                  >
                    <Plus size={15} />
                    Add an option
                  </button>
                  <label>
                    Answering window (seconds)
                    <input
                      type="number"
                      min={5}
                      max={300}
                      value={slide.duration}
                      onChange={(e) =>
                        patch({ duration: Number(e.target.value) })
                      }
                    />
                  </label>
                </>
              )}
              {["question", "map"].includes(slide.kind) && (
                <>
                  <label>
                    Scoring
                    <select
                      value={slide.scoring}
                      onChange={(e) =>
                        patch({ scoring: e.target.value as Slide["scoring"] })
                      }
                    >
                      <option value="speed">Speed · 1,000 to 500 points</option>
                      <option value="fixed">Fixed · 1,000 points</option>
                    </select>
                  </label>
                  <label>
                    Delivery
                    <select
                      value={slide.delivery}
                      onChange={(e) =>
                        patch({ delivery: e.target.value as Slide["delivery"] })
                      }
                    >
                      <option value="single">One question at a time</option>
                      <option value="round">
                        Whole consecutive question segment
                      </option>
                    </select>
                  </label>
                  {slide.delivery === "round" && (
                    <p className="muted">
                      Consecutive questions in this segment share this answering
                      window and use fixed points.
                    </p>
                  )}
                </>
              )}
              {slide.kind === "preference" && (
                <label>
                  Voting format
                  <select
                    value={slide.preferenceMode}
                    onChange={(e) =>
                      patch({
                        preferenceMode: e.target
                          .value as Slide["preferenceMode"],
                      })
                    }
                  >
                    <option value="single">Pick one favourite</option>
                    <option value="allocation">Allocate 100 points</option>
                  </select>
                </label>
              )}
            </fieldset>
          )}
          <fieldset className="settings-section">
            <legend>Layout</legend>
            <SlideAppearance
              slide={slide}
              patch={patch}
              upload={(f) => void upload(f, "backgroundImage")}
            />
            <label>
              Look & feel
              <select
                value={slide.theme}
                onChange={(e) =>
                  patch({ theme: e.target.value as Slide["theme"] })
                }
              >
                <option value="cream">Warm cream</option>
                <option value="violet">SlurpsUp violet</option>
                <option value="dark">After dark</option>
              </select>
            </label>
          </fieldset>
          <fieldset className="settings-section">
            <legend>Title & text</legend>
            <div className="setting-row">
              <span>Headline</span>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={slide.showTitle !== false}
                  onChange={(e) => patch({ showTitle: e.target.checked })}
                />
                Show title on slide
              </label>
            </div>
            <label>
              <span className="sr-only">Headline</span>
              <textarea
                rows={3}
                value={slide.title}
                maxLength={300}
                onChange={(e) => patch({ title: e.target.value })}
              />
            </label>
            <div className="setting-row">
              <span>Supporting text</span>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={slide.showBody !== false}
                  onChange={(e) => patch({ showBody: e.target.checked })}
                />
                Show supporting text
              </label>
            </div>
            <label>
              <span className="sr-only">Supporting text</span>
              <textarea
                rows={4}
                value={slide.body}
                onChange={(e) => patch({ body: e.target.value })}
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={slide.showLabels !== false}
                onChange={(e) => patch({ showLabels: e.target.checked })}
              />
              Show brand, segment and footer
            </label>
            <label>
              Round / segment
              <input
                value={slide.segment}
                maxLength={120}
                onChange={(e) => patch({ segment: e.target.value })}
              />
            </label>

            <SlideTextSettings slide={slide} patch={patch} />
          </fieldset>
          <fieldset className="settings-section">
            <legend>Image</legend>
            <label className="upload-button">
              <ImagePlus size={18} />
              Add a picture
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void upload(f);
                  e.target.value = "";
                }}
              />
            </label>
            <ImageSettings slide={slide} patch={patch} />
            <label>
              Image URL
              <input
                value={slide.image.startsWith("media:") ? "" : slide.image}
                placeholder="https://…"
                onChange={(e) => patch({ image: e.target.value })}
              />
            </label>
            {slide.image && (
              <button
                className="text-button"
                onClick={() => patch({ image: "" })}
              >
                Remove picture
              </button>
            )}
          </fieldset>
        </aside>
      </div>
      {preview && (
        <PresentationPreview
          deck={draft}
          initialIndex={index}
          onClose={() => setPreview(false)}
        />
      )}
      {deckStyle && (
        <Modal title="Deck style" onClose={() => setDeckStyle(false)}>
          <EventThemePicker
            value={draft.settings?.eventTheme}
            onChange={(eventTheme) =>
              change({ ...draft, settings: { ...draft.settings, eventTheme } })
            }
          />
          <BackgroundSettings
            value={draft.settings || {}}
            patch={(v) =>
              change({ ...draft, settings: { ...draft.settings, ...v } })
            }
            upload={(f) => void upload(f, "deck")}
          />
          <TextSettings
            value={draft.settings || {}}
            patch={(v) =>
              change({ ...draft, settings: { ...draft.settings, ...v } })
            }
          />
          <GraphSettings
            value={draft.settings || {}}
            patch={(v) =>
              change({ ...draft, settings: { ...draft.settings, ...v } })
            }
          />
          <SponsorSettings
            logos={draft.settings?.logos || []}
            onChange={(logos) =>
              change({ ...draft, settings: { ...draft.settings, logos } })
            }
            onUpload={(file, position) => void upload(file, `logo-${position}`)}
          />
        </Modal>
      )}
      {loginDialog}
    </div>
  );
}
