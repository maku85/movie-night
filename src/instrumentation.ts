import { localServiceUrls } from "@/lib/env/local-hosts";
import { parseServerEnv } from "@/lib/env/schema";

// Skipped during `next build`, which runs without secrets.
export function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.NEXT_PHASE === "phase-production-build"
  ) {
    return;
  }
  const local = process.env.VERCEL ? localServiceUrls(process.env) : [];
  if (local.length > 0) {
    throw new Error(
      `Refusing to start on Vercel: ${local.join(", ")} point at this machine. Those are the fake services of the local environment.`,
    );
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
