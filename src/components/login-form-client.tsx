"use client";

import dynamic from "next/dynamic";

/** The form reads the remembered login from the phone's storage, so it renders only in the browser. */
export const LoginFormClient = dynamic(() => import("./login-form").then((module) => module.LoginForm), {
  ssr: false,
  loading: () => <div style={{ minHeight: 420 }} />,
});
