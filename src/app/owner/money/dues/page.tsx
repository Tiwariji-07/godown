import Link from "next/link";
import { formatDay, fromDbDate, istToday, toDbDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { reminderLink } from "@/lib/whatsapp";
import { getDict } from "@/server/lang";
import { buyerDues, supplierDues, type PartyDue } from "@/server/ledger";
import { customerBalances } from "@/server/khata";
import { requireOwner } from "@/server/session";

const ageDays = (date: Date | null) => (date ? Math.floor((toDbDate(istToday()).getTime() - date.getTime()) / 86_400_000) : 0);

/** Everything that is due: what we owe suppliers, what outside buyers and shop customers owe us. */
export default async function DuesPage({ searchParams }: { searchParams: Promise<{ tab?: string; saved?: string }> }) {
  await requireOwner();
  const { tab = "suppliers", saved } = await searchParams;
  const { lang, t } = await getDict();
  const d = t.dues;
  const tabs = [
    { id: "suppliers", label: d.suppliers },
    { id: "buyers", label: d.buyers },
    { id: "customers", label: d.customers },
  ];

  const partyList = (rows: PartyDue[], href: (id: string) => string, owe: string) => {
    const open = rows.filter((row) => row.duePaise > 0 || row.creditPaise > 0).sort((a, b) => b.duePaise - a.duePaise);
    if (open.length === 0) return <p className="muted">{d.nothing}</p>;
    return open.map((row) => {
      const age = ageDays(row.oldestOpen);
      return (
        <Link prefetch={false} key={row.id} href={href(row.id)} className="list-row">
          <div className="list-main">
            <strong>{row.name}</strong>
            {row.duePaise > 0 && row.oldestOpen && (
              <span className={age > 15 ? "due-old" : "muted"}>
                {formatDay(fromDbDate(row.oldestOpen), lang)} · {age} {d.days}
              </span>
            )}
          </div>
          <div className="list-end">
            {row.duePaise > 0 && <strong>{owe} {formatMoney(row.duePaise)}</strong>}
            {row.creditPaise > 0 && <span className="pill good">{d.credit} {formatMoney(row.creditPaise)}</span>}
          </div>
        </Link>
      );
    });
  };

  let body: React.ReactNode;
  if (tab === "buyers") {
    body = partyList(await buyerDues(), (id) => `/owner/buyers/${id}`, d.theyOwe);
  } else if (tab === "customers") {
    const customers = (await customerBalances()).filter((row) => row.balancePaise !== 0);
    const shops = [...new Set(customers.map((row) => row.shopName))];
    body =
      customers.length === 0 ? (
        <p className="muted">{d.nothing}</p>
      ) : (
        shops.map((shop) => {
          const list = customers.filter((row) => row.shopName === shop).sort((a, b) => b.balancePaise - a.balancePaise);
          return (
            <div key={shop} className="stack" style={{ gap: 0 }}>
              <div className="row">
                <h2>{shop}</h2>
                <strong>{formatMoney(list.reduce((sum, row) => sum + row.balancePaise, 0))}</strong>
              </div>
              {list.map((row) => {
                const age = ageDays(row.oldestOpen);
                return (
                  <div key={row.id} className="list-row">
                    <div className="list-main">
                      <strong>{row.name}</strong>
                      {row.oldestOpen && <span className={age > 15 ? "due-old" : "muted"}>{age > 15 ? d.oldMark : `${age} ${d.days}`}</span>}
                    </div>
                    <div className="list-end">
                      <strong>{formatMoney(row.balancePaise)}</strong>
                      {row.phone && row.balancePaise > 0 && (
                        <a className="wa-link" href={reminderLink(row.phone, d.remindText, { name: row.name, shop: row.shopName, amountPaise: row.balancePaise })} target="_blank" rel="noreferrer">
                          {d.remind}
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })
      );
  } else {
    body = partyList(await supplierDues(), (id) => `/owner/money/suppliers/${id}`, d.weOwe);
  }

  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/money" className="btn secondary small">← {t.back}</Link>
        {tab === "suppliers" && <Link prefetch={false} href="/owner/items/purchase?kind=SHOP_BILL" className="btn small">{d.addBill}</Link>}
      </div>
      <h1>{d.title}</h1>
      {saved === "bill" && <p className="notice">{t.money.savedBill}</p>}
      <nav className="tab-row">
        {tabs.map((each) => (
          <Link prefetch={false} key={each.id} href={`/owner/money/dues?tab=${each.id}`} aria-current={tab === each.id ? "page" : undefined}>
            {each.label}
          </Link>
        ))}
      </nav>
      <section className="card list-card">{body}</section>
    </div>
  );
}
