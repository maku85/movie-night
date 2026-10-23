const IMAGE_BASE = "https://image.tmdb.org/t/p";

export type PosterSize = "w154" | "w342" | "w500" | "w780";
export type BackdropSize = "w780" | "w1280";
export type LogoSize = "w45" | "w92";

export function imageUrl(
  path: string | null | undefined,
  size: PosterSize | BackdropSize | LogoSize,
): string | null {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}
