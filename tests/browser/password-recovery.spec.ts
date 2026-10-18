import { expect, test } from "@playwright/test";
const user = {
  id: "00000000-0000-4000-8000-000000005001",
  email: "host@example.invalid",
  role: "authenticated",
  aud: "authenticated",
  is_anonymous: false,
};
// Synthetic, non-working credentials; every Auth endpoint below is intercepted.
const token = [
  Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  ),
  Buffer.from(
    JSON.stringify({ sub: user.id, exp: 4102444800, aud: "authenticated" }),
  ).toString("base64url"),
  Buffer.from("test-signature").toString("base64url"),
].join(".");
const fragment = `#access_token=${token}&refresh_token=synthetic-test-refresh&type=recovery`;
test("forgot password requests a private recovery link at the deployed origin", async ({
  page,
}) => {
  let recovery: { url: string; body: any } | null = null;
  await page.route("**/auth/v1/recover**", (r) => {
    recovery = { url: r.request().url(), body: r.request().postDataJSON() };
    return r.fulfill({ json: {} });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Host workspace/ }).click();
  await page
    .getByRole("link", { name: "Forgot password?", exact: true })
    .click();
  await page.getByLabel("Email", { exact: true }).fill("host@example.invalid");
  await page
    .getByRole("button", { name: "Send reset link", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "If this email has an account",
  );
  expect(recovery!.body.email).toBe("host@example.invalid");
  expect(new URL(recovery!.url).searchParams.get("redirect_to")).toBe(
    "http://127.0.0.1:3002/reset-password",
  );
});
test("dashboard root recovery links go to the reset form, remove tokens and isolate existing identities", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const other = {
    ...user,
    id: "00000000-0000-4000-8000-000000005009",
    email: "other@example.invalid",
  };
  await page.addInitScript(
    ({ other, token }) => {
      localStorage.setItem(
        "slurpsup-host",
        JSON.stringify({
          access_token: token,
          refresh_token: "other-session",
          expires_at: 4102444800,
          user: other,
        }),
      );
      localStorage.setItem("slurpsup-player", "participant-marker");
    },
    { other, token },
  );
  let updates = 0,
    logouts: string[] = [],
    rpcCalls = 0;
  await page.route("**/auth/v1/user", (r) => {
    if (r.request().method() === "PUT") {
      updates++;
      expect(r.request().postDataJSON().password).toBe(
        "Synthetic-example-only-42!",
      );
    }
    return r.fulfill({ json: user });
  });
  await page.route("**/auth/v1/logout**", (r) => {
    logouts.push(new URL(r.request().url()).searchParams.get("scope") || "");
    return r.fulfill({ status: 204, body: "" });
  });
  await page.route("**/rest/v1/rpc/**", (r) => {
    rpcCalls++;
    return r.fulfill({ json: {} });
  });
  await page.goto("/" + fragment);
  await expect(
    page.getByRole("heading", { name: "Choose a new password", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL("/reset-password");
  await page
    .getByLabel("New password", { exact: true })
    .fill("Synthetic-example-only-42!");
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("Not-the-same-42!");
  await page
    .getByRole("button", { name: "Save new password", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("don’t match");
  expect(updates).toBe(0);
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("Synthetic-example-only-42!");
  await page.screenshot({ path: "test-results/password-reset-mobile.png" });
  await page
    .getByRole("button", { name: "Save new password", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Password updated", exact: true }),
  ).toBeVisible();
  expect(updates).toBe(1);
  await expect.poll(() => logouts).toEqual(["global"]);
  expect(rpcCalls).toBe(0);
  const storage = await page.evaluate(() => ({ ...localStorage }));
  expect(storage["slurpsup-player"]).toBe("participant-marker");
  expect(JSON.parse(storage["slurpsup-host"]).user.id).toBe(other.id);
  expect(storage["slurpsup-recovery"]).toBeUndefined();
  expect(JSON.stringify(storage)).not.toContain("synthetic-test-refresh");
});
test("expired and incomplete recovery links can request a new link without storing tokens", async ({
  page,
}) => {
  await page.goto(
    "/#error=access_denied&error_code=otp_expired&error_description=Expired",
  );
  await expect(page).toHaveURL("/reset-password");
  await expect(page.getByRole("status")).toContainText(
    "expired or is incomplete",
  );
  await expect(
    page.getByRole("button", { name: "Save new password", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await page.goto("/reset-password#access_token=incomplete&type=recovery");
  await expect(page.getByRole("status")).toContainText(
    "expired or is incomplete",
  );
  await expect(page).toHaveURL("/reset-password");
});
test("password update errors do not report success, and logout failures can actually be retried", async ({
  page,
}) => {
  let updates = 0,
    logoutAttempts = 0;
  await page.route("**/auth/v1/user", (r) => {
    if (r.request().method() === "PUT" && ++updates === 1)
      return r.fulfill({
        status: 422,
        json: { msg: "Choose a different password", code: "same_password" },
      });
    return r.fulfill({ json: user });
  });
  await page.route("**/auth/v1/logout**", (r) => {
    logoutAttempts++;
    return logoutAttempts === 1
      ? r.fulfill({ status: 500, json: { msg: "Temporary logout failure" } })
      : r.fulfill({ status: 204, body: "" });
  });
  await page.goto("/reset-password" + fragment);
  await page
    .getByLabel("New password", { exact: true })
    .fill("Synthetic-example-only-42!");
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill("Synthetic-example-only-42!");
  await page
    .getByRole("button", { name: "Save new password", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Choose a different password",
  );
  await expect(
    page.getByRole("heading", { name: "Password updated", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Save new password", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Password updated", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Sign out existing sessions", exact: true })
    .click();
  await expect.poll(() => logoutAttempts).toBe(2);
  await expect(
    page.getByRole("button", {
      name: "Sign out existing sessions",
      exact: true,
    }),
  ).toHaveCount(0);
});
