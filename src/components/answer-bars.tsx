import type { CSSProperties } from "react";
import { Check, X } from "lucide-react";
import type { PublicSlide } from "@/lib/model";

export function AnswerBars({
  slide,
  results,
  revealed,
  palette,
  countsVisible = true,
}: {
  slide: PublicSlide;
  results: { option: number; total: number }[];
  revealed: boolean;
  palette: string[];
  countsVisible?: boolean;
}) {
  const totals = new Map(
    results.map((result) => [result.option, result.total]),
  );
  const max = Math.max(1, ...totals.values());
  return (
    <div
      className={`answer-bars ${revealed ? "answers-revealed" : ""} ${countsVisible ? "" : "answer-baseline"}`}
      role="list"
      aria-label={countsVisible ? "Answer distribution" : "Answer choices"}
      style={{ "--option-count": slide.options.length } as CSSProperties}
    >
      {slide.options.map((option, i) => {
        const total = totals.get(i) || 0;
        const correct = revealed && slide.correct?.includes(i);
        return (
          <div
            className="answer-column"
            role="listitem"
            aria-label={
              countsVisible
                ? `${option}: ${total} answers${correct ? ", correct" : ""}`
                : option
            }
            key={i}
            style={
              {
                "--chart-color": palette[i % palette.length],
                "--bar-height": countsVisible
                  ? `${(total / max) * 100}%`
                  : "0%",
                "--bar-delay": `${Math.min(i, 6) * 70}ms`,
              } as CSSProperties
            }
          >
            <div className="bar-track">
              <div
                className={`bar-heading ${countsVisible ? "tally-moving" : ""} ${correct ? "correct" : ""}`}
              >
                <b className="bar-letter">{String.fromCharCode(65 + i)}</b>
                <span className="correct-mark" aria-hidden="true">
                  {revealed &&
                    (correct ? (
                      <Check strokeWidth={3} />
                    ) : (
                      <X strokeWidth={2.5} />
                    ))}
                </span>
                <strong className="bar-total">
                  {countsVisible ? total : ""}
                </strong>
              </div>
              {countsVisible && (
                <div className={`bar-fill ${correct ? "correct" : ""}`} />
              )}
            </div>
            <div className="bar-label" title={option}>
              {option}
            </div>
          </div>
        );
      })}
    </div>
  );
}
