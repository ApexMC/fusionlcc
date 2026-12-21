"use client"

import * as React from "react"
import { Send, Users } from "lucide-react"

import { previewFamilyAudience, sendFamilyMessage } from "@/app/actions/family-messages"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/toast"

type AudienceOption = { value: string; label: string; group: string }

/** Email a group of families: everyone, a class, a cheer team, or past-due accounts. */
export function FamilyMessageComposer({ audiences }: { audiences: AudienceOption[] }) {
  const [audience, setAudience] = React.useState(audiences[0]?.value ?? "")
  const [subject, setSubject] = React.useState("")
  const [body, setBody] = React.useState("")
  const [preview, setPreview] = React.useState<{ audience: string; count: number; message: string } | null>(null)
  const [busy, setBusy] = React.useState<"preview" | "send" | null>(null)
  const { toast } = useToast()
  const groups = Array.from(new Set(audiences.map((option) => option.group)))
  const audienceLabel = audiences.find((option) => option.value === audience)?.label ?? "this group"
  const ready = Boolean(audience && subject.trim() && body.trim())

  async function openConfirm() {
    setBusy("preview")
    try {
      const result = await previewFamilyAudience(audience)
      if (!result.ok) {
        toast({ title: "Message not sent", description: result.message, variant: "error" })
        return
      }
      setPreview({ audience, count: result.recipientCount ?? 0, message: result.message })
    } finally {
      setBusy(null)
    }
  }

  async function send() {
    setBusy("send")
    try {
      const result = await sendFamilyMessage({ audience, subject, body })
      toast({
        title: result.ok ? "Message sent" : "Message not sent",
        description: result.message,
        variant: result.ok ? "success" : "error",
      })
      if (result.ok) {
        setPreview(null)
        setSubject("")
        setBody("")
      }
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card id="messages" className="w-full scroll-mt-24 bg-white dark:bg-black">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <Users className="size-5" aria-hidden="true" />
          Email a group of families
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Families are blind-copied, so they don&apos;t see each other&apos;s addresses. The gym inbox gets a copy.
          Keep group messages general and share athlete details with their family individually.
        </p>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void openConfirm()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="message-audience">Send to</Label>
            <select
              id="message-audience"
              value={audience}
              onChange={(event) => setAudience(event.target.value)}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
            >
              {groups.map((group) => (
                <optgroup key={group} label={group}>
                  {audiences
                    .filter((option) => option.group === group)
                    .map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="message-subject">Subject</Label>
            <Input
              id="message-subject"
              value={subject}
              maxLength={150}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Practice moved to Thursday"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="message-body">Message</Label>
            <Textarea
              id="message-body"
              value={body}
              maxLength={10000}
              rows={8}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={!ready || Boolean(busy)}>
              <Send />
              {busy === "preview" ? "Checking recipients" : "Review & send"}
            </Button>
          </div>
        </form>
      </CardContent>

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && busy !== "send" && setPreview(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send &ldquo;{subject.trim()}&rdquo;?</DialogTitle>
            <DialogDescription>
              {preview?.message} Audience: {audienceLabel}. Emails can&apos;t be recalled once sent.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy === "send"} onClick={() => setPreview(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy === "send" || !preview?.count || preview.audience !== audience}
              onClick={() => void send()}
            >
              <Send />
              {busy === "send" ? "Sending" : `Send to ${preview?.count ?? 0}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
