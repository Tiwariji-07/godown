import "dotenv/config";
import { defineConfig } from "prisma/config";

// `prisma generate` needs no database, so install works without DATABASE_URL.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Migrations need a direct connection. The app uses the pooled DATABASE_URL.
  datasource: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "postgresql://unset@localhost:5432/unset" },
});
