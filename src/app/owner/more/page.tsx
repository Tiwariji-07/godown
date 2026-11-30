import Link from "next/link";
import { logout, setLanguage } from "@/app/actions";
import { LogoutButton } from "@/components/logout-button";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function MorePage() {
  const user = await requireOwner();
  const { lang, t } = await getDict();
  return (
    <div className="stack">
      <h1>{t.nav.more}</h1>
      <div className="card menu">
        <Link prefetch={false} href="/owner/reports" className="menu-row">
          <span>{t.nav.reports}</span>
          <span aria-hidden="true">›</span>
        </Link>
        <Link prefetch={false} href="/owner/buyers" className="menu-row">
          <span>{t.nav.buyers}</span>
          <span aria-hidden="true">›</span>
        </Link>
        <Link prefetch={false} href="/owner/money/dues" className="menu-row">
          <span>{t.dues.title}</span>
          <span aria-hidden="true">›</span>
        </Link>
        <Link prefetch={false} href="/owner/history" className="menu-row">
          <span>{t.nav.history}</span>
          <span aria-hidden="true">›</span>
        </Link>
        <Link prefetch={false} href="/owner/shops" className="menu-row">
          <span>{t.nav.shops}</span>
          <span aria-hidden="true">›</span>
        </Link>
        <form action={setLanguage} className="menu-row">
          <input type="hidden" name="lang" value={lang === "en" ? "hi" : "en"} />
          <span>{lang === "en" ? "Language" : "भाषा"}</span>
          <button className="btn secondary small">{t.otherLanguage}</button>
        </form>
        <form action={logout} className="menu-row">
          <span className="muted">{user.name}</span>
          <LogoutButton label={t.logout} className="btn danger small" />
        </form>
      </div>
    </div>
  );
}
