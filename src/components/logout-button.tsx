"use client";

/** Tells the service worker to forget saved pages before the session ends. */
export function LogoutButton({ label }: { label: string }) {
  return (
    <button className="link" onClick={() => navigator.serviceWorker?.controller?.postMessage("clear-pages")}>
      {label}
    </button>
  );
}
