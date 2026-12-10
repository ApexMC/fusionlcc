"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Phone, Shirt, Cake, Pencil, ClipboardCheck } from "lucide-react";
import { formatPhoneNumber } from "@/functions/shared_functions";
import ManageAthleteCard from "./manage_athlete";
import { getDateKey, parseDateKeyParts } from "@/lib/date_keys";
import type { FamilyAttendanceSummary } from "@/lib/account/attendance-data";

// Birthdays are calendar dates; format them in UTC so no time zone shifts the day.
function formatBirthday(dob: string) {
  const parts = parseDateKeyParts(getDateKey(dob));

  if (!parts) {
    return dob;
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(Date.UTC(parts.year, parts.month - 1, parts.day)));
}

type Athlete = {
  athlete_id: number;
  first_name?: string;
  last_name?: string;
  dob?: string;
  phone?: string;
  shirt_size?: string;
  gender?: string;
  [key: string]: unknown;
};

const standingBadges: Partial<Record<FamilyAttendanceSummary["standing"], { label: string; variant: "warning" | "destructive" | "success" }>> = {
  "over-limit": { label: "Over absence limit", variant: "destructive" },
  "at-limit": { label: "At absence limit", variant: "destructive" },
  approaching: { label: "Near absence limit", variant: "warning" },
  within: { label: "Within limits", variant: "success" },
};

function plural(value: number, word: string) {
  return `${value} ${word}${value === 1 ? "" : "s"}`;
}

function AthleteAttendance({
  summary,
  seasonName,
}: {
  summary: FamilyAttendanceSummary | undefined;
  seasonName: string | null;
}) {
  if (!seasonName || !summary || !summary.categories.length) {
    return null;
  }

  const badge = summary.policyApplies ? standingBadges[summary.standing] : undefined;

  return (
    <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <ClipboardCheck className="size-3.5 text-muted-foreground" aria-hidden="true" />
          {seasonName} attendance
        </span>
        {badge ? <Badge variant={badge.variant}>{badge.label}</Badge> : null}
      </div>
      <dl className="space-y-1.5 text-xs">
        {summary.categories.map((category) => (
          <div key={category.category} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <dt className="font-medium text-foreground">{category.label}</dt>
            <dd className="text-muted-foreground">
              {summary.policyApplies
                ? `${plural(category.excusedRemaining, "excused absence")} and ${plural(category.unexcusedRemaining, "unexcused absence")} left`
                : `${plural(category.excused, "excused absence")}, ${plural(category.unexcused, "unexcused absence")}`}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function AthleteCardList({
  athletes,
  attendance,
  canEdit = true,
}: {
  athletes: Athlete[];
  attendance?: { seasonName: string | null; byAthlete: Record<string, FamilyAttendanceSummary> };
  canEdit?: boolean;
}) {
  return (
    <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-4 text-zinc-700 dark:text-zinc-300">
        {athletes.map((athlete) => (
            <Card key={athlete.athlete_id} className="h-full rounded-lg bg-white dark:bg-black transition-all duration-200 hover:shadow-md">
                <CardHeader>
                    <CardTitle className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                        <div className="flex flex-row items-center justify-between gap-3">
                            <span className="min-w-0 truncate">
                                {athlete.last_name}, {athlete.first_name}
                            </span>
                            {canEdit ? (
                              <ManageAthleteCard
                                  athleteId={athlete.athlete_id}
                                  icon={<Pencil className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />}
                                  first_name={athlete.first_name}
                                  last_name={athlete.last_name}
                                  phone={athlete.phone}
                                  dob={athlete.dob}
                                  shirt_size={athlete.shirt_size}
                                  gender={athlete.gender}
                              />
                            ) : null}
                        </div>
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                {athlete.phone && (
                    <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                    <span className="text-sm text-zinc-600 dark:text-zinc-400">
                        {athlete.phone ? formatPhoneNumber(String(athlete.phone)) : "N/A"}
                    </span>
                    </div>
                )}
                {athlete.shirt_size && (
                    <div className="flex items-center gap-2">
                    <Shirt className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                    <span className="text-sm text-zinc-600 dark:text-zinc-400">
                        {String(athlete.shirt_size)}
                    </span>
                    </div>
                )}
                {athlete.dob && (
                    <div className="flex items-center gap-2">
                    <Cake className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                    <span className="text-sm text-zinc-600 dark:text-zinc-400">
                        {formatBirthday(String(athlete.dob))}
                    </span>
                    </div>
                )}
                <AthleteAttendance
                    summary={attendance?.byAthlete[String(athlete.athlete_id)]}
                    seasonName={attendance?.seasonName ?? null}
                />
                </CardContent>
            </Card>
        ))}
    </div>
  );
}
