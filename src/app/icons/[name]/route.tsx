import { ImageResponse } from "next/og";

const SIZES: Record<string, { size: number; maskable: boolean }> = {
  "icon-192": { size: 192, maskable: false },
  "icon-512": { size: 512, maskable: false },
  "maskable-512": { size: 512, maskable: true },
};

export const dynamic = "force-static";
export const generateStaticParams = () => Object.keys(SIZES).map((name) => ({ name }));

/** App icons drawn in code, so the repo needs no image files. A maskable icon keeps the mark inside the safe circle. */
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const spec = SIZES[(await params).name];
  if (!spec) return new Response(null, { status: 404 });
  const { size, maskable } = spec;
  const mark = maskable ? size * 0.5 : size * 0.68;
  return new ImageResponse(
    (
      <div style={{ alignItems: "center", background: "#1f3328", borderRadius: maskable ? 0 : size * 0.2, display: "flex", height: "100%", justifyContent: "center", width: "100%" }}>
        <div style={{ alignItems: "center", background: "#3f8f5a", borderRadius: `${mark}px 0 ${mark}px 0`, color: "#f6f4ec", display: "flex", fontSize: mark * 0.55, fontWeight: 800, height: mark, justifyContent: "center", width: mark }}>G</div>
      </div>
    ),
    { width: size, height: size },
  );
}
