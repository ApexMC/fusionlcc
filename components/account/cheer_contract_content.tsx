import Image from "next/image"
import type { ReactNode } from "react"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type {
  ContractBlock,
  ContractContent,
  ContractGroup,
} from "@/lib/cheer/contract-content"
import { cn } from "@/lib/utils"
import limitlessLogo from "@/public/images/logos/limitless_logo.png"

function ContractSectionFrame({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section className="space-y-3" data-contract-section={id}>
      <h2 className="border-b border-pink-400 pb-2 text-xl font-bold uppercase tracking-tight text-green-800 dark:text-green-300">
        {title}
      </h2>
      {children}
    </section>
  )
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-2 pl-6">
      {items.map((item, index) => (
        <li key={index} className="whitespace-pre-line">{item}</li>
      ))}
    </ul>
  )
}

function ContractTable({
  columns,
  rows,
  centered,
}: {
  columns: string[]
  rows: string[][]
  centered: boolean
}) {
  return (
    <Table className="min-w-[42rem] table-fixed">
      <TableHeader className="bg-green-800 text-white">
        <TableRow className="hover:bg-green-800">
          {columns.map((column, index) => (
            <TableHead key={index} className={cn("whitespace-normal text-white", centered && "text-center")}>
              {column}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, rowIndex) => (
          <TableRow key={rowIndex}>
            {row.map((cell, index) => (
              <TableCell
                key={index}
                className={cn(
                  "whitespace-pre-line align-top",
                  centered ? "text-center" : index === 0 && "font-medium"
                )}
              >
                {cell}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function GroupTable({ groups }: { groups: ContractGroup[] }) {
  return (
    <Table className="min-w-[42rem] table-fixed">
      <TableHeader className="bg-green-800 text-white">
        <TableRow className="hover:bg-green-800">
          {groups.map((group, index) => (
            <TableHead key={index} className="whitespace-normal text-center text-white">
              {group.title}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          {groups.map((group, index) => (
            <TableCell key={index} className="whitespace-normal align-top">
              <BulletList items={group.items} />
            </TableCell>
          ))}
        </TableRow>
      </TableBody>
    </Table>
  )
}

function ContractBlockView({ block }: { block: ContractBlock }) {
  switch (block.type) {
    case "paragraph":
      return <p className={cn("whitespace-pre-line", block.bold && "font-semibold")}>{block.text}</p>
    case "heading":
      return (
        <h3
          className={cn(
            "pt-2 font-bold text-green-800 dark:text-green-300",
            block.large ? "text-lg" : "text-base"
          )}
        >
          {block.text}
        </h3>
      )
    case "list":
      return <BulletList items={block.items} />
    case "callout":
      return (
        <section
          className={cn(
            "rounded-lg p-4 text-zinc-950 dark:text-zinc-50",
            block.tone === "green"
              ? "bg-green-100 dark:bg-green-950/40"
              : "bg-pink-100 dark:bg-pink-950/40"
          )}
        >
          <h3 className="font-bold uppercase text-green-800 dark:text-green-300">{block.title}</h3>
          <p className="mt-1 whitespace-pre-line">{block.text}</p>
        </section>
      )
    case "table":
      return <ContractTable columns={block.columns} rows={block.rows} centered={block.centered} />
    case "profiles":
      return (
        <div className="space-y-4">
          {block.entries.map((entry, index) => (
            <div key={index}>
              <h3 className="font-semibold text-pink-500">{entry.label}</h3>
              <p className="mt-1 whitespace-pre-line pl-4">{entry.text}</p>
            </div>
          ))}
        </div>
      )
    case "details":
      return (
        <section className="rounded-lg bg-muted/60 p-4">
          <h3 className="text-lg font-bold uppercase text-pink-500">{block.title}</h3>
          <dl className="mt-2 space-y-1">
            {block.entries.map((entry, index) => (
              <div key={index}>
                <dt className="inline font-semibold text-green-800 dark:text-green-300">
                  {entry.label}:{" "}
                </dt>
                <dd className="inline whitespace-pre-line">{entry.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      )
    case "groups":
      return block.layout === "table" ? (
        <GroupTable groups={block.groups} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {block.groups.map((group, index) => (
            <section key={index}>
              <h4 className="font-semibold text-pink-500">{group.title}</h4>
              <BulletList items={group.items} />
            </section>
          ))}
        </div>
      )
  }
}

export function CheerContractContent({ content }: { content: ContractContent }) {
  return (
    <article className="mx-auto max-w-4xl space-y-8 bg-background px-1 py-2 text-sm leading-6 wrap-break-word text-foreground sm:px-4">
      <header className="flex flex-col items-center text-center">
        <Image
          src={limitlessLogo}
          alt="Limitless Cheer Co."
          loading="eager"
          width={220}
          sizes="(min-width: 640px) 208px, 176px"
          className="h-auto w-44 sm:w-52"
        />
        <h1 className="mt-3 text-2xl font-bold uppercase text-green-800 dark:text-green-300 sm:text-3xl">
          {content.title}
        </h1>
        <p className="mt-1 font-semibold uppercase italic text-pink-500">
          {content.subtitle}
        </p>
      </header>

      {content.sections.map((section) => (
        <ContractSectionFrame key={section.id} id={section.id} title={section.title}>
          {section.blocks.map((block) => (
            <ContractBlockView key={block.id} block={block} />
          ))}
        </ContractSectionFrame>
      ))}

      <ContractSectionFrame id="acknowledgement" title="Contract Acknowledgement">
        <p className="whitespace-pre-line text-base leading-7">{content.acknowledgement}</p>
      </ContractSectionFrame>
    </article>
  )
}
