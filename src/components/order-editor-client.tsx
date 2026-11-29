"use client";

import dynamic from "next/dynamic";

/** The editor reads saved orders from the phone's storage, so it renders only in the browser. */
export const OrderEditorClient = dynamic(() => import("./order-editor").then((module) => module.OrderEditor), {
  ssr: false,
  loading: () => <p className="muted">…</p>,
});
