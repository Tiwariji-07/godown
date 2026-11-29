import { redirect } from "next/navigation";
import { Header } from "@/components/header";
import { OrderEditorClient } from "@/components/order-editor-client";
import { deliveryDateFor } from "@/lib/dates";
import { getDict } from "@/server/lang";
import { getOrderView } from "@/server/orders";
import { requireUser } from "@/server/session";

export default async function ShopPage() {
  const user = await requireUser();
  if (user.role === "OWNER") redirect("/owner");
  const { lang, t } = await getDict();
  const view = await getOrderView(user.shopId!, deliveryDateFor());
  if (!view) redirect("/login");
  return (
    <>
      <Header lang={lang} appName={t.appName} who={`${user.name} · ${user.shopName}`} logoutLabel={t.logout} languageLabel={t.otherLanguage} user={user} />
      <main>
        <OrderEditorClient view={view} t={t.order} lang={lang} mode="worker" />
      </main>
    </>
  );
}
