import type { Coffee, TastingConfig } from "@/lib/tasting";
import { correctAnswer, type TastingQuestion } from "@/lib/tasting-questions";
export function QuestionAnswerKey({
  config,
  question,
  onChange,
}: {
  config: TastingConfig;
  question: TastingQuestion;
  onChange: (id: string, value: Partial<Coffee>) => void;
}) {
  const applicable = config.coffees.filter((c) =>
    config.samples.some(
      (s) =>
        s.coffeeId === c.id &&
        (!question.sampleIds || question.sampleIds.includes(s.id)),
    ),
  );
  return (
    <fieldset className="question-answer-key">
      <legend>Correct answers</legend>
      <p className="small muted">
        Private answer key. Choose the answer for each applicable coffee.
      </p>
      {!applicable.length && <p>No samples selected for this question.</p>}
      {applicable.map((coffee) => {
        const labels = config.samples
          .filter(
            (s) =>
              s.coffeeId === coffee.id &&
              (!question.sampleIds || question.sampleIds.includes(s.id)),
          )
          .map((s) => s.label)
          .join(", ");
        const name = `Sample ${labels} · ${coffee.name}`;
        if (question.kind === "altitude")
          return (
            <div key={coffee.id} className="stack">
              <b>{name}</b>
              <label>
                Actual altitude (m)
                <input
                  type="number"
                  min={0}
                  max={6000}
                  value={coffee.altitude}
                  onChange={(e) =>
                    onChange(coffee.id, { altitude: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Above / below threshold (m)
                <input
                  type="number"
                  min={0}
                  max={6000}
                  value={
                    coffee.altitudeThreshold ?? config.fields.altitudeThreshold
                  }
                  onChange={(e) =>
                    onChange(coffee.id, {
                      altitudeThreshold: Number(e.target.value),
                    })
                  }
                />
              </label>
              <p>
                Correct:{" "}
                {
                  question.options.find(
                    (o) =>
                      o.id ===
                      correctAnswer(
                        question,
                        coffee,
                        config.fields.altitudeThreshold,
                      ),
                  )?.label
                }
              </p>
            </div>
          );
        const value = correctAnswer(
          question,
          coffee,
          config.fields.altitudeThreshold,
        );
        return (
          <label className="attribute-row" key={coffee.id}>
            Correct answer · {name}
            <select
              value={question.options.some((o) => o.id === value) ? value : ""}
              onChange={(e) => {
                const answer = e.target.value;
                if (question.kind === "custom")
                  onChange(coffee.id, {
                    answers: { ...coffee.answers, [question.id]: answer },
                  });
                else if (question.kind === "decaf")
                  onChange(coffee.id, { decaf: answer === "yes" });
                else onChange(coffee.id, { [question.kind]: answer });
              }}
            >
              <option value="" disabled>
                Choose correct answer
              </option>
              {question.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </fieldset>
  );
}
