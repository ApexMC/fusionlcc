"use client"

import * as React from "react"
import { ThemeProvider as NextThemesProvider } from "next-themes"

import { Limitmas } from "@/components/theme/limitmas"
import { LIMITMAS_THEME, THEME_STORAGE_KEY } from "@/lib/limitmas"

const themes = ["light", "dark", LIMITMAS_THEME]

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      {...props}
      storageKey={THEME_STORAGE_KEY}
      themes={themes}
    >
      {children}
      <Limitmas />
    </NextThemesProvider>
  )
}
