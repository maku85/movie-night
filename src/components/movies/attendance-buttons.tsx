"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import {
  setAttendanceAction,
  setEveningAttendanceAction,
} from "@/app/(app)/g/[slug]/attendance/actions";
import { useGroup } from "@/components/layout/group-context";
import { Button } from "@/components/ui/button";
import type { AttendanceStatus } from "@/services/attendance-service";

const UPCOMING: readonly [AttendanceStatus, string][] = [
  ["YES", "Ci sono"],
  ["MAYBE", "Forse"],
  ["NO", "Non ci sono"],
];

const WATCHED: readonly [AttendanceStatus, string][] = [
  ["YES", "C’ero"],
  ["NO", "Non c’ero"],
];

/**
 * The signed-in member's own answer as a group of toggle buttons. The choice shows at once and
 * goes back, with a toast, if the server refuses. After the screening the answer is who actually
 * came, so "forse" is gone. Without a screening the answer is for the evening whose date is
 * announced and whose movie is not picked yet.
 */
export function AttendanceButtons({
  screeningId,
  mine,
  watched,
  legend,
}: {
  screeningId: string | null;
  mine: AttendanceStatus | null;
  watched: boolean;
  legend: string;
}) {
  const { slug } = useGroup();
  const [current, setCurrent] = useOptimistic(mine);
  const [pending, startTransition] = useTransition();

  function choose(status: AttendanceStatus) {
    if (pending || status === current) {
      return;
    }
    startTransition(async () => {
      setCurrent(status);
      const result = screeningId
        ? await setAttendanceAction(slug, screeningId, status)
        : await setEveningAttendanceAction(slug, status);
      if (result?.error) {
        toast.error(result.error);
      }
    });
  }

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {(watched ? WATCHED : UPCOMING).map(([status, label]) => (
          <Button
            key={status}
            type="button"
            variant={current === status ? "default" : "outline"}
            aria-pressed={current === status}
            className="py-2 whitespace-normal"
            onClick={() => choose(status)}
          >
            {label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

/** For a vote that needs the member to have been there: says so with one tap. */
export function IWasThereButton({ screeningId }: { screeningId: string }) {
  const { slug } = useGroup();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      pending={pending}
      className="py-2 whitespace-normal"
      onClick={() =>
        startTransition(async () => {
          const result = await setAttendanceAction(slug, screeningId, "YES");
          if (result?.error) {
            toast.error(result.error);
          }
        })
      }
    >
      C’ero anch’io
    </Button>
  );
}
