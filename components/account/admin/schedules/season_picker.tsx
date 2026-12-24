"use client"

import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { AlertTriangle, Leaf, Mail, Snowflake, Sprout, Sun } from "lucide-react"

import { activateScheduleSeason } from "@/app/actions/class-schedules"
import { useReturnFocus } from "@/components/account/admin/enrollments/use_return_focus"
import { FilterChip } from "@/components/account/admin/list_controls"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useToast } from "@/components/ui/toast"
import type { ScheduleSeasonRecord } from "@/lib/account/types"

const seasonIcons: Record<string, { icon: LucideIcon; className: string }> = {
  spring: { icon: Sprout, className: "text-emerald-600 dark:text-emerald-400" },
  summer: { icon: Sun, className: "text-amber-600 dark:text-amber-400" },
  fall: { icon: Leaf, className: "text-orange-600 dark:text-orange-400" },
  winter: { icon: Snowflake, className: "text-sky-600 dark:text-sky-400" },
}

function SeasonIcon({ season }: { season: string }) {
  const { icon: Icon, className } =
    seasonIcons[season.trim().toLowerCase()] ?? seasonIcons.spring

  return <Icon className={className} aria-hidden="true" />
}

/** Chooses which season's class times to show, and which one families see. */
export function SeasonPicker({
  seasons,
  selected,
  countFor,
  onSelect,
}: {
  seasons: ScheduleSeasonRecord[]
  selected: ScheduleSeasonRecord | null
  /** How many class times a season has. */
  countFor: (seasonId: string) => number
  onSelect: (seasonId: string) => void
}) {
  const [confirming, setConfirming] = React.useState(false)
  const [activating, setActivating] = React.useState(false)
  const returnFocus = useReturnFocus()
  const { toast } = useToast()

  if (!selected) {
    return (
      <p className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
        No schedule seasons are configured.
      </p>
    )
  }

  async function activate(season: ScheduleSeasonRecord) {
    setActivating(true)

    try {
      const result = await activateScheduleSeason(season.seasonId)

      if (!result.ok) {
        toast({ title: "Season activation failed", description: result.message, variant: "error" })
        return
      }

      toast({
        title: "Class season activated",
        description: result.message,
        variant: result.warning ? "error" : "success",
      })
      setConfirming(false)
    } catch (error) {
      toast({
        title: "Season activation failed",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      setActivating(false)
    }
  }

  return (
    <section
      aria-labelledby="schedule-season"
      className="space-y-3 rounded-lg border bg-muted/40 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <h3 id="schedule-season" className="font-semibold">
            Season
          </h3>
          <p className="text-xs text-muted-foreground">
            {selected.isActive
              ? `Families enroll from the ${selected.season} schedule.`
              : `Families do not see the ${selected.season} schedule until you make it active.`}
          </p>
        </div>
        {selected.isActive ? null : (
          <Button type="button" size="sm" disabled={activating} onClick={() => setConfirming(true)}>
            Make {selected.season} active…
          </Button>
        )}
      </div>
      <div role="group" aria-label="Choose a season" className="flex flex-wrap gap-2">
        {seasons.map((season) => (
          <FilterChip
            key={season.seasonId}
            active={season.seasonId === selected.seasonId}
            label={season.season}
            count={countFor(season.seasonId)}
            marker={<SeasonIcon season={season.season} />}
            trailing={season.isActive ? <Badge variant="success">active</Badge> : null}
            onClick={() => onSelect(season.seasonId)}
          />
        ))}
      </div>
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!activating) setConfirming(open)
        }}
      >
        <DialogContent {...returnFocus}>
          <DialogHeader>
            <DialogTitle>Activate schedule season</DialogTitle>
            <DialogDescription>
              Make {selected.season} the public class schedule season?
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-purple-500/30 bg-purple-500/10 p-3 text-sm text-purple-900 dark:text-purple-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <p>
                Parents with a current class enrollment will be notified by email and asked to
                update their enrollment schedules for the new season.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={activating}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              // Already active only while this closes, so a second click cannot email everyone twice.
              disabled={activating || selected.isActive}
              onClick={() => activate(selected)}
            >
              <Mail />
              {activating ? "Activating" : "Notify parents & activate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
