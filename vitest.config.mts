import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)) };

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["src/**/*.test.ts"], exclude: ["src/**/*.db.test.ts"] } },
      // Real Postgres: locks, allocations and reversals cannot be proven with mocks. Needs `npm run db:up`.
      { resolve: { alias }, test: { name: "db", include: ["src/**/*.db.test.ts"], setupFiles: ["dotenv/config"], fileParallelism: false, testTimeout: 30_000 } },
    ],
  },
});
