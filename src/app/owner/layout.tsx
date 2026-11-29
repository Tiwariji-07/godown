import { Header } from "@/components/header";
import { OwnerTabs } from "@/components/owner-tabs";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const user = await requireOwner();
  const { lang, t } = await getDict();
  return (
    <>
      <Header lang={lang} appName={t.appName} who={user.name} logoutLabel={t.logout} languageLabel={t.otherLanguage} user={user} owner />
      <OwnerTabs t={t.nav} />
      <main className="owner-main">{children}</main>
    </>
  );
}
