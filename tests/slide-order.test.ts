import { expect, it } from "vitest";
import { newSlide, roundWorkflow } from "../src/lib/model";
import {
  duplicateSlideGroup,
  insertSlidesAfter,
  moveSlideGroup,
  moveSlideStep,
} from "../src/lib/slide-order";
it("inserts workflows after selection, moves parent and children, and detaches independent children without losing scoring links", () => {
  const before = newSlide(),
    after = newSlide(),
    round = roundWorkflow("sensory");
  const slides = insertSlidesAfter([before, after], 0, round);
  expect(slides.map((s) => s.id)).toEqual([
    before.id,
    ...round.map((s) => s.id),
    after.id,
  ]);
  const moved = moveSlideStep(slides, 1, 1);
  expect(moved.map((s) => s.id)).toEqual([
    before.id,
    after.id,
    ...round.map((s) => s.id),
  ]);
  const detached = moveSlideGroup(slides, 2, 0);
  expect(detached[0]).toMatchObject({
    id: round[1].id,
    roundId: round[0].roundId,
    undocked: true,
  });
  const parentMoved = moveSlideGroup(detached, 2, 5);
  expect(parentMoved[0].id).toBe(round[1].id);
  expect(parentMoved.slice(-3).map((s) => s.id)).toEqual([
    round[0].id,
    round[2].id,
    round[3].id,
  ]);
});

it("duplicates a docked round with a fresh scoring identity and leaves detached slides independent", () => {
  const round = roundWorkflow("pour"),
    tail = newSlide();
  const slides = [...round, tail];
  const copied = duplicateSlideGroup(slides, 0);
  expect(copied).toHaveLength(9);
  const clone = copied.slice(4, 8);
  expect(clone.map((s) => s.kind)).toEqual(round.map((s) => s.kind));
  expect(new Set(clone.map((s) => s.roundId)).size).toBe(1);
  expect(clone[0].roundId).not.toBe(round[0].roundId);
  expect(new Set(copied.map((s) => s.id)).size).toBe(9);
});
