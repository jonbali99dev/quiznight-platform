import { expect, test } from "@playwright/test";
import { newSlide, type Deck } from "../../src/lib/model";
import { newTastingConfig } from "../../src/lib/tasting";
const host = {
  id: "00000000-0000-4000-8000-000000006001",
  email: "host@example.test",
  role: "authenticated",
  aud: "authenticated",
  is_anonymous: false,
};
test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    (user) =>
      localStorage.setItem(
        "slurpsup-host",
        JSON.stringify({
          access_token: "test-token",
          refresh_token: "test-refresh",
          expires_at: 4102444800,
          expires_in: 3600,
          token_type: "bearer",
          user,
        }),
      ),
    host,
  );
  await page.route("**/auth/v1/user", (r) => r.fulfill({ json: host }));
});
test("setups share cards and hosted runs can be filtered and deleted independently", async ({
  page,
}) => {
  const now = "2026-10-18T03:30:00Z";
  let library = {
    decks: [
      {
        id: crypto.randomUUID(),
        title: "Community quiz",
        slides: [newSlide("title")],
        revision: 1,
        updated_at: now,
      },
    ],
    tastings: [
      {
        id: crypto.randomUUID(),
        title: "Sunday matching",
        mode: "match",
        revision: 1,
        created_at: now,
        updated_at: now,
        preview: {
          theme: "halloween",
          coffees: [{ name: "Sidama", color: "#cf8b61" }, { name: "Huila" }],
          total: 12,
        },
      },
      {
        id: crypto.randomUUID(),
        title: "Process table",
        mode: "identify",
        revision: 1,
        created_at: now,
        updated_at: now,
        preview: { theme: "standard", coffees: [{ name: "Cauca" }], total: 1 },
      },
    ],
    sessions: [
      {
        id: crypto.randomUUID(),
        title: "Quiz completed",
        code: "ABC123",
        status: "finished",
        mode: "team",
        created_at: "2026-10-16T03:30:00Z",
      },
    ],
    tastingRuns: [
      {
        id: crypto.randomUUID(),
        title: "Matching live",
        code: "T12345",
        mode: "match",
        status: "open",
        created_at: now,
      },
      {
        id: crypto.randomUUID(),
        title: "Process completed",
        code: "T23456",
        mode: "identify",
        status: "revealed",
        created_at: "2026-10-17T03:30:00Z",
      },
    ],
  };
  const calls: string[] = [];
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    calls.push(action);
    if (action === "tasting_setup_delete")
      library = {
        ...library,
        tastings: library.tastings.filter((t) => t.id !== payload.id),
      };
    if (action === "delete_hosted_event")
      library = {
        ...library,
        tastingRuns: library.tastingRuns.filter((t) => t.id !== payload.id),
      };
    return r.fulfill({ json: action === "library" ? library : { ok: true } });
  });
  await page.goto("/");
  await expect(page.locator(".deck-card")).toHaveCount(3);
  await expect(page.locator(".tasting-deck-cover").first()).toContainText(
    "Sidama",
  );
  await expect(page.locator(".tasting-deck-cover").first()).toHaveAttribute(
    "data-event-theme",
    "halloween",
  );
  await page.screenshot({
    path: "test-results/setup-library-desktop.png",
    fullPage: true,
  });
  for (const title of ["Community quiz", "Sunday matching", "Process table"])
    await expect(
      page.getByRole("button", { name: `Delete ${title}`, exact: true }),
    ).toBeVisible();
  await expect(
    page
      .locator(".deck-card")
      .filter({ hasText: "Sunday matching" })
      .getByRole("link", { name: "Edit setup", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Hosted events/ }).click();
  await expect(page.locator(".event-row")).toHaveCount(3);
  await expect(page.locator(".hosted-status.live")).toHaveCount(1);
  await expect(page.locator(".event-icon.complete")).toHaveCount(2);
  await expect(page.locator(".event-row time").first()).toContainText("2026");
  await page
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("live");
  await expect(page.locator(".event-row")).toHaveCount(1);
  await page
    .getByRole("combobox", { name: "Status", exact: true })
    .selectOption("all");
  await page
    .getByRole("combobox", { name: "Event type", exact: true })
    .selectOption("identify");
  await expect(page.locator(".event-row")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await page.getByLabel("From", { exact: true }).fill("2026-10-18");
  await expect(page.locator(".event-row")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await page.screenshot({
    path: "test-results/hosted-library-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const heading of await page.locator(".event-row h3").all()) {
    expect((await heading.boundingBox())!.height).toBeLessThan(70);
  }
  await page.screenshot({
    path: "test-results/hosted-library-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  page.on("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Delete hosted Matching live", exact: true })
    .click();
  await expect(page.locator(".event-row")).toHaveCount(2);
  await page.getByRole("button", { name: /^Events/ }).click();
  await expect(page.locator(".deck-card")).toHaveCount(3);
  await page
    .getByRole("button", { name: "Delete Sunday matching", exact: true })
    .click();
  await expect(page.locator(".deck-card")).toHaveCount(2);
  expect(calls).toContain("delete_hosted_event");
  expect(calls).toContain("tasting_setup_delete");
});
test("a tasting setup remains editable independently of its live event", async ({
  page,
}) => {
  const id = crypto.randomUUID(),
    config = newTastingConfig("match");
  let saved: any;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_setup_get")
      return r.fulfill({
        json: {
          id,
          title: "Reusable setup",
          config,
          revision: 4,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      });
    if (action === "tasting_setup_save") {
      saved = payload.event;
      return r.fulfill({ json: { ...saved, revision: 5 } });
    }
    return r.fulfill({ json: { decks: [], sessions: [], tastings: [] } });
  });
  await page.goto(`/tastings/${id}/edit`);
  await page.getByLabel("Event name", { exact: true }).fill("Next tasting");
  await page.locator(".tasting-coffee-editor summary").first().click();
  await page
    .getByLabel("Full processing description", { exact: true })
    .first()
    .fill("Koji inoculated natural, 72 hour fermentation");
  await page.getByRole("button", { name: "Save tasting", exact: true }).click();
  await expect(page).toHaveURL("/");
  expect(saved.revision).toBe(4);
  expect(saved.config.coffees[0].processingDescription).toBe(
    "Koji inoculated natural, 72 hour fermentation",
  );
});
test("rounds insert at selection, parent moves children and moved children detach", async ({
  page,
}) => {
  let saved: Deck = {
    id: crypto.randomUUID(),
    title: "Group ordering",
    slides: [newSlide("title"), newSlide("content"), newSlide("leaderboard")],
    revision: 1,
    updated_at: new Date().toISOString(),
  };
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "save_deck") {
      saved = { ...payload.deck, revision: saved.revision + 1 };
      return r.fulfill({ json: saved });
    }
    return r.fulfill({ json: { decks: [saved], sessions: [] } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Edit setup", exact: true }).click();
  await page
    .getByRole("button", { name: "+ Sensory round", exact: true })
    .click();
  await expect(page.locator(".thumbnail").nth(1).locator("strong")).toHaveText(
    "Sensory comparison",
  );
  await expect(page.locator(".thumbnail.active")).toHaveCount(4);
  await page
    .getByRole("button", { name: "Move slide earlier", exact: true })
    .click();
  await expect(page.locator(".thumbnail").first().locator("strong")).toHaveText(
    "Sensory comparison",
  );
  await page.locator(".thumbnail").nth(1).locator(".thumbnail-select").click();
  await page
    .getByRole("button", { name: "Move slide later", exact: true })
    .click();
  await expect(page.locator(".thumbnail").nth(2)).not.toHaveClass(
    /round-child/,
  );
  await expect(
    page.getByText("All changes saved", { exact: true }),
  ).toBeVisible();
  expect(saved.slides[2].undocked).toBe(true);
  expect(saved.slides[2].roundId).toBe(saved.slides[0].roundId);
  await page
    .getByRole("button", { name: "+ Pour competition", exact: true })
    .click();
  await expect(page.locator(".thumbnail").nth(3).locator("strong")).toHaveText(
    "Who has the best pour?",
  );
  await page
    .getByRole("button", { name: "Duplicate slide", exact: true })
    .click();
  await expect(page.locator(".thumbnail")).toHaveCount(15);
  await expect.poll(() => saved.slides.length).toBe(15);
  const groups = saved.slides.filter(
    (s) => s.kind === "round" && s.title === "Who has the best pour?",
  );
  expect(groups).toHaveLength(2);
  expect(groups[0].roundId).not.toBe(groups[1].roundId);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete slide", exact: true }).click();
  await expect(page.locator(".thumbnail")).toHaveCount(11);
});
