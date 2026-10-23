import { ImageResponse } from "next/og";
import { z } from "zod";

/**
 * `192` and `512` are the regular icons, with rounded corners. The `bleed` ones fill the whole
 * square: Android masks `maskable-512` itself, and iOS rounds the corners of `apple` itself, and
 * both would show a white edge around transparent corners.
 */
const VARIANTS = {
  "192": { px: 192, bleed: false },
  "512": { px: 512, bleed: false },
  "maskable-512": { px: 512, bleed: true },
  apple: { px: 180, bleed: true },
} as const;

const variantSchema = z.enum(["192", "512", "maskable-512", "apple"]);

// Rendered once at build time instead of on every request.
export const dynamic = "force-static";

export function generateStaticParams() {
  return variantSchema.options.map((size) => ({ size }));
}

export async function GET(_request: Request, ctx: RouteContext<"/icons/[size]">) {
  const parsed = variantSchema.safeParse((await ctx.params).size);
  if (!parsed.success) return new Response(null, { status: 404 });
  const { px: size, bleed } = VARIANTS[parsed.data];
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: bleed ? 0 : size * 0.22,
        background: "#12141c",
      }}
    >
      <div
        style={{
          // Inside the inner 80% circle that a mask never cuts.
          width: "62%",
          height: "44%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: size * 0.06,
          background: "#f0c96b",
          color: "#12141c",
          fontSize: size * 0.23,
          fontWeight: 800,
        }}
      >
        ▶
      </div>
    </div>,
    { width: size, height: size },
  );
}
