import shadow from "@shadow-js/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [shadow({ domTests: true })],
        test: {
          name: "dom",
          environment: "jsdom",
          server: { deps: { external: [/\/packages\/[^/]+\/dist\//] } },
          include: ["tests/**/*.test.{ts,tsx}"],
          exclude: ["tests/**/*.server.test.ts"],
          setupFiles: ["./tests/setup.ts"],
        },
      },
      {
        test: { name: "server", environment: "node", include: ["tests/**/*.server.test.ts"] },
      },
    ],
  },
});
