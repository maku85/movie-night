import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

// Migrations use the direct connection: DDL is not meant to go through the pooler.
const url = (process.env.DATABASE_URL ?? "").replace("-pooler.", ".");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema/index.ts",
  out: "./src/lib/db/migrations",
  dbCredentials: { url },
});
