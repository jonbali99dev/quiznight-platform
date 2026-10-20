"use client";
import type { PresentationSettings, Slide } from "@/lib/model";
import { chartPalette } from "@/lib/chart-style";
import { eventTheme } from "@/lib/event-themes";

export function GraphSettings({
  value,
  patch,
}: {
  value: PresentationSettings;
  patch: (v: Partial<PresentationSettings>) => void;
}) {
  const palette = chartPalette(value);
  return (
    <fieldset className="settings-section">
      <legend>Graphs</legend>
      <div className="graph-palette">
        {palette.map((colour, i) => (
          <label key={i}>
            Colour {String.fromCharCode(65 + i)}
            <input
              type="color"
              aria-label={`Graph colour ${String.fromCharCode(65 + i)}`}
              value={colour}
              onChange={(e) =>
                patch({
                  chartColors: palette.map((c, index) =>
                    index === i ? e.target.value : c,
                  ),
                })
              }
            />
          </label>
        ))}
      </div>
      <button
        className="text-button"
        onClick={() => patch({ chartColors: undefined })}
      >
        Reset graph colours
      </button>
      <label>
        Animations
        <select
          value={value.motion || "system"}
          onChange={(e) =>
            patch({ motion: e.target.value as PresentationSettings["motion"] })
          }
        >
          <option value="system">Use device setting</option>
          <option value="animated">On</option>
          <option value="reduced">Reduced</option>
        </select>
      </label>
    </fieldset>
  );
}

export function BackgroundSettings({
  value,
  patch,
  upload,
}: {
  value: PresentationSettings;
  patch: (v: Partial<PresentationSettings>) => void;
  upload: (f: File) => void;
}) {
  return (
    <div className="stack">
      <label>
        Background colour
        <input
          type="color"
          value={
            value.background ||
            (value.eventTheme && value.eventTheme !== "standard"
              ? eventTheme(value.eventTheme).tokens.paper
              : "#f6f3ea")
          }
          onChange={(e) => patch({ background: e.target.value })}
        />
      </label>
      <label>
        Background image URL
        <input
          value={value.backgroundImage || ""}
          placeholder="https://…"
          onChange={(e) => patch({ backgroundImage: e.target.value })}
        />
      </label>
      <label>
        Upload background
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) upload(f);
            e.target.value = "";
          }}
        />
      </label>
      {value.backgroundImage && (
        <button
          className="text-button"
          onClick={() => patch({ backgroundImage: "" })}
        >
          Remove background image
        </button>
      )}
    </div>
  );
}
export function TextSettings({
  value,
  patch,
}: {
  value: PresentationSettings;
  patch: (v: Partial<PresentationSettings>) => void;
}) {
  return (
    <div className="stack">
      <label>
        Text colour
        <input
          type="color"
          value={
            value.textColor ||
            (value.eventTheme && value.eventTheme !== "standard"
              ? eventTheme(value.eventTheme).tokens.ink
              : "#20201e")
          }
          onChange={(e) => patch({ textColor: e.target.value })}
        />
      </label>
      <label>
        Accent colour
        <input
          type="color"
          value={
            value.accentColor ||
            (value.eventTheme && value.eventTheme !== "standard"
              ? eventTheme(value.eventTheme).tokens.violet
              : "#b5a0f7")
          }
          onChange={(e) => patch({ accentColor: e.target.value })}
        />
      </label>
      <label>
        Font
        <select
          value={value.font || "sans"}
          onChange={(e) => patch({ font: e.target.value as "sans" | "serif" })}
        >
          <option value="sans">Sans serif</option>
          <option value="serif">Serif</option>
        </select>
      </label>
      <label>
        Brand label
        <input
          value={value.brand || ""}
          maxLength={120}
          onChange={(e) => patch({ brand: e.target.value })}
        />
      </label>
    </div>
  );
}
export function SlideAppearance({
  slide,
  patch,
  upload,
}: {
  slide: Slide;
  patch: (v: Partial<Slide>) => void;
  upload: (f: File) => void;
}) {
  return (
    <details>
      <summary>Slide appearance</summary>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={slide.inheritBackground !== false}
          onChange={(e) => patch({ inheritBackground: e.target.checked })}
        />
        Use deck background
      </label>
      {slide.inheritBackground === false && (
        <BackgroundSettings value={slide} patch={patch} upload={upload} />
      )}
      <label>
        Padding
        <input
          type="number"
          min={16}
          max={80}
          value={slide.padding || 40}
          onChange={(e) => patch({ padding: Number(e.target.value) })}
        />
      </label>
      <label>
        Alignment
        <select
          value={slide.align || "left"}
          onChange={(e) =>
            patch({ align: e.target.value as "left" | "center" })
          }
        >
          <option value="left">Left</option>
          <option value="center">Centre</option>
        </select>
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={slide.showTimer !== false}
          onChange={(e) => patch({ showTimer: e.target.checked })}
        />
        Show timer
      </label>
    </details>
  );
}
export function ImageSettings({
  slide,
  patch,
}: {
  slide: Slide;
  patch: (v: Partial<Slide>) => void;
}) {
  return (
    <div className="image-settings">
      <label>
        Image layout
        <select
          value={slide.imageLayout || "large"}
          onChange={(e) =>
            patch({ imageLayout: e.target.value as Slide["imageLayout"] })
          }
        >
          {["left", "right", "large", "fullscreen", "background"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label>
        Image fit
        <select
          value={
            slide.imageFit ||
            (slide.imageLayout === "fullscreen" ? "cover" : "contain")
          }
          onChange={(e) =>
            patch({ imageFit: e.target.value as "contain" | "cover" })
          }
        >
          <option value="contain">Show whole image</option>
          <option value="cover">Fill and crop</option>
        </select>
      </label>
      <button
        className="button secondary wide"
        onClick={() =>
          patch({
            imageLayout: "fullscreen",
            showTitle: false,
            showBody: false,
            showLabels: false,
            showTimer: false,
          })
        }
      >
        Image only
      </button>
    </div>
  );
}
export function SlideTextSettings({
  slide,
  patch,
}: {
  slide: Slide;
  patch: (v: Partial<Slide>) => void;
}) {
  return (
    <details>
      <summary>Typography & labels</summary>
      <TextSettings value={slide} patch={patch} />
      <label>
        Title size
        <input
          type="number"
          min={20}
          max={90}
          value={slide.titleSize || (slide.kind === "question" ? 36 : 44)}
          onChange={(e) => patch({ titleSize: Number(e.target.value) })}
        />
      </label>
      <label>
        Body size
        <input
          type="number"
          min={12}
          max={36}
          value={slide.bodySize || 20}
          onChange={(e) => patch({ bodySize: Number(e.target.value) })}
        />
      </label>
      <label>
        Footer
        <input
          maxLength={300}
          value={slide.footer || ""}
          onChange={(e) => patch({ footer: e.target.value })}
        />
      </label>
      <button
        className="text-button"
        onClick={() =>
          patch({
            textColor: undefined,
            accentColor: undefined,
            font: undefined,
            brand: undefined,
          })
        }
      >
        Use deck text settings
      </button>
    </details>
  );
}
