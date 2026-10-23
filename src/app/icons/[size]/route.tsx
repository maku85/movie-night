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

const MOON = "M393 124.4A190 190 0 1 0 393 387.6A150 150 0 1 1 393 124.4z";

/** Same artwork as `public/icons/icon.svg`; `scale` keeps the moon inside the maskable safe zone. */
function markSvg(scale: number, bleed: boolean) {
  const background = `<rect width="512" height="512" rx="${bleed ? 0 : 112}" fill="#12141c"/>`;
  const art = `<path fill="#f0c96b" d="${MOON}" transform="translate(-14 0)"/><path fill="#f0c96b" stroke="#f0c96b" stroke-width="20" stroke-linejoin="round" d="M286 206v100l88-50z"/><circle cx="404" cy="150" r="13" fill="#b88be0"/><circle cx="432" cy="214" r="7" fill="#b88be0"/>`;
  const t = 256 * (1 - scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${background}<g transform="translate(${t} ${t}) scale(${scale})">${art}</g></svg>`;
}

export async function GET(_request: Request, ctx: RouteContext<"/icons/[size]">) {
  const parsed = variantSchema.safeParse((await ctx.params).size);
  if (!parsed.success) return new Response(null, { status: 404 });
  const { px: size, bleed } = VARIANTS[parsed.data];
  const mark = markSvg(bleed ? 0.8 : 1, bleed);
  return new ImageResponse(
    // biome-ignore lint/performance/noImgElement: satori renders this to PNG, next/image does not apply.
    <img
      src={`data:image/svg+xml,${encodeURIComponent(mark)}`}
      width={size}
      height={size}
      alt=""
    />,
    { width: size, height: size },
  );
}
