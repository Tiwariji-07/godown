"use client";

import { useActionState, useRef } from "react";
import type { FormState } from "@/app/actions";

/**
 * useActionState with a request ID. The ID is made at the first send and kept for retries, so a
 * double tap or a resend after a bad network saves only once. After a good save the next send gets a new ID.
 */
export function useStampedAction(action: (state: FormState, form: FormData) => Promise<FormState>) {
  const requestId = useRef<string | null>(null);
  return useActionState(async (previous: FormState, form: FormData) => {
    requestId.current ??= crypto.randomUUID();
    form.set("requestId", requestId.current);
    const result = await action(previous, form);
    if (result?.ok) requestId.current = null;
    return result;
  }, undefined);
}
