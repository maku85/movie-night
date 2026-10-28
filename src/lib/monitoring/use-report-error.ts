"use client";

import { captureException } from "@sentry/nextjs";
import { useEffect } from "react";

/**
 * Reports an error that reached an error boundary. One with a `digest` was thrown on the server,
 * where `onRequestError` already reported it: sending it again would count it twice.
 */
export function useReportError(error: Error & { digest?: string }): void {
  useEffect(() => {
    if (!error.digest) {
      captureException(error);
    }
  }, [error]);
}
