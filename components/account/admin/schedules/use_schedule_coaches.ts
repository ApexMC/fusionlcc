"use client"

import * as React from "react"

import { setScheduleCoach } from "@/app/actions/schedule-coaches"
import { useToast } from "@/components/ui/toast"

import type { ScheduleCoach, ScheduleKind } from "./schedule_rows"

/** Assigned coach ids, keyed by `${program}:${scheduleId}`. */
export type CoachIdsBySchedule = ReadonlyMap<string, readonly string[]>

type CoachChange = {
  program: ScheduleKind
  scheduleId: string
  coachUserId: string
  assigned: boolean
}

function applyCoachChange(
  current: CoachIdsBySchedule,
  { program, scheduleId, coachUserId, assigned }: CoachChange
): CoachIdsBySchedule {
  const key = `${program}:${scheduleId}`
  const others = (current.get(key) ?? []).filter((id) => id !== coachUserId)
  return new Map(current).set(key, assigned ? [...others, coachUserId] : others)
}

/**
 * Who coaches each class and cheer schedule. Changes show right away, and go
 * back to what the server has if saving fails.
 */
export function useScheduleCoaches({
  available,
  coaches,
  assignments,
}: {
  /** False until the migration that adds assignments has been applied. */
  available: boolean
  coaches: ScheduleCoach[]
  assignments: CoachIdsBySchedule
}) {
  const [current, showChange] = React.useOptimistic(assignments, applyCoachChange)
  const [, startTransition] = React.useTransition()
  const { toast } = useToast()

  return {
    available,
    /** Coaches who can be assigned. */
    coaches: coaches.filter((coach) => !coach.archived),
    /** Once anyone is assigned anywhere, coaches only see their own schedules. */
    limitsCoaches: [...current.values()].some((ids) => ids.length > 0),
    coachesFor(program: ScheduleKind, scheduleId: string): ScheduleCoach[] {
      return (current.get(`${program}:${scheduleId}`) ?? [])
        .map((userId) => {
          const coach = coaches.find((option) => option.userId === userId)
          if (!coach) return { userId, name: "Former coach", archived: true }
          return coach.archived ? { ...coach, name: `${coach.name} (archived)` } : coach
        })
        .sort((first, second) => first.name.localeCompare(second.name))
    },
    setCoach(change: CoachChange) {
      startTransition(async () => {
        showChange(change)

        let problem: string | null = null
        try {
          const result = await setScheduleCoach(change)
          if (!result.ok) problem = result.message
        } catch (error) {
          problem = error instanceof Error ? error.message : "Please try again."
        }

        if (problem) {
          toast({ title: "Assignment not saved", description: problem, variant: "error" })
        }
      })
    },
  }
}

export type ScheduleCoaching = ReturnType<typeof useScheduleCoaches>
