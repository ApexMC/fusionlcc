"use client"

import * as React from "react"
import { ChevronDown, Plus, Save, Send, Trash2, Undo2 } from "lucide-react"
import { useRouter } from "next/navigation"

import {
  discardCheerContractDraft,
  publishCheerContractDraft,
  saveCheerContractDraft,
} from "@/app/actions/cheer-contract"
import {
  BlockFields,
  blockLabels,
  createBlock,
} from "@/components/account/admin/cheer_contract/block_editor"
import {
  GrowingTextarea,
  MoveRemoveButtons,
  moveItem,
  removeAt,
  replaceAt,
} from "@/components/account/admin/cheer_contract/editor_fields"
import { PublishContractDialog } from "@/components/account/admin/cheer_contract/publish_dialog"
import { CheerContractContent } from "@/components/account/cheer_contract_content"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/ui/toast"
import {
  contractLimits,
  getContractIssues,
  isSameContract,
  type ContractBlockType,
  type ContractContent,
  type ContractSection,
} from "@/lib/cheer/contract-content"
import { cn } from "@/lib/utils"

const contractHref = "/account/admin/contract"
const autosaveDelayMs = 1500
// Typing without a pause this long counts as one step to undo.
const undoPauseMs = 1000
const maxUndoSteps = 50

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Please try again."
}

function SectionEditor({
  section,
  index,
  count,
  expanded,
  onToggle,
  onChange,
  onMove,
  onRemove,
}: {
  section: ContractSection
  index: number
  count: number
  expanded: boolean
  onToggle: () => void
  onChange: (section: ContractSection) => void
  onMove: (to: number) => void
  onRemove: () => void
}) {
  const name = section.title.trim() || `Section ${index + 1}`
  const panelId = `contract-section-${section.id}`

  return (
    <section className="rounded-lg border bg-white dark:bg-black">
      <div className="flex items-center gap-1 p-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={panelId}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left font-semibold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronDown className={cn("size-4 shrink-0 transition-transform", !expanded && "-rotate-90")} />
          <span className="truncate">{name}</span>
        </button>
        <MoveRemoveButtons label={`section ${name}`} index={index} count={count} onMove={onMove} onRemove={onRemove} />
      </div>

      {expanded ? (
        <div id={panelId} className="space-y-3 border-t p-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${panelId}-title`}>Section title</Label>
            <Input
              id={`${panelId}-title`}
              value={section.title}
              maxLength={contractLimits.title}
              onChange={(event) => onChange({ ...section, title: event.target.value })}
            />
          </div>

          {section.blocks.map((block, blockIndex) => (
            <div key={block.id} className="rounded-lg border bg-muted/40 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {blockLabels[block.type]}
                </span>
                <MoveRemoveButtons
                  label={`${blockLabels[block.type].toLowerCase()} ${blockIndex + 1}`}
                  index={blockIndex}
                  count={section.blocks.length}
                  onMove={(to) => onChange({ ...section, blocks: moveItem(section.blocks, blockIndex, to) })}
                  onRemove={() => onChange({ ...section, blocks: removeAt(section.blocks, blockIndex) })}
                />
              </div>
              <BlockFields
                block={block}
                onChange={(next) => onChange({ ...section, blocks: replaceAt(section.blocks, blockIndex, next) })}
              />
            </div>
          ))}

          {section.blocks.length < contractLimits.blocks ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm">
                  <Plus />
                  Add content
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-48">
                {(Object.keys(blockLabels) as ContractBlockType[]).map((type) => (
                  <DropdownMenuItem
                    key={type}
                    onSelect={() => onChange({ ...section, blocks: [...section.blocks, createBlock(type)] })}
                  >
                    {blockLabels[type]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

export function ContractEditor({
  versionId,
  versionNumber,
  initialRevision,
  initialContent,
  publishedContent,
  signedCount,
}: {
  versionId: string
  versionNumber: number
  initialRevision: number
  initialContent: ContractContent
  publishedContent: ContractContent
  /** Approved and active enrollments with a valid signature today. */
  signedCount: number
}) {
  const [content, setContent] = React.useState(initialContent)
  const [savedContent, setSavedContent] = React.useState(initialContent)
  const [revision, setRevision] = React.useState(initialRevision)
  const [saving, setSaving] = React.useState(false)
  const [saveError, setSaveError] = React.useState<string | null>(null)
  const [conflict, setConflict] = React.useState(false)
  const [undoSteps, setUndoSteps] = React.useState<ContractContent[]>([])
  const [expandedId, setExpandedId] = React.useState<string | null>(null)
  const [mode, setMode] = React.useState<"edit" | "preview">("edit")
  const [publishOpen, setPublishOpen] = React.useState(false)
  const [discardOpen, setDiscardOpen] = React.useState(false)
  const [busy, setBusy] = React.useState<"publish" | "discard" | null>(null)
  const lastEditAt = React.useRef(0)
  const previewRef = React.useRef<HTMLDivElement>(null)
  const router = useRouter()
  const { toast } = useToast()
  const dirty = content !== savedContent
  const unchanged = isSameContract(content, publishedContent)

  function edit(next: ContractContent) {
    const now = Date.now()
    if (now - lastEditAt.current > undoPauseMs) {
      setUndoSteps((steps) => [...steps.slice(1 - maxUndoSteps), content])
    }
    lastEditAt.current = now
    setContent(next)
    setSaveError(null)
  }

  function undo() {
    const previous = undoSteps.at(-1)
    if (!previous) return
    lastEditAt.current = 0
    setUndoSteps(undoSteps.slice(0, -1))
    setContent(previous)
    setSaveError(null)
  }

  /** Saves the draft and returns its new revision, or null if it failed. */
  const save = React.useCallback(async () => {
    setSaving(true)

    try {
      const result = await saveCheerContractDraft({ versionId, revision, content })
      if (result.ok && result.revision) {
        setRevision(result.revision)
        setSavedContent(content)
        setSaveError(null)
        return result.revision
      }
      setConflict(Boolean(result.conflict))
      setSaveError(result.message)
    } catch (error) {
      setSaveError(getErrorMessage(error))
    } finally {
      setSaving(false)
    }

    return null
  }, [content, revision, versionId])

  // Save shortly after typing stops. A failed save waits for the next edit or
  // the Save button instead of retrying in a loop. Publishing saves first
  // itself, so a save must not start while its dialog is open.
  const autosavePaused = saving || conflict || publishOpen || discardOpen || saveError !== null
  React.useEffect(() => {
    if (!dirty || autosavePaused) return
    const timer = window.setTimeout(() => void save(), autosaveDelayMs)
    return () => window.clearTimeout(timer)
  }, [autosavePaused, dirty, save])

  React.useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  function toggleSection(id: string) {
    const opening = expandedId !== id
    setExpandedId(opening ? id : null)
    if (opening) showInPreview(id)
  }

  function showInPreview(id: string) {
    const preview = previewRef.current
    const section = preview?.querySelector(`[data-contract-section="${CSS.escape(id)}"]`)
    if (!preview || !section) return
    preview.scrollTo({
      top: preview.scrollTop + section.getBoundingClientRect().top - preview.getBoundingClientRect().top - 12,
      behavior: "smooth",
    })
  }

  function addSection() {
    const section: ContractSection = { id: crypto.randomUUID(), title: "", blocks: [createBlock("paragraph")] }
    edit({ ...content, sections: [...content.sections, section] })
    setExpandedId(section.id)
  }

  async function publish(options: { requiresSignature: boolean; changeSummary: string }) {
    setBusy("publish")

    try {
      const latestRevision = dirty ? await save() : revision
      if (latestRevision === null) {
        toast({
          title: "Contract was not published",
          description: "Your latest changes could not be saved first.",
          variant: "error",
        })
        setPublishOpen(false)
        return
      }

      const result = await publishCheerContractDraft({ versionId, revision: latestRevision, ...options })
      if (!result.ok) {
        toast({ title: "Contract was not published", description: result.message, variant: "error" })
        return
      }

      toast({ title: "Contract published", description: result.message, variant: "success" })
      router.push(contractHref)
    } catch (error) {
      toast({ title: "Contract was not published", description: getErrorMessage(error), variant: "error" })
    } finally {
      setBusy(null)
    }
  }

  async function discard() {
    setBusy("discard")

    try {
      const result = await discardCheerContractDraft(versionId)
      if (!result.ok) {
        toast({ title: "Draft was not discarded", description: result.message, variant: "error" })
        return
      }

      toast({ title: "Draft discarded", description: result.message, variant: "success" })
      router.push(contractHref)
    } catch (error) {
      toast({ title: "Draft was not discarded", description: getErrorMessage(error), variant: "error" })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="w-full">
      <div className="mb-4 flex gap-2 xl:hidden">
        {(["edit", "preview"] as const).map((option) => (
          <Button
            key={option}
            type="button"
            size="sm"
            variant={mode === option ? "default" : "outline"}
            aria-pressed={mode === option}
            onClick={() => setMode(option)}
          >
            {option === "edit" ? "Edit" : "Preview"}
          </Button>
        ))}
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className={cn("min-w-0 space-y-3", mode === "preview" && "max-xl:hidden")}>
          <section className="grid gap-3 rounded-lg border bg-white p-3 sm:grid-cols-2 dark:bg-black">
            <div className="space-y-1.5">
              <Label htmlFor="contract-title">Heading</Label>
              <Input
                id="contract-title"
                value={content.title}
                maxLength={contractLimits.title}
                onChange={(event) => edit({ ...content, title: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="contract-subtitle">Season line</Label>
              <Input
                id="contract-subtitle"
                value={content.subtitle}
                maxLength={contractLimits.title}
                onChange={(event) => edit({ ...content, subtitle: event.target.value })}
              />
            </div>
          </section>

          {content.sections.map((section, index) => (
            <SectionEditor
              key={section.id}
              section={section}
              index={index}
              count={content.sections.length}
              expanded={expandedId === section.id}
              onToggle={() => toggleSection(section.id)}
              onChange={(next) => edit({ ...content, sections: replaceAt(content.sections, index, next) })}
              onMove={(to) => edit({ ...content, sections: moveItem(content.sections, index, to) })}
              onRemove={() => edit({ ...content, sections: removeAt(content.sections, index) })}
            />
          ))}

          {content.sections.length < contractLimits.sections ? (
            <Button type="button" variant="outline" onClick={addSection}>
              <Plus />
              Add section
            </Button>
          ) : null}

          <section className="space-y-1.5 rounded-lg border bg-white p-3 dark:bg-black">
            <Label htmlFor="contract-acknowledgement">Contract acknowledgement</Label>
            <p className="text-xs text-muted-foreground">
              Always shown last. This is the statement parents agree to when they sign.
            </p>
            <GrowingTextarea
              id="contract-acknowledgement"
              value={content.acknowledgement}
              maxLength={contractLimits.text}
              onFocus={() => showInPreview("acknowledgement")}
              onChange={(event) => edit({ ...content, acknowledgement: event.target.value })}
            />
          </section>
        </div>

        <div className={cn("min-w-0 xl:sticky xl:top-24", mode === "edit" && "max-xl:hidden")}>
          <p className="mb-2 text-sm font-medium text-muted-foreground max-xl:hidden">Preview: what families will see</p>
          <div
            ref={previewRef}
            className="rounded-lg border bg-background p-3 xl:max-h-[calc(100vh-13rem)] xl:overflow-y-auto"
          >
            <CheerContractContent content={content} />
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 z-10 mt-6 flex flex-col gap-3 rounded-t-lg border bg-background/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm" aria-live="polite">
          {saveError ? (
            <span className="text-destructive">
              {saveError}
              {conflict ? (
                <Button type="button" variant="link" size="sm" onClick={() => window.location.reload()}>
                  Reload
                </Button>
              ) : null}
            </span>
          ) : (
            <span className="text-muted-foreground">
              {saving ? "Saving draft…" : dirty ? "Unsaved changes" : "All changes saved to the draft"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={!undoSteps.length || busy !== null} onClick={undo}>
            <Undo2 />
            Undo
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={saving || busy !== null}
            onClick={() => setDiscardOpen(true)}
          >
            <Trash2 />
            Discard draft
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!dirty || saving || conflict || busy !== null}
            onClick={() => void save()}
          >
            <Save />
            Save draft
          </Button>
          <Button
            type="button"
            disabled={saving || conflict || unchanged || busy !== null}
            title={unchanged ? "Make a change before publishing" : undefined}
            onClick={() => setPublishOpen(true)}
          >
            <Send />
            Publish…
          </Button>
        </div>
      </div>

      <PublishContractDialog
        open={publishOpen}
        versionNumber={versionNumber}
        signedCount={signedCount}
        issues={getContractIssues(content)}
        publishing={busy === "publish"}
        onOpenChange={setPublishOpen}
        onPublish={(options) => void publish(options)}
      />

      <Dialog open={discardOpen} onOpenChange={(open) => busy === null && setDiscardOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard this draft?</DialogTitle>
            <DialogDescription>
              Every change in version {versionNumber} will be deleted for everyone. The contract families see now stays
              the same.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy !== null} onClick={() => setDiscardOpen(false)}>
              Keep editing
            </Button>
            <Button type="button" variant="destructive" disabled={busy !== null} onClick={() => void discard()}>
              {busy === "discard" ? "Discarding…" : "Discard draft"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
