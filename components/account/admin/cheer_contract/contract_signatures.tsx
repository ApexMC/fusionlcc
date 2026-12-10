"use client"

import * as React from "react"
import { Search } from "lucide-react"
import Link from "next/link"

import { EnrollmentStatusBadge } from "@/components/account/enrollment_status_badge"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { SmartSelect } from "@/components/ui/smart-select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { ContractSignature } from "@/lib/cheer/contracts"
import { organizationTimeZone } from "@/lib/date_keys"

export type ContractSignatureRow = {
  enrollmentId: string
  athleteName: string
  parentId: string | null
  parentName: string
  teamName: string
  status: string
  /** Approved or active, so the family can sign and must have a signature. */
  open: boolean
  signed: boolean
  signature: ContractSignature | null
}

const filters = {
  open: { label: "Current enrollments", matches: (row: ContractSignatureRow) => row.open },
  unsigned: { label: "Needs a signature", matches: (row: ContractSignatureRow) => row.open && !row.signed },
  signed: { label: "Signed", matches: (row: ContractSignatureRow) => row.open && row.signed },
  ended: { label: "Ended enrollments", matches: (row: ContractSignatureRow) => !row.open },
}

type Filter = keyof typeof filters

function formatSignedAt(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: organizationTimeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value))
}

function SignatureBadge({ row }: { row: ContractSignatureRow }) {
  if (!row.open) return <Badge variant="outline">Signed before ending</Badge>
  if (row.signed) return <Badge variant="success">Signed</Badge>
  return <Badge variant="warning">{row.signature ? "Needs to sign again" : "Not signed"}</Badge>
}

export function ContractSignatures({ rows }: { rows: ContractSignatureRow[] }) {
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("open")
  const normalizedQuery = query.trim().toLowerCase()
  const visibleRows = rows.filter(
    (row) =>
      filters[filter].matches(row) &&
      (!normalizedQuery ||
        [row.athleteName, row.parentName, row.teamName, row.signature?.signerName].some((value) =>
          value?.toLowerCase().includes(normalizedQuery)
        ))
  )

  return (
    <Card className="w-full bg-white dark:bg-black">
      <CardHeader>
        <CardTitle>Signatures</CardTitle>
        <p className="text-sm leading-6 text-muted-foreground">
          Approved and active cheer enrollments, and the contract version each family signed.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2 size-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search athletes, parents, teams"
              aria-label="Search signatures"
              className="pl-8 sm:w-72"
            />
          </div>
          <SmartSelect
            value={filter}
            onValueChange={(value) => setFilter(value as Filter)}
            options={(Object.keys(filters) as Filter[]).map((value) => ({
              value,
              label: `${filters[value].label} (${rows.filter(filters[value].matches).length})`,
            }))}
            aria-label="Filter signatures"
            className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
          />
        </div>

        {visibleRows.length ? (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Athlete</TableHead>
                  <TableHead>Family</TableHead>
                  <TableHead>Team</TableHead>
                  <TableHead>Contract</TableHead>
                  <TableHead>Version</TableHead>
                  <TableHead>Signed by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRows.map((row) => (
                  <TableRow key={row.enrollmentId}>
                    <TableCell className="font-medium">{row.athleteName}</TableCell>
                    <TableCell>
                      {row.parentId ? (
                        <Link
                          href={`/account/admin/customers/${encodeURIComponent(row.parentId)}`}
                          className="hover:underline"
                        >
                          {row.parentName}
                        </Link>
                      ) : (
                        row.parentName
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {row.teamName}
                        <EnrollmentStatusBadge status={row.status} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <SignatureBadge row={row} />
                    </TableCell>
                    <TableCell>
                      {row.signature ? (
                        <Link
                          href={`/account/admin/contract?version=${row.signature.versionId}`}
                          className="underline underline-offset-2"
                        >
                          Version {row.signature.versionNumber}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {row.signature?.signerName && row.signature.signedAt ? (
                        <>
                          <div>{row.signature.signerName}</div>
                          <div className="text-xs text-muted-foreground">
                            {formatSignedAt(row.signature.signedAt)}
                          </div>
                        </>
                      ) : row.signed || row.signature ? (
                        <span className="text-muted-foreground">Name and date not recorded</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            No enrollments match.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
