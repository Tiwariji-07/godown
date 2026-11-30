import { redirect } from "next/navigation";
import { Header } from "@/components/header";
import { WorkerTabs } from "@/components/worker-tabs";
import { OrderEditor } from "@/components/order-editor";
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
      <Header lang={lang} appName={t.appName} who={`${user.name} · ${user.shopName}`} logoutLabel={t.logout} languageLabel={t.otherLanguage} />
      <WorkerTabs t={t.khata} />
      <main>
        <OrderEditor view={view} t={t.order} lang={lang} mode="worker" />
      </main>
    </>
  );
}
