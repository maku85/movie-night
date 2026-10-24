"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/lib/action-result";
import { actorOf, requireGroupMember } from "@/lib/auth/guards";
import { getDb } from "@/lib/db/client";
import { userMessage } from "@/lib/errors";
import { attendanceSchema, uuidParam } from "@/lib/validation/api";
import { setAttendance } from "@/services/attendance-service";
import { consumeRateLimit } from "@/services/rate-limit-service";

export async function setAttendanceAction(
  slug: string,
  screeningId: string,
  status: string,
): Promise<ActionResult> {
  const access = await requireGroupMember(slug);
  const id = uuidParam.safeParse(screeningId);
  const answer = attendanceSchema.safeParse({ status });
  if (!id.success || !answer.success) {
    return { error: "Risposta non valida." };
  }
  try {
    const db = getDb();
    await consumeRateLimit(db, {
      key: `attendance:${access.profile.id}`,
      limit: 60,
      windowSeconds: 60,
    });
    await setAttendance(db, actorOf(access), id.data, answer.data.status);
  } catch (error) {
    return { error: userMessage(error) };
  }
  refresh();
  return undefined;
}
