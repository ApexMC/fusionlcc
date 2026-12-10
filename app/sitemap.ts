import type { MetadataRoute } from "next"

import { team } from "@/components/team/team"
import { getPublicClasses } from "@/lib/classes/data"
import { SITE_URL } from "@/lib/site"

// Rebuild hourly so new or renamed classes show up without a redeploy.
export const revalidate = 3600

const staticRoutes = [
  "/",
  "/classes",
  "/classes/calendar",
  "/competitive-cheer",
  "/staff",
  "/faq",
  "/contact",
  "/privacy-policy",
]

async function getClassRoutes() {
  try {
    const classes = await getPublicClasses()
    return classes.map((classRecord) => `/classes/${classRecord.slug}/schedule`)
  } catch (error) {
    console.error("sitemap: failed to load public classes", error)
    return []
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const classRoutes = await getClassRoutes()
  const staffRoutes = team.map((member) => `/staff/${member.slug}`)

  return [...staticRoutes, ...classRoutes, ...staffRoutes].map((path) => ({
    url: path === "/" ? SITE_URL : `${SITE_URL}${path}`,
  }))
}
