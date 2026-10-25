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
  await expect(page.getByText("Hello, host")).toBeVisible();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: /Hello, host/ }).click();
  await expect(page.getByText("Hello, host")).toBeVisible();
  await expect(
    page.getByRole("button", { name: deck.title, exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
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
test("overflow warning stays clear on a new deck and catches real clipped text", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  const warning = page.getByText(
    "Content extends outside this slide. Reduce the text size, padding or amount of text.",
    { exact: true },
  );
  await expect(warning).toHaveCount(0);
  await page.screenshot({
    path: "test-results/new-deck-no-overflow.png",
    caret: "initial",
  });
  for (const kind of [
    "question",
    "preference",
    "join",
    "map",
    "leaderboard",
    "title",
  ]) {
    await page
      .getByRole("combobox", { name: "Slide type", exact: true })
      .selectOption(kind);
    await expect(warning).toHaveCount(0);
  }
  await page
    .getByRole("textbox", { name: "Supporting text", exact: true })
    .fill(Array(35).fill("Too much text for one slide.").join("\n"));
  await expect(warning).toBeVisible();
  await page
    .getByRole("textbox", { name: "Supporting text", exact: true })
    .fill("A short caption.");
  await expect(warning).toHaveCount(0);
});

test("preview geometry stays fixed across pointer movement and phone content changes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1365, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("question");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Presentation preview" });
  const stage = dialog.locator(".preview-stage");
  const before = await stage.boundingBox();
  for (const [x, y] of [
    [20, 20],
    [300, 400],
    [1000, 700],
    [650, 300],
    [1100, 150],
  ]) {
    await page.mouse.move(x, y);
    const after = await stage.boundingBox();
    expect(after).toEqual(before);
  }
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    dialog.locator(".preview-phone .phone-options button"),
  ).toHaveCount(4, { timeout: 5000 });
  expect(await stage.boundingBox()).toEqual(before);
  await dialog.locator(".preview-phone .phone-options button").first().click();
  await expect(dialog.locator(".phone-waiting")).toBeVisible();
  expect(await stage.boundingBox()).toEqual(before);
});

test("two-screen preview simulates phone submissions and grows venue bars only on reveal", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    requests++;
    return r.fulfill({ json: {} });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("question");
  await page
    .getByRole("textbox", { name: "Headline", exact: true })
    .fill("Is Gesha overrated?");
  await page
    .getByRole("textbox", { name: "Supporting text", exact: true })
    .fill("");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "Presentation preview" });
  await expect(
    preview.getByRole("heading", { name: "Venue screen", exact: true }),
  ).toBeVisible();
  await expect(
    preview.getByRole("heading", { name: "Phone screen", exact: true }),
  ).toBeVisible();
  await preview
    .getByRole("checkbox", { name: "Example responses", exact: true })
    .uncheck();
  await preview
    .getByRole("checkbox", { name: "Automatic close and reveal", exact: true })
    .uncheck();
  await expect(
    preview.locator(".preview-phone .phone-options button"),
  ).toHaveCount(0);
  await preview.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    preview.locator(".preview-phone .phone-options button"),
  ).toHaveCount(4, { timeout: 5000 });
  await expect(preview.locator(".answer-baseline .answer-column")).toHaveCount(
    4,
  );
  await expect(preview.locator(".bar-fill")).toHaveCount(0);
  await preview.locator(".preview-phone .phone-options button").first().click();
  await expect(preview.locator(".preview-phone .phone-waiting")).toBeVisible();
  await preview.getByRole("button", { name: "Reveal", exact: true }).click();
  await expect(
    preview.getByRole("listitem", { name: "Option A: 1 answers" }),
  ).toBeVisible();
  await expect(preview.locator(".preview-phone .phone-outcome")).toHaveCount(0);
  await expect(preview.locator(".preview-phone .phone-outcome")).toContainText(
    "Correct!",
    { timeout: 5000 },
  );
  const venue = await preview.locator(".preview-venue").boundingBox();
  const phone = await preview.locator(".preview-participant").boundingBox();
  expect(phone!.x).toBeGreaterThan(venue!.x + venue!.width);
  expect(requests).toBe(0);
  await page.screenshot({
    path: "test-results/two-screen-preview.png",
    caret: "initial",
  });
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
    page.getByRole("button", { name: "Create", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create", exact: true }).focus();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/studio-mobile.png",
    caret: "initial",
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
  await page.getByRole("button", { name: "Join game" }).click();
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
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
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
  await dialog
    .getByRole("checkbox", { name: "Automatic close and reveal" })
    .uncheck();
  await expect(dialog.locator(".answer-column")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  await expect(dialog.locator(".slide-clock")).toHaveText("3");
  await expect(dialog.locator(".answer-column")).toHaveCount(4, {
    timeout: 5000,
  });
  await expect(dialog.locator(".bar-fill")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Reveal", exact: true }).click();
  await expect(
    dialog.getByRole("list", { name: "Answer distribution" }),
  ).toBeVisible();
  await expect(dialog.locator(".bar-fill.correct")).toHaveCount(0);
  await expect(dialog.locator(".bar-fill.correct")).toHaveCount(1, {
    timeout: 5000,
  });
  await page.screenshot({
    path: "test-results/presentation-preview.png",
    fullPage: true,
  });
});

test("deck backgrounds inherit and individual slides override them", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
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
  let revealAt = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "host_action") {
      if (payload.command === "begin") {
        phase = "countdown";
        opened = Date.now() + 3000;
      }
      if (payload.command === "close") phase = "closed";
      if (payload.command === "reveal") {
        phase = "revealing";
        revealAt = Date.now() + 3000;
      }
      return r.fulfill({ json: { ok: true } });
    }
    const s = liveState(phase);
    if (phase === "revealing" && Date.now() >= revealAt) {
      phase = "revealed";
      s.phase = phase;
    }
    s.revealAt = revealAt ? new Date(revealAt).toISOString() : null;
    if (phase === "countdown" && Date.now() >= opened) {
      phase = "answering";
      s.phase = phase;
    }
    s.openedAt = opened ? new Date(opened).toISOString() : null;
    s.deadline = opened ? new Date(opened + 30000).toISOString() : null;
    s.attempt = opened ? "attempt" : null;
    if (["ready", "countdown"].includes(s.phase)) s.slide.options = [];
    if (s.phase === "revealed") s.slide.correct = [0];
    if (["revealing", "revealed"].includes(s.phase))
      s.results = [
        { option: 0, total: 5 },
        { option: 1, total: 2 },
        { option: 2, total: 1 },
      ];
    return r.fulfill({ json: s });
  });
  await page.goto(`/controller/${deck.id}`);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator(".answer-column")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Reveal results", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".answer-column")).toHaveCount(3, {
    timeout: 6000,
  });
  await page
    .getByRole("button", { name: "Close answers", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Reveal results", exact: true })
    .click();
  await expect(
    page.getByRole("list", { name: "Answer distribution" }),
  ).toBeVisible();
  await expect(page.locator(".bar-fill.correct")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Next", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".bar-fill.correct")).toHaveCount(1, {
    timeout: 5000,
  });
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
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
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

test("editor sections keep image controls together and allow image-only slides", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  for (const name of [
    "Layout",
    "Title & text",
    "Image",
    "Quiz & parameters",
    "Host notes",
  ]) {
    if (name === "Quiz & parameters")
      await page
        .getByRole("combobox", { name: "Slide type", exact: true })
        .selectOption("question");
    await expect(page.getByRole("group", { name, exact: true })).toBeVisible();
  }
  const imageGroup = page.getByRole("group", { name: "Image", exact: true });
  await expect(
    imageGroup.getByRole("combobox", { name: "Image layout", exact: true }),
  ).toBeVisible();
  await imageGroup
    .getByRole("button", { name: "Image only", exact: true })
    .click();
  await expect(page.locator(".editor-canvas h1")).toHaveCount(0);
  await expect(
    page.locator(".editor-canvas .slide-body,.editor-canvas .slide-top"),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Headline", exact: true }),
  ).not.toBeEmpty();
  await page
    .getByRole("checkbox", { name: "Show title on slide", exact: true })
    .check();
  await expect(page.locator(".editor-canvas h1")).toBeVisible();
});

test("venue map fills the slide, uses dots and reveals country names", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("map");
  await page
    .getByRole("textbox", { name: "Headline", exact: true })
    .fill("Find Honduras");
  await page
    .getByRole("textbox", { name: "Supporting text", exact: true })
    .fill("");
  const frame = await page.locator(".editor-canvas .slide-frame").boundingBox();
  const map = await page.locator(".editor-canvas .country-map").boundingBox();
  expect(map!.width).toBeCloseTo(frame!.width, 0);
  expect(map!.height).toBeLessThan(frame!.height);
  expect(map!.height).toBeGreaterThan(frame!.height * 0.75);
  const tally = await page.locator(".editor-canvas .map-tallies").boundingBox();
  expect(map!.y + map!.height).toBeLessThanOrEqual(tally!.y);
  await expect(page.locator(".editor-canvas .map-dot")).toHaveCount(4);
  await expect(page.locator(".editor-canvas .slide-option")).toHaveCount(0);
  await expect(page.locator(".editor-canvas .map-tallies")).toHaveCount(1);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Presentation preview" });
  await dialog
    .getByRole("checkbox", { name: "Automatic close and reveal" })
    .uncheck();
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  await expect(dialog.locator(".map-dot")).toHaveCount(4, { timeout: 5000 });
  await dialog.getByRole("button", { name: "Reveal", exact: true }).click();
  await expect(dialog.locator(".map-tallies")).not.toContainText("Honduras");
  await expect(dialog.locator(".map-tallies")).toContainText("Honduras", {
    timeout: 5000,
  });
  await expect(dialog.locator("path.correct")).toHaveCount(1);
  await page.screenshot({
    path: "test-results/map-full-slide.png",
    fullPage: true,
  });
});

test("join preview centres its QR, code and address", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("join");
  await page
    .getByRole("textbox", { name: "Headline", exact: true })
    .fill("Join the game");
  await page
    .getByRole("textbox", { name: "Supporting text", exact: true })
    .fill("");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Presentation preview" });
  await dialog
    .getByRole("checkbox", { name: "Automatic close and reveal" })
    .uncheck();
  const frame = await dialog.locator(".slide-frame").boundingBox();
  for (const selector of [".join-qr", ".slide-join strong", ".slide-join p"]) {
    const box = await dialog.locator(selector).boundingBox();
    expect(box!.x + box!.width / 2).toBeCloseTo(frame!.x + frame!.width / 2, 0);
  }
  await page.screenshot({
    path: "test-results/join-centred.png",
    fullPage: true,
  });
});

test("venue bars appear only for the staged reveal and reduced motion preserves results", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    session,
  );
  let stage: SessionState["phase"] = "answering";
  let revealAt = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    if (stage === "revealing" && Date.now() >= revealAt) stage = "revealed";
    const state = liveState(stage);
    state.revealAt = revealAt ? new Date(revealAt).toISOString() : null;
    if (["revealing", "revealed"].includes(stage))
      state.results = [
        { option: 0, total: 5 },
        { option: 1, total: 2 },
        { option: 2, total: 1 },
      ];
    if (stage === "revealed") state.slide.correct = [0];
    return r.fulfill({ json: state });
  });
  await page.goto(`/display/${deck.id}?token=display-token`);
  await expect(page.locator(".answer-column")).toHaveCount(3);
  await expect(
    page.getByRole("list", { name: "Answer distribution" }),
  ).toHaveCount(0);
  stage = "closed";
  await page.reload();
  await expect(
    page.getByRole("list", { name: "Answer distribution" }),
  ).toHaveCount(0);
  stage = "revealing";
  revealAt = Date.now() + 3000;
  await page.reload();
  await expect(
    page.getByRole("list", { name: "Answer distribution" }),
  ).toBeVisible();
  await expect(page.locator(".bar-fill.correct")).toHaveCount(0);
  await expect(page.locator(".bar-fill").first()).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(page.locator(".bar-fill.correct")).toHaveCount(1, {
    timeout: 5000,
  });
  await expect(
    page.getByRole("listitem", { name: /Blueberries.*5 answers, correct/ }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/venue-bars.png" });
});

test("vote bars grow from a shared baseline even with wrapped labels", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    session,
  );
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const state = liveState("revealed");
    state.slide.options = [
      "Short",
      "A much longer answer that wraps across several lines",
      "None",
    ];
    state.slide.correct = [1];
    state.results = [
      { option: 0, total: 8 },
      { option: 1, total: 4 },
      { option: 2, total: 0 },
    ];
    return r.fulfill({ json: state });
  });
  await page.goto(`/display/${deck.id}?token=display-token`);
  await expect(page.locator(".bar-fill")).toHaveCount(3);
  // Isolate bar growth from the venue slide's own entrance translation.
  await page
    .locator(".slide-transition")
    .evaluate((element) =>
      element.getAnimations().forEach((animation) => animation.finish()),
    );
  const tracks = await page.locator(".bar-track").evaluateAll((elements) =>
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    }),
  );
  for (const track of tracks) {
    expect(track.top).toBeCloseTo(tracks[0].top, 1);
    expect(track.bottom).toBeCloseTo(tracks[0].bottom, 1);
  }
  const first = page.locator(".bar-fill").first();
  const growth = await first.evaluate(async (element) => {
    const animation = element.getAnimations()[0];
    animation.pause();
    const duration = Number(animation.effect!.getTiming().duration);
    animation.currentTime = duration * 0.15;
    await new Promise(requestAnimationFrame);
    const early = element.getBoundingClientRect();
    animation.finish();
    await new Promise(requestAnimationFrame);
    const final = element.getBoundingClientRect();
    return {
      early: early.height,
      final: final.height,
      bottomShift: early.bottom - final.bottom,
    };
  });
  expect(growth.early).toBeGreaterThan(0);
  expect(growth.early).toBeLessThan(growth.final * 0.8);
  expect(growth.bottomShift).toBeCloseTo(0, 1);
  await page
    .locator(".bar-fill")
    .evaluateAll((elements) =>
      elements.forEach((element) =>
        element.getAnimations().forEach((animation) => animation.finish()),
      ),
    );
  const heights = await page
    .locator(".bar-fill")
    .evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().height),
    );
  expect(heights[1] / heights[0]).toBeCloseTo(0.5, 2);
  expect(heights[2]).toBe(0);
  const correct = page.getByRole("listitem", {
    name: /longer answer.*4 answers, correct/,
  });
  await expect(correct.locator(".bar-heading")).toContainText("B");
  await expect(correct.locator(".bar-heading")).toContainText("4");
  await expect(correct.locator(".bar-heading svg")).toBeVisible();
  await page.screenshot({ path: "test-results/venue-bars-aligned.png" });
});

test("leaderboard animation settles on the actual names, ranks and scores", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("leaderboard");
  await page
    .getByRole("textbox", { name: "Headline", exact: true })
    .fill("Standings");
  await page
    .getByRole("textbox", { name: "Supporting text", exact: true })
    .fill("");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Presentation preview" });
  await dialog
    .getByRole("checkbox", { name: "Automatic close and reveal" })
    .uncheck();
  await dialog
    .getByRole("button", { name: "Reveal standings", exact: true })
    .click();
  await expect(dialog.locator(".standings > div")).toHaveCount(4);
  await expect(dialog.locator(".standings > div").first()).toContainText(
    "Bean Team",
  );
  await expect(dialog.locator(".score-bar-fill")).toHaveCount(4);
  const growth = await dialog
    .locator(".score-bar-fill")
    .evaluateAll(async (elements) => {
      const animations = elements.map((element) => element.getAnimations()[0]);
      animations.forEach((animation) => {
        animation.pause();
        const timing = animation.effect!.getTiming();
        animation.currentTime =
          (timing.delay ?? 0) + Number(timing.duration) * 0.2;
      });
      await new Promise(requestAnimationFrame);
      const early = elements.map(
        (element) => element.getBoundingClientRect().width,
      );
      animations.forEach((animation) => animation.finish());
      await new Promise(requestAnimationFrame);
      const final = elements.map(
        (element) => element.getBoundingClientRect().width,
      );
      return { early, final };
    });
  for (let i = 0; i < 4; i++) {
    expect(growth.early[i]).toBeGreaterThan(0);
    expect(growth.early[i]).toBeLessThan(growth.final[i] * 0.5);
    expect(growth.final[i] / growth.final[0]).toBeCloseTo(
      (4200 - i * 450) / 4200,
      2,
    );
  }
  await expect
    .poll(
      () =>
        dialog
          .locator(".standings > div")
          .first()
          .evaluate(
            (element) =>
              new DOMMatrixReadOnly(getComputedStyle(element).transform)
                .isIdentity &&
              element
                .getAnimations({ subtree: true })
                .every((animation) => animation.playState === "finished"),
          ),
      { timeout: 4000 },
    )
    .toBe(true);
  await expect(dialog.locator(".standings > div").first()).toContainText(
    "4,200",
  );
  await page.screenshot({
    path: "test-results/leaderboard-settled.png",
    fullPage: true,
  });
});

test("venue standings keep each team's bar stable through polls and reduced motion", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    session,
  );
  let polls = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    polls++;
    const state = liveState("revealed");
    state.slide = {
      ...state.slide,
      kind: "leaderboard",
      title: "Standings",
      body: "",
    };
    state.standings = [1000, 500, 0, -100].map((score, i) => ({
      id: `team-${i}`,
      name: `Team ${i + 1}`,
      rank: i + 1,
      score,
    }));
    state.entryCount = 4;
    return r.fulfill({ json: state });
  });
  await page.goto(`/display/${deck.id}?token=display-token`);
  await expect(page.locator(".score-bar-fill")).toHaveCount(4);
  await page.locator(".score-bar-fill").evaluateAll((elements) => {
    elements.forEach((element) => {
      const animation = element.getAnimations()[0];
      (element as HTMLElement & { savedAnimation?: Animation }).savedAnimation =
        animation;
      animation.finish();
    });
  });
  await expect.poll(() => polls, { timeout: 6000 }).toBeGreaterThan(1);
  expect(
    await page
      .locator(".score-bar-fill")
      .evaluateAll((elements) =>
        elements.every(
          (element) =>
            element.getAnimations()[0] ===
            (element as HTMLElement & { savedAnimation?: Animation })
              .savedAnimation,
        ),
      ),
  ).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const selector of [".standings > div", ".score-bar-fill"]) {
    await expect(page.locator(selector).first()).toHaveCSS(
      "animation-name",
      "none",
    );
  }
  const widths = await page
    .locator(".score-bar-fill")
    .evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect().width),
    );
  expect(widths[0]).toBeGreaterThan(0);
  expect(widths[1] / widths[0]).toBeCloseTo(0.5, 2);
  expect(widths.slice(2)).toEqual([0, 0]);
  await expect(page.locator(".standings > div").last()).toContainText("-100");
});

test("published standings grow from last round, keep labels at bar ends and settle after refresh", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    session,
  );
  let stale = false;
  let publishedAt = new Date().toISOString();
  await page.route("https://example.test/backdrop.svg", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="960" height="540" fill="#332277"/></svg>',
    }),
  );
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const state = liveState("revealed");
    state.slide = {
      ...state.slide,
      kind: "leaderboard",
      title: "Round 2",
      body: "",
    };
    state.settings = {
      background: "#f6f3ea",
      backgroundImage: "https://example.test/backdrop.svg",
      motion: "animated",
    };
    state.revealAt = publishedAt;
    state.serverTime = new Date(Date.now() + (stale ? 20000 : 0)).toISOString();
    state.standings = [
      {
        id: "a",
        name: "Bean Team",
        score: 2000,
        previousScore: 1000,
        rank: 1,
        previousRank: 2,
        colorIndex: 2,
      },
      {
        id: "b",
        name: "Bloom Crew",
        score: 1700,
        previousScore: 1200,
        rank: 2,
        previousRank: 1,
        colorIndex: 0,
      },
      {
        id: "c",
        name: "Coffee Club",
        score: 900,
        previousScore: 500,
        rank: 3,
        previousRank: 3,
        colorIndex: 3,
      },
      {
        id: "d",
        name: "Team Espresso",
        score: 400,
        previousScore: 0,
        rank: 4,
        colorIndex: 1,
      },
    ];
    return r.fulfill({ json: state });
  });
  await page.goto(`/display/${deck.id}?token=display-token`);
  const rows = page.locator(".standings > div");
  const bar = rows.first().locator(".score-bar-fill");
  await expect(rows).toHaveCount(4);
  await expect(page.locator(".rank-medal")).toHaveText(["1", "2", "3"]);
  await expect(rows.last().locator(".rank-medal")).toHaveCount(0);
  await expect(bar).toHaveCSS("opacity", "1");
  await expect(bar).toHaveCSS("background-color", "rgb(34, 158, 146)");
  await expect(rows.first().locator(".score-bar-track")).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  const ratio = () =>
    bar.evaluate(
      (el) =>
        el.getBoundingClientRect().width /
        el.parentElement!.getBoundingClientRect().width,
    );
  const early = await ratio();
  expect(early).toBeGreaterThanOrEqual(0.5);
  expect(early).toBeLessThan(0.9);
  await expect.poll(ratio, { timeout: 5000 }).toBeCloseTo(1, 2);
  await expect(rows.first().locator(".score-value")).toHaveText("2,000");
  await expect
    .poll(
      () =>
        rows.evaluateAll((elements) =>
          elements.every((row) => {
            const fill = row
              .querySelector(".score-bar-fill")!
              .getBoundingClientRect();
            const name = row
              .querySelector(".ranking-label")!
              .getBoundingClientRect();
            return Math.abs(fill.right - name.left) < 1;
          }),
        ),
      { timeout: 5000 },
    )
    .toBe(true);
  const usedWidth = await page
    .locator(".standings")
    .evaluate(
      (el) =>
        el.getBoundingClientRect().width /
        el.parentElement!.getBoundingClientRect().width,
    );
  expect(usedWidth).toBeGreaterThan(0.99);
  await page.screenshot({
    path: "test-results/leaderboard-background.png",
    fullPage: true,
  });
  stale = true;
  await page.reload();
  await expect(rows.first().locator(".score-value")).toHaveText("2,000");
  await expect(bar).toHaveCSS("animation-name", "none");
  // A new publication on the same slide starts another reveal; an old poll does not.
  stale = false;
  publishedAt = new Date().toISOString();
  await expect(bar).toHaveCSS("animation-name", "ranking-score-grow", {
    timeout: 6000,
  });
});

test("quiz and standings reveals animate during natural playback", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("question");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Presentation preview" });
  await dialog
    .getByRole("checkbox", { name: "Automatic close and reveal" })
    .uncheck();
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  await expect(dialog.locator(".answer-column")).toHaveCount(4, {
    timeout: 5000,
  });
  await dialog.getByRole("button", { name: "Reveal", exact: true }).click();
  const bar = dialog.locator(".bar-fill").first();
  const early = await bar.evaluate(
    (element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).m22,
  );
  expect(early).toBeLessThan(0.9);
  await expect
    .poll(() =>
      bar.evaluate(
        (element) =>
          new DOMMatrixReadOnly(getComputedStyle(element).transform).m22,
      ),
    )
    .toBe(1);
  await expect(
    dialog.locator(".bar-heading.correct .correct-mark svg"),
  ).toHaveCount(1, {
    timeout: 5000,
  });
  await expect(
    dialog.locator(".bar-heading:not(.correct) .correct-mark svg"),
  ).toHaveCount(3);
  const headingBox = await dialog.locator(".bar-heading").first().boundingBox();
  const fillBox = await dialog.locator(".bar-fill").first().boundingBox();
  expect(
    Math.abs(headingBox!.y + headingBox!.height - fillBox!.y),
  ).toBeLessThan(10);
  await dialog
    .getByRole("button", { name: "Replay reveal", exact: true })
    .click();
  expect(
    await bar.evaluate(
      (element) =>
        new DOMMatrixReadOnly(getComputedStyle(element).transform).m22,
    ),
  ).toBeLessThan(0.9);
  await expect(dialog.locator(".correct-mark svg")).toHaveCount(0);
  await expect(
    dialog.locator(".bar-heading.correct .correct-mark svg"),
  ).toHaveCount(1, {
    timeout: 5000,
  });
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("leaderboard");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await dialog
    .getByRole("button", { name: "Reveal standings", exact: true })
    .click();
  const scoreBar = dialog.locator(".score-bar-fill").first();
  expect(
    await scoreBar.evaluate(
      (element) =>
        new DOMMatrixReadOnly(getComputedStyle(element).transform).m11,
    ),
  ).toBeLessThan(0.9);
  await expect
    .poll(() =>
      scoreBar.evaluate(
        (element) =>
          new DOMMatrixReadOnly(getComputedStyle(element).transform).m11,
      ),
    )
    .toBe(1);
});

test("deck graph colours persist and explicit animations work on a reduced-motion device", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-host", JSON.stringify(s)),
    session,
  );
  let saved = structuredClone(deck);
  await page.route("**/auth/v1/user", (r) => r.fulfill({ json: user }));
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "library")
      return r.fulfill({ json: { decks: [saved], sessions: [] } });
    if (action === "save_deck") {
      saved = { ...payload.deck, revision: saved.revision + 1 };
      return r.fulfill({ json: saved });
    }
    return r.fulfill({ json: {} });
  });
  const palette = ["#795ad6", "#dca145", "#319e90", "#e47987", "#508ccb"];
  await page.goto("/");
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("question");
  await page.getByRole("button", { name: "Deck style", exact: true }).click();
  const style = page.getByRole("dialog", { name: "Deck style", exact: true });
  for (let i = 0; i < 5; i++)
    await style
      .getByLabel(`Graph colour ${String.fromCharCode(65 + i)}`, {
        exact: true,
      })
      .fill(palette[i]);
  await style
    .getByRole("combobox", { name: "Animations", exact: true })
    .selectOption("animated");
  await style.getByRole("button", { name: "Close", exact: true }).click();
  await expect(
    page.getByText("All changes saved", { exact: true }),
  ).toBeVisible();
  expect(saved.settings?.chartColors).toEqual(palette);
  expect(saved.settings?.motion).toBe("animated");
  await page.reload();
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page.getByRole("button", { name: "Deck style", exact: true }).click();
  for (let i = 0; i < 5; i++)
    await expect(
      style.getByLabel(`Graph colour ${String.fromCharCode(65 + i)}`, {
        exact: true,
      }),
    ).toHaveValue(palette[i]);
  await style.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = page.getByRole("dialog", {
    name: "Presentation preview",
    exact: true,
  });
  await preview.getByRole("button", { name: "Play", exact: true }).click();
  await expect(preview.locator(".answer-column")).toHaveCount(4, {
    timeout: 5000,
  });
  await preview.getByRole("button", { name: "Reveal", exact: true }).click();
  const expectedColors = [
    "rgb(121, 90, 214)",
    "rgb(220, 161, 69)",
    "rgb(49, 158, 144)",
    "rgb(228, 121, 135)",
  ];
  await expect(preview.locator(".bar-fill").first()).toHaveCSS(
    "animation-name",
    "bars-rise",
  );
  for (let i = 0; i < 4; i++)
    await expect(preview.locator(".bar-fill").nth(i)).toHaveCSS(
      "background-color",
      expectedColors[i],
    );
  await expect(
    preview.locator(".bar-heading.correct .correct-mark svg"),
  ).toHaveCount(1, {
    timeout: 5000,
  });
  const check = preview.locator(".bar-heading.correct .correct-mark");
  await expect(check).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(check).toHaveCSS("border-radius", "0px");
  const geometry = await check.evaluate((element) => {
    const check = element.getBoundingClientRect();
    const letter = element.previousElementSibling!.getBoundingClientRect();
    const count = element.nextElementSibling!.getBoundingClientRect();
    return {
      letterRight: letter.right,
      checkLeft: check.left,
      checkRight: check.right,
      countLeft: count.left,
    };
  });
  expect(geometry.checkLeft).toBeGreaterThan(geometry.letterRight);
  expect(geometry.countLeft).toBeGreaterThan(geometry.checkRight);
  await expect(preview.locator(".bar-fill").first()).toHaveCSS(
    "background-color",
    expectedColors[0],
  );
  await page.screenshot({ path: "test-results/graph-palette-check.png" });
  await preview.getByRole("button", { name: "Close", exact: true }).click();
  for (const kind of ["preference", "leaderboard"]) {
    await page
      .getByRole("combobox", { name: "Slide type", exact: true })
      .selectOption(kind);
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    if (kind === "leaderboard")
      await preview
        .getByRole("button", { name: "Reveal standings", exact: true })
        .click();
    const bars = preview.locator(
      kind === "preference" ? ".preference-results .bar" : ".score-bar-fill",
    );
    expect(
      await bars
        .first()
        .evaluate(
          (element) =>
            new DOMMatrixReadOnly(getComputedStyle(element).transform).m11,
        ),
    ).toBeLessThan(0.9);
    await expect
      .poll(() =>
        bars
          .first()
          .evaluate(
            (element) =>
              new DOMMatrixReadOnly(getComputedStyle(element).transform).m11,
          ),
      )
      .toBe(1);
    for (let i = 0; i < 4; i++)
      await expect(bars.nth(i)).toHaveCSS(
        "background-color",
        expectedColors[i],
      );
    await preview.getByRole("button", { name: "Close", exact: true }).click();
  }
});

test("preview explains reduced motion instead of silently skipping animations", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Presentation preview" })
      .getByRole("status"),
  ).toHaveText("Animations are reduced. Change this in Deck style.");
});

test("Studio removes the redundant header bar and placeholder brand symbol", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Events", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".topbar,.brand-mark,.brand-dot")).toHaveCount(0);
  await expect(page.locator(".brand-symbol")).toHaveCSS(
    "mask-image",
    /slurpsup-sydney.svg/,
  );
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
    "href",
    /\/icon\?/,
  );
  await page.screenshot({
    path: "test-results/studio-brand.png",
    caret: "initial",
    fullPage: true,
  });
  await expect(
    page.getByRole("button", { name: "Host settings", exact: true }),
  ).toHaveCount(0);
});

test("automatic preview marks everyones vote before tally and correct answer", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("question");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Presentation preview" });
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  const answer = dialog.locator(".preview-phone .phone-options button").first();
  await expect(answer).toBeEnabled({ timeout: 6000 });
  await answer.click();
  await expect(
    dialog.getByText("Everyone’s voted!", { exact: true }),
  ).toBeVisible();
  await expect(dialog.locator(".results-marker")).toHaveCSS("opacity", "1");
  await expect(dialog.locator(".correct-mark svg")).toHaveCount(0);
  await page.screenshot({ path: "test-results/everyones-voted.png" });
  await expect(dialog.locator(".bar-fill")).toHaveCount(4, { timeout: 4000 });
  await expect(dialog.locator(".correct-mark svg")).toHaveCount(0);
  await expect(
    dialog.getByRole("heading", { name: "Correct!", exact: true }),
  ).toBeVisible({ timeout: 5000 });
});

test("replacement phone redeems recovery privately and uses lightweight progress checks", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-player", JSON.stringify(s)),
    session,
  );
  let states = 0,
    pulses = 0,
    recoveries = 0;
  const recovery = "00000000-0000-4000-8000-000000009999";
  const s = liveState("answering");
  s.autoFlow = true;
  s.expectedCount = 2;
  s.entryCount = 2;
  s.entry = { id: "entry-one", name: "Recovered Beans", avatar: "face-07" };
  s.deadline = new Date(Date.now() + 60000).toISOString();
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "recover") {
      recoveries++;
      expect(payload.token).toBe(recovery);
      return r.fulfill({ json: { id: deck.id } });
    }
    if (action === "pulse") {
      pulses++;
      return r.fulfill({
        json: {
          phase: s.phase,
          index: s.index,
          attempt: s.attempt,
          expectedCount: 2,
          entryCount: 2,
          answeredCount: 0,
          serverTime: new Date().toISOString(),
          deadline: s.deadline,
        },
      });
    }
    if (action === "state") {
      states++;
      return r.fulfill({ json: s });
    }
    throw new Error(`Unexpected action ${action}`);
  });
  await page.goto(`/join?code=ABC123&recovery=${recovery}`);
  await expect(page).not.toHaveURL(/recovery=/);
  await expect(page.getByText(/Move your team to this phone/)).toBeVisible();
  await page
    .getByRole("button", { name: "Move team to this phone", exact: true })
    .click();
  await expect(page.locator(".phone-team strong")).toHaveText(
    "Recovered Beans",
  );
  await expect(page.locator(".phone-team img")).toHaveAttribute(
    "src",
    "/avatars/face-07.svg",
  );
  await expect.poll(() => pulses, { timeout: 8000 }).toBeGreaterThanOrEqual(2);
  expect(states).toBe(1);
  expect(recoveries).toBe(1);
});

test("registration characters stay contained on a small phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/join?code=ABC123");
  await page.getByRole("button", { name: "Giraffe", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Giraffe", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const contained = await page.locator(".avatar-picker").evaluate((el) => {
    const b = el.getBoundingClientRect();
    return [...el.querySelectorAll("button")].every((v) => {
      const r = v.getBoundingClientRect();
      return r.left >= b.left && r.right <= b.right;
    });
  });
  expect(contained).toBe(true);
  await page.screenshot({
    path: "test-results/characters-mobile.png",
    fullPage: true,
  });
});

test("sensory workflow previews one complete form and a separate answer reveal", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    requests++;
    return r.fulfill({ json: {} });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("button", { name: "+ Sensory round", exact: true })
    .click();
  await page
    .locator(".thumbnail-select")
    .filter({ hasText: "Identify your samples" })
    .click();
  await page.getByRole("button", { name: "Add question", exact: true }).click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Presentation preview" });
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  const phone = dialog.locator(".preview-phone");
  await phone
    .locator(".sensory-question")
    .nth(0)
    .getByRole("radio")
    .nth(0)
    .check();
  await expect(
    phone.getByRole("button", { name: "Submit all answers", exact: true }),
  ).toBeDisabled();
  await phone
    .locator(".sensory-question")
    .nth(1)
    .getByRole("radio")
    .nth(1)
    .check();
  await phone
    .getByRole("button", { name: "Submit all answers", exact: true })
    .click();
  await expect(phone.locator(".phone-waiting")).toBeVisible();
  await expect(dialog.locator(".form-answer-grid")).toHaveCount(0);
  await expect(dialog.locator(".results-marker")).toHaveCount(0, {
    timeout: 4000,
  });
  await dialog.getByRole("button", { name: "Next", exact: true }).click();
  await dialog
    .getByRole("button", { name: "Reveal round results", exact: true })
    .click();
  await expect(dialog.locator(".form-answer-grid")).toHaveCount(0);
  await expect(dialog.locator(".form-answer-grid>div")).toHaveCount(2, {
    timeout: 5000,
  });
  await expect(phone.locator(".form-phone-result")).toHaveCount(2);
  expect(requests).toBe(0);
  await page.screenshot({ path: "test-results/sensory-preview.png" });
});

test("pour preview compresses a photo locally and excludes own pour from ranked choices", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    requests++;
    return r.fulfill({ json: {} });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("button", { name: "+ Pour competition", exact: true })
    .click();
  await page
    .locator(".thumbnail-select")
    .filter({ hasText: "Time to pour" })
    .click();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Presentation preview" });
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  const phone = dialog.locator(".preview-phone");
  // Valid 1x1 PNG; the browser converts this to WebP, rather than sending a source photo.
  const png = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 600;
      canvas.getContext("2d")!.fillRect(0, 0, 600, 600);
      return canvas.toDataURL("image/png").split(",")[1];
    }),
    "base64",
  );
  await phone
    .locator('input[type="file"]')
    .setInputFiles({ name: "pour.png", mimeType: "image/png", buffer: png });
  await expect(
    phone.getByText("Photo received.", { exact: true }),
  ).toBeVisible();
  await expect(dialog.locator(".results-marker")).toHaveCount(0, {
    timeout: 4000,
  });
  await dialog.getByRole("button", { name: "Next", exact: true }).click();
  await dialog.getByRole("button", { name: "Play", exact: true }).click();
  const selects = phone.getByRole("combobox");
  await expect(selects).toHaveCount(3);
  for (let i = 0; i < 3; i++)
    await selects.nth(i).selectOption(`example-${i + 1}`);
  await expect(
    selects.first().locator('option[value="preview-team"]'),
  ).toHaveCount(0);
  await phone
    .getByRole("button", { name: "Submit ranked vote", exact: true })
    .click();
  await expect(
    phone.getByText("Ranked vote received.", { exact: true }),
  ).toBeVisible();
  expect(requests).toBe(0);
  await page.screenshot({ path: "test-results/pour-preview.png" });
});

test("information slides use readable native phone content", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(
    ({ s, id }) => {
      localStorage.setItem("slurpsup-player", JSON.stringify(s));
      localStorage.setItem("quiz-current-session", id);
    },
    { s: session, id: deck.id },
  );
  const state = liveState();
  state.slide = {
    ...deck.slides[4],
    title: "Meet the coffee",
    body: "Ethiopia · Guji\nNatural process",
  };
  state.entry = {
    id: "entry-one",
    name: "Coffee Crew",
    avatar: "character-coffee",
  };
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: state }),
  );
  await page.goto("/join");
  await expect(page.locator(".phone-question h1")).toHaveText(
    "Meet the coffee",
  );
  await expect(page.locator(".phone-question p")).toContainText(
    "Ethiopia · Guji",
  );
  await expect(page.locator(".phone-shell .slide-frame")).toHaveCount(0);
  const font = await page
    .locator(".phone-question h1")
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(font).toBeGreaterThanOrEqual(24);
});

test("SVG sponsor logos upload as bounded WebP and sit in a reserved corner", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-host", JSON.stringify(s)),
    session,
  );
  let saved = structuredClone(deck),
    uploads = 0;
  await page.route("**/auth/v1/user", (r) => r.fulfill({ json: user }));
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "library")
      return r.fulfill({ json: { decks: [saved], sessions: [] } });
    if (action === "save_deck") {
      saved = { ...payload.deck, revision: saved.revision + 1 };
      return r.fulfill({ json: saved });
    }
    return r.fulfill({ json: {} });
  });
  await page.route("**/storage/v1/object/**", (r) => {
    if (r.request().url().includes("/sign/") && r.request().method() === "POST")
      return r.fulfill({
        json: r
          .request()
          .postDataJSON()
          .paths.map((path: string) => ({
            path,
            error: null,
            signedURL: `/object/sign/quiz-media/${path}?token=test`,
          })),
      });
    if (r.request().method() === "POST") {
      uploads++;
      const data = r.request().postDataBuffer()!;
      expect(data.includes(Buffer.from("WEBP"))).toBe(true);
      expect(data.length).toBeLessThan(65000);
      return r.fulfill({ json: { Key: "quiz-media/logo.webp" } });
    }
    return r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="30" fill="purple"/></svg>',
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page.getByRole("button", { name: "Deck style", exact: true }).click();
  const style = page.getByRole("dialog", { name: "Deck style", exact: true });
  await style.locator('input[type="file"][accept*="svg"]').setInputFiles({
    name: "partner.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="purple"/></svg>',
    ),
  });
  await expect(
    style.getByRole("textbox", { name: "Name", exact: true }),
  ).toBeVisible();
  await style
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Partner Coffee");
  await style
    .getByRole("combobox", { name: "Shape", exact: true })
    .selectOption("circle");
  await style.getByRole("button", { name: "Close", exact: true }).click();
  const logo = page.locator(".editor-canvas .sponsors-left .sponsor-logo");
  await expect(logo.locator("img")).toBeVisible();
  await expect
    .poll(() =>
      logo
        .locator("img")
        .evaluate(
          (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
        ),
    )
    .toBe(true);
  await expect(logo).toHaveClass(/sponsor-circle/);
  await expect
    .poll(() => saved.settings?.logos?.[0].name)
    .toBe("Partner Coffee");
  expect(uploads).toBe(1);
  const box = await logo.boundingBox(),
    frame = await page.locator(".editor-canvas .slide-frame").boundingBox();
  expect(box!.y + box!.height).toBeLessThan(frame!.y + frame!.height);
  expect(box!.x).toBeGreaterThan(frame!.x);
  await page.screenshot({ path: "test-results/sponsor-reserved-corner.png" });
});

test("deck theme applies to both preview screens and preserves an individual background override", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page
    .getByRole("button", { name: "Presentation quiz", exact: false })
    .click();
  await page
    .getByRole("combobox", { name: "Slide type", exact: true })
    .selectOption("question");
  await page.getByRole("button", { name: "Deck style", exact: true }).click();
  const style = page.getByRole("dialog", { name: "Deck style", exact: true });
  await style.getByRole("button", { name: "Halloween", exact: true }).click();
  await style.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.locator(".editor-canvas .slide-canvas")).toHaveCSS(
    "background-color",
    "rgb(16, 16, 20)",
  );
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "Presentation preview" });
  await expect(preview.locator(".slide-canvas")).toHaveAttribute(
    "data-event-theme",
    "halloween",
  );
  await expect(preview.locator(".preview-phone")).toHaveAttribute(
    "data-event-theme",
    "halloween",
  );
  await expect(preview.locator(".preview-phone")).toHaveCSS(
    "background-color",
    "rgb(16, 16, 20)",
  );
  await page.screenshot({
    path: "test-results/halloween-two-screen-preview.png",
    fullPage: true,
  });
  await preview.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByText("Slide appearance", { exact: true }).click();
  await page.getByLabel("Use deck background", { exact: true }).uncheck();
  await page.getByLabel("Background colour", { exact: true }).fill("#ffffff");
  await expect(page.locator(".editor-canvas .slide-canvas")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await expect(page.locator(".editor-canvas .slide-canvas")).toHaveCSS(
    "color",
    "rgb(32, 32, 30)",
  );
});

test("host signup entry stays visible and explains pending setup", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Host workspace/ }).click();
  await page
    .getByRole("button", { name: "Create a host account", exact: true })
    .click();
  await expect(
    page.getByText(
      "Host registration is being set up. Existing hosts can still sign in.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create account", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", {
      name: "Already have an account? Sign in",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeEnabled();
});
