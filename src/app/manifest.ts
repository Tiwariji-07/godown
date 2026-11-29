import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Godown",
    short_name: "Godown",
    description: "Orders, stock and money for the godown and the shops.",
    start_url: "/shop",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f4ec",
    theme_color: "#1f3328",
    icons: [
      { src: "/icons/icon-192", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
