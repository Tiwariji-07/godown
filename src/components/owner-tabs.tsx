"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Dict } from "@/lib/i18n";

export function OwnerTabs({ t }: { t: Dict["nav"] }) {
  const path = usePathname();
  const tabs = [
    { href: "/owner", label: t.today, active: path === "/owner" || path.startsWith("/owner/orders") },
    { href: "/owner/pick", label: t.pick, active: path.startsWith("/owner/pick") },
    { href: "/owner/items", label: t.items, active: path.startsWith("/owner/items") },
    { href: "/owner/shops", label: t.shops, active: path.startsWith("/owner/shops") },
  ];
  return (
    <nav className="tabs">
      {tabs.map((tab) => (
        <Link key={tab.href} href={tab.href} aria-current={tab.active ? "page" : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
