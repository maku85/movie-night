"use client";

import { z } from "zod";

// Zod probes `new Function` once to pick its fast path; under the CSP (no `unsafe-eval`) that probe
// is reported as a violation even though it is caught. Skipping it costs nothing on forms this small.
z.config({ jitless: true });

export function ZodConfig() {
  return null;
}
