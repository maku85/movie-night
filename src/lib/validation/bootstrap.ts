import { z } from "zod";

export const bootstrapInputSchema = z.object({
  authUserId: z.string().trim().min(1),
  displayName: z.string().trim().min(1).max(80),
  groupName: z.string().trim().min(1).max(120),
});

export type BootstrapInput = z.infer<typeof bootstrapInputSchema>;
