import { expect, test } from "@playwright/test";
import { sampleDeck, type Deck, type SessionState } from "../../src/lib/model";
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "host@example.test",
  role: "authenticated",
  aud: "authenticated",
  is_anonymous: false,
};
const session = {
  access_token: "browser-test-token",
  refresh_token: "browser-refresh",
  expires_at: 4102444800,
  expires_in: 3600,
  token_type: "bearer",
  user,
};
const deck: Deck = {
  id: "00000000-0000-4000-8000-000000000100",
  title: "A night with SlurpsUp",
  slides: sampleDeck(),
  updated_at: "2026-10-13T00:00:00Z",
  revision: 1,
};
test("private library and editor preserve typing, autosave and slide ordering", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-host", JSON.stringify(s)),
    session,
  );
  let saved = structuredClone(deck);
  await page.route("**/auth/v1/user", (r) => r.fulfill({ json: user }));
  await page.route("**/rest/v1/rpc/quiz_api", async (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "library")
      return r.fulfill({ json: { decks: [saved], sessions: [] } });
    if (action === "save_deck") {
      saved = { ...payload.deck, revision: saved.revision + 1 };
      return r.fulfill({ json: saved });
    }
    return r.fulfill({ json: {} });
  });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: deck.title, exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit deck", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Headline", exact: true })
    .fill("Coffee brings us together.");
  await expect(page.locator(".editor-canvas h1")).toHaveText(
    "Coffee brings us together.",
  );
  await expect(page.getByText("All changes saved")).toBeVisible();
  expect(saved.slides[0].title).toBe("Coffee brings us together.");
  await page.getByRole("button", { name: "Add slide", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Headline", exact: true }),
  ).toHaveValue("Your next question");
  await page
    .getByRole("button", { name: "Move slide earlier", exact: true })
    .click();
  await expect(
    page.locator(".thumbnail.active .thumbnail-select>span"),
  ).toHaveText("07");
  await page.screenshot({ path: "test-results/editor.png", fullPage: true });
});
test("host sign-in fields keep focus while typing", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Host workspace/ }).click();
  const field = page.getByLabel("Email", { exact: true });
  await field.pressSequentially("host@example.test");
  await expect(field).toHaveValue("host@example.test");
  await expect(field).toBeFocused();
});
test("studio has no horizontal overflow on a narrow screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Create a deck", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Create a deck", exact: true })
    .focus();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/studio-mobile.png",
    fullPage: true,
  });
});
test("participant can join and lock a single answer without exposing its score", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let answered = false;
  let revealed = false;
  const slide = { ...deck.slides[2] };
  delete (slide as Partial<typeof slide>).correct;
  const state = (): SessionState => ({
    id: deck.id,
    title: deck.title,
    code: "ABC123",
    mode: "team",
    status: "live",
    phase: revealed ? "revealed" : "answering",
    index: 2,
    slide: revealed ? { ...slide, correct: [0] } : slide,
    slideCount: 7,
    serverTime: new Date().toISOString(),
    openedAt: new Date(Date.now() - 500).toISOString(),
    deadline: new Date(Date.now() + 29000).toISOString(),
    attempt: "00000000-0000-4000-8000-000000000200",
    registrationOpen: true,
    standings: [],
    roundSlides: [],
    answeredCount: answered ? 1 : 0,
    entryCount: 1,
    entry: { id: "entry", name: "The Bean Team" },
    myAnswers: answered
      ? [
          {
            id: "answer",
            slide_id: slide.id,
            entry_id: "entry",
            name: "The Bean Team",
            answer: 0,
            points: revealed ? 990 : (null as unknown as number),
            elapsed_ms: 1,
          },
        ]
      : [],
  });
  await page.route("**/auth/v1/signup", (r) =>
    r.fulfill({ json: { ...session, user: { ...user, is_anonymous: true } } }),
  );
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "join") return r.fulfill({ json: { id: deck.id } });
    if (action === "answer") {
      expect(payload.answer).toBe(0);
      answered = true;
      return r.fulfill({ json: { accepted: true } });
    }
    if (action === "state") return r.fulfill({ json: state() });
    return r.fulfill({ json: {} });
  });
  await page.goto("/join?code=ABC123");
  await page.getByLabel("Team name", { exact: true }).fill("The Bean Team");
  await page.getByLabel("Player 1", { exact: true }).fill("Jo");
  await page.getByRole("button", { name: "Let’s do this" }).click();
  await expect(page.getByRole("heading", { name: slide.title })).toBeVisible();
  await page.getByRole("button", { name: /Blueberries/ }).click();

  await expect(
    page.getByRole("heading", { name: "Answer received", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Blueberries/ })).toHaveCount(
    0,
  );
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Answer received", exact: true }),
  ).toBeVisible();
  expect(answered).toBe(true);
  await expect(page.getByText(/points/)).toHaveCount(0);
  revealed = true;
  await expect(
    page.getByRole("heading", { name: "Correct!", exact: true }),
  ).toBeVisible({ timeout: 6000 });
  await expect(page.getByText("990 points", { exact: true })).toBeVisible();
  await page.screenshot({
    path: "test-results/participant.png",
    fullPage: true,
  });
});

test("preview keeps every slide at 16:9 and hides choices until its countdown finishes", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create a deck", exact: true })
    .click();
  const frame = page.locator(".editor-canvas .slide-frame");
  for (const kind of [
    "title",
    "content",
    "round",
    "question",
    "preference",
    "leaderboard",
    "join",
    "map",
  ]) {
    await page
      .getByRole("combobox", { name: "Slide type", exact: true })
      .selectOption(kind);
    const bounds = await frame.boundingBox();
    expect(bounds!.width / bounds!.height).toBeCloseTo(16 / 9, 2);
  }
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("question");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Presentation preview" });
  await expect(dialog.locator(".slide-option")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  await expect(dialog.locator(".slide-clock")).toHaveText("3");
  await expect(dialog.locator(".slide-option")).toHaveCount(4, {
    timeout: 5000,
  });
  await expect(dialog.locator(".slide-option.correct")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Reveal", exact: true }).click();
  await expect(dialog.locator(".slide-option.correct")).toHaveCount(1);
  await page.screenshot({
    path: "test-results/presentation-preview.png",
    fullPage: true,
  });
});

test("deck backgrounds inherit and individual slides override them", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create a deck", exact: true })
    .click();
  await page.getByRole("button", { name: "Deck style", exact: true }).click();
  await page.getByLabel("Background colour", { exact: true }).fill("#123456");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  const canvas = page.locator(".editor-canvas .slide-canvas");
  await expect(canvas).toHaveCSS("background-color", "rgb(18, 52, 86)");
  await page.getByText("Slide appearance", { exact: true }).click();
  await page.getByLabel("Use deck background", { exact: true }).uncheck();
  await page.getByLabel("Background colour", { exact: true }).fill("#fedcba");
  await expect(canvas).toHaveCSS("background-color", "rgb(254, 220, 186)");
  await page.getByLabel("Use deck background", { exact: true }).check();
  await expect(canvas).toHaveCSS("background-color", "rgb(18, 52, 86)");
});

function liveState(phase: SessionState["phase"] = "ready"): SessionState {
  const slide = { ...deck.slides[2] };
  delete (slide as Partial<typeof slide>).correct;
  return {
    id: deck.id,
    title: deck.title,
    code: "ABC123",
    mode: "team",
    status: "live",
    phase,
    index: 2,
    slide,
    slideCount: 7,
    slides: deck.slides,
    serverTime: new Date().toISOString(),
    openedAt: null,
    deadline: null,
    attempt: null,
    registrationOpen: true,
    standings: [],
    roundSlides: [],
    answeredCount: 0,
    entryCount: 1,
    myAnswers: [],
    displayToken: "display-token",
  };
}

test("phone controller starts a countdown and reveals scored results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-host", JSON.stringify(s)),
    session,
  );
  await page.route("**/auth/v1/user", (r) => r.fulfill({ json: user }));
  let phase: SessionState["phase"] = "ready";
  let opened = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "host_action") {
      if (payload.command === "begin") {
        phase = "countdown";
        opened = Date.now() + 3000;
      }
      if (payload.command === "close") phase = "closed";
      if (payload.command === "reveal") phase = "revealed";
      return r.fulfill({ json: { ok: true } });
    }
    const s = liveState(phase);
    if (phase === "countdown" && Date.now() >= opened) {
      phase = "answering";
      s.phase = phase;
    }
    s.openedAt = opened ? new Date(opened).toISOString() : null;
    s.deadline = opened ? new Date(opened + 30000).toISOString() : null;
    s.attempt = opened ? "attempt" : null;
    if (["ready", "countdown"].includes(s.phase)) s.slide.options = [];
    if (s.phase === "revealed") s.slide.correct = [0];
    return r.fulfill({ json: s });
  });
  await page.goto(`/controller/${deck.id}`);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".slide-option")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reveal results", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".slide-option")).toHaveCount(3, { timeout: 6000 });
  await page
    .getByRole("button", { name: "Close answers", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Reveal results", exact: true })
    .click();
  await expect(page.locator(".slide-option.correct")).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/controller-mobile.png",
    fullPage: true,
  });
});

test("venue fullscreen hides console chrome and preserves the slide ratio", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    session,
  );
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: liveState("answering") }),
  );
  await page.goto(`/display/${deck.id}?token=display-token`);
  await page
    .getByRole("button", { name: "Full screen ↗", exact: true })
    .click();
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement?.className))
    .toBe("venue");
  await expect(page.locator(".venue-bar")).toBeHidden();
  const frame = await page.locator(".slide-frame").boundingBox();
  expect(frame!.width / frame!.height).toBeCloseTo(16 / 9, 2);
  await page.screenshot({ path: "test-results/venue-fullscreen.png" });
});

test("picture layouts stay inside the fixed canvas", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create a deck", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("content");
  await page
    .getByRole("textbox", { name: "Headline", exact: true })
    .fill("Picture round");
  await page
    .getByRole("textbox", { name: "Supporting text", exact: true })
    .fill("Identify this coffee.");
  await page.route("https://example.test/picture.png", (r) =>
    r.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/qQAAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  await page
    .getByRole("textbox", { name: "Image URL", exact: true })
    .fill("https://example.test/picture.png");
  await page.getByText("Slide appearance", { exact: true }).click();
  for (const layout of ["left", "right", "large", "fullscreen", "background"]) {
    await page
      .getByRole("combobox", { name: "Image layout", exact: true })
      .selectOption(layout);
    const frame = await page
      .locator(".editor-canvas .slide-frame")
      .boundingBox();
    const image = await page.locator(".editor-canvas img").boundingBox();
    expect(image).not.toBeNull();
    expect(image!.x).toBeGreaterThanOrEqual(frame!.x - 1);
    expect(image!.y).toBeGreaterThanOrEqual(frame!.y - 1);
    expect(image!.x + image!.width).toBeLessThanOrEqual(
      frame!.x + frame!.width + 1,
    );
    expect(image!.y + image!.height).toBeLessThanOrEqual(
      frame!.y + frame!.height + 1,
    );
  }
});
