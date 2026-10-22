import "server-only";

import { parseServerEnv, type ServerEnv } from "./schema";

let cached: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  if (cached) {
    return cached;
  }
  const result = parseServerEnv(process.env);
  if (!result.ok) {
    throw new Error(
      `Invalid configuration (see .env.example):\n${result.issues.map((issue) => `  - ${issue}`).join("\n")}`,
    );
  }
  cached = result.env;
  return cached;
}
