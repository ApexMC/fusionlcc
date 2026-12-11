"use client"

import { Moon, Sun, TreePine } from "lucide-react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useLimitmasSeason } from "@/components/theme/limitmas/use-limitmas-season"
import { LIMITMAS_THEME, rememberThemeBeforeLimitmas } from "@/lib/limitmas"

export function ModeToggle() {
  const { theme, setTheme } = useTheme()
  const isLimitmasSeason = useLimitmasSeason()

  function selectLimitmas() {
    rememberThemeBeforeLimitmas(theme)
    setTheme(LIMITMAS_THEME)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon">
          <Sun className="h-[1.2rem] w-[1.2rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
          <Moon className="absolute h-[1.2rem] w-[1.2rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0 limitmas:scale-0" />
          <TreePine className="absolute h-[1.2rem] w-[1.2rem] scale-0 transition-all limitmas:scale-100" />
          <span className="sr-only">Toggle theme</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {isLimitmasSeason ? (
          <DropdownMenuItem onClick={selectLimitmas}>Limit-Mas</DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={() => setTheme("light")}>
          Light
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>
          Dark
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>
          System
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
