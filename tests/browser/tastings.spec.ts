import { expect, test, type Page } from "@playwright/test";
import {
  newTastingConfig,
  publicTastingConfig,
  type TastingState,
  type TastingAnswer,
  type TastingConfig,
} from "../../src/lib/tasting";
const host = {
  id: "00000000-0000-4000-8000-000000007001",
  email: "host@example.test",
  role: "authenticated",
  aud: "authenticated",
  is_anonymous: false,
};
const player = {
  ...host,
  id: "00000000-0000-4000-8000-000000007002",
  email: "",
  is_anonymous: true,
};
function auth(user: typeof host) {
  return {
    access_token: "browser-test-token",
    refresh_token: "browser-refresh",
    expires_at: 4102444800,
    expires_in: 3600,
    token_type: "bearer",
    user,
  };
}
function state(mode: "match" | "identify" = "match"): TastingState {
  const c = newTastingConfig(mode);
  c.coffees.forEach((coffee, i) => {
    coffee.name = ["Sidama", "Huila", "Cauca"][i];
    coffee.roaster = ["Southside", "Northside", "Westside"][i];
    coffee.origin = "Coffee origin";
  });
  const now = Date.now();
  return {
    id: "00000000-0000-4000-8000-000000007100",
    title: "Sunday cupping",
    code: "T12345",
    mode,
    status: "open",
    revision: 1,
    serverTime: new Date(now).toISOString(),
    openedAt: new Date(now).toISOString(),
    deadline: new Date(now + 1800000).toISOString(),
    config: publicTastingConfig(c),
    entryCount: 1,
    submittedCount: 0,
    standings: [],
    entry: {
      id: player.id,
      name: "Sam",
      email: "sam@example.test",
      answers: [],
      submittedAt: null,
    },
    hostConfig: c,
  };
}
async function identity(page: Page, role: "host" | "player", joined = true) {
  await page.addInitScript(
    ({ s, key, joined }) => {
      localStorage.setItem(key, JSON.stringify(s));
      if (joined) localStorage.setItem("tasting-joined:T12345", "yes");
    },
    {
      s: auth(role === "host" ? host : player),
      key: `slurpsup-${role}`,
      joined,
    },
  );
  await page.route("**/auth/v1/user", (r) =>
    r.fulfill({ json: role === "host" ? host : player }),
  );
}
test("processing identification saves its full description without exposing it before reveal", async ({
  page,
}) => {
  await identity(page, "host", false);
  let saved:
    | { id: string; title: string; revision: number; config: TastingConfig }
    | undefined;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "library")
      return r.fulfill({ json: { decks: [], sessions: [], tastings: [] } });
    if (action === "tasting_setup_save")
      saved = { ...payload.event, revision: 1 };
    return r.fulfill({ json: saved });
  });
  await page.goto("/tastings/new?mode=identify");
  await page.locator(".tasting-coffee-editor summary").first().click();
  await page
    .getByLabel("Full processing description", { exact: false })
    .first()
    .fill("Anaerobic washed, 48 hours\nRaised-bed drying");
  await page
    .getByLabel("Participant instructions", { exact: true })
    .fill("Taste slowly.\nSubmit after all samples.");
  await page
    .locator("summary")
    .filter({ hasText: "Presentation & reveals" })
    .click();
  await page
    .getByLabel("Waiting & tasting message", { exact: false })
    .fill("Welcome.\nDiscuss aromas while everyone finishes.");
  await page
    .getByRole("button", { name: "Preview phone", exact: true })
    .click();
  const phone = page.frameLocator(".tasting-phone-frame");
  await expect(phone.getByText(/Anaerobic washed/)).toHaveCount(0);
  await expect(phone.locator(".tasting-instructions")).toContainText(
    "Submit after all samples.",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Save tasting", exact: true }).click();
  await expect(page).toHaveURL("/");
  expect(saved!.config.coffees[0].processingDescription).toBe(
    "Anaerobic washed, 48 hours\nRaised-bed drying",
  );
  expect(saved!.config.coffees[0].process).toBe("washed");
  expect(saved!.config.presentation!.intro).toContain("Discuss aromas");
  await page.goto(`/tastings/${saved!.id}/edit`);
  await page.locator(".tasting-coffee-editor summary").first().click();
  await expect(
    page.getByLabel("Full processing description", { exact: false }).first(),
  ).toHaveValue("Anaerobic washed, 48 hours\nRaised-bed drying");
});

test("phone instructions persist during registration, tasting and submission waiting", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await identity(page, "player", false);
  const current = state("identify");
  current.config.instructions =
    "Sip slowly.\nRinse your spoon.\nSubmit once you finish.";
  current.status = "draft";
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action } = r.request().postDataJSON();
    return r.fulfill({
      json:
        action === "tasting_info"
          ? {
              title: current.title,
              instructions: current.config.instructions,
              status: current.status,
              eventTheme: "halloween",
            }
          : current,
    });
  });
  await page.goto("/join?code=T12345");
  await expect(page.locator(".tasting-instructions")).toHaveCSS(
    "white-space",
    "pre-wrap",
  );
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Sam");
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("sam@example.test");
  await page.getByRole("button", { name: "Join tasting", exact: true }).click();
  await expect(
    page.getByText(
      "You’re registered. The organiser will open the tasting shortly.",
    ),
  ).toBeVisible();
  for (const status of ["open", "closed"] as const) {
    current.status = status;
    current.entry!.submittedAt = new Date().toISOString();
    await page.reload();
    await expect(
      page.getByText("Submission received", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".tasting-instructions")).toHaveText(
      current.config.instructions,
    );
  }
  current.status = "revealed";
  current.reveal = [
    {
      sampleId: current.config.samples[0].id,
      coffee: {
        ...current.hostConfig!.coffees[0],
        processingDescription: "48-hour anaerobic washed",
      },
      country: "231",
      continent: "Africa",
      altitude: "higher",
    },
  ];
  await page.reload();
  await expect(
    page.getByText("48-hour anaerobic washed", { exact: true }),
  ).toBeVisible();
});

test("projector guidance follows Join, Progress and waiting states with a phone-instruction fallback", async ({
  page,
}) => {
  const current = state("identify");
  current.config.eventTheme = "halloween";
  current.config.instructions = "Sip slowly.\nWait until everyone finishes.";
  current.config.presentation = {
    intro: "",
    showJoin: true,
    showProgress: true,
    showCoffees: true,
    showFavourites: true,
    showStandings: true,
  };
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    auth(player),
  );
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: current }),
  );
  for (const [status, section] of [
    ["draft", "join"],
    ["open", "progress"],
    ["closed", "progress"],
  ] as const) {
    current.status = status;
    current.presentationSection = section;
    await page.goto(
      `/tastings/${current.id}/display?token=${crypto.randomUUID()}`,
    );
    await expect(page.locator(".tasting-stage-guidance")).toHaveText(
      current.config.instructions,
    );
    await expect(page.locator(".tasting-stage-guidance")).toHaveCSS(
      "white-space",
      "pre-wrap",
    );
    expect(
      await page
        .locator(".tasting-stage")
        .evaluate((node) => node.scrollHeight <= node.clientHeight + 2),
    ).toBe(true);
  }
  current.config.presentation.intro =
    "Discuss aromas.\nResults will follow shortly.";
  await page.reload();
  await expect(page.locator(".tasting-stage-guidance")).toHaveText(
    current.config.presentation.intro,
  );
  await page.screenshot({ path: "test-results/tasting-waiting-guidance.png" });
});

test("mobile matching keeps private notes, warns on repeats, and sends one scoring-only submission", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await identity(page, "player");
  let current = state();
  current.config.presentation = {
    ...current.config.presentation!,
    partnerLogos: [
      { name: "Sample Coffee", url: "https://example.test/sample-logo.svg" },
    ],
  };
  const payloads: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/quiz_api", async (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_info") return r.fulfill({ json: current });
    if (action === "tasting_submit") {
      payloads.push(payload);
      current = {
        ...current,
        submittedCount: 1,
        entry: {
          ...current.entry!,
          submittedAt: new Date().toISOString(),
          answers: payload.answers,
        },
      };
      return r.fulfill({ json: { accepted: true } });
    }
    return r.fulfill({
      json:
        action === "tasting_pulse"
          ? {
              ...current,
              config: undefined,
              submitted: Boolean(current.entry?.submittedAt),
            }
          : current,
    });
  });
  await page.goto("/join?code=T12345");
  await expect(
    page.locator(".tasting-form > .partner-logos img"),
  ).toHaveAttribute("alt", "Sample Coffee");
  await expect(
    page.getByRole("heading", { name: "Sunday cupping" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Coffee reference", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("textbox", { name: "Temporary guesses for Sidama" })
    .fill("A/B");
  await expect(page.locator(".coffee-bank>div")).toHaveCSS(
    "grid-template-columns",
    /\d/,
  );
  await page.setViewportSize({ width: 390, height: 360 });
  const reference = page.getByRole("dialog", { name: "Coffee reference" });
  await reference.evaluate((element) => {
    element.scrollTop = 120;
  });
  const previousPosition = await reference.evaluate(
    (element) => element.scrollTop,
  );
  expect(previousPosition).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("button", { name: "Coffee reference", exact: true })
    .click();
  await expect(reference).toBeVisible();
  expect(await reference.evaluate((element) => element.scrollTop)).toBe(
    previousPosition,
  );
  await page.screenshot({
    path: "test-results/tasting-coffee-bank.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  for (const sample of ["A", "B"]) {
    await page
      .getByRole("button", { name: `Coffee for sample ${sample}`, exact: true })
      .click();
    await page.getByRole("button", { name: /Southside · Sidama/ }).click();
  }
  await page
    .getByRole("textbox", { name: "Personal notes for sample A" })
    .fill("Private berry notes");
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: "Personal notes for sample A" }),
  ).toHaveValue("Private berry notes");
  await page
    .getByRole("button", { name: "Coffee reference", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Temporary guesses for Sidama" }),
  ).toHaveValue("A/B");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Review & submit" }).click();
  await expect(page.getByText(/selected more than once: Sidama/)).toBeVisible();
  await expect(page.getByText(/1 unanswered guess/)).toBeVisible();
  await page.getByRole("button", { name: "Submit final answers" }).click();
  await expect(
    page.getByText("Submission received", { exact: true }),
  ).toBeVisible();
  expect(payloads).toHaveLength(1);
  expect(JSON.stringify(payloads)).not.toMatch(
    /notes|scratch|Private berry|A\/B/,
  );
  expect((payloads[0].answers as TastingAnswer[])[0].coffeeId).toBe(
    (payloads[0].answers as TastingAnswer[])[1].coffeeId,
  );
  await expect(
    page.getByRole("button", { name: "Coffee for sample A", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("textbox", { name: "Personal notes for sample A" }),
  ).toBeEditable();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/tasting-matching-phone.png",
    fullPage: true,
  });
});
test("identification registration uses name and email without verification, then independent guesses", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await identity(page, "player", false);
  let current = state("identify");
  current.config.fields = {
    ...current.config.fields,
    origin: "continent",
    altitude: true,
  };
  let registration: Record<string, unknown> | null = null;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_join") registration = payload;
    return r.fulfill({
      json:
        action === "tasting_join"
          ? { id: current.id, entry: player.id }
          : current,
    });
  });
  await page.goto("/join?code=T12345");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Alex");
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("alex@example.test");
  await page.getByRole("button", { name: "Join tasting" }).click();
  await expect(
    page.getByRole("heading", { name: "Sample A", exact: true }),
  ).toBeVisible();
  expect(registration).toEqual({
    code: "T12345",
    name: "Alex",
    email: "alex@example.test",
  });
  const sample = page.locator(".tasting-sample").first();
  await sample.getByRole("radio", { name: "Honey", exact: true }).check();
  await sample
    .getByRole("radio", { name: "Extended / experimental", exact: true })
    .check();
  await sample.getByLabel("Origin continent").selectOption("Africa");
  await sample.getByRole("radio", { name: /At least/ }).check();
  await expect(
    sample.getByRole("radio", { name: "Honey", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("button", { name: "Coffee reference" }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/tasting-identify-phone.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("tasting builder saves a clear matching setup and previews the real phone form", async ({
  page,
}) => {
  await identity(page, "host", false);
  let saved: Record<string, unknown> | null = null;
  const current = state();
  current.owner = true;
  current.displayToken = crypto.randomUUID();
  current.hostEntries = [];
  current.status = "draft";
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "library")
      return r.fulfill({ json: { decks: [], sessions: [], tastings: [] } });
    if (action === "tasting_setup_save") {
      saved = payload.event;
      return r.fulfill({
        json: { ...payload.event, id: current.id, revision: 1 },
      });
    }
    return r.fulfill({ json: current });
  });
  await page.goto("/tastings/new");
  await page
    .getByLabel("Event name", { exact: true })
    .fill("Sunday blind table");
  await page.getByRole("button", { name: /Match the coffees/ }).click();
  const coffeeCards = page.locator(".tasting-coffee-editor");
  await expect(coffeeCards.first()).not.toHaveAttribute("open", "");
  await page.getByRole("button", { name: "Move sample A down" }).click();
  await expect(coffeeCards.first().locator("summary")).toContainText(
    "Coffee 2",
  );
  await expect(coffeeCards.first()).not.toHaveAttribute("open", "");
  await page.getByLabel("Duration (minutes)").fill("45");
  await page.getByRole("button", { name: "Preview phone" }).click();
  await expect(
    page.getByRole("dialog", { name: "Participant preview" }),
  ).toBeVisible();
  await expect(
    page
      .frameLocator(".tasting-phone-frame")
      .getByRole("button", { name: "Coffee for sample A", exact: true }),
  ).toBeVisible();
  await page
    .frameLocator(".tasting-phone-frame")
    .getByRole("button", { name: "Coffee reference", exact: true })
    .click();
  await expect(
    page
      .frameLocator(".tasting-phone-frame")
      .getByRole("dialog", { name: "Coffee reference" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("dialog", { name: "Participant preview" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.screenshot({
    path: "test-results/tasting-builder.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Save tasting" }).click();
  await expect(page).toHaveURL("/");
  expect(saved).toMatchObject({
    title: "Sunday blind table",
    config: { mode: "match", durationMinutes: 45 },
  });
});
test("deadline disables final submission while leaving private notes editable", async ({
  page,
}) => {
  await identity(page, "player");
  const current = state();
  current.deadline = new Date(Date.now() + 2200).toISOString();
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({
      json: {
        ...current,
        status: Date.now() >= Date.parse(current.deadline!) ? "closed" : "open",
        serverTime: new Date().toISOString(),
      },
    }),
  );
  await page.goto("/join?code=T12345");
  await expect(
    page.getByRole("button", { name: "Review & submit" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Submissions are closed. Your private notes are still here.",
    ),
  ).toBeVisible({ timeout: 7000 });
  await expect(
    page.getByRole("button", { name: "Review & submit" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "Personal notes for sample A" }),
  ).toBeEditable();
});
test("phone host can open, close and publish a tasting without a projector", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await identity(page, "host", false);
  let current = state();
  current.owner = true;
  current.status = "draft";
  current.displayToken = crypto.randomUUID();
  current.hostEntries = [
    {
      id: player.id,
      name: "Sam",
      email: "sam@example.test",
      submittedAt: null,
      score: null,
    },
  ];
  const commands: string[] = [];
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_action") {
      commands.push(payload.command);
      if (payload.command === "recover_entry")
        return r.fulfill({ json: { token: crypto.randomUUID() } });
      current = {
        ...current,
        status:
          payload.command === "start"
            ? "open"
            : payload.command === "close"
              ? "closed"
              : "revealed",
        revision: current.revision + 1,
      };
      return r.fulfill({ json: { ok: true } });
    }
    return r.fulfill({ json: current });
  });
  await page.goto(`/tastings/${current.id}`);
  await page.getByRole("button", { name: "Start 30-minute window" }).click();
  await expect(
    page.getByRole("heading", { name: "Tasting open", exact: true }),
  ).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Close submissions", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Publish results", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Results published" }),
  ).toBeVisible();
  expect(commands).toEqual(["start", "close", "reveal"]);
  await page.getByRole("button", { name: "Recover device" }).click();
  await expect(
    page.getByRole("textbox", { name: "Recovery link" }),
  ).toHaveValue(/recover=/);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/tasting-host-phone.png",
    fullPage: true,
  });
});

test("a lost submission acknowledgement recovers the saved entry without resubmitting", async ({
  page,
}) => {
  await identity(page, "player");
  let current = state();
  let submissions = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_submit") {
      submissions++;
      current = {
        ...current,
        entry: {
          ...current.entry!,
          submittedAt: new Date().toISOString(),
          answers: payload.answers,
        },
      };
      return r.fulfill({
        status: 503,
        json: { message: "Confirmation interrupted" },
      });
    }
    return r.fulfill({ json: current });
  });
  await page.goto("/join?code=T12345");
  await page.getByRole("button", { name: "Review & submit" }).click();
  await page.getByRole("button", { name: "Submit final answers" }).click();
  await expect(
    page.getByText("Submission received", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(submissions).toBe(1);
});

test("reference drawer opens without keyboard focus and marks selected coffees", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await identity(page, "player");
  const current = state();
  current.config.coffees[0].roaster =
    "A Very Long Roaster Name That Must Wrap On A Narrow Mobile Screen";
  current.config.coffees[0].processingDescription =
    "Anaerobic thermal shock washed";
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: current }),
  );
  await page.goto("/join?code=T12345");
  await page
    .getByRole("button", { name: "Coffee for sample A", exact: true })
    .click();
  await page.getByRole("button", { name: /Southside · Sidama/ }).click();
  await page
    .getByRole("button", { name: "Coffee reference", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Coffee reference" });
  await expect(
    dialog.getByRole("button", { name: "Close", exact: true }),
  ).toBeFocused();
  await expect(
    dialog.getByRole("textbox", { name: "Temporary guesses for Sidama" }),
  ).toHaveCSS("background-color", "rgb(247, 182, 177)");
  await expect(
    dialog.getByRole("textbox", { name: "Temporary guesses for Huila" }),
  ).toHaveCSS("background-color", "rgb(255, 255, 255)");
  const bounds = await dialog.boundingBox();
  expect(bounds!.height).toBe(844);
  expect(bounds!.width).toBeLessThan(390);
  await expect(dialog.getByText(/A red scratch box/)).toBeVisible();
  await expect(
    dialog.getByText("Anaerobic thermal shock washed", { exact: true }),
  ).toBeVisible();
  const header = dialog.locator(".coffee-reference-card header").first();
  const titleBox = await header.locator("h3").boundingBox(),
    scratchBox = await header.locator("input").boundingBox();
  expect(Math.abs(titleBox!.y - scratchBox!.y)).toBeLessThan(3);
  expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(scratchBox!.x);
  await page.screenshot({
    path: "test-results/reference-edge-drawer.png",
    fullPage: true,
  });
  await page.mouse.click(385, 400);
  await expect(dialog).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("ratings stay local, respect budgets, and submit atomically with final answers", async ({
  page,
}) => {
  await identity(page, "player");
  let current = state();
  current.config.ratings = true;
  let submissions = 0,
    separateBallots = 0;
  let payload: Record<string, number> = {};
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const req = r.request().postDataJSON();
    if (req.action === "tasting_rate") separateBallots++;
    if (req.action === "tasting_submit") {
      submissions++;
      payload = req.payload.ratings;
      current = {
        ...current,
        ratedAt: new Date().toISOString(),
        myRatings: payload,
        entry: {
          ...current.entry!,
          submittedAt: new Date().toISOString(),
          answers: req.payload.answers,
        },
      };
      return r.fulfill({ json: { accepted: true } });
    }
    return r.fulfill({ json: current });
  });
  await page.goto("/join?code=T12345");
  await expect(page.locator("a.brand")).toHaveCount(0);
  for (let i = 0; i < 3; i++)
    await page
      .getByRole("button", { name: "Upvote sample A", exact: true })
      .click();
  await expect(
    page.getByRole("button", { name: "Upvote sample A", exact: true }),
  ).toBeDisabled();
  await expect(page.locator(".rating-feedback")).toContainText(
    "3 more positive points",
  );
  for (let i = 0; i < 3; i++)
    await page
      .getByRole("button", { name: "Upvote sample B", exact: true })
      .click();
  await expect(
    page.getByRole("button", { name: "Upvote sample C", exact: true }),
  ).toBeDisabled();
  for (let i = 0; i < 3; i++)
    await page
      .getByRole("button", { name: "Downvote sample C", exact: true })
      .click();
  expect(submissions).toBe(0);
  expect(separateBallots).toBe(0);
  await expect(
    page.getByRole("button", { name: "Submit coffee ratings", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".rating-budget")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Review & submit", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Submit final answers", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Review & submit", exact: true }),
  ).toHaveCount(0);
  expect(submissions).toBe(1);
  expect(separateBallots).toBe(0);
  expect(Object.values(payload).sort()).toEqual([-3, 3, 3]);
  await expect(
    page.getByRole("button", { name: "Downvote sample A", exact: true }),
  ).toBeDisabled();
});
test("builder enables country and continent independently and saves per-coffee thresholds", async ({
  page,
}) => {
  await identity(page, "host", false);
  let saved: any = null;
  const current = state("identify");
  current.owner = true;
  current.status = "draft";
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "library")
      return r.fulfill({ json: { decks: [], sessions: [], tastings: [] } });
    if (action === "tasting_setup_save") {
      saved = payload.event;
      return r.fulfill({ json: { ...saved, id: current.id, revision: 1 } });
    }
    return r.fulfill({ json: current });
  });
  await page.goto("/tastings/new?mode=identify");
  await page.locator("summary").filter({ hasText: "Coffee questions" }).click();
  await page.getByLabel("Origin country", { exact: true }).check();
  await page.getByLabel("Origin continent", { exact: true }).check();
  await page.getByLabel("Altitude", { exact: true }).check();
  await page.locator(".tasting-coffee-editor summary").first().click();
  await page
    .getByLabel("Above / below threshold (m)", { exact: true })
    .first()
    .fill("1500");
  await page.getByRole("button", { name: "Save tasting", exact: true }).click();
  await expect(page).toHaveURL("/");
  expect(
    saved.config.questions
      .filter((q: any) => q.enabled)
      .map((q: any) => q.kind),
  ).toEqual(expect.arrayContaining(["country", "continent", "altitude"]));
  expect(saved.config.coffees[0].altitudeThreshold).toBe(1500);
});
test("unified Events chooser and host guide cover all formats", async ({
  page,
}) => {
  await identity(page, "host", false);
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: { decks: [], sessions: [], tastings: [] } }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Events", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Create an event" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Blind coffee matching/ }),
  ).toHaveAttribute("href", "/tastings/new?mode=match");
  await expect(
    page.getByRole("link", { name: /Processing identification/ }),
  ).toHaveAttribute("href", "/tastings/new?mode=identify");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Host guide", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Choose a format", exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/a little preparation/i)).toHaveCount(0);
  await page.screenshot({
    path: "test-results/universal-host-guide.png",
    fullPage: true,
  });
});
test("public results need no sign-in and render anonymous standings with submission duration", async ({
  page,
}) => {
  const token = crypto.randomUUID();
  await page.route("**/rest/v1/rpc/event_results", (r) =>
    r.fulfill({
      json: {
        title: "Shared cupping",
        standings: [
          {
            id: "rank-1",
            rank: 1,
            name: "Participant 1",
            score: 8,
            elapsedMs: 125000,
          },
        ],
        summary: { submitted: 1, samples: [] },
      },
    }),
  );
  await page.goto(`/results/${token}`);
  await expect(
    page.getByRole("heading", { name: "Shared cupping" }),
  ).toBeVisible();
  await expect(page.getByText("Participant 1", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Submission duration")).toHaveText("2:05");
  await expect(
    page.getByRole("textbox", { name: "Email", exact: true }),
  ).toHaveCount(0);
});

test("generated presentation respects section settings and shows timed standings", async ({
  page,
}) => {
  const current = state();
  current.config.presentation = {
    intro: "Welcome",
    partnerLogos: [
      { name: "Sample Coffee", url: "https://example.test/sample-logo.svg" },
    ],
    showJoin: false,
    showProgress: true,
    showCoffees: true,
    showFavourites: false,
    showStandings: true,
  };
  current.presentationSection = "join";
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    auth(player),
  );
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: current }),
  );
  await page.goto(
    `/tastings/${current.id}/display?token=${crypto.randomUUID()}`,
  );
  await expect(
    page.getByRole("heading", { name: "Tasting progress", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".tasting-stage-header .partner-logos img"),
  ).toHaveAttribute("alt", "Sample Coffee");
  await expect(
    page.locator("svg title").filter({ hasText: "Scan to join tasting" }),
  ).toHaveCount(0);
  current.status = "revealed";
  current.presentationSection = "standings";
  current.standings = [
    {
      id: player.id,
      name: "Sam",
      rank: 1,
      score: 8,
      elapsedMs: 125000,
      submittedAt: new Date().toISOString(),
    },
  ];
  await page.reload();
  await expect(
    page.getByRole("listitem", { name: /Sam.*submitted in 2:05/ }),
  ).toBeVisible();
  await expect(page.locator(".score-value")).toHaveText("8");
  const bar = await page.locator(".score-bar-fill").boundingBox();
  expect(bar!.width).toBeGreaterThan(200);
  expect(bar!.height).toBeGreaterThan(20);
  await page.screenshot({
    path: "test-results/tasting-presentation-standings.png",
    fullPage: true,
  });
});
test("host sharing keeps names off by default and can revoke the public link", async ({
  page,
}) => {
  await identity(page, "host", false);
  const current = state();
  current.owner = true;
  current.status = "revealed";
  current.hostEntries = [];
  const shares: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "share_results") {
      shares.push(payload);
      return r.fulfill({
        json:
          payload.command === "revoke"
            ? { ok: true }
            : { token: "11111111-1111-4111-8111-111111111111" },
      });
    }
    return r.fulfill({ json: current });
  });
  await page.goto(`/tastings/${current.id}`);
  await expect(
    page.getByRole("checkbox", { name: "Include participant names" }),
  ).not.toBeChecked();
  await page
    .getByRole("button", { name: "Create results link", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Shared results link" }),
  ).toHaveValue(/\/results\//);
  expect(shares[0].showNames).toBe(false);
  await page
    .getByRole("checkbox", { name: "Include participant names" })
    .check();
  await page
    .getByRole("button", { name: "Update results link", exact: true })
    .click();
  await page.getByRole("button", { name: "Revoke link", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Shared results link" }),
  ).toHaveCount(0);
  expect(shares.at(-1)?.command).toBe("revoke");
});

test("identification question editor saves distinct answer keys beside choices and previews its event theme", async ({
  page,
}) => {
  await identity(page, "host", false);
  let saved: any;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_setup_save") {
      saved = payload.event;
      return r.fulfill({ json: { ...saved, revision: 1 } });
    }
    return r.fulfill({ json: { decks: [], sessions: [], tastings: [] } });
  });
  await page.goto("/tastings/new?mode=identify");
  await page.getByRole("button", { name: "Halloween", exact: true }).click();
  await page
    .getByRole("button", { name: "Add external question block", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add multiple-choice question", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Question placement", exact: true })
    .selectOption("sample");
  await dialog.getByLabel("Question label", { exact: true }).fill("Variety");
  await dialog.getByLabel("Choice 1", { exact: true }).fill("Gesha");
  await dialog.getByLabel("Choice 2", { exact: true }).fill("Bourbon");
  const coffee = dialog.getByRole("combobox", {
    name: "Answer key for",
    exact: true,
  });
  const coffeeIds = await coffee
    .locator("option")
    .evaluateAll((options) =>
      options.map((o) => (o as HTMLOptionElement).value),
    );
  expect(coffeeIds).toHaveLength(3);
  await dialog
    .getByRole("checkbox", { name: "Correct answer: Bourbon", exact: true })
    .check();
  await expect(
    dialog.getByRole("checkbox", {
      name: "Correct answer: Gesha",
      exact: true,
    }),
  ).not.toBeChecked();
  await coffee.selectOption(coffeeIds[1]);
  await dialog
    .getByRole("checkbox", { name: "Correct answer: Gesha", exact: true })
    .check();
  await coffee.selectOption(coffeeIds[2]);
  await dialog
    .getByRole("checkbox", { name: "Correct answer: Bourbon", exact: true })
    .check();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("button", { name: "Preview phone", exact: true })
    .click();
  const preview = page
    .frameLocator(".tasting-phone-frame")
    .locator(".tasting-phone-preview");
  await expect(preview).toHaveAttribute("data-event-theme", "halloween");
  await expect(preview.locator(".tasting-sample").first()).toHaveCSS(
    "background-color",
    "rgb(28, 27, 36)",
  );
  await expect(
    preview.getByRole("radio", { name: "Bourbon", exact: true }).first(),
  ).not.toBeChecked();
  await preview
    .getByRole("radio", { name: "Bourbon", exact: true })
    .first()
    .check();
  await page.screenshot({
    path: "test-results/halloween-identify-preview.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Save tasting", exact: true }).click();
  await expect(page).toHaveURL("/");
  const q = saved.config.questions.find((q: any) => q.kind === "custom");
  expect(saved.config.eventTheme).toBe("halloween");
  expect(saved.config.coffees.map((c: any) => c.answers[q.id])).toEqual([
    "choice-2",
    "choice-1",
    "choice-2",
  ]);
});

test("Halloween matching keeps pastel reference cards and input text readable on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await identity(page, "player");
  const current = state();
  current.config.eventTheme = "halloween";
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: current }),
  );
  await page.goto("/join?code=T12345");
  await expect(page.locator("main.event-themed")).toHaveCSS(
    "background-color",
    "rgb(16, 16, 20)",
  );
  const choice = page.getByRole("button", {
    name: "Coffee for sample A",
    exact: true,
  });
  await expect(choice).toHaveCSS("color", "rgb(255, 243, 230)");
  await choice.click();
  await page.getByRole("button", { name: /Southside · Sidama/ }).click();
  await expect(choice).toHaveCSS("color", "rgb(39, 38, 34)");
  await page
    .getByRole("button", { name: "Coffee reference", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".coffee-reference-card").first()).toHaveCSS(
    "color",
    "rgb(39, 38, 34)",
  );
  await expect(
    dialog.getByRole("button", { name: "Close", exact: true }),
  ).toBeFocused();
  await page.screenshot({
    path: "test-results/halloween-reference-phone.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("tasting presentation orders stacked accuracy and net favourites with shared medal places", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    auth(player),
  );
  const current = state();
  current.status = "revealed";
  current.config.eventTheme = "halloween";
  current.config.sampleIconSet = "none";
  current.config.presentation = {
    intro: "",
    showJoin: true,
    showProgress: true,
    showCoffees: true,
    showFavourites: true,
    showStandings: true,
    favouriteLimit: 4,
  };
  current.config.ratings = true;
  current.presentationSection = "coffees";
  current.summary = {
    submitted: 12,
    ratings: true,
    samples: [
      { label: "C", net: -4, positive: 0, negative: 4, correct: 3, total: 12 },
      { label: "A", net: 8, positive: 9, negative: 1, correct: 9, total: 12 },
      { label: "D", net: 0, positive: 1, negative: 1, correct: 0, total: 12 },
      { label: "B", net: 8, positive: 8, negative: 0, correct: 7, total: 12 },
    ].map((s, i) => ({
      ...s,
      id: `sample-${i}`,
      coffee: current.hostConfig!.coffees[i % 3],
      attributes: [],
    })),
  };
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: current }),
  );
  await page.goto(`/tastings/${current.id}/display?token=preview`);
  await expect(
    page.locator(".coffee-reveal-grid .coffee-letter-tile"),
  ).toHaveText(["A", "B", "C", "D"]);
  await expect(
    page.getByRole("img", {
      name: "Sample A: 9 correct, 3 incorrect, 12 submissions",
      exact: true,
    }),
  ).toBeVisible();
  // Measure settled bars, rather than the opening frame of the growth animation.
  await page
    .locator(".coffee-proportion-bar > span")
    .first()
    .evaluate(async (element) => {
      await Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      );
    });
  const correct = await page
    .locator(".coffee-result-card")
    .first()
    .locator(".accuracy-correct")
    .boundingBox();
  const wrong = await page
    .locator(".coffee-result-card")
    .first()
    .locator(".accuracy-wrong")
    .boundingBox();
  expect(correct!.x).toBeLessThan(wrong!.x);
  expect(correct!.width / wrong!.width).toBeCloseTo(3, 1);
  await expect(
    page.getByText("Highest score wins · earliest submission breaks ties", {
      exact: true,
    }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/halloween-accuracy-venue.png",
    fullPage: true,
  });
  current.presentationSection = "favourites";
  await page.reload();
  await expect(page.locator(".favourite-grid .coffee-letter-tile")).toHaveText([
    "A",
    "B",
    "D",
    "C",
  ]);
  await expect(
    page.getByRole("img", { name: "Place 1", exact: true }),
  ).toHaveCount(2);
  await expect(page.locator(".favourite-grid .negative")).toHaveCount(1);
  await expect(
    page.locator(".favourite-grid .negative .coffee-heart-score"),
  ).toContainText("-4");
  await expect(
    page.locator(".favourite-grid .coffee-heart-score").first(),
  ).toContainText("+8");
  await page.screenshot({
    path: "test-results/halloween-favourites-venue.png",
    fullPage: true,
  });
  current.presentationSection = "standings";
  await page.reload();
  await expect(
    page.getByText("Highest score wins · earliest submission breaks ties", {
      exact: true,
    }),
  ).toBeVisible();
});

test("builder puts a once-only bonus block after a chosen sample and saves its private ticked key", async ({
  page,
}) => {
  await identity(page, "host", false);
  let saved: any;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_setup_save") {
      saved = payload.event;
      return r.fulfill({ json: { ...saved, revision: 1 } });
    }
    return r.fulfill({ json: { decks: [], sessions: [], tastings: [] } });
  });
  await page.goto("/tastings/new?mode=identify");
  await page
    .getByRole("button", { name: "Add external question block", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Block position", exact: true })
    .selectOption({ label: "After coffee A" });
  await page
    .getByRole("button", { name: "Add multiple-choice question", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Question label", { exact: true })
    .fill("What is a coffee cherry?");
  await dialog.getByLabel("Choice 1", { exact: true }).fill("A fruit");
  await dialog.getByLabel("Choice 2", { exact: true }).fill("A leaf");
  await dialog
    .getByRole("checkbox", { name: "Correct answer: A fruit", exact: true })
    .check();
  await expect(
    dialog.getByRole("combobox", { name: "Answer key for", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: "test-results/bonus-question-editor.png",
    fullPage: true,
  });
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("button", { name: "Preview phone", exact: true })
    .click();
  const preview = page
    .frameLocator(".tasting-phone-frame")
    .locator(".tasting-phone-preview");
  const headings = preview.locator(".tasting-sample > h2");
  await expect(headings).toHaveCount(4);
  for (const [index, name] of [
    "Sample A",
    "External questions",
    "Sample B",
    "Sample C",
  ].entries())
    await expect(headings.nth(index)).toHaveAccessibleName(name);
  for (const sample of await preview
    .locator(".tasting-sample:not(.tasting-bonus)")
    .all()) {
    await expect(sample).toContainText("Processing");
    await expect(sample).toContainText("Fermentation");
  }
  await expect(preview.locator(".tasting-bonus")).not.toContainText(
    "Processing",
  );
  await expect(
    preview.getByRole("radio", { name: "A fruit", exact: true }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Save tasting", exact: true }).click();
  await expect(page).toHaveURL("/");
  const q = saved.config.questions.find((q: any) => q.kind === "custom");
  expect(q).toMatchObject({
    scope: "event",
    blockId: saved.config.questionBlocks[0].id,
  });
  expect(saved.config.questionBlocks[0]).toMatchObject({
    title: "External questions",
    afterSample: saved.config.samples[0].id,
  });
  expect(q.sampleIds).toBeUndefined();
  expect(saved.config.eventAnswerKeys[q.id]).toBe("choice-1");
});

test("Halloween phone shows readable point bubbles, preserves one bonus answer and reveals it only with results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await identity(page, "player");
  const current = state("identify");
  current.hostConfig!.eventTheme = "halloween";
  current.hostConfig!.ratings = true;
  current.hostConfig!.questions = [
    {
      id: "bonus",
      kind: "custom",
      label: "Coffee fruit?",
      scope: "event",
      blockTitle: "Bonus questions",
      afterSample: "start",
      enabled: true,
      points: 7,
      input: "buttons",
      options: [
        { id: "fruit", label: "A fruit" },
        { id: "leaf", label: "A leaf" },
      ],
    },
  ];
  current.hostConfig!.eventAnswerKeys = { bonus: "fruit" };
  current.config = publicTastingConfig(current.hostConfig!);
  let payload: any;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const req = r.request().postDataJSON();
    if (req.action === "tasting_submit") {
      payload = req.payload;
      current.entry = {
        ...current.entry!,
        answers: payload.answers,
        submittedAt: new Date().toISOString(),
      };
      current.submittedCount = 1;
      return r.fulfill({ json: { accepted: true } });
    }
    return r.fulfill({ json: current });
  });
  await page.goto("/join?code=T12345");
  await expect(page.locator("body")).toHaveCSS("font-family", /Lato/);
  await expect(page.locator(".tasting-event-heading h1")).toHaveCSS(
    "font-family",
    /Creepster/,
  );
  await expect(
    page.getByRole("link", { name: "Join another event", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Upvote sample A", exact: true })
    .click();
  await expect(page.locator(".rating-feedback span")).toHaveCSS(
    "color",
    "rgb(16, 16, 20)",
  );
  await expect(page.locator(".rating-feedback span")).toHaveCSS(
    "background-color",
    "rgb(255, 243, 230)",
  );
  await expect(page.locator(".tasting-sample").first()).toHaveCSS(
    "background-image",
    /web-left\.svg/,
  );
  await page.getByRole("radio", { name: "A fruit", exact: true }).check();
  await expect(page.getByText("Correct: A fruit", { exact: true })).toHaveCount(
    0,
  );
  await page.screenshot({
    path: "test-results/halloween-bonus-phone.png",
    fullPage: true,
  });
  await page.reload();
  await expect(
    page.getByRole("radio", { name: "A fruit", exact: true }),
  ).toBeChecked();
  await page
    .getByRole("button", { name: "Review & submit", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Submit final answers", exact: true })
    .click();
  await expect(
    page.getByText("Submission received", { exact: true }),
  ).toBeVisible();
  expect(payload.answers.filter((a: any) => a.sampleId === "event")).toEqual([
    { sampleId: "event", responses: { bonus: "fruit" } },
  ]);
  expect(
    payload.answers
      .filter((a: any) => a.sampleId !== "event")
      .every((a: any) => !("bonus" in (a.responses || {}))),
  ).toBe(true);
  current.status = "revealed";
  current.eventAnswerKeys = { bonus: "fruit" };
  await page.reload();
  await expect(
    page.getByText("Correct: A fruit", { exact: true }),
  ).toBeVisible();
});

test("question blocks keep numbered text and choice questions together when renamed and moved", async ({
  page,
}) => {
  await identity(page, "host", false);
  let saved: any;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_setup_save") {
      saved = payload.event;
      return r.fulfill({ json: { ...saved, revision: 1 } });
    }
    return r.fulfill({ json: { decks: [], sessions: [], tastings: [] } });
  });
  await page.goto("/tastings/new?mode=match");
  await expect(
    page.getByRole("heading", { name: "Blind sample labels", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Add external question block", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add multiple-choice question", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Question label", { exact: true })
    .fill("Cherry colour?");
  await dialog
    .getByRole("checkbox", { name: "Correct answer: Option 1", exact: true })
    .check();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("button", { name: "Add text question", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Question label", { exact: true })
    .fill("Name the variety");
  await dialog
    .getByRole("combobox", { name: "Marking", exact: true })
    .selectOption("automatic");
  await dialog.getByLabel("Points", { exact: true }).fill("5");
  await dialog
    .getByRole("textbox", { name: /^Accepted answers/ })
    .fill("Gesha\nGeisha");
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByLabel("Block title", { exact: true }).fill("Coffee bonus");
  await page
    .getByRole("combobox", { name: "Block position", exact: true })
    .selectOption({ label: "After coffee B" });
  await page
    .getByRole("button", { name: "Add text question", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Question label", { exact: true })
    .fill("Your impressions");
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("button", { name: "Move Name the variety up", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Preview phone", exact: true })
    .click();
  const preview = page
    .frameLocator(".tasting-phone-frame")
    .locator(".tasting-phone-preview");
  const blocks = preview.getByRole("region", {
    name: "Coffee bonus",
    exact: true,
  });
  await expect(blocks.locator("ol > li")).toHaveCount(3);
  await expect(blocks.locator("ol > li").first()).toContainText(
    "Name the variety",
  );
  await expect(
    blocks.getByText("Accepted answers", { exact: true }),
  ).toHaveCount(0);
  await blocks
    .getByRole("textbox", { name: "Name the variety", exact: true })
    .fill(" Geisha ");
  await expect(
    preview.getByRole("textbox", {
      name: "Personal notes for sample A",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Save tasting", exact: true }).click();
  await expect(page).toHaveURL("/");
  const block = saved.config.questionBlocks[0],
    questions = saved.config.questions.filter(
      (q: any) => q.blockId === block.id,
    );
  expect(questions.map((q: any) => q.label)).toEqual([
    "Name the variety",
    "Cherry colour?",
    "Your impressions",
  ]);
  expect(block).toMatchObject({
    title: "Coffee bonus",
    afterSample: saved.config.samples[1].id,
  });
  expect(questions[0]).toMatchObject({
    input: "text",
    marking: "automatic",
    points: 5,
  });
  expect(questions[2]).toMatchObject({
    input: "text",
    marking: "unscored",
    points: 0,
  });
  expect(saved.config.eventAnswerKeys[questions[0].id]).toBe("Gesha\nGeisha");
});

test("fixed projector fits twelve to twenty coffees and pages cards and standings from host state", async ({
  page,
}) => {
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    auth(player),
  );
  const current = state();
  current.status = "revealed";
  current.presentationSection = "coffees";
  current.config.presentation = {
    intro: "",
    showJoin: true,
    showProgress: true,
    showCoffees: true,
    showFavourites: true,
    showStandings: true,
    cardLayout: "fit",
    footer: "Thanks for coming · Slurps Up",
  };
  current.config.samples = Array.from({ length: 20 }, (_, i) => ({
    id: `sample-${i}`,
    label: String(i + 1),
  }));
  current.summary = {
    submitted: 25,
    ratings: true,
    samples: current.config.samples.map((s, i) => ({
      ...s,
      coffee: {
        ...current.hostConfig!.coffees[i % 3],
        name: "A detailed coffee name with a longer descriptor",
        roaster: "Roaster with a very long name",
        processingDescription:
          "An extended processing description which needs to fit in a compact card",
      },
      correct: 20,
      total: 25,
      positive: 4,
      negative: 1,
      net: 3,
      attributes: [
        {
          label: "Fermentation",
          answer: "None / traditional",
          correct: 20,
          total: 25,
        },
      ],
    })),
  };
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: current }),
  );
  const allSamples = [...current.config.samples],
    allResults = [...current.summary.samples];
  for (const count of [12, 16, 20]) {
    current.config.samples = allSamples.slice(0, count);
    current.summary.samples = allResults.slice(0, count);
    for (const viewport of [
      { width: 1280, height: 720 },
      { width: 800, height: 600 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto(`/tastings/${current.id}/display?token=preview`);
      await expect(
        page.locator(".coffee-reveal-grid .coffee-result-card"),
      ).toHaveCount(count);
      const stage = await page.locator(".tasting-stage").boundingBox();
      expect(stage!.width / stage!.height).toBeCloseTo(16 / 9, 2);
      expect(stage!.height).toBeLessThanOrEqual(viewport.height + 1);
      const overflow = await page
        .locator(".coffee-reveal-grid .coffee-result-card")
        .evaluateAll(
          (cards) =>
            cards.filter((c) => c.scrollHeight > c.clientHeight + 2).length,
        );
      expect(overflow).toBe(0);
      const paragraphHeights = await page
        .locator(".coffee-reveal-grid .coffee-result-card p")
        .evaluateAll((items) =>
          items.map((p) => p.getBoundingClientRect().height),
        );
      expect(paragraphHeights.every((h) => h > 1)).toBe(true);
      await expect(
        page.getByText("Thanks for coming · Slurps Up", { exact: true }),
      ).toBeVisible();
    }
  }
  await page.screenshot({ path: "test-results/projector-twenty-coffees.png" });
  current.config.presentation.cardLayout = "paged";
  current.config.presentation.cardsPerPage = 4;
  current.presentationPage = 1;
  await page.reload();
  await expect(
    page.locator(".coffee-reveal-grid .coffee-letter-tile"),
  ).toHaveText(["5", "6", "7", "8"]);
  await expect(page.getByText("Page 2 / 5", { exact: true })).toBeVisible();
  current.presentationSection = "standings";
  current.standings = Array.from({ length: 25 }, (_, i) => ({
    id: `person-${i}`,
    name: `Person ${i + 1}`,
    rank: i + 1,
    score: 25 - i,
    elapsedMs: 1000,
    submittedAt: new Date().toISOString(),
  }));
  current.presentationPage = 2;
  await page.reload();
  await expect(page.locator(".standings > div")).toHaveCount(15);
  await expect(
    page.getByRole("listitem", { name: /^15\. Person 15,/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("listitem", { name: /^16\. Person 16,/ }),
  ).toHaveCount(0);
  current.config.presentation.standingsLimit = 25;
  await page.reload();
  await expect(page.locator(".standings > div")).toHaveCount(25);
});

test("identification personal notes are one line, private and switchable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await identity(page, "player");
  const current = state("identify");
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: current }),
  );
  await page.goto("/tasting/T12345");
  const notes = page.getByRole("textbox", {
    name: "Personal notes for sample A",
    exact: true,
  });
  await notes.fill("Floral");
  expect((await notes.boundingBox())!.height).toBeLessThan(60);
  await page.reload();
  await expect(notes).toHaveValue("Floral");
  current.config.personalNotes = false;
  await page.reload();
  await expect(notes).toHaveCount(0);
});

test("host page controls update the revealed projector through compact polling", async ({
  page,
  context,
}) => {
  await context.addInitScript(
    ({ h, d }) => {
      localStorage.setItem("slurpsup-host", JSON.stringify(h));
      localStorage.setItem("slurpsup-display", JSON.stringify(d));
    },
    { h: auth(host), d: auth(player) },
  );
  const current = state();
  current.owner = true;
  current.status = "revealed";
  current.presentationSection = "coffees";
  current.presentationPage = 0;
  current.config.presentation = {
    intro: "",
    showJoin: true,
    showProgress: true,
    showCoffees: true,
    showFavourites: true,
    showStandings: true,
    cardLayout: "paged",
    cardsPerPage: 4,
  };
  current.config.samples = Array.from({ length: 6 }, (_, i) => ({
    id: `sample-${i}`,
    label: String(i + 1),
  }));
  current.summary = {
    submitted: 1,
    samples: current.config.samples.map((s) => ({
      ...s,
      coffee: current.hostConfig!.coffees[0],
      attributes: [],
      correct: 1,
      total: 1,
      positive: 0,
      negative: 0,
      net: 0,
    })),
  };
  const commands: any[] = [];
  let pulses = 0;
  await context.route("**/auth/v1/user", (r) => r.fulfill({ json: host }));
  await context.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "identity") return r.fulfill({ json: { host: true } });
    if (action === "tasting_present") {
      commands.push(payload);
      current.presentationSection = payload.section;
      current.presentationPage = payload.page || 0;
      current.presentationStep = payload.step || 0;
      return r.fulfill({ json: { ok: true } });
    }
    if (action === "tasting_pulse") {
      pulses++;
      return r.fulfill({
        json: {
          revision: current.revision,
          status: current.status,
          entryCount: current.entryCount,
          submittedCount: current.submittedCount,
          submitted: false,
          presentationSection: current.presentationSection,
          presentationPage: current.presentationPage,
          presentationStep: current.presentationStep,
        },
      });
    }
    return r.fulfill({ json: current });
  });
  await page.goto(`/tastings/${current.id}`);
  const display = await context.newPage();
  await display.goto(`/tastings/${current.id}/display?token=preview`);
  await expect(
    display.locator(".coffee-reveal-grid .coffee-letter-tile"),
  ).toHaveText(["1", "2", "3", "4"]);
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(page.getByText("Page 2 / 2", { exact: true })).toBeVisible();
  await expect(
    display.locator(".coffee-reveal-grid .coffee-letter-tile"),
  ).toHaveText(["5", "6"], { timeout: 8000 });
  expect(commands).toEqual([
    { id: current.id, section: "coffees", page: 1, step: 0 },
  ]);
  expect(pulses).toBeGreaterThan(0);
  await display.close();
});

for (const mode of ["match", "identify"] as const) {
  test(`${mode} phone results keep the answer form without venue cards`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await identity(page, "player");
    const current = state(mode);
    current.status = "revealed";
    current.presentationSection = "coffees";
    current.entry = {
      ...current.entry!,
      submittedAt: new Date().toISOString(),
      score: 7,
      answers: current.config.samples.map((s, i) => ({
        sampleId: s.id,
        coffeeId: current.hostConfig!.coffees[0].id,
        process: i === 2 ? "honey" : "washed",
        fermentation: i === 0 ? "advanced" : i === 1 ? "traditional" : "",
      })),
    };
    current.standings = [
      {
        id: player.id,
        name: "Sam",
        rank: 1,
        score: 7,
        elapsedMs: 125000,
        submittedAt: current.entry.submittedAt!,
      },
    ];
    current.reveal = current.config.samples.map((s, i) => ({
      sampleId: s.id,
      coffee: current.hostConfig!.coffees[i],
      country: "231",
      continent: "Africa",
      altitude: "higher",
      answers: { process: "washed", fermentation: "traditional" },
    }));
    // Even a cached/older API response containing aggregate results must not mount venue UI.
    current.summary = {
      submitted: 1,
      ratings: true,
      samples: current.config.samples.map((s, i) => ({
        ...s,
        coffee: current.hostConfig!.coffees[i],
        attributes: [],
        correct: 1,
        total: 1,
        positive: 1,
        negative: 0,
        net: 1,
      })),
    };
    await page.route("**/rest/v1/rpc/quiz_api", (r) =>
      r.fulfill({ json: current }),
    );
    await page.goto("/tasting/T12345");
    await expect(
      page.getByRole("heading", { name: "Results", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Your score: 7 points/)).toBeVisible();
    await expect(page.locator(".tasting-rankings li")).toHaveCount(1);
    await expect(page.locator(".tasting-sample")).toHaveCount(3);
    await expect(
      page.locator(
        ".coffee-results, .tasting-stage, .projector-results, .favourite-grid, .coffee-reveal-grid",
      ),
    ).toHaveCount(0);
    if (mode === "identify") {
      await expect(
        page.getByText("Correct: Washed", { exact: true }),
      ).toHaveCount(3);
      await expect(page.getByRole("radio").first()).toBeDisabled();
    } else
      await expect(
        page.getByRole("button", { name: "Coffee for sample A", exact: true }),
      ).toBeDisabled();
    await expect(page.locator(".sample-review-total")).toHaveText(
      mode === "match"
        ? ["1 / 1 correct", "0 / 1 correct", "0 / 1 correct"]
        : ["1 / 2 correct", "2 / 2 correct", "0 / 2 correct"],
    );
    const selectedCorrect =
      mode === "match"
        ? page.locator(
            '.tasting-match-response[data-outcome="correct"] .coffee-select',
          )
        : page.locator('.tasting-question label[data-outcome="correct"]');
    const selectedWrong =
      mode === "match"
        ? page.locator(
            '.tasting-match-response[data-outcome="incorrect"] .coffee-select',
          )
        : page.locator('.tasting-question label[data-outcome="incorrect"]');
    await expect(selectedCorrect.first()).toHaveCSS(
      "background-color",
      "rgb(220, 244, 229)",
    );
    await expect(selectedWrong.first()).toHaveCSS(
      "background-color",
      "rgb(251, 225, 229)",
    );
    current.config.eventTheme = "halloween";
    await page.reload();
    await expect(selectedCorrect.first()).toHaveCSS(
      "background-color",
      "rgb(220, 244, 229)",
    );
    await expect(selectedWrong.first()).toHaveCSS(
      "background-color",
      "rgb(251, 225, 229)",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/${mode}-phone-results.png`,
      fullPage: true,
    });
  });
}

test("published tasting phones stop polling and coalesce resume notifications", async ({
  page,
}) => {
  await identity(page, "player");
  await page.clock.install();
  const current = state();
  current.status = "revealed";
  let states = 0,
    pulses = 0,
    infos = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action } = r.request().postDataJSON();
    if (action === "tasting_state") states++;
    if (action === "tasting_pulse") pulses++;
    if (action === "tasting_info") infos++;
    return r.fulfill({ json: current });
  });
  await page.goto("/tasting/T12345");
  await expect(
    page.getByRole("heading", { name: "Results", exact: true }),
  ).toBeVisible();
  expect(states).toBe(1);
  expect(infos).toBe(0);
  await page.clock.runFor(120000);
  expect(states).toBe(1);
  expect(pulses).toBe(0);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("online"));
  });
  await page.clock.runFor(1000);
  await expect.poll(() => states).toBe(2);
  expect(pulses).toBe(0);
});

test("hidden tasting tabs make no automatic requests and resume with one refresh", async ({
  page,
}) => {
  await identity(page, "player");
  await page.clock.install();
  const current = state();
  let requests = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    requests++;
    return r.fulfill({ json: current });
  });
  await page.goto("/tasting/T12345");
  await expect(
    page.getByRole("heading", { name: "Sample A", exact: true }),
  ).toBeVisible();
  const initial = requests;
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.runFor(60000);
  expect(requests).toBe(initial);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await page.clock.runFor(1000);
  await expect.poll(() => requests).toBe(initial + 1);
});

test("creator reorders collapsed coffees safely and contains attribute controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/tastings/new?mode=identify");
  await expect(
    page.getByRole("button", { name: "Move sample B up", exact: true }),
  ).toBeVisible();
  const original = await page.evaluate(
    () => JSON.parse(localStorage.getItem("tasting-new-setup")!).config,
  );
  const closed = page.locator(".tasting-coffee-editor").nth(1);
  await expect(closed).not.toHaveAttribute("open");
  await closed
    .getByRole("button", { name: "Move sample B up", exact: true })
    .click();
  const reordered = await page.evaluate(
    () => JSON.parse(localStorage.getItem("tasting-new-setup")!).config,
  );
  expect(reordered.samples.map((s: any) => s.id)).toEqual([
    original.samples[1].id,
    original.samples[0].id,
    original.samples[2].id,
  ]);
  expect(reordered.samples.map((s: any) => s.coffeeId)).toEqual([
    original.samples[1].coffeeId,
    original.samples[0].coffeeId,
    original.samples[2].coffeeId,
  ]);
  expect(reordered.samples.map((s: any) => s.label)).toEqual(["A", "B", "C"]);
  expect(reordered.coffees).toEqual(original.coffees);
  for (const width of [1280, 800, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page
        .locator(".question-setting-row")
        .evaluateAll((rows) =>
          rows.every((row) => row.scrollWidth <= row.clientWidth + 1),
        ),
    ).toBe(true);
  }
  await page.screenshot({
    path: "test-results/compact-tasting-controls.png",
    fullPage: true,
  });
});

test("creator previews presentation pages and a full themed mobile viewport without hosting", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const actions: string[] = [];
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    actions.push(r.request().postDataJSON().action);
    return r.fulfill({ json: {} });
  });
  await page.goto("/tastings/new?mode=identify");
  await page.getByRole("button", { name: "Halloween", exact: true }).click();
  await page
    .getByRole("button", { name: "Preview presentation", exact: true })
    .click();
  const preview = page.getByRole("dialog", { name: "Presentation preview" });
  await expect(
    preview.getByText("Sample responses · nothing is submitted or saved."),
  ).toBeVisible();
  await preview
    .getByRole("button", { name: "Coffee reveals", exact: true })
    .click();
  await expect(preview.locator(".coffee-result-card")).toHaveCount(3);
  const stage = await preview
    .getByRole("region", { name: "Tasting presentation" })
    .boundingBox();
  expect(stage!.width / stage!.height).toBeCloseTo(16 / 9, 2);
  await page.screenshot({
    path: "test-results/tasting-presentation-preview.png",
  });
  await preview.getByRole("button", { name: "Standings", exact: true }).click();
  await expect(preview.getByRole("listitem")).toHaveCount(15);
  await expect(
    preview.getByRole("listitem", { name: /^12\. Participant 12,/ }),
  ).toBeVisible();
  await preview.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("button", { name: "Preview phone", exact: true })
    .click();
  const phone = page.frameLocator(".tasting-phone-frame");
  await expect(phone.locator(".tasting-phone-preview")).toHaveAttribute(
    "data-event-theme",
    "halloween",
  );
  expect(
    await phone.locator("body").evaluate((body) => ({
      width: body.ownerDocument.defaultView!.innerWidth,
      overflow: body.scrollWidth > body.clientWidth,
    })),
  ).toEqual({
    width: await page
      .locator(".tasting-phone-frame")
      .evaluate((frame) => frame.clientWidth),
    overflow: false,
  });
  await expect(phone.locator(".tasting-sample").first()).toHaveCSS(
    "background-color",
    "rgb(28, 27, 36)",
  );
  await page.screenshot({ path: "test-results/full-phone-theme-preview.png" });
  expect(actions).toEqual([]);
});

test("coffee drag reordering preserves mappings and keeps cards collapsed", async ({
  page,
}) => {
  await page.goto("/tastings/new?mode=identify");
  const handle = page.getByRole("button", {
    name: "Drag sample B to reorder",
    exact: true,
  });
  await expect(handle).toBeVisible();
  const original = await page.evaluate(
    () => JSON.parse(localStorage.getItem("tasting-new-setup")!).config,
  );
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  // dnd-kit attaches keyboard listeners on the next task and measures droppables
  // after activation. Let those frames finish before issuing the movement key.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("status").last()).toContainText(
    original.samples[0].id,
  );
  await page.keyboard.press("Space");
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("tasting-new-setup")!).config
            .samples[0].id,
      ),
    )
    .toBe(original.samples[1].id);
  const reordered = await page.evaluate(
    () => JSON.parse(localStorage.getItem("tasting-new-setup")!).config,
  );
  expect(reordered.samples.map((s: any) => s.coffeeId)).toEqual([
    original.samples[1].coffeeId,
    original.samples[0].coffeeId,
    original.samples[2].coffeeId,
  ]);
  await expect(page.locator(".tasting-coffee-editor[open]")).toHaveCount(0);
});

test("coffee pointer drag preserves collapsed cards", async ({ page }) => {
  await page.goto("/tastings/new?mode=match");
  const first = page.getByRole("button", {
    name: "Drag sample A to reorder",
    exact: true,
  });
  const last = page.getByRole("button", {
    name: "Drag sample C to reorder",
    exact: true,
  });
  await first.scrollIntoViewIfNeeded();
  const original = await page.evaluate(
    () => JSON.parse(localStorage.getItem("tasting-new-setup")!).config.samples,
  );
  const source = (await last.boundingBox())!,
    target = (await first.boundingBox())!;
  await page.mouse.move(
    source.x + source.width / 2,
    source.y + source.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    source.x + source.width / 2,
    source.y + source.height / 2 - 10,
  );
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(
    target.x + target.width / 2,
    target.y + target.height / 2,
    { steps: 12 },
  );
  await expect(page.getByRole("status").last()).toContainText(original[0].id);
  await page.mouse.up();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("tasting-new-setup")!).config
            .samples[0].id,
      ),
    )
    .toBe(original[2].id);
  await expect(page.locator(".tasting-coffee-editor[open]")).toHaveCount(0);
});

test("tasting exit offers save, stay and leave; failed saves keep edits", async ({
  page,
}) => {
  await identity(page, "host", false);
  let fail = true,
    saves = 0;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_setup_save") {
      saves++;
      return fail
        ? r.fulfill({ status: 400, json: { message: "Save unavailable" } })
        : r.fulfill({ json: { ...payload.event, revision: 1 } });
    }
    return r.fulfill({ json: { decks: [], sessions: [], tastings: [] } });
  });
  await page.goto("/tastings/new?mode=match");
  await page.getByLabel("Event name", { exact: true }).fill("Unsaved cupping");
  await page.getByRole("link", { name: "Back", exact: true }).click();
  const prompt = page.getByRole("dialog", { name: "Save your changes?" });
  await expect(prompt).toBeVisible();
  await prompt
    .getByRole("button", { name: "Keep editing", exact: true })
    .click();
  await expect(page.getByLabel("Event name", { exact: true })).toHaveValue(
    "Unsaved cupping",
  );
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await prompt
    .getByRole("button", { name: "Save and leave", exact: true })
    .click();
  await expect(prompt.getByText("Save unavailable")).toBeVisible();
  await expect(page).toHaveURL(/tastings\/new/);
  fail = false;
  await prompt
    .getByRole("button", { name: "Save and leave", exact: true })
    .click();
  await expect(page).toHaveURL("/");
  expect(saves).toBe(2);
});

test("browser refresh warns only when tasting edits are unsaved", async ({
  page,
}) => {
  await page.goto("/tastings/new?mode=match");
  await page.getByLabel("Event name", { exact: true }).fill("Changed");
  const warning = page.waitForEvent("dialog");
  const reload = page.evaluate(() => {
    location.reload();
  });
  const dialog = await warning;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await reload;
  await expect(page.getByLabel("Event name", { exact: true })).toHaveValue(
    "Changed",
  );
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await page
    .getByRole("button", { name: "Leave without saving", exact: true })
    .click();
  await expect(page).toHaveURL("/");
});

test("host SVG upload is re-encoded once and reused in both previews", async ({
  page,
}) => {
  await identity(page, "host", false);
  let uploads = 0;
  await page.route("**/storage/v1/object/quiz-event-logos/**", (r) => {
    uploads++;
    expect(r.request().postDataBuffer()!.byteLength).toBeLessThan(70000);
    expect(r.request().postDataBuffer()!.toString()).toContain("image/webp");
    return r.fulfill({ json: { Key: "logo.webp" } });
  });
  await page.route("**/storage/v1/object/public/quiz-event-logos/**", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="purple"/></svg>',
    }),
  );
  await page.goto("/tastings/new?mode=match");
  await page
    .locator("summary")
    .filter({ hasText: "Presentation & reveals" })
    .click();
  await page
    .getByRole("button", { name: "Add host or sponsor logo", exact: true })
    .click();
  await page.locator('.partner-logo-setting input[type="file"]').setInputFiles({
    name: "Local sponsor.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="red"/></svg>',
    ),
  });
  const imageUrl = page.getByLabel("Image URL", { exact: true });
  await expect(imageUrl).toHaveValue(
    /\/storage\/v1\/object\/public\/quiz-event-logos\/.*\.webp$/,
  );
  await page
    .getByRole("button", { name: "Preview presentation", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "Presentation preview" })
      .getByRole("img", { name: "Local sponsor", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("button", { name: "Preview phone", exact: true })
    .click();
  await expect(
    page
      .frameLocator(".tasting-phone-frame")
      .getByRole("img", { name: "Local sponsor", exact: true }),
  ).toHaveCount(1);
  expect(uploads).toBe(1);
});

test("favourite medals have their own space and decrease in size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/tastings/new?mode=identify");
  await page
    .locator("summary")
    .filter({ hasText: "Coffee favourites" })
    .click();
  await page
    .getByRole("checkbox", { name: "Enable coffee ratings", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Preview presentation", exact: true })
    .click();
  await page.getByRole("button", { name: "Favourites", exact: true }).click();
  const badges = page.locator(".coffee-medal");
  await expect(badges).toHaveCount(3);
  const widths = [];
  for (const badge of await badges.all()) {
    const box = (await badge.boundingBox())!;
    const title = (await badge.locator("..").locator("h3").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(title.x + title.width);
    widths.push(box.width);
  }
  expect(widths[0]).toBeGreaterThan(widths[1]);
  expect(widths[1]).toBeGreaterThan(widths[2]);
  await page.screenshot({ path: "test-results/coffee-ranking-medals.png" });
});

test("fresh anonymous tasting join does not invoke host protection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let signups = 0,
    hostCalls = 0;
  await page.route("**/api/host-auth", (r) => {
    hostCalls++;
    return r.fulfill({ status: 403, json: { error: "Host only" } });
  });
  await page.route("**/auth/v1/signup", (r) => {
    signups++;
    expect(JSON.stringify(r.request().postDataJSON())).not.toContain(
      "captcha_token",
    );
    return r.fulfill({ json: auth(player) });
  });
  const current = state("identify");
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action } = r.request().postDataJSON();
    return r.fulfill({
      json:
        action === "tasting_join"
          ? { id: current.id, entry: player.id }
          : current,
    });
  });
  await page.goto("/join?code=T12345");
  await page
    .getByRole("textbox", { name: "Name", exact: true })
    .fill("Fresh participant");
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("fresh@example.test");
  await page.getByRole("button", { name: "Join tasting", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Sample A", exact: true }),
  ).toBeVisible();
  expect(signups).toBe(1);
  expect(hostCalls).toBe(0);
  await expect(
    page.locator('iframe[src*="challenges.cloudflare.com"]'),
  ).toHaveCount(0);
});

test("feature switches keep dependent controls visible, disabled and preserved", async ({
  page,
}) => {
  await page.goto("/tastings/new?mode=identify");
  await page
    .locator("summary")
    .filter({ hasText: "Coffee favourites" })
    .click();
  const ratings = page.getByRole("checkbox", {
    name: "Enable coffee ratings",
    exact: true,
  });
  const limit = page.getByLabel("Favourite coffees to display", {
    exact: true,
  });
  await expect(limit).toBeVisible();
  await expect(limit).toBeDisabled();
  await ratings.check();
  await limit.fill("5");
  await ratings.uncheck();
  await expect(limit).toBeDisabled();
  await ratings.check();
  await expect(limit).toHaveValue("5");
  await page
    .locator("summary")
    .filter({ hasText: "Presentation & reveals" })
    .click();
  const reveals = page.getByRole("checkbox", {
    name: "Presenter-controlled reveals",
    exact: true,
  });
  const places = page.getByLabel("Top places to reveal individually", {
    exact: false,
  });
  await expect(places).toBeVisible();
  await expect(places).toBeDisabled();
  await expect(
    page.getByLabel("Contestants to display", { exact: true }),
  ).toBeEnabled();
  await reveals.check();
  await places.fill("2");
  await reveals.uncheck();
  await expect(places).toBeDisabled();
  await reveals.check();
  await expect(places).toHaveValue("2");
});

for (const theme of ["standard", "halloween"]) {
  test(`${theme} favourite podium fits three staggered cards and print flags overflowing notes`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const config = newTastingConfig("identify");
    config.eventTheme = theme;
    config.ratings = true;
    config.coffees.forEach((coffee, i) => {
      coffee.roaster = `Independent coffee roaster ${i + 1}`;
      coffee.name = "Producer name and farm lot";
      coffee.origin = "Sidama, Ethiopia";
      coffee.processingDescription =
        "Extended natural fermentation, carefully dried on raised beds";
      coffee.notes = "Stone fruit, jasmine and cocoa";
      coffee.varietal = "Heirloom";
    });
    config.coffees[0].notes = "Long tasting notes ".repeat(50);
    await page.addInitScript(
      (config) =>
        localStorage.setItem(
          "tasting-new-setup",
          JSON.stringify({
            config,
            title: "Coffee awards",
            id: crypto.randomUUID(),
          }),
        ),
      config,
    );
    await page.goto("/tastings/new?mode=identify");
    await page
      .getByRole("button", { name: "Preview presentation", exact: true })
      .click();
    const preview = page.getByRole("dialog", { name: "Presentation preview" });
    await preview
      .getByRole("button", { name: "Favourites", exact: true })
      .click();
    const stage = (await preview.locator(".tasting-stage").boundingBox())!;
    const cards = await preview.locator(".favourite-grid > article").all();
    expect(cards).toHaveLength(3);
    const sizes = [];
    for (const card of cards) {
      const bounds = (await card.boundingBox())!;
      sizes.push(bounds);
      expect(bounds.y + bounds.height).toBeLessThan(stage.y + stage.height);
      expect(bounds.height).toBeLessThan(stage.height * 0.6);
      expect(
        await card.evaluate(
          (node) => node.scrollHeight <= node.clientHeight + 2,
        ),
      ).toBe(true);
      for (const item of await card.locator("h3, p").all()) {
        expect(
          await item.evaluate(
            (node) => node.scrollHeight <= node.clientHeight + 1,
          ),
        ).toBe(true);
      }
    }
    expect(sizes[0].height).toBeGreaterThan(sizes[1].height);
    expect(sizes[1].height).toBeGreaterThan(sizes[2].height);
    expect(sizes[1].x - sizes[0].x - sizes[0].width).toBeGreaterThan(12);
    await page.screenshot({
      path: `test-results/${theme}-favourite-podium.png`,
    });
    await preview.getByRole("button", { name: "Close", exact: true }).click();
    await page
      .getByRole("button", { name: "Print sample cards", exact: true })
      .click();
    const print = page.getByRole("dialog", {
      name: "Print sample cards",
      exact: true,
    });
    await print
      .getByRole("combobox", { name: "Card contents", exact: true })
      .selectOption("reveals");
    await expect(print.getByRole("alert")).toContainText(
      "Too much text on sample A",
    );
    await expect(
      print.getByRole("button", { name: "Print / save PDF", exact: true }),
    ).toBeDisabled();
    await print
      .getByRole("combobox", { name: "Card contents", exact: true })
      .selectOption("labels");
    await expect(print.getByRole("alert")).toHaveCount(0);
    await expect(
      print.getByRole("button", { name: "Print / save PDF", exact: true }),
    ).toBeEnabled();
  });
}

test("event-day settings share sample icons across phone, projector and printable labels with controlled reveals", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const c = newTastingConfig("identify");
  c.eventTheme = "halloween";
  c.negativeRatings = false;
  c.ratings = true;
  c.participantIcons = true;
  c.coffees = Array.from({ length: 20 }, (_, i) => ({
    ...c.coffees[i % 3],
    id: crypto.randomUUID(),
    name: `Donated coffee ${i + 1}`,
    roaster: `Roaster ${i + 1}`,
    origin: "Sidama",
    processingDescription: "Anaerobic washed; raised-bed drying",
    varietal: "Heirloom",
    notes: "Apricot, jasmine and cocoa",
  }));
  c.samples = c.coffees.map((coffee, i) => ({
    id: crypto.randomUUID(),
    label: String(i + 1),
    coffeeId: coffee.id,
  }));
  c.presentation = {
    intro: "",
    showJoin: true,
    showProgress: true,
    showCoffees: true,
    showFavourites: true,
    showStandings: true,
    manualReveal: true,
    favouriteLimit: 3,
    standingsLimit: 15,
    individualReveals: 3,
    showDislikes: false,
  };
  await page.addInitScript(
    ({ config }) =>
      localStorage.setItem(
        "tasting-new-setup",
        JSON.stringify({
          config,
          title: "Halloween rehearsal",
          id: crypto.randomUUID(),
        }),
      ),
    { config: c },
  );
  await page.goto("/tastings/new?mode=identify");
  await page
    .getByRole("button", { name: "Preview presentation", exact: true })
    .click();
  let preview = page.getByRole("dialog", { name: "Presentation preview" });
  await preview
    .getByRole("button", { name: "Coffee reveals", exact: true })
    .click();
  await expect(preview.locator(".coffee-result-placeholder")).toHaveCount(20);
  await expect(
    preview.getByText("Roaster 1 · Donated coffee 1", { exact: true }),
  ).toHaveCount(0);
  await preview
    .getByRole("button", { name: "Reveal next", exact: true })
    .click();
  await expect(preview.locator(".coffee-result-card")).toHaveCount(1);
  await expect(preview.locator(".coffee-letter-tile img")).toHaveAttribute(
    "src",
    "/icons/halloween/pumpkin-scary.svg",
  );
  await preview
    .getByRole("button", { name: "Reveal all", exact: true })
    .click();
  await expect(preview.locator(".coffee-result-card")).toHaveCount(20);
  const stage = preview.locator(".tasting-stage");
  const bounds = await stage.boundingBox();
  for (const card of await preview.locator(".coffee-result-card").all()) {
    const box = await card.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(
      bounds!.y + bounds!.height,
    );
    expect(
      await card.evaluate((node) => node.scrollHeight <= node.clientHeight + 2),
    ).toBe(true);
  }
  await page.screenshot({ path: "test-results/event-day-twenty-cards.png" });
  await preview
    .getByRole("button", { name: "Favourites", exact: true })
    .click();
  await expect(preview.locator(".favourite-grid > article")).toHaveCount(3);
  await preview
    .getByRole("button", { name: "Reveal all", exact: true })
    .click();
  await expect(preview.getByText(/disliked/)).toHaveCount(0);
  await preview.getByRole("button", { name: "Standings", exact: true }).click();
  await expect(preview.getByRole("listitem")).toHaveCount(15);
  await expect(
    preview.getByRole("listitem", { name: /^1\. Participant 1,/ }),
  ).toHaveCount(0);
  await preview
    .getByRole("button", { name: "Reveal next", exact: true })
    .click();
  await expect(
    preview.getByRole("listitem", { name: /^3\. Participant 3,/ }),
  ).toBeVisible();
  await preview
    .getByRole("button", { name: "Reveal all", exact: true })
    .click();
  await expect(
    preview.getByRole("listitem", { name: /^1\. Participant 1,/ }),
  ).toBeVisible();
  await expect(preview.locator(".score-value").first()).toHaveText("2,000");
  await expect
    .poll(() =>
      preview
        .locator(".standings > div")
        .first()
        .evaluate((node) =>
          node
            .getAnimations()
            .every((animation) => animation.playState === "finished"),
        ),
    )
    .toBe(true);
  await page.screenshot({
    path: "test-results/event-day-fifteen-standings.png",
  });
  await preview.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("button", { name: "Print sample cards", exact: true })
    .click();
  const print = page.getByRole("dialog", {
    name: "Print sample cards",
    exact: true,
  });
  await expect(print.locator(".tasting-print-card")).toHaveCount(20);
  await expect(
    print.locator(".tasting-print-card").first().locator("img"),
  ).toHaveAttribute("src", "/icons/halloween/pumpkin-scary.svg");
  await expect(
    print
      .locator(".tasting-print-sheet")
      .getByText("Donated coffee 1", { exact: true }),
  ).toHaveCount(0);
  await expect(print.getByLabel("Width (mm)", { exact: true })).toHaveCount(0);
  await print
    .getByRole("combobox", { name: "Card contents", exact: true })
    .selectOption("reveals");
  await expect(
    print.getByText("Donated coffee 1", { exact: true }),
  ).toBeVisible();
  await expect(
    print
      .locator(".tasting-print-card")
      .first()
      .getByText("Ethiopia", { exact: true }),
  ).toHaveCount(0);
  await expect(
    print
      .locator(".tasting-print-card")
      .first()
      .getByText("Africa", { exact: true }),
  ).toHaveCount(0);
  const firstCard = print.locator(".tasting-print-card").first();
  const dimensions = await firstCard.boundingBox();
  expect(dimensions!.height / dimensions!.width).toBeCloseTo(4 / 3, 2);
  await expect(
    print.getByRole("button", { name: "Print / save PDF", exact: true }),
  ).toBeEnabled();
  await expect(firstCard).toHaveCSS("background-color", "rgb(28, 27, 36)");
  await expect(firstCard.locator("h2 img")).toHaveCSS(
    "filter",
    "brightness(0) invert(1)",
  );
  await print.getByLabel("Use event theme", { exact: true }).uncheck();
  await expect(firstCard).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(firstCard.locator("h2 img")).toHaveCSS("filter", "none");
  await print.getByLabel("Use event theme", { exact: true }).check();
  await page.emulateMedia({ media: "print" });
  await expect(
    print.getByRole("button", { name: "Print / save PDF", exact: true }),
  ).toBeHidden();
  await expect(print.locator(".tasting-print-card").first()).toBeVisible();
  const printWidth = await print
    .locator(".tasting-print-card")
    .first()
    .evaluate((node) => node.getBoundingClientRect().width);
  expect(printWidth).toBeCloseTo((90 * 96) / 25.4, 0);
  await expect(
    print.locator("dt").filter({ hasText: /^(Altitude|Country|Continent)$/ }),
  ).toHaveCount(0);
  await page.pdf({
    path: "test-results/event-day-reveal-cards.pdf",
    printBackground: true,
    preferCSSPageSize: true,
  });
  await page.emulateMedia({ media: "screen" });
  await print.getByLabel("Use event theme", { exact: true }).uncheck();
  await page.emulateMedia({ media: "print" });
  await page.pdf({
    path: "test-results/plain-reveal-cards-scaled.pdf",
    printBackground: true,
    preferCSSPageSize: true,
    scale: 0.8,
  });
  await page.emulateMedia({ media: "screen" });
  await print.getByRole("button", { name: "Close", exact: true }).click();
  await page
    .getByRole("button", { name: "Preview phone", exact: true })
    .click();
  const phone = page.frameLocator(".tasting-phone-frame");
  await expect(
    phone.locator(".sample-identity-tile img").first(),
  ).toHaveAttribute("src", "/icons/halloween/pumpkin-scary.svg");
  await expect(phone.getByRole("button", { name: /Downvote/ })).toHaveCount(0);
});

test("participant character selection is optional and piggybacks on registration", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await identity(page, "player", false);
  const current = state("identify");
  current.config.participantIcons = true;
  current.config.eventTheme = "halloween";
  let registration: any;
  await page.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_join") registration = payload;
    return r.fulfill({
      json:
        action === "tasting_info"
          ? { ...current, participantIcons: true, eventTheme: "halloween" }
          : current,
    });
  });
  await page.goto("/join?code=T12345");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Pat");
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill("pat@example.test");
  await page.getByRole("button", { name: "bat", exact: true }).click();
  const grid = page.locator(".tasting-icon-picker");
  await expect(grid.locator("img").first()).toHaveCSS(
    "filter",
    "brightness(0) invert(1)",
  );
  await expect(
    grid.getByRole("button", { name: "bat", exact: true }),
  ).toHaveCSS("background-color", "rgb(56, 43, 70)");
  await page.screenshot({
    path: "test-results/halloween-participant-icon-picker.png",
  });
  expect(
    await grid.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
  ).toBe(true);
  await page.getByRole("button", { name: "Join tasting", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Sample A", exact: true }),
  ).toBeVisible();
  expect(registration.avatar).toBe("halloween-03");
  await expect(page.locator(".sample-identity-tile img").first()).toHaveCSS(
    "filter",
    "brightness(0) invert(1)",
  );
  await page.screenshot({
    path: "test-results/halloween-participant-tasting.png",
  });
});

test("coffee reveal shows answer values without the processing question wording", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(
    (s) => localStorage.setItem("slurpsup-display", JSON.stringify(s)),
    auth(player),
  );
  const current = state("identify");
  current.config.eventTheme = "halloween";
  current.status = "revealed";
  current.presentationSection = "coffees";
  current.summary = {
    submitted: 1,
    samples: current.config.samples.map((sample, i) => ({
      ...sample,
      coffee: current.hostConfig!.coffees[i],
      correct: 1,
      total: 1,
      positive: 0,
      negative: 0,
      net: 0,
      attributes: [
        {
          label: "Match the coffee processing method",
          answer: "Washed",
          correct: 1,
          total: 1,
        },
        { label: "Origin country", answer: "Ethiopia", correct: 1, total: 1 },
      ],
    })),
  };
  await page.route("**/rest/v1/rpc/quiz_api", (r) =>
    r.fulfill({ json: current }),
  );
  await page.goto(
    `/tastings/${current.id}/display?token=${crypto.randomUUID()}`,
  );
  await expect(page.locator(".coffee-attribute-answers").first()).toHaveText(
    "Ethiopia",
  );
  await expect(
    page.locator(".coffee-attribute-answers").first(),
  ).toHaveAttribute("title", "Ethiopia");
  await expect(
    page.getByText("Match the coffee processing method", { exact: false }),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator(".coffee-result-card")
        .evaluateAll((nodes) =>
          nodes.every((node) =>
            node
              .getAnimations({ subtree: true })
              .every((animation) => animation.playState === "finished"),
          ),
        ),
    )
    .toBe(true);
  await page.screenshot({ path: "test-results/halloween-coffee-reveal.png" });
});

test("host reveal position survives projector refresh without full form reads on each click", async ({
  page,
  context,
}) => {
  await context.addInitScript(
    ({ h, d }) => {
      localStorage.setItem("slurpsup-host", JSON.stringify(h));
      localStorage.setItem("slurpsup-display", JSON.stringify(d));
    },
    { h: auth(host), d: auth(player) },
  );
  const current = state("identify");
  current.owner = true;
  current.status = "revealed";
  current.presentationSection = "coffees";
  current.presentationStep = 0;
  current.config.presentation = {
    intro: "",
    showJoin: true,
    showProgress: true,
    showCoffees: true,
    showFavourites: true,
    showStandings: true,
    manualReveal: true,
  };
  current.summary = {
    submitted: 1,
    samples: current.config.samples.map((s, i) => ({
      ...s,
      coffee: current.hostConfig!.coffees[i],
      attributes: [],
      correct: 1,
      total: 1,
      positive: 0,
      negative: 0,
      net: 0,
    })),
  };
  let fullReads = 0;
  await context.route("**/auth/v1/user", (r) => r.fulfill({ json: host }));
  await context.route("**/rest/v1/rpc/quiz_api", (r) => {
    const { action, payload } = r.request().postDataJSON();
    if (action === "tasting_present") {
      current.presentationSection = payload.section;
      current.presentationPage = payload.page;
      current.presentationStep = payload.step;
      return r.fulfill({ json: { ok: true } });
    }
    if (action === "tasting_pulse")
      return r.fulfill({
        json: {
          id: current.id,
          status: current.status,
          revision: current.revision,
          submitted: false,
          entryCount: 1,
          submittedCount: 0,
          presentationSection: current.presentationSection,
          presentationPage: current.presentationPage,
          presentationStep: current.presentationStep,
        },
      });
    if (action === "tasting_state") fullReads++;
    return r.fulfill({ json: current });
  });
  await page.goto(`/tastings/${current.id}`);
  const display = await context.newPage();
  await display.goto(`/tastings/${current.id}/display?token=preview`);
  await expect(display.locator(".coffee-result-placeholder")).toHaveCount(3);
  const baselineReads = fullReads;
  await page.getByRole("button", { name: "Reveal next", exact: true }).click();
  await expect(display.locator(".coffee-result-card")).toHaveCount(1);
  expect(fullReads).toBe(baselineReads);
  await display.reload();
  await expect(display.locator(".coffee-result-card")).toHaveCount(1);
  expect(fullReads).toBe(baselineReads + 1);
  await page.getByRole("button", { name: "Reveal all", exact: true }).click();
  await expect(display.locator(".coffee-result-card")).toHaveCount(3);
  expect(fullReads).toBe(baselineReads + 1);
  await display.close();
});
