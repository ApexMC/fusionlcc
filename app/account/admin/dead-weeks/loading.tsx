import { CalendarOff } from "lucide-react"

import { AccountPageSkeleton } from "@/components/account/page_skeleton"
import { TableCardSkeleton } from "@/components/account/skeletons"

export default function DeadWeeksLoading() {
  return (
    <AccountPageSkeleton
      title="Dead Weeks"
      description="Configure date ranges when regular sessions should pause."
      icon={CalendarOff}
      backHref="/account/admin/sessions"
      backLabel="Sessions"
      className="max-w-5xl"
    >
      <TableCardSkeleton
        title="Dead Week Configuration"
        filters={2}
        rows={4}
        columns={[
          "Start",
          "End",
          "Length",
          { label: "Status", shape: "badge" },
          { label: "Actions", align: "right", shape: "control" },
        ]}
      />
    </AccountPageSkeleton>
  )
}
