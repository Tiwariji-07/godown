"use client";

/** Tells the service worker to forget saved pages before the session ends. */
export function LogoutButton({ label, className = "link" }: { label: string; className?: string }) {
  return (
    <button className={className} onClick={() => navigator.serviceWorker?.controller?.postMessage("clear-pages")}>
      {label}
    </button>
  );
}
