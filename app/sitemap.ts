import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://quoteflow.allsetintl.com/",
      changeFrequency: "weekly",
      priority: 1
    },
    ...["rfq-to-excel", "rfq-to-pdf"].map((slug) => ({
      url: `https://quoteflow.allsetintl.com/${slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.8
    }))
  ];
}
