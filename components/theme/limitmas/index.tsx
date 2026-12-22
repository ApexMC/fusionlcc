"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTheme } from "next-themes"

import {
  getThemeAfterLimitmas,
  isLimitmasSeason,
  LIMITMAS_THEME,
} from "@/lib/limitmas"
import { SnowBuildup } from "./snow-buildup"
import { useLimitmasSeason } from "./use-limitmas-season"

const Snowfall = dynamic(() => import("./snowfall"), { ssr: false })
const SnowPlow = dynamic(() => import("./snow-plow"), { ssr: false })

export function Limitmas() {
  const inSeason = useLimitmasSeason()
  const { theme, setTheme } = useTheme()

  // Covers a tab left open past the end of the season. Page loads after it are
  // handled by limitmasThemeScript.
  React.useEffect(() => {
    if (theme === LIMITMAS_THEME && !isLimitmasSeason()) {
      setTheme(getThemeAfterLimitmas())
    }
  }, [inSeason, theme, setTheme])

  if (!inSeason || theme !== LIMITMAS_THEME) return null

  return (
    <>
      <SnowBuildup />
      <Snowfall />
      <SnowPlow />
    </>
  )
}
