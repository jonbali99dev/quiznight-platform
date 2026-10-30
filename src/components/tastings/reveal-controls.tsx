import type { TastingState } from "@/lib/tasting";
import { revealProgress } from "@/lib/tasting-presentation";
export function RevealControls({
  state,
  busy = false,
  onStep,
}: {
  state: TastingState;
  busy?: boolean;
  onStep: (step: number) => void;
}) {
  const reveal = revealProgress(state);
  if (!reveal.enabled || state.status !== "revealed") return null;
  return (
    <div className="reveal-controls" aria-label="Presenter reveals">
      <button
        className="button secondary"
        disabled={busy || reveal.step === 0}
        onClick={() => onStep(0)}
      >
        Reset reveals
      </button>
      <span aria-live="polite">
        {reveal.step} / {reveal.steps} reveals
      </span>
      <button
        className="button primary"
        disabled={busy || reveal.step >= reveal.steps}
        onClick={() => onStep(reveal.step + 1)}
      >
        Reveal next
      </button>
      <button
        className="button secondary"
        disabled={busy || reveal.step >= reveal.steps}
        onClick={() => onStep(reveal.steps)}
      >
        Reveal all
      </button>
    </div>
  );
}
