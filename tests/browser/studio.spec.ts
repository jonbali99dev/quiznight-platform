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
  const slide = { ...deck.slides[2] };
  delete (slide as Partial<typeof slide>).correct;
  const state = (): SessionState => ({
    id: deck.id,
    title: deck.title,
    code: "ABC123",
    mode: "team",
    status: "live",
    phase: "answering",
    index: 2,
    slide,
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
            points: null as unknown as number,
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
  await page.getByRole("button", { name: "Lock in your answer" }).click();
  await expect(
    page.getByText("Answer received.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Blueberries/ }),
  ).toBeDisabled();
  await page.reload();
  await expect(
    page.getByText("Answer received.", { exact: false }),
  ).toBeVisible();
  expect(answered).toBe(true);
  await page.screenshot({
    path: "test-results/participant.png",
    fullPage: true,
  });
});
