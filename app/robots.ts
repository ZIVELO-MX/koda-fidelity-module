import type { MetadataRoute } from "next"
import { siteConfig } from "@/lib/site-config"

const PRIVADO = ["/api/", "/dashboard/", "/join/", "/my-cards", "/login"]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: PRIVADO }],
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: siteConfig.url,
  }
}
