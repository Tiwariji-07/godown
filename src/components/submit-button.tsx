"use client";

import { useFormStatus } from "react-dom";

/** A form button that reacts at once: it turns pale and shows "…" until the server answers. */
export function SubmitButton({ children, className = "btn" }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending} aria-busy={pending}>
      {pending ? "…" : children}
    </button>
  );
}
