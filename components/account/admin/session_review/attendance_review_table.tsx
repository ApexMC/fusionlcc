"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { SmartSelect } from "@/components/ui/smart-select"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/toast"
import { updateClassSessionAttendanceBatch } from "@/app/actions/class-attendance"
import type { ClassSessionDisplayRecord, ClassSessionExpectedAthlete } from "@/lib/account/types"
import { CheckCheck, Save, UserPlus, X } from "lucide-react"
import { formatSessionDate as formatDate } from "@/lib/account/session_presentation"
import { AttendanceStatusPicker } from "./attendance_status_picker"
import { type AttendanceDraft, formatDateTime, getSessionTime, getAttendanceKey, getInitialDraft } from "./helpers"
import type { AttendanceWork, UpdateAttendanceWork } from "./attendance_work"

function ReportedAbsenceBadge({ athlete }: { athlete: ClassSessionExpectedAthlete }) {
  if (!athlete.reportedAbsence) return null

  return (
    <Badge variant="warning" title={athlete.reportedAbsence.reason ?? undefined}>
      {athlete.reportedAbsence.status === "confirmed" ? "Absence confirmed" : "Parent reported absence"}
    </Badge>
  )
}

export function AttendanceReviewTable({
  session,
  saveAttendance,
  disabledReason,
  program,
  work,
  onWorkChange,
  onDiscard,
}: {
  session: ClassSessionDisplayRecord
  saveAttendance: typeof updateClassSessionAttendanceBatch
  disabledReason?: string
  program: "class" | "cheer"
  work: AttendanceWork
  onWorkChange: UpdateAttendanceWork
  onDiscard: () => void
}) {
  const { drafts, makeupEnrollmentIds: selectedMakeupEnrollmentIds, dirty, saving } = work
  const [makeupEnrollmentId, setMakeupEnrollmentId] = React.useState("")
  const router = useRouter()
  const { toast } = useToast()
  const makeupAthleteByEnrollmentId = React.useMemo(
    () =>
      new Map(
        session.makeupAthleteOptions.map((athlete) => [
          athlete.enrollmentId,
          athlete,
        ])
      ),
    [session.makeupAthleteOptions]
  )
  const selectedMakeupAthletes = React.useMemo(
    () =>
      selectedMakeupEnrollmentIds.flatMap((enrollmentId) => {
        const athlete = makeupAthleteByEnrollmentId.get(enrollmentId)

        return athlete ? [athlete] : []
      }),
    [makeupAthleteByEnrollmentId, selectedMakeupEnrollmentIds]
  )
  const attendanceAthletes = React.useMemo(
    () => [...session.expectedAthletes, ...selectedMakeupAthletes],
    [selectedMakeupAthletes, session.expectedAthletes]
  )
  const availableMakeupAthletes = React.useMemo(
    () =>
      session.makeupAthleteOptions.filter(
        (athlete) =>
          !selectedMakeupEnrollmentIds.includes(athlete.enrollmentId)
      ),
    [selectedMakeupEnrollmentIds, session.makeupAthleteOptions]
  )

  function getDraft(athlete: ClassSessionExpectedAthlete) {
    return drafts[getAttendanceKey(athlete)] ?? getInitialDraft(athlete)
  }

  function updateDraft(
    athlete: ClassSessionExpectedAthlete,
    patch: Partial<AttendanceDraft>
  ) {
    const key = getAttendanceKey(athlete)

    onWorkChange((current) => ({
      ...current,
      dirty: true,
      drafts: {
        ...current.drafts,
        [key]: { ...(current.drafts[key] ?? getInitialDraft(athlete)), ...patch },
      },
    }))
  }

  /** Leaves anyone already marked alone, including parent-reported absences. */
  function markRestPresent() {
    onWorkChange((current) => {
      const drafts = { ...current.drafts }

      attendanceAthletes.forEach((athlete) => {
        const key = getAttendanceKey(athlete)
        const draft = drafts[key] ?? getInitialDraft(athlete)

        if (!draft.attendanceStatus) {
          drafts[key] = { ...draft, attendanceStatus: "present" }
        }
      })

      return { ...current, dirty: true, drafts }
    })
  }

  function addMakeupAthlete() {
    const athlete = makeupAthleteByEnrollmentId.get(makeupEnrollmentId)

    if (!athlete) {
      return
    }

    const key = getAttendanceKey(athlete)

    onWorkChange((current) => {
      const draft = current.drafts[key] ?? getInitialDraft(athlete)

      return {
        ...current,
        dirty: true,
        makeupEnrollmentIds: current.makeupEnrollmentIds.includes(athlete.enrollmentId)
          ? current.makeupEnrollmentIds
          : [...current.makeupEnrollmentIds, athlete.enrollmentId],
        drafts: {
          ...current.drafts,
          [key]: { ...draft, attendanceStatus: draft.attendanceStatus || "present" },
        },
      }
    })
    setMakeupEnrollmentId("")
  }

  function removeSelectedMakeupAthlete(athlete: ClassSessionExpectedAthlete) {
    onWorkChange((current) => {
      const drafts = { ...current.drafts }
      delete drafts[getAttendanceKey(athlete)]
      const makeupEnrollmentIds = current.makeupEnrollmentIds.filter(
        (enrollmentId) => enrollmentId !== athlete.enrollmentId
      )

      return {
        ...current,
        // Undoing the only change leaves nothing to save.
        dirty: makeupEnrollmentIds.length > 0 || Object.keys(drafts).length > 0,
        drafts,
        makeupEnrollmentIds,
      }
    })
  }

  const attendanceSummary = {
    reviewed: attendanceAthletes.filter(
      (athlete) => Boolean(getDraft(athlete).attendanceStatus)
    ).length,
    total: attendanceAthletes.length,
  }

  async function saveSessionAttendance() {
    if (saving || disabledReason) return
    const missingAttendance = attendanceAthletes.find(
      (athlete) => !getDraft(athlete).attendanceStatus
    )

    if (missingAttendance) {
      toast({
        title: "Attendance not saved",
        description: "Choose attendance for every athlete before saving.",
        variant: "error",
      })
      return
    }

    onWorkChange((current) => ({ ...current, saving: true }))

    try {
      const result = await saveAttendance({
        sessionId: session.sessionId,
        attendance: attendanceAthletes.map((athlete) => {
          const draft = getDraft(athlete)

          return {
            enrollmentId: athlete.enrollmentId,
            athleteId: athlete.athleteId,
            isMakeup: athlete.isMakeup,
            attendanceStatus: draft.attendanceStatus,
            notes: draft.notes,
          }
        }),
      })

      if (!result.ok) {
        toast({
          title: "Attendance save failed",
          description: result.message,
          variant: "error",
        })
        return
      }

      const reviewedAt = result.reviewedAt ?? new Date().toISOString()
      // Keep showing what was saved until the refreshed page arrives.
      onWorkChange((current) => ({
        ...current,
        dirty: false,
        drafts: Object.fromEntries(
          attendanceAthletes.map((athlete) => [
            getAttendanceKey(athlete),
            { ...getDraft(athlete), reviewedAt },
          ])
        ),
      }))
      toast({
        title: "Attendance saved",
        description: result.message,
        variant: "success",
      })
      router.refresh()
    } catch (error) {
      toast({
        title: "Attendance save failed",
        description:
          error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      })
    } finally {
      onWorkChange((current) => ({ ...current, saving: false }))
    }
  }

  const hasUnmarked = attendanceSummary.reviewed < attendanceSummary.total
  const locked = saving || Boolean(disabledReason)

  return (
    <div className="rounded-lg border bg-background p-3 sm:p-4">
      <h3 className="font-semibold">
        {session.className} - {formatDate(session.sessionDate)}
      </h3>
      <p className="text-sm text-muted-foreground">
        {getSessionTime(session)}
      </p>
      {disabledReason ? <p role="status" className="mt-3 text-sm text-muted-foreground">{disabledReason}</p> : null}
      {/* Stays below the page menus, so Save is in reach from any athlete. */}
      <div className="sticky top-(--account-sticky-top,5rem) z-10 -mx-3 mt-3 flex flex-wrap items-center justify-between gap-2 border-y bg-background px-3 py-2 sm:-mx-4 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={hasUnmarked ? "outline" : "success"}>
            {attendanceSummary.reviewed} / {attendanceSummary.total} marked
          </Badge>
          {dirty ? <Badge variant="warning">Not saved yet</Badge> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Keeps its place while hidden, so the first mark moves nothing. */}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={dirty ? undefined : "invisible"}
            disabled={saving}
            onClick={onDiscard}
          >
            <span>Discard<span className="max-sm:sr-only"> changes</span></span>
          </Button>
          {!disabledReason && hasUnmarked ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={markRestPresent}
            >
              <CheckCheck />
              <span>
                {attendanceSummary.reviewed ? "Mark rest" : "Mark all"}
                <span className="max-sm:sr-only"> present</span>
              </span>
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            disabled={locked || !attendanceAthletes.length}
            onClick={saveSessionAttendance}
          >
            <Save />
            {saving ? "Saving" : <span>Save<span className="max-sm:sr-only"> Attendance</span></span>}
          </Button>
        </div>
      </div>
      {attendanceAthletes.length ? (
        <ul className="divide-y" aria-label="Athletes">
          {attendanceAthletes.map((athlete) => {
            const draft = getDraft(athlete)
            const canRemoveMakeup =
              athlete.isMakeup &&
              selectedMakeupEnrollmentIds.includes(athlete.enrollmentId)

            return (
              <li
                key={`${athlete.athleteId}-${athlete.enrollmentId}`}
                className="grid items-center gap-x-4 gap-y-2 py-3 md:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                    {athlete.athleteName}
                    {athlete.isMakeup ? (
                      <Badge variant="warning">Makeup</Badge>
                    ) : null}
                    <ReportedAbsenceBadge athlete={athlete} />
                    {canRemoveMakeup ? (
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        onClick={() => removeSelectedMakeupAthlete(athlete)}
                        aria-label={`Remove ${athlete.athleteName}`}
                      >
                        <X />
                      </Button>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[athlete.parentName, athlete.parentPhone]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      athlete.enrollmentId
                        ? `Enrollment #${athlete.enrollmentId}`
                        : "Historical attendance",
                      athlete.isMakeup ? athlete.scheduleLabel : null,
                      draft.reviewedAt
                        ? `Reviewed ${formatDateTime(draft.reviewedAt)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <AttendanceStatusPicker
                  athleteName={athlete.athleteName}
                  value={draft.attendanceStatus}
                  disabled={locked}
                  onChange={(attendanceStatus) =>
                    updateDraft(athlete, { attendanceStatus })
                  }
                />
                <Input
                  disabled={locked}
                  aria-label={`Notes for ${athlete.athleteName}`}
                  maxLength={program === "cheer" ? 2000 : undefined}
                  value={draft.notes}
                  onChange={(event) =>
                    updateDraft(athlete, { notes: event.target.value })
                  }
                  placeholder="Optional note"
                  className="md:col-span-2 lg:col-span-1"
                />
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="mt-4 rounded-md border border-dashed p-5 text-center text-sm text-muted-foreground">
          No approved or active enrollments are available for this session.
        </div>
      )}
      {availableMakeupAthletes.length ? (
        <div className="mt-2 flex flex-col gap-2 rounded-md border border-dashed p-3 sm:flex-row sm:items-end">
          <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-muted-foreground">
            Makeup athlete
            <SmartSelect
              value={makeupEnrollmentId}
              onValueChange={setMakeupEnrollmentId}
              options={[
                { value: "", label: "Select athlete" },
                ...availableMakeupAthletes.map((athlete) => ({
                  value: athlete.enrollmentId,
                  label: `${athlete.athleteName}${
                    athlete.scheduleLabel ? ` - ${athlete.scheduleLabel}` : ""
                  }`,
                })),
              ]}
              searchPlaceholder="Search athletes..."
              className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-base sm:text-sm"
            />
          </label>
          <Button
            type="button"
            size="sm"
            className="h-10"
            disabled={!makeupEnrollmentId}
            onClick={addMakeupAthlete}
          >
            <UserPlus />
            Add
          </Button>
        </div>
      ) : null}
    </div>
  )
}
