import { UnlinkedSubscriptions } from "@/components/account/admin/unlinked_subscriptions"
import { TableSkeleton } from "@/components/account/skeletons"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getUnlinkedSubscriptions } from "@/lib/account/unlinked-subscriptions"

function SectionCard({ busy, children }: { busy?: boolean; children: React.ReactNode }) {
  return (
    <section id="unlinked-subscriptions" className="w-full scroll-mt-36" aria-labelledby="unlinked-subscriptions-title" aria-busy={busy}>
      <Card className="bg-white dark:bg-black">
        <CardHeader>
          <CardTitle id="unlinked-subscriptions-title">Unlinked Subscriptions</CardTitle>
          <CardDescription>
            Running Stripe subscriptions that no enrollment uses, such as ones created in the Stripe Dashboard or left
            over from a canceled enrollment. The family is still charged but cannot see them. Link the ones that pay
            for an enrollment, and cancel the rest.
          </CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </section>
  )
}

/** Subscriptions still charging a family that no enrollment uses. */
export async function UnlinkedSubscriptionsSection() {
  const data = await getUnlinkedSubscriptions().catch((error) => {
    console.error("Unlinked subscriptions could not be loaded", error)
    return null
  })

  return (
    <SectionCard>
      {!data ? (
        <p className="text-sm text-muted-foreground">Unlinked subscriptions could not be loaded. Refresh to try again.</p>
      ) : !data.subscriptions.length ? (
        <p className="text-sm text-muted-foreground">Every running subscription is linked to an enrollment.</p>
      ) : (
        <UnlinkedSubscriptions {...data} />
      )}
    </SectionCard>
  )
}

/** `UnlinkedSubscriptionsSection` while Stripe answers. */
export function UnlinkedSubscriptionsSkeleton() {
  return (
    <SectionCard busy>
      <span role="status" className="sr-only">Loading unlinked subscriptions from Stripe…</span>
      <TableSkeleton
        rows={2}
        mobileRows={1}
        columns={[
          "Customer",
          "Product",
          { label: "Amount", align: "right" },
          "Next Renewal",
          { shape: "control", align: "right" },
        ]}
      />
    </SectionCard>
  )
}
