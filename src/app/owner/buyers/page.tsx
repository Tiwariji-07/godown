import Link from "next/link";
import { BuyerForm } from "@/components/buyer-forms";
import { formatMoney } from "@/lib/money";
import { getDict } from "@/server/lang";
import { buyerDues } from "@/server/ledger";
import { requireOwner } from "@/server/session";

export default async function BuyersPage() {
  await requireOwner();
  const { t } = await getDict();
  const buyers = await buyerDues();
  return (
    <div className="stack">
      <div className="row">
        <Link prefetch={false} href="/owner/more" className="btn secondary small">← {t.back}</Link>
      </div>
      <h1>{t.buyers.title}</h1>
      <section className="card list-card">
        {buyers.length === 0 && <p className="muted">{t.buyers.empty}</p>}
        {buyers.map((buyer) => (
          <Link prefetch={false} key={buyer.id} href={`/owner/buyers/${buyer.id}`} className={`list-row${buyer.active ? "" : " reversed"}`}>
            <div className="list-main">
              <strong>{buyer.name}</strong>
              {buyer.phone && <span className="muted">{buyer.phone}</span>}
            </div>
            <div className="list-end">
              {buyer.duePaise > 0 ? <strong>{t.dues.theyOwe} {formatMoney(buyer.duePaise)}</strong> : <span className="chevron">›</span>}
            </div>
          </Link>
        ))}
      </section>
      <h2>{t.buyers.add}</h2>
      <BuyerForm t={t.buyers} saveLabel={t.buyers.add} />
    </div>
  );
}
