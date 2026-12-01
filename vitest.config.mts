import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    environment: "node",
    // PGlite boots a full Postgres in-process; the first migration run can be slow.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
