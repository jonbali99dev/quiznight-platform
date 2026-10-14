import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import type { PublicSlide } from "@/lib/model";

export function AnswerBars({
  slide,
  results,
  revealed,
  palette,
}: {
  slide: PublicSlide;
  results: { option: number; total: number }[];
  revealed: boolean;
  palette: string[];
}) {
  const totals = new Map(
    results.map((result) => [result.option, result.total]),
  );
  const max = Math.max(1, ...totals.values());
  return (
    <div
      className={`answer-bars ${revealed ? "answers-revealed" : ""}`}
      role="list"
      aria-label="Answer distribution"
      style={{ "--option-count": slide.options.length } as CSSProperties}
    >
      {slide.options.map((option, i) => {
        const total = totals.get(i) || 0;
        const correct = revealed && slide.correct?.includes(i);
        return (
          <div
            className="answer-column"
            role="listitem"
            aria-label={`${option}: ${total} answers${correct ? ", correct" : ""}`}
            key={i}
            style={
              { "--chart-color": palette[i % palette.length] } as CSSProperties
            }
          >
            <div className={`bar-heading ${correct ? "correct" : ""}`}>
              <b className="bar-letter">{String.fromCharCode(65 + i)}</b>
              <span className="correct-mark" aria-hidden="true">
                {correct && <Check strokeWidth={3} />}
              </span>
              <strong className="bar-total">{total}</strong>
            </div>
            <div className="bar-track">
              <div
                className={`bar-fill ${correct ? "correct" : ""}`}
                style={{
                  height: `${(total / max) * 100}%`,
                  animationDelay: `${Math.min(i, 6) * 70}ms`,
                }}
              />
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
