import type { Slide } from "./model";

/** Docking only affects editing. roundId continues to link scoring after detaching. */
export function dockedIds(slides: Slide[], index: number): Set<string> {
  const slide = slides[index];
  if (!slide) return new Set();
  return new Set(
    slides
      .filter(
        (s) =>
          s.id === slide.id ||
          (slide.kind === "round" &&
            slide.roundId &&
            s.roundId === slide.roundId &&
            !s.undocked &&
            s.kind !== "round"),
      )
      .map((s) => s.id),
  );
}
export function insertSlidesAfter(
  slides: Slide[],
  index: number,
  added: Slide[],
): Slide[] {
  return [...slides.slice(0, index + 1), ...added, ...slides.slice(index + 1)];
}
export function moveSlideGroup(
  slides: Slide[],
  from: number,
  to: number,
): Slide[] {
  if (!slides[from] || !slides[to] || from === to) return slides;
  const moving = dockedIds(slides, from);
  if (moving.has(slides[to].id)) return slides;
  const group = slides
    .filter((s) => moving.has(s.id))
    .map((s) =>
      s.id === slides[from].id && s.roundId && s.kind !== "round"
        ? { ...s, undocked: true }
        : s,
    );
  const remaining = slides.filter((s) => !moving.has(s.id));
  const targetIds =
    slides[from].kind === "round"
      ? dockedIds(slides, to)
      : new Set([slides[to].id]);
  const target = remaining
    .map((s, i) => (targetIds.has(s.id) ? i : -1))
    .filter((i) => i >= 0);
  const at = to > from ? Math.max(...target) + 1 : Math.min(...target);
  return [...remaining.slice(0, at), ...group, ...remaining.slice(at)];
}
export function moveSlideStep(
  slides: Slide[],
  index: number,
  direction: number,
): Slide[] {
  const ids = dockedIds(slides, index);
  const boundary =
    direction > 0
      ? Math.max(...slides.map((s, i) => (ids.has(s.id) ? i : -1)))
      : index;
  return moveSlideGroup(slides, index, boundary + direction);
}

export function duplicateSlideGroup(slides: Slide[], index: number): Slide[] {
  const ids = dockedIds(slides, index),
    parent = slides[index];
  const roundId =
    parent.kind === "round" && parent.roundId ? crypto.randomUUID() : undefined;
  const copies = slides
    .filter((s) => ids.has(s.id))
    .map((s) => ({
      ...s,
      id: crypto.randomUUID(),
      ...(roundId ? { roundId } : s.roundId ? { undocked: true } : {}),
    }));
  const last = Math.max(...slides.map((s, i) => (ids.has(s.id) ? i : -1)));
  return insertSlidesAfter(slides, last, copies);
}
