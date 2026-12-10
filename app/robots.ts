import type { MetadataRoute } from "next"

import { SITE_URL } from "@/lib/site"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Signed-in areas and endpoints: they redirect to /login or return JSON.
      disallow: [
        "/account",
        "/api/",
        "/auth/",
        "/classes/*/register",
        "/competitive-cheer/request-tryout",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
