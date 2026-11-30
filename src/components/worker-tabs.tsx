"use client";

import Link from "@/components/nav-link";
import { usePathname } from "next/navigation";
import type { Dict } from "@/lib/i18n";

/** Two places for a worker: the order, and the customer khata. */
export function WorkerTabs({ t }: { t: Dict["khata"] }) {
  const path = usePathname();
  return (
    <nav className="tabs worker-tabs" aria-label={t.title}>
      <Link href="/shop" aria-current={path === "/shop" ? "page" : undefined}>{t.orderTab}</Link>
      <Link href="/shop/khata" aria-current={path.startsWith("/shop/khata") ? "page" : undefined}>{t.tab}</Link>
    </nav>
  );
}
