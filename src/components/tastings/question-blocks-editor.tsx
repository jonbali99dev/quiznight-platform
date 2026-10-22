"use client";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { TastingConfig } from "@/lib/tasting";
import { blockSettings, type TastingQuestion } from "@/lib/tasting-questions";

export function QuestionBlocksEditor({
  config,
  onChange,
  onEdit,
}: {
  config: TastingConfig;
  onChange: (config: TastingConfig) => void;
  onEdit: (id: string) => void;
}) {
  const { questions, questionBlocks: blocks } = blockSettings(config);
  const patch = (p: Partial<TastingConfig>) =>
    onChange({ ...config, questions, questionBlocks: blocks, ...p });
  function addQuestion(blockId: string, text: boolean) {
    const q: TastingQuestion = {
      id: crypto.randomUUID(),
      kind: "custom",
      scope: "event",
      blockId,
      label: text ? "Written question" : "Multiple-choice question",
      enabled: true,
      points: text ? 0 : 1,
      input: text ? "text" : "buttons",
      ...(text ? { marking: "unscored" as const } : {}),
      options: text
        ? []
        : [
            { id: "choice-1", label: "Option 1" },
            { id: "choice-2", label: "Option 2" },
          ],
    };
    patch({ questions: [...questions, q] });
    onEdit(q.id);
  }
  return (
    <section className="tasting-panel question-blocks-editor">
      <h2>External question blocks</h2>
      <p className="small muted">
        Standalone sections on phones. Place them before, between, or after
        coffees. Each coffee keeps its own enabled questions.
      </p>
      {blocks.map((block, blockIndex) => {
        const members = questions.filter(
          (q) => q.scope === "event" && q.blockId === block.id,
        );
        return (
          <fieldset className="question-block-editor" key={block.id}>
            <legend>Block {blockIndex + 1}</legend>
            <div className="attribute-row">
              <label>
                Block title
                <input
                  maxLength={80}
                  value={block.title}
                  onChange={(e) =>
                    patch({
                      questionBlocks: blocks.map((b) =>
                        b.id === block.id ? { ...b, title: e.target.value } : b,
                      ),
                    })
                  }
                />
              </label>
              <label>
                Block position
                <select
                  value={block.afterSample}
                  onChange={(e) =>
                    patch({
                      questionBlocks: blocks.map((b) =>
                        b.id === block.id
                          ? { ...b, afterSample: e.target.value }
                          : b,
                      ),
                    })
                  }
                >
                  <option value="start">Before all coffees</option>
                  {config.samples.map((s) => (
                    <option key={s.id} value={s.id}>
                      After coffee {s.label}
                    </option>
                  ))}
                  <option value="end">After all coffees</option>
                </select>
              </label>
            </div>
            <div className="row">
              {[-1, 1].map((d) => (
                <button
                  type="button"
                  key={d}
                  className="icon-button"
                  aria-label={`Move block ${block.title} ${d < 0 ? "up" : "down"}`}
                  disabled={
                    blockIndex + d < 0 || blockIndex + d >= blocks.length
                  }
                  onClick={() => {
                    const next = [...blocks];
                    [next[blockIndex], next[blockIndex + d]] = [
                      next[blockIndex + d],
                      next[blockIndex],
                    ];
                    patch({ questionBlocks: next });
                  }}
                >
                  {d < 0 ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
                </button>
              ))}
              <button
                type="button"
                className="button secondary"
                onClick={() =>
                  patch({
                    questionBlocks: blocks.filter((b) => b.id !== block.id),
                    questions: questions.filter((q) => q.blockId !== block.id),
                    eventAnswerKeys: Object.fromEntries(
                      Object.entries(config.eventAnswerKeys || {}).filter(
                        ([id]) => !members.some((q) => q.id === id),
                      ),
                    ),
                  })
                }
              >
                <Trash2 size={16} />
                Remove block
              </button>
            </div>
            <ol className="block-question-list">
              {members.map((q, index) => (
                <li key={q.id}>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={q.enabled}
                      onChange={(e) =>
                        patch({
                          questions: questions.map((v) =>
                            v.id === q.id
                              ? { ...v, enabled: e.target.checked }
                              : v,
                          ),
                        })
                      }
                    />
                    {q.label}
                  </label>
                  <span className="small">
                    {q.marking === "unscored" ? "Unscored" : `${q.points} pts`}
                  </span>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => onEdit(q.id)}
                  >
                    Edit question
                  </button>
                  {[-1, 1].map((d) => (
                    <button
                      type="button"
                      className="icon-button"
                      key={d}
                      aria-label={`Move ${q.label} ${d < 0 ? "up" : "down"}`}
                      disabled={index + d < 0 || index + d >= members.length}
                      onClick={() => {
                        const next = [...questions],
                          a = questions.indexOf(q),
                          b = questions.indexOf(members[index + d]);
                        [next[a], next[b]] = [next[b], next[a]];
                        patch({ questions: next });
                      }}
                    >
                      {d < 0 ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remove ${q.label}`}
                    onClick={() =>
                      patch({
                        questions: questions.filter((v) => v.id !== q.id),
                        eventAnswerKeys: Object.fromEntries(
                          Object.entries(config.eventAnswerKeys || {}).filter(
                            ([id]) => id !== q.id,
                          ),
                        ),
                      })
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ol>
            <div className="row">
              <button
                type="button"
                className="button secondary"
                disabled={questions.length >= 20}
                onClick={() => addQuestion(block.id, false)}
              >
                <Plus size={16} />
                Add multiple-choice question
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={questions.length >= 20}
                onClick={() => addQuestion(block.id, true)}
              >
                <Plus size={16} />
                Add text question
              </button>
            </div>
          </fieldset>
        );
      })}
      <button
        type="button"
        className="button secondary"
        disabled={blocks.length >= 20}
        onClick={() =>
          patch({
            questionBlocks: [
              ...blocks,
              {
                id: crypto.randomUUID(),
                title: "External questions",
                afterSample: "end",
              },
            ],
          })
        }
      >
        <Plus size={16} />
        Add external question block
      </button>
    </section>
  );
}
