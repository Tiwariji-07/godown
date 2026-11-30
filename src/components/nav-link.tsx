"use client";

import NextLink, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

/**
 * The app's link. Prefetch is off (it started 23 background requests on one page), so a tap waits
 * for the server before the screen changes. On a cold start that can take seconds, and the tap
 * looked lost. While the next page loads, a bar runs at the top of the screen and the link dims.
 */
export default function Link({ prefetch = false, children, ...props }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink prefetch={prefetch} {...props}>
      {children}
      <PendingBar />
    </NextLink>
  );
}

function PendingBar() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={pending ? "nav-pending is-pending" : "nav-pending"} />;
}
