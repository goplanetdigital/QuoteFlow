import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://quoteflow.allsetintl.com/",
      changeFrequency: "weekly",
      priority: 1
    }
  ];
}
