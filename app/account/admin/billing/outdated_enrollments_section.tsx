import { OutdatedEnrollments } from "@/components/account/admin/outdated_enrollments"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { getOutdatedEnrollments } from "@/lib/account/outdated-enrollments"

function SectionCard({ busy, children }: { busy?: boolean; children: React.ReactNode }) {
  return (
    <section id="outdated-enrollments" className="w-full scroll-mt-36" aria-labelledby="outdated-enrollments-title" aria-busy={busy}>
      <Card className="bg-white dark:bg-black">
        <CardHeader>
          <CardTitle id="outdated-enrollments-title">Out of Date With Stripe</CardTitle>
          <CardDescription>
            Enrollments that missed a billing change in Stripe, such as a cancellation. Update each one to match.
          </CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </section>
  )
}

/** Enrollments whose saved billing does not match Stripe. */
export async function OutdatedEnrollmentsSection() {
  const enrollments = await getOutdatedEnrollments().catch((error) => {
    console.error("Outdated enrollments could not be loaded", error)
    return null
  })

  return (
    <SectionCard>
      {!enrollments ? (
        <p className="text-sm text-muted-foreground">Enrollments could not be compared with Stripe. Refresh to try again.</p>
      ) : !enrollments.length ? (
        <p className="text-sm text-muted-foreground">Every enrollment matches Stripe.</p>
      ) : (
        <OutdatedEnrollments enrollments={enrollments} />
      )}
    </SectionCard>
  )
}

/** `OutdatedEnrollmentsSection` while Stripe answers. */
export function OutdatedEnrollmentsSkeleton() {
  return (
    <SectionCard busy>
      <span role="status" className="sr-only">Comparing enrollments with Stripe…</span>
      <Skeleton className="h-5 w-56" />
    </SectionCard>
  )
}
