import * as React from "react"

import type { AttendanceDraft } from "./helpers"

/** Attendance marks for one session that have not come back from the server. */
export type AttendanceWork = {
  /** Only athletes that were changed; everyone else shows their saved marks. */
  drafts: Record<string, AttendanceDraft>
  makeupEnrollmentIds: string[]
  dirty: boolean
  saving: boolean
}

export type UpdateAttendanceWork = (
  update: (work: AttendanceWork) => AttendanceWork
) => void

const emptyWork: AttendanceWork = {
  drafts: {},
  makeupEnrollmentIds: [],
  dirty: false,
  saving: false,
}

/**
 * Holds marks above the individual review tables, so closing a session,
 * opening another, or changing filters does not lose them.
 */
export function useAttendanceWork() {
  const [workBySession, setWorkBySession] = React.useState<
    Record<string, AttendanceWork>
  >({})
  const unsavedSessionIds = React.useMemo(
    () =>
      Object.entries(workBySession).flatMap(([sessionId, work]) =>
        work.dirty ? [sessionId] : []
      ),
    [workBySession]
  )
  const hasUnsaved = unsavedSessionIds.length > 0

  React.useEffect(() => {
    if (!hasUnsaved) return

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault()

    window.addEventListener("beforeunload", warnBeforeLeaving)
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving)
  }, [hasUnsaved])

  const discard = React.useCallback((sessionId: string) => {
    setWorkBySession((current) => {
      const next = { ...current }
      delete next[sessionId]
      return next
    })
  }, [])

  /** Drops saved marks, so a session next opens with what the server has. */
  const forgetSaved = React.useCallback((sessionId: string) => {
    setWorkBySession((current) => {
      const work = current[sessionId]
      if (!work || work.dirty || work.saving) return current

      const next = { ...current }
      delete next[sessionId]
      return next
    })
  }, [])

  const update = React.useCallback(
    (sessionId: string, change: (work: AttendanceWork) => AttendanceWork) => {
      setWorkBySession((current) => ({
        ...current,
        [sessionId]: change(current[sessionId] ?? emptyWork),
      }))
    },
    []
  )

  return {
    getWork: (sessionId: string) => workBySession[sessionId] ?? emptyWork,
    unsavedSessionIds,
    update,
    discard,
    forgetSaved,
  }
}
