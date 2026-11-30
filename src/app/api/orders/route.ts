import { NextResponse, type NextRequest } from "next/server";
import type { ErrorCode } from "@/lib/errors";
import { getDict } from "@/server/lang";
import { OrderError, orderInput, saveOrder } from "@/server/orders";
import { currentUser } from "@/server/session";

const STATUS: Record<OrderError["code"], number> = { forbidden: 403, locked: 409, bad_date: 400, bad_line: 400, empty: 400, delivered: 409 };
const MESSAGE: Record<OrderError["code"], ErrorCode> = { forbidden: "notYourShop", locked: "notAllPacked", bad_date: "dateClosed", bad_line: "itemGone", empty: "checkForm", delivered: "delivered" };

/** The order screen sends JSON here, so a phone can send the same order again after it was offline. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "login" }, { status: 401 });
  const parsed = orderInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_input" }, { status: 400 });
  try {
    return NextResponse.json(await saveOrder(user, parsed.data));
  } catch (error) {
    if (error instanceof OrderError) {
      const { t } = await getDict();
      // The phone shows this message as it is, in the language of the worker.
      const message = error.code === "locked" ? t.order.locked : t.errors[MESSAGE[error.code]];
      return NextResponse.json({ error: error.code, message }, { status: STATUS[error.code] });
    }
    throw error;
  }
}
