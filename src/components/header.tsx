import Link from "next/link";
import { logout, setLanguage } from "@/app/actions";
import type { Lang } from "@/lib/i18n";
import { LogoutButton } from "./logout-button";

export function LanguageSwitch({ lang, label, className = "btn secondary small" }: { lang: Lang; label: string; className?: string }) {
  return (
    <form action={setLanguage}>
      <input type="hidden" name="lang" value={lang === "en" ? "hi" : "en"} />
      <button className={className}>{label}</button>
    </form>
  );
}

export function Header({ lang, appName, who, logoutLabel, languageLabel, owner = false }: { lang: Lang; appName: string; who: string; logoutLabel: string; languageLabel: string; owner?: boolean }) {
  return (
    <header className={owner ? "topbar owner-header" : "topbar"}>
      <div>
        <Link prefetch={false} href="/" className="brand">{appName}</Link>
        <div className="who">{who}</div>
      </div>
      <div className="topbar-end">
        <LanguageSwitch lang={lang} label={languageLabel} className="link" />
        <form action={logout}>
          <LogoutButton label={logoutLabel} />
        </form>
      </div>
    </header>
  );
}
