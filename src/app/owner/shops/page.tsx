import { setPersonActive } from "@/app/actions";
import { PersonForm, PinForm, ShopForm } from "@/components/shop-forms";
import { shopCode } from "@/lib/shops";
import { getDb } from "@/server/db";
import { getDict } from "@/server/lang";
import { requireOwner } from "@/server/session";

export default async function ShopsPage() {
  const owner = await requireOwner();
  const { t } = await getDict();
  const db = getDb();
  const [shops, people] = await Promise.all([
    db.shop.findMany({ orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { name: "asc" }] }),
    db.user.findMany({ orderBy: [{ active: "desc" }, { role: "asc" }, { name: "asc" }], select: { id: true, name: true, phone: true, role: true, active: true, shop: { select: { name: true } } } }),
  ]);
  const s = t.shops;
  return (
    <div className="stack">
      <h1>{s.title}</h1>

      <section className="card stack">
        <h2>{s.shops}</h2>
        {shops.map((shop) => (
          <details key={shop.id}>
            <summary>
              {shop.name} <span className="muted">· {shopCode(shop.name, shop.code)} · {s[shop.kind]}</span> {!shop.active && <span className="pill muted">{s.stopped}</span>}
            </summary>
            <ShopForm t={t} shop={{ id: shop.id, name: shop.name, code: shop.code, kind: shop.kind, sortOrder: shop.sortOrder, active: shop.active }} />
          </details>
        ))}
        <details>
          <summary>+ {s.addShop}</summary>
          <ShopForm t={t} shop={null} />
        </details>
      </section>

      <section className="card stack">
        <h2>{s.people}</h2>
        <table className="table">
          <tbody>
            {people.map((person) => (
              <tr key={person.id} style={person.active ? undefined : { opacity: 0.55 }}>
                <td>
                  <strong>{person.name}</strong>
                  <div className="muted">
                    {person.phone} · {s[person.role]}
                    {person.shop ? ` · ${person.shop.name}` : ""}
                  </div>
                </td>
                <td style={{ textAlign: "right" }}>
                  <div className="stack" style={{ justifyItems: "end", gap: 6 }}>
                    <PinForm t={t} id={person.id} />
                    {person.id !== owner.id && (
                      <form action={setPersonActive}>
                        <input type="hidden" name="id" value={person.id} />
                        <input type="hidden" name="active" value={person.active ? "false" : "true"} />
                        <button className={person.active ? "btn danger small" : "btn secondary small"}>{person.active ? s.deactivate : s.activate}</button>
                      </form>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <details>
          <summary>+ {s.addPerson}</summary>
          <PersonForm t={t} shops={shops.filter((shop) => shop.active).map((shop) => ({ id: shop.id, name: shop.name }))} />
        </details>
      </section>
    </div>
  );
}
