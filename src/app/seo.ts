import type { Metadata } from "next";

export const siteOrigin = "https://partlink-ai.vercel.app";
export const publicPaths = ["/", "/about"] as const;

export function publicMetadata(
  path: (typeof publicPaths)[number], title: string, description: string,
): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      siteName: "PartLink AI",
      title,
      description,
      url: path,
      images: [{ url: "/brand/app-512.png", width: 512, height: 512, alt: "PartLink AI logo" }],
    },
  };
}
