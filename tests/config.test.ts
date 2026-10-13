import { describe, it, expect } from "vitest";
import { defaultProject, projectConfig } from "../src/lib/public-project";
describe("deployment configuration", () => {
  it("connects the confirmed project when Vercel has no environment variables", () => {
    const c = projectConfig({});
    expect(c.configured).toBe(true);
    expect(c.url).toBe("https://howitpmhylqhqnuhbiwi.supabase.co");
    expect(c.key.startsWith("sb_publishable_")).toBe(true);
  });
  it("supports the Supabase integration variable as well as explicit overrides", () => {
    expect(projectConfig({ integrationKey: "integration-key" }).key).toBe(
      "integration-key",
    );
    expect(
      projectConfig({ key: "override", integrationKey: "integration-key" }).key,
    ).toBe("override");
  });
  it("does not use the production key with an unrelated project URL", () => {
    expect(
      projectConfig({ url: "https://other-project.supabase.co" }).configured,
    ).toBe(false);
    expect(
      projectConfig({
        url: "https://other-project.supabase.co",
        key: "other-key",
      }),
    ).toEqual({
      url: "https://other-project.supabase.co",
      key: "other-key",
      configured: true,
    });
    expect(defaultProject.publishableKey).not.toMatch(/^sb_secret_/);
  });
});
