"use client"

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"

type RevenueMonth = {
  month: string
  label: string
  collected: number
  refunded: number
  net: number
}

// Categorical slots 1 and 2, validated for color-vision deficiency on both
// surfaces. Orange is under 3:1 on white, so the table below carries values.
const revenueConfig = {
  collected: { label: "Collected", theme: { light: "#257de0", dark: "#338ced" } },
  refunded: { label: "Refunded", theme: { light: "#f47230", dark: "#e76624" } },
} satisfies ChartConfig

function formatMoney(cents: number, currency: string, compact = false) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: compact ? 1 : 2,
  }).format(cents / 100)
}

/** Money families paid each month, and refunds, from Stripe. */
export function CollectedRevenueChart({ months, currency }: { months: RevenueMonth[]; currency: string }) {
  const hasData = months.some((month) => month.collected || month.refunded)

  return (
    <div className="space-y-4">
      {hasData ? (
        <ChartContainer config={revenueConfig} className="h-72 min-h-72 w-full min-w-0">
          <BarChart accessibilityLayer data={months} margin={{ left: 4, right: 4 }} barGap={2}>
            <CartesianGrid vertical={false} strokeOpacity={0.4} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(value: number) => formatMoney(value, currency, true)}
            />
            <ChartTooltip
              cursor={{ fill: "var(--muted)", opacity: 0.5 }}
              content={
                <ChartTooltipContent
                  indicator="dot"
                  formatter={(value, name) => (
                    <div className="flex w-full justify-between gap-4">
                      <span className="text-muted-foreground">
                        {revenueConfig[name as keyof typeof revenueConfig]?.label ?? name}
                      </span>
                      <span className="font-mono font-medium tabular-nums text-foreground">
                        {formatMoney(Number(value), currency)}
                      </span>
                    </div>
                  )}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar dataKey="collected" fill="var(--color-collected)" radius={[4, 4, 0, 0]} maxBarSize={28} />
            <Bar dataKey="refunded" fill="var(--color-refunded)" radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ChartContainer>
      ) : (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          No paid invoices or refunds in the last 12 months.
        </p>
      )}
      <details className="rounded-lg border">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Show as table</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Month</th>
                <th className="px-3 py-2 text-right font-medium">Collected</th>
                <th className="px-3 py-2 text-right font-medium">Refunded</th>
                <th className="px-3 py-2 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {months.map((month) => (
                <tr key={month.month}>
                  <td className="px-3 py-1.5">{month.label}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(month.collected, currency)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(month.refunded, currency)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums font-medium">{formatMoney(month.net, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
