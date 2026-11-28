import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PartLink AI",
    short_name: "PartLink AI",
    description: "Identify. Verify. Source. Repair.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0B1F35",
    theme_color: "#0B1F35",
    icons: [
      { src: "/brand/app-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/app-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/app-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
