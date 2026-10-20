"use client";
import { eventThemes } from "@/lib/event-themes";
export function EventThemePicker({
  value,
  onChange,
}: {
  value?: string;
  onChange: (id: string) => void;
}) {
  return (
    <fieldset className="settings-section event-theme-picker">
      <legend>Event theme</legend>
      <div className="theme-choices">
        {Object.entries(eventThemes).map(([id, theme]) => (
          <button
            type="button"
            key={id}
            aria-pressed={(value || "standard") === id}
            onClick={() => onChange(id)}
          >
            <span
              className="theme-swatch"
              aria-hidden="true"
              style={{
                background: theme.tokens.paper,
                color: theme.tokens.ink,
                borderColor: theme.tokens.line,
              }}
            >
              Aa <i style={{ background: theme.tokens.violet }} />
            </span>
            {theme.name}
          </button>
        ))}
      </div>
      <p className="small muted">
        Phones and presentation. Custom slide colours take priority.
      </p>
    </fieldset>
  );
}
