"use client";
import type { SponsorLogo } from "@/lib/model";
export function SponsorSettings({
  logos,
  onChange,
  onUpload,
}: {
  logos: SponsorLogo[];
  onChange: (logos: SponsorLogo[]) => void;
  onUpload: (file: File, position: "left" | "right") => void;
}) {
  return (
    <fieldset className="settings-section">
      <legend>Partner logos</legend>
      {logos.map((logo) => (
        <div className="sponsor-editor" key={logo.id}>
          <label>
            Name
            <input
              value={logo.name}
              maxLength={80}
              onChange={(e) =>
                onChange(
                  logos.map((v) =>
                    v.id === logo.id ? { ...v, name: e.target.value } : v,
                  ),
                )
              }
            />
          </label>
          <div className="settings-grid">
            <label>
              Corner
              <select
                value={logo.position}
                onChange={(e) =>
                  onChange(
                    logos.map((v) =>
                      v.id === logo.id
                        ? { ...v, position: e.target.value as "left" | "right" }
                        : v,
                    ),
                  )
                }
              >
                <option value="left">Bottom left</option>
                <option value="right">Bottom right</option>
              </select>
            </label>
            <label>
              Shape
              <select
                value={logo.shape}
                onChange={(e) =>
                  onChange(
                    logos.map((v) =>
                      v.id === logo.id
                        ? {
                            ...v,
                            shape: e.target.value as "circle" | "rounded",
                          }
                        : v,
                    ),
                  )
                }
              >
                <option value="rounded">Rounded square</option>
                <option value="circle">Circle</option>
              </select>
            </label>
          </div>
          <button
            className="text-button"
            onClick={() => onChange(logos.filter((v) => v.id !== logo.id))}
          >
            Remove logo
          </button>
        </div>
      ))}
      <label className="upload-button">
        Add logo (up to four)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/svg+xml"
          disabled={logos.length >= 4}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file)
              onUpload(
                file,
                logos.filter((v) => v.position === "left").length < 2
                  ? "left"
                  : "right",
              );
          }}
        />
      </label>
    </fieldset>
  );
}
