"use client";

import dynamic from "next/dynamic";

/** The ticks live in the phone's storage, so the checklist renders only in the browser. */
export const PickChecklistClient = dynamic(() => import("./pick-checklist").then((module) => module.PickChecklist), {
  ssr: false,
  loading: () => <p className="muted">…</p>,
});
