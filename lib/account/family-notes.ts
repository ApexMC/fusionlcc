import "server-only"

import { isMissingTableError } from "@/lib/account/schema-errors"
import { createAdminClient } from "@/lib/supabase/admin"

export type FamilyNote = {
  noteId: string
  body: string
  createdBy: string | null
  createdAt: string
}

type FamilyNoteRow = {
  note_id: string
  body: string
  created_by: string | null
  created_at: string
}

/** Staff-only notes about a family; `available` is false before the migration. */
export async function getFamilyNotes(parentId: string) {
  const { data, error } = await createAdminClient()
    .from("FamilyNotes")
    .select("note_id,body,created_by,created_at")
    .eq("parent_id", parentId)
    .order("created_at", { ascending: false })
    .limit(100)

  if (error) {
    if (isMissingTableError(error)) return { available: false, notes: [] as FamilyNote[] }
    throw new Error(error.message)
  }

  return {
    available: true,
    notes: ((data ?? []) as FamilyNoteRow[]).map((row) => ({
      noteId: row.note_id,
      body: row.body,
      createdBy: row.created_by,
      createdAt: row.created_at,
    })),
  }
}
