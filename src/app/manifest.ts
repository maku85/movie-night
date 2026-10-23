import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Movie Night",
    short_name: "Movie Night",
    description: "La serata cinema del tuo gruppo di amici.",
    id: "/",
    lang: "it",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#12141c",
    theme_color: "#12141c",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
