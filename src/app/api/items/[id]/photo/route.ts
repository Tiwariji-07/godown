import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { currentUser } from "@/server/session";

/** The URL has the photo version in it, so the phone can keep the photo for a long time. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  const item = await getDb().item.findUnique({ where: { id }, select: { photo: true, photoType: true } });
  if (!item?.photo || !item.photoType) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(item.photo), { headers: { "Content-Type": item.photoType, "Cache-Control": "private, max-age=31536000, immutable" } });
}
