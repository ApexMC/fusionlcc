"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { SmartSelect } from "@/components/ui/smart-select"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/toast"
import { updateClassSessionAttendanceBatch } from "@/app/actions/class-attendance"
import type { ClassSessionAttendanceStatus, ClassSessionDisplayRecord, ClassSessionExpectedAthlete } from "@/lib/account/types"
import { CheckCheck, Save, UserPlus, X } from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { attendanceLabels, normalizeAttendanceStatus } from "@/lib/account/attendance"
import { formatSessionDate as formatDate } from "@/lib/account/session_presentation"
import { type AttendanceDraft, attendanceOptions, formatDateTime, getSessionTime, getAttendanceVariant, getAttendanceKey, getInitialDraft } from "./helpers"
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

  return (
    <div className="rounded-lg border bg-background p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="font-semibold">
            {session.className} - {formatDate(session.sessionDate)}
          </h3>
          <p className="text-sm text-muted-foreground">
            {getSessionTime(session)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {dirty ? <Badge variant="warning">Not saved yet</Badge> : null}
          <Badge variant="outline">
            {attendanceSummary.reviewed} / {attendanceSummary.total} ready
          </Badge>
          {dirty ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={saving}
              onClick={onDiscard}
            >
              Discard changes
            </Button>
          ) : null}
          {!disabledReason && attendanceSummary.reviewed < attendanceSummary.total ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={markRestPresent}
            >
              <CheckCheck />
              {attendanceSummary.reviewed ? "Mark rest present" : "Mark all present"}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            disabled={saving || Boolean(disabledReason) || !attendanceAthletes.length}
            onClick={saveSessionAttendance}
          >
            <Save />
            {saving ? "Saving" : "Save Attendance"}
          </Button>
        </div>
      </div>
      {disabledReason ? <p role="status" className="mt-3 text-sm text-muted-foreground">{disabledReason}</p> : null}
      {availableMakeupAthletes.length ? (
        <div className="mt-4 flex flex-col gap-2 rounded-md border border-dashed p-3 sm:flex-row sm:items-end">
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
            disabled={!makeupEnrollmentId}
            onClick={addMakeupAthlete}
          >
            <UserPlus />
            Add
          </Button>
        </div>
      ) : null}
      <div className="mt-4 space-y-3 md:hidden">
        {attendanceAthletes.length ? (
          attendanceAthletes.map((athlete) => {
            const draft = getDraft(athlete)
            const canRemoveMakeup =
              athlete.isMakeup &&
              selectedMakeupEnrollmentIds.includes(athlete.enrollmentId)

            return (
              <div
                key={`${athlete.athleteId}-${athlete.enrollmentId}`}
                className="rounded-md border p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {athlete.athleteName}
                      <ReportedAbsenceBadge athlete={athlete} />
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {athlete.enrollmentId ? `Enrollment #${athlete.enrollmentId}` : "Historical attendance"}
                    </div>
                    {athlete.isMakeup ? (
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <Badge variant="warning">Makeup</Badge>
                        {athlete.scheduleLabel ? (
                          <span className="text-xs text-muted-foreground">
                            {athlete.scheduleLabel}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    {draft.attendanceStatus ? (
                      <Badge
                        variant={getAttendanceVariant(draft.attendanceStatus)}
                      >
                        {attendanceLabels[normalizeAttendanceStatus(draft.attendanceStatus) ?? "present"]}
                      </Badge>
                    ) : null}
                    {canRemoveMakeup ? (
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        onClick={() =>
                          removeSelectedMakeupAthlete(athlete)
                        }
                        aria-label={`Remove ${athlete.athleteName}`}
                      >
                        <X />
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="mt-3 text-sm">
                  <div>{athlete.parentName}</div>
                  {athlete.parentEmail ? (
                    <div className="text-xs text-muted-foreground">
                      {athlete.parentEmail}
                    </div>
                  ) : null}
                  {athlete.parentPhone ? (
                    <div className="text-xs text-muted-foreground">
                      {athlete.parentPhone}
                    </div>
                  ) : null}
                </div>
                <div className="mt-3 grid gap-2">
                  <SmartSelect
                    disabled={saving || Boolean(disabledReason)}
                    aria-label={`Attendance for ${athlete.athleteName}`}
                    value={draft.attendanceStatus}
                    onValueChange={(value) =>
                      updateDraft(athlete, {
                        attendanceStatus: value as ClassSessionAttendanceStatus,
                      })
                    }
                    options={[
                      { value: "", label: "Mark attendance" },
                      ...attendanceOptions,
                    ]}
                    className="h-10 w-full rounded-lg border border-input bg-background px-2 text-base"
                  />
                  <Input
                    disabled={saving || Boolean(disabledReason)}
                    aria-label={`Notes for ${athlete.athleteName}`}
                    maxLength={program === "cheer" ? 2000 : undefined}
                    value={draft.notes}
                    onChange={(event) =>
                      updateDraft(athlete, {
                        notes: event.target.value,
                      })
                    }
                    placeholder="Optional note"
                    className="h-10"
                  />
                  <div className="text-xs text-muted-foreground">
                    Reviewed: {formatDateTime(draft.reviewedAt)}
                  </div>
                </div>
              </div>
            )
          })
        ) : (
          <div className="rounded-md border border-dashed p-5 text-center text-sm text-muted-foreground">
            No approved or active enrollments are available for this session.
          </div>
        )}
      </div>
      <div className="mt-4 hidden max-h-100 overflow-auto rounded-md border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Athlete</TableHead>
              <TableHead>Parent</TableHead>
              <TableHead>Attendance</TableHead>
              <TableHead>Notes</TableHead>
              <TableHead>Reviewed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {attendanceAthletes.length ? (
              attendanceAthletes.map((athlete) => {
                const draft = getDraft(athlete)
                const canRemoveMakeup =
                  athlete.isMakeup &&
                  selectedMakeupEnrollmentIds.includes(athlete.enrollmentId)

                return (
                  <TableRow
                    key={`${athlete.athleteId}-${athlete.enrollmentId}`}
                  >
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <span>{athlete.athleteName}</span>
                        {athlete.isMakeup ? (
                          <Badge variant="warning">Makeup</Badge>
                        ) : null}
                        <ReportedAbsenceBadge athlete={athlete} />
                        {canRemoveMakeup ? (
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            onClick={() =>
                              removeSelectedMakeupAthlete(athlete)
                            }
                            aria-label={`Remove ${athlete.athleteName}`}
                          >
                            <X />
                          </Button>
                        ) : null}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {athlete.enrollmentId ? `Enrollment #${athlete.enrollmentId}` : "Historical attendance"}
                      </div>
                      {athlete.isMakeup && athlete.scheduleLabel ? (
                        <div className="text-xs text-muted-foreground">
                          {athlete.scheduleLabel}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div>{athlete.parentName}</div>
                      {athlete.parentPhone ? (
                        <div className="text-xs text-muted-foreground">
                          {athlete.parentPhone}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-2">
                        <SmartSelect
                          disabled={saving || Boolean(disabledReason)}
                          aria-label={`Attendance for ${athlete.athleteName}`}
                          value={draft.attendanceStatus}
                          onValueChange={(value) =>
                            updateDraft(athlete, {
                              attendanceStatus:
                                value as ClassSessionAttendanceStatus,
                            })
                          }
                          options={[
                            { value: "", label: "Mark attendance" },
                            ...attendanceOptions,
                          ]}
                          className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
                        />
                        {draft.attendanceStatus ? (
                          <Badge
                            className="w-fit"
                            variant={getAttendanceVariant(
                              draft.attendanceStatus
                            )}
                          >
                            {attendanceLabels[normalizeAttendanceStatus(draft.attendanceStatus) ?? "present"]}
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Input
                        disabled={saving || Boolean(disabledReason)}
                        aria-label={`Notes for ${athlete.athleteName}`}
                        maxLength={program === "cheer" ? 2000 : undefined}
                        value={draft.notes}
                        onChange={(event) =>
                          updateDraft(athlete, {
                            notes: event.target.value,
                          })
                        }
                        placeholder="Optional note"
                        className="min-w-48"
                      />
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatDateTime(draft.reviewedAt)}
                    </TableCell>
                  </TableRow>
                )
              })
            ) : (
              <TableRow>
                <TableCell colSpan={5} className="h-20 text-center">
                  No approved or active enrollments are available for this
                  session.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
