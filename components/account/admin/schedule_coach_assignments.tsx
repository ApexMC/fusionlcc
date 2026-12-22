"use client"

import { useMemo, useState } from "react"
import { CalendarCheck, X } from "lucide-react"
import { useRouter } from "next/navigation"

import { setScheduleCoach } from "@/app/actions/schedule-coaches"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useToast } from "@/components/ui/toast"

type Schedule = {
  program: "class" | "cheer"
  scheduleId: string
  name: string
  timeLabel: string
  seasonLabel: string | null
  isActive: boolean
  coachUserIds: string[]
}

type Coach = { userId: string; name: string }

export function ScheduleCoachAssignments({
  available,
  schedules,
  coaches,
}: {
  available: boolean
  schedules: Schedule[]
  coaches: Coach[]
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [program, setProgram] = useState<"all" | "class" | "cheer">("all")
  const router = useRouter()
  const { toast } = useToast()
  const coachNames = useMemo(() => new Map(coaches.map((coach) => [coach.userId, coach.name])), [coaches])
  const anyAssigned = schedules.some((schedule) => schedule.coachUserIds.length)
  const visible = schedules.filter((schedule) => program === "all" || schedule.program === program)

  async function update(schedule: Schedule, coachUserId: string, assigned: boolean) {
    const key = `${schedule.program}:${schedule.scheduleId}`
    setBusyKey(key)
    try {
      const result = await setScheduleCoach({ program: schedule.program, scheduleId: schedule.scheduleId, coachUserId, assigned })
      if (!result.ok) {
        toast({ title: "Assignment not saved", description: result.message, variant: "error" })
        return
      }
      router.refresh()
    } catch (error) {
      toast({ title: "Assignment not saved", description: error instanceof Error ? error.message : "Please try again.", variant: "error" })
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <Card className="w-full bg-white dark:bg-black">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarCheck className="size-5" />
          Schedule assignments
        </CardTitle>
        <CardDescription>
          {anyAssigned
            ? "Coaches see and take attendance only for the schedules assigned to them. Admins and owners see everything."
            : "No schedules are assigned yet, so every coach sees every session. Once you assign one, coaches see only their own schedules."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!available ? (
          <p className="text-sm text-muted-foreground">Apply the dashboard migration to start assigning coaches to schedules.</p>
        ) : !schedules.length ? (
          <p className="text-sm text-muted-foreground">Add a class or cheer schedule first.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter schedules by program">
              {(["all", "class", "cheer"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={program === value}
                  onClick={() => setProgram(value)}
                  className="rounded-full border px-3 py-1 text-sm pointer-coarse:min-h-11 pointer-coarse:px-4 aria-pressed:bg-foreground aria-pressed:text-background"
                >
                  {value === "all" ? "All" : value === "class" ? "Classes" : "Cheer"}
                </button>
              ))}
            </div>
            <ul className="divide-y rounded-lg border">
              {visible.map((schedule) => {
                const key = `${schedule.program}:${schedule.scheduleId}`
                const busy = busyKey === key
                const unassigned = coaches.filter((coach) => !schedule.coachUserIds.includes(coach.userId))
                return (
                  <li key={key} className="flex flex-col gap-3 p-3 md:flex-row md:items-center md:justify-between" aria-busy={busy}>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{schedule.name}</span>
                        <Badge variant="outline">{schedule.program === "class" ? "Class" : "Cheer"}</Badge>
                        {!schedule.isActive ? <Badge variant="secondary">Inactive</Badge> : null}
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {[schedule.timeLabel, schedule.seasonLabel].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 md:justify-end">
                      {schedule.coachUserIds.map((coachUserId) => (
                        <span key={coachUserId} className="inline-flex items-center gap-1 rounded-full border bg-muted py-0.5 pl-2.5 pr-1 text-sm">
                          {coachNames.get(coachUserId) ?? "Archived coach"}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => update(schedule, coachUserId, false)}
                            className="inline-flex items-center justify-center rounded-full p-0.5 hover:bg-background disabled:opacity-50 pointer-coarse:size-11"
                            aria-label={`Remove ${coachNames.get(coachUserId) ?? "coach"} from ${schedule.name} ${schedule.timeLabel}`}
                          >
                            <X className="size-3.5" />
                          </button>
                        </span>
                      ))}
                      {unassigned.length ? (
                        <select
                          value=""
                          disabled={busy}
                          onChange={(event) => {
                            if (event.target.value) void update(schedule, event.target.value, true)
                          }}
                          className="h-8 rounded-md border bg-background px-2 text-sm"
                          aria-label={`Assign a coach to ${schedule.name} ${schedule.timeLabel}`}
                        >
                          <option value="">{schedule.coachUserIds.length ? "Add coach…" : "Assign coach…"}</option>
                          {unassigned.map((coach) => (
                            <option key={coach.userId} value={coach.userId}>{coach.name}</option>
                          ))}
                        </select>
                      ) : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  )
}
