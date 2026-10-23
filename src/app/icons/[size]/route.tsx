import { ImageResponse } from "next/og";
import { z } from "zod";

const iconSize = z.enum(["192", "512"]);

export async function GET(_request: Request, ctx: RouteContext<"/icons/[size]">) {
  const parsed = iconSize.safeParse((await ctx.params).size);
  if (!parsed.success) return new Response(null, { status: 404 });
  const size = Number(parsed.data);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: size * 0.22,
        background: "#12141c",
      }}
    >
      <div
        style={{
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
