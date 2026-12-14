import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = env.appBaseUrl();
  const now = new Date();
  return [
    { url: `${base}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${base}/kendaraan`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/panduan-rute`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/syarat-kebijakan`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
  ];
}
