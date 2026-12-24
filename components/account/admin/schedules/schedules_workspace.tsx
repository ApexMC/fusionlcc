"use client"

import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { Dumbbell, Trophy } from "lucide-react"

import { CheerScheduleManager } from "@/components/account/admin/cheer_schedule_manager"
import { ClassScheduleManager } from "@/components/account/admin/class_schedule_manager"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type {
  CheerBillingRecord,
  CheerScheduleDisplayRecord,
  ClassBillingRecord,
  ClassScheduleDisplayRecord,
  ScheduleSeasonRecord,
} from "@/lib/account/types"

import { needsCoach, type ScheduleCoach, type ScheduleKind } from "./schedule_rows"
import { useScheduleCoaches, type CoachIdsBySchedule } from "./use_schedule_coaches"

function ViewTab({
  view,
  label,
  icon: Icon,
  withoutCoach,
}: {
  view: ScheduleKind
  label: string
  icon: LucideIcon
  withoutCoach: number
}) {
  return (
    <TabsTrigger value={view} className="flex-1 sm:flex-none">
      <Icon aria-hidden="true" />
      {label}
      {/* No coach can see these sessions, and the other tab would hide that. */}
      {withoutCoach ? (
        <Badge variant="warning">
          {withoutCoach}
          <span className="whitespace-pre max-sm:sr-only"> without a coach</span>
        </Badge>
      ) : null}
    </TabsTrigger>
  )
}

/** Class and cheer schedules side by side in tabs, sharing one search. */
export function SchedulesWorkspace({
  classSchedules,
  cheerSchedules,
  seasons,
  classes,
  teams,
  coaches,
  assignments,
  assignmentsAvailable,
  initialView,
}: {
  classSchedules: ClassScheduleDisplayRecord[]
  cheerSchedules: CheerScheduleDisplayRecord[]
  seasons: ScheduleSeasonRecord[]
  classes: ClassBillingRecord[]
  teams: CheerBillingRecord[]
  coaches: ScheduleCoach[]
  assignments: CoachIdsBySchedule
  assignmentsAvailable: boolean
  initialView: ScheduleKind
}) {
  const [view, setView] = React.useState(initialView)
  const [query, setQuery] = React.useState("")
  // Kept here so a look at the cheer tab does not switch the season back.
  const [seasonId, setSeasonId] = React.useState<string | null>(null)
  const coaching = useScheduleCoaches({
    available: assignmentsAvailable,
    coaches,
    assignments,
  })

  // Until someone is assigned, every coach sees everything and nothing is missed.
  function countWithoutCoach(
    program: ScheduleKind,
    schedules: { scheduleId: string; isActive: boolean }[]
  ) {
    if (!coaching.limitsCoaches) return 0
    return schedules.filter(({ scheduleId, isActive }) =>
      needsCoach({ isActive, coaches: coaching.coachesFor(program, scheduleId) })
    ).length
  }

  function selectView(value: string) {
    const nextView: ScheduleKind = value === "cheer" ? "cheer" : "class"
    setView(nextView)
    // Keeps the tab across reloads and in shared links.
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${nextView === "cheer" ? "?view=cheer" : ""}`
    )
  }

  return (
    <Tabs value={view} onValueChange={selectView}>
      <TabsList aria-label="Schedule program">
        <ViewTab
          view="class"
          label="Classes"
          icon={Dumbbell}
          withoutCoach={countWithoutCoach(
            "class",
            classSchedules.filter((schedule) => schedule.seasonIsActive)
          )}
        />
        <ViewTab
          view="cheer"
          label="Cheer"
          icon={Trophy}
          withoutCoach={countWithoutCoach("cheer", cheerSchedules)}
        />
      </TabsList>
      <TabsContent value="class">
        <ClassScheduleManager
          schedules={classSchedules}
          seasons={seasons}
          classes={classes}
          coaching={coaching}
          seasonId={seasonId}
          onSeasonChange={setSeasonId}
          query={query}
          onQueryChange={setQuery}
        />
      </TabsContent>
      <TabsContent value="cheer">
        <CheerScheduleManager
          schedules={cheerSchedules}
          teams={teams}
          coaching={coaching}
          query={query}
          onQueryChange={setQuery}
        />
      </TabsContent>
    </Tabs>
  )
}
