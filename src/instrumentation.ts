import { parseServerEnv } from "@/lib/env/schema";

// Skipped during `next build`, which runs without secrets.
export function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.NEXT_PHASE === "phase-production-build"
  ) {
    return;
  }
  const result = parseServerEnv(process.env);
  if (result.ok) {
    return;
  }
  const message = `Invalid configuration (see .env.example):\n${result.issues.map((issue) => `  - ${issue}`).join("\n")}`;
  if (process.env.NODE_ENV === "production") {
    throw new Error(message);
  }
  // In development, warn instead of failing so the app starts before external services are set up.
  console.warn(message);
}
