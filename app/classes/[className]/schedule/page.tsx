import { notFound } from "next/navigation"

import { Card, CardContent } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  getPublicClassBySlug,
  type PublicClassSchedule,
} from "@/lib/classes/data"
import { sundayFirstWeekdayOptions as days } from "@/lib/scheduling"
import { Button } from "@/components/ui/button"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import type { Metadata } from "next"
import { cache } from "react"
import { pageMetadata, truncateDescription } from "@/lib/site"

// Dedupe the class lookup between generateMetadata and the page render.
const getClass = cache(getPublicClassBySlug)

export async function generateMetadata({
  params,
}: {
  params: Promise<{ className: string }>
}): Promise<Metadata> {
  const { className } = await params
  const classData = await getClass(className)

  if (!classData) {
    return { title: "Class Not Found", robots: { index: false } }
  }

  const { classRecord } = classData
  const price = classRecord.price ? ` $${classRecord.price}/month.` : ""
  const fallback = `Weekly class times for ${classRecord.className} at Limitless Cheer & Gymnastics in Tell City, IN.${price} Register online.`

  return pageMetadata({
    title: `${classRecord.className} Class Schedule`,
    description: classRecord.description
      ? truncateDescription(
          `${classRecord.className} in Tell City, IN:${price} ${classRecord.description}`
        )
      : fallback,
    path: `/classes/${classRecord.slug}/schedule`,
  })
}

function buildWeeklyRows(schedules: PublicClassSchedule[]) {
  const timesByDay = new Map<string, string[]>(
    days.map((day) => [day.value, []])
  )

  schedules.forEach((schedule) => {
    const times = timesByDay.get(schedule.dayOfWeek)

    if (!times) {
      return
    }

    times.push(schedule.timeLabel)
  })

  const rowCount = Math.max(
    1,
    ...Array.from(timesByDay.values()).map((times) => times.length)
  )

  return Array.from({ length: rowCount }, (_, index) =>
    days.map((day) => timesByDay.get(day.value)?.[index] ?? "—")
  )
}

function getScheduleDays(schedules: PublicClassSchedule[]) {
  return days
    .map((day) => ({
      ...day,
      schedules: schedules.filter((schedule) => schedule.dayOfWeek === day.value),
    }))
    .filter((day) => day.schedules.length)
}

export default async function ClassSchedule({
  params,
}: {
  params: Promise<{ className: string }>
}) {
  const { className } = await params
  const classData = await getClass(className)

  if (!classData) {
    return notFound()
  }

  const weeklyRows = buildWeeklyRows(classData.schedules)

  return (
    <div className="flex flex-1 flex-col justify-center bg-zinc-100 font-sans dark:bg-zinc-900">
      <Button asChild variant="outline" className="max-w-40 mt-8 mx-6 my-6 md:mx-12 md:my-12">
        <Link href={"/classes"} className="flex items-center gap-2">
          <ArrowLeft />
          Back to classes
        </Link>
      </Button>
      <main className="flex min-h-[50vh] w-full flex-1 flex-col items-center justify-center bg-zinc-100 px-4 py-4 dark:bg-zinc-900 sm:px-8 md:px-16">
        <h1 className="mx-auto text-center text-4xl font-bold text-zinc-800 dark:text-zinc-200">
          {classData.classRecord.className}
          <br />
          Weekly Schedule
        </h1>
        <p className="mt-4 mb-12 max-w-2xl text-center text-zinc-600 dark:text-zinc-400">
          Find the best time to join us.
        </p>
        <Card className="mb-8 w-full max-w-4xl px-4">
          <CardContent className="px-2 py-4">
            <div className="mb-4 flex items-center justify-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              <span>Schedule Status:</span>
              <span className="inline-flex items-center justify-center gap-1 rounded-full bg-green-100 px-2 pt-0.5 font-semibold text-green-800">
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 12 12"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-label="Status: Current"
                >
                  <title>Current</title>
                  <circle cx="6" cy="6" r="5" fill="#22C55E" />
                </svg>
                Current
              </span>
            </div>
            {/* Seven columns don't fit a phone, so list the days with classes. */}
            {classData.schedules.length ? (
              <dl className="divide-y divide-zinc-200 md:hidden dark:divide-zinc-800">
                {getScheduleDays(classData.schedules).map((day) => (
                  <div key={day.value} className="flex items-baseline gap-4 py-3">
                    <dt className="w-24 shrink-0 font-semibold text-zinc-900 dark:text-zinc-100">
                      {day.label}
                    </dt>
                    <dd className="min-w-0 space-y-1 text-zinc-700 dark:text-zinc-300">
                      {day.schedules.map((schedule) => (
                        <p key={schedule.scheduleId}>{schedule.timeLabel}</p>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {classData.schedules.length ? (
              <div className="hidden md:block">
                <Table className="mx-auto w-full max-w-4xl px-4">
                  <TableHeader>
                    <TableRow>
                      {days.map((day) => (
                        <TableHead key={day.value} className="text-center">
                          {day.label}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {weeklyRows.map((row, rowIndex) => (
                      <TableRow key={rowIndex} className="text-center">
                        {row.map((time, columnIndex) => (
                          <TableCell key={`${rowIndex}-${columnIndex}`}>
                            {time}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed p-6 text-center text-sm text-zinc-600 dark:text-zinc-400">
                No active times are available for this class right now.
              </div>
            )}
          </CardContent>
        </Card>
        {classData.schedules.length ? (
          <Link
            href={`/classes/${className}/register`}
            className="inline-flex min-h-11 items-center font-semibold text-md px-5 bg-purple-500 text-white rounded-md hover:bg-purple-600 focus:outline-none focus:ring-2 focus:ring-purple-300 mb-4">
            Register
          </Link>
        ) : null}
      </main>
    </div>
  )
}
