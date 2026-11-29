import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { currentUser } from "@/server/session";

/** Bill photos are for owners only. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== "OWNER") return new NextResponse(null, { status: 401 });
  const { id } = await params;
  const purchase = await getDb().purchase.findUnique({ where: { id }, select: { photo: true, photoType: true } });
  if (!purchase?.photo || !purchase.photoType) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(purchase.photo), { headers: { "Content-Type": purchase.photoType, "Cache-Control": "private, max-age=86400" } });
}
