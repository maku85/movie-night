import { headers } from "next/headers";

/**
 * The client's address, to key rate limits by. shortcut: trusts the first `x-forwarded-for` hop,
 * which Vercel sets itself; a self-hosted proxy that passes the client's header through lets it be
 * spoofed, so take the address from a trusted proxy setting when Docker support arrives.
 */
export async function clientIp(): Promise<string> {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
