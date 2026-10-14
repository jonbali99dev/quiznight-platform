import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  timeout: 30000,
  use: {
    baseURL: "http://127.0.0.1:3002",
    headless: true,
    launchOptions: {
      executablePath: process.env.QUIZ_BROWSER_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    },
  },
  webServer: {
    command:
      process.env.QUIZ_TEST_SERVER === "production"
        ? "npm run start -- --hostname 127.0.0.1 --port 3002"
        : "npm run dev -- --hostname 127.0.0.1 --port 3002",
    url: "http://127.0.0.1:3002",
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
