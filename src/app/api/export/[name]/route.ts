import { NextResponse } from "next/server";
import { istToday } from "@/lib/dates";
import { exportCsv, isExportName } from "@/server/export";
import { currentUser } from "@/server/session";

/** Downloads one table as a CSV file for Excel. Owners only. */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const user = await currentUser();
  if (!user || user.role !== "OWNER") return new NextResponse(null, { status: 401 });
  const { name } = await params;
  if (!isExportName(name)) return new NextResponse(null, { status: 404 });
  return new NextResponse(await exportCsv(name), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="godown-${name}-${istToday()}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
