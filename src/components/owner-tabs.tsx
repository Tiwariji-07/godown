"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Dict } from "@/lib/i18n";
import { ItemsIcon, MoneyIcon, MoreIcon, PickIcon, TodayIcon } from "./tab-icons";

/**
 * Top tabs on a wide screen. On a phone, a bottom bar in thumb reach with 4 places,
 * and "Shops and workers", language and log out under "More".
 */
export function OwnerTabs({ t }: { t: Dict["nav"] }) {
  const path = usePathname();
  const isToday = path === "/owner" || path.startsWith("/owner/orders");
  const top = [
    { href: "/owner", label: t.today, active: isToday },
    { href: "/owner/pick", label: t.pick, active: path.startsWith("/owner/pick") },
    { href: "/owner/items", label: t.items, active: path.startsWith("/owner/items") },
    { href: "/owner/money", label: t.money, active: path.startsWith("/owner/money") },
    { href: "/owner/shops", label: t.shops, active: path.startsWith("/owner/shops") },
  ];
  const bottom = [
    { href: "/owner", label: t.today, icon: <TodayIcon />, active: isToday },
    { href: "/owner/pick", label: t.pickShort, icon: <PickIcon />, active: path.startsWith("/owner/pick") },
    { href: "/owner/items", label: t.items, icon: <ItemsIcon />, active: path.startsWith("/owner/items") },
    { href: "/owner/money", label: t.money, icon: <MoneyIcon />, active: path.startsWith("/owner/money") },
    { href: "/owner/more", label: t.more, icon: <MoreIcon />, active: path.startsWith("/owner/more") || path.startsWith("/owner/shops") },
  ];
  return (
    <>
      <nav className="tabs" aria-label={t.more}>
        {top.map((tab) => (
          <Link prefetch={false} key={tab.href} href={tab.href} aria-current={tab.active ? "page" : undefined}>
            {tab.label}
          </Link>
        ))}
      </nav>
      <nav className="tabbar" aria-label={t.more}>
        {bottom.map((tab) => (
          <Link prefetch={false} key={tab.href} href={tab.href} aria-current={tab.active ? "page" : undefined}>
            <span className="tab-icon" aria-hidden="true">{tab.icon}</span>
            {tab.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
