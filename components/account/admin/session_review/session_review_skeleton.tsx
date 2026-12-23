import { FilterFieldsSkeleton, TableSkeleton } from "@/components/account/skeletons"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

/** `ClassSessionReview` / `CheerSessionReview` before their sessions load. */
export function SessionReviewSkeleton({ program }: { program: "class" | "cheer" }) {
  const programLabel = program === "cheer" ? "Team" : "Class"

  return (
    <Card className="w-full bg-white dark:bg-black">
      <CardHeader>
        <CardTitle>{program === "cheer" ? "Cheer Practice Sessions" : "Class Sessions"}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-4">
          <FilterFieldsSkeleton
            collapseOnMobile
            labels={["Search", "From Date", "To Date", programLabel, "Schedule", "Status", "Attendance", "Sort By"]}
          />
        </div>
        <TableSkeleton
          tableFrom="lg"
          rows={program === "cheer" ? 4 : 6}
          columns={[
            "Session",
            programLabel,
            "Schedule",
            { label: "Status", shape: "badge" },
            "Expected",
            { label: "Attendance", align: "right", shape: "badge" },
          ]}
        />
      </CardContent>
    </Card>
  )
}
