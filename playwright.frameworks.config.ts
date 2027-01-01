import { defineConfig, devices } from "@playwright/test";

const { userAgent: _desktopUserAgent, ...chrome } = devices["Desktop Chrome"];
const example = (name: string, port: number) => ({
  command: `npm run build -w @satrain/example-${name} && npm start -w @satrain/example-${name} -- --strictPort`,
  url: `http://localhost:${port}`,
  reuseExistingServer: !process.env["CI"],
  timeout: 120_000,
});

/** The element in the built example apps: plain HTML, Vue and Svelte. Needs `npm run build` first. */
export default defineConfig({
  testDir: "tests/frameworks",
  fullyParallel: true,
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 1 : 0,
  workers: 2,
  reporter: "list",
  webServer: [example("html", 3011), example("vue", 3012), example("svelte", 3013)],
  projects: [
    { name: "chromium", use: { ...chrome } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
