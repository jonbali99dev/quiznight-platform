import { describe, it, expect } from "vitest";
import {
  newSlide,
  sampleDeck,
  slideSchema,
  scoreAnswer,
  safeImage,
} from "../src/lib/model";
describe("competition scoring", () => {
  it("awards 1,000 at opening, 750 halfway, and approaches 500 before closing", () => {
    expect(scoreAnswer(0, 30, true)).toBe(1000);
    expect(scoreAnswer(15000, 30, true)).toBe(750);
    expect(scoreAnswer(29999, 30, true)).toBe(500);
  });
  it("rejects late, invalid-time, and incorrect answers", () => {
    expect(scoreAnswer(30000, 30, true)).toBe(0);
    expect(scoreAnswer(-1, 30, true)).toBe(0);
    expect(scoreAnswer(0, 30, false)).toBe(0);
  });
  it("keeps whole-round fixed scoring independent of answer order", () => {
    expect(scoreAnswer(29000, 30, true, "fixed")).toBe(1000);
  });
});
describe("modular slide validation", () => {
  it("accepts the complete coffee-night starter", () => {
    for (const s of sampleDeck())
      expect(slideSchema.safeParse(s).success).toBe(true);
  });
  it("validates map choices and joins without quiz answers", () => {
    expect(slideSchema.safeParse(newSlide("join")).success).toBe(true);
    expect(slideSchema.safeParse(newSlide("map")).success).toBe(true);
    expect(
      slideSchema.safeParse({
        ...newSlide("map"),
        mapCountries: ["340", "340", "222", "484"],
      }).success,
    ).toBe(false);
  });
  it("rejects a question without a correct answer or enough options", () => {
    const s = newSlide();
    expect(slideSchema.safeParse({ ...s, correct: [] }).success).toBe(false);
    expect(slideSchema.safeParse({ ...s, options: ["Only one"] }).success).toBe(
      false,
    );
    expect(slideSchema.safeParse({ ...s, correct: [11] }).success).toBe(false);
  });
  it("rejects invalid timers and unsupported scoring modes", () => {
    expect(slideSchema.safeParse({ ...newSlide(), duration: 0 }).success).toBe(
      false,
    );
    expect(
      slideSchema.safeParse({ ...newSlide(), scoring: "client-score" }).success,
    ).toBe(false);
  });
  it("does not render executable or protocol-relative image sources", () => {
    expect(safeImage("javascript:alert(1)")).toBe(false);
    expect(safeImage("//untrusted.example/picture")).toBe(false);
    expect(safeImage("https://example.com/picture.png")).toBe(true);
  });
});
