import { NextResponse } from "next/server"

import { getAccountSession, getParentForUser } from "@/lib/account/auth"
import { BillingError, getCustomerBillingContext } from "@/lib/account/customer-billing"
import {
  getBillingStatement,
  parseStatementYear,
  statementToCsv,
  statementToHtml,
} from "@/lib/account/billing-statement"

const privateHeaders = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" }

export async function GET(request: Request) {
  try {
    const context = await getCustomerBillingContext()
    const query = new URL(request.url).searchParams
    const year = parseStatementYear(query.get("year"))
    const format = query.get("format") === "csv" ? "csv" : "html"
    const statement = await getBillingStatement(context, year)

    if (format === "csv") {
      return new Response(`﻿${statementToCsv(statement)}`, {
        headers: {
          ...privateHeaders,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="fusion-payment-statement-${year}.csv"`,
        },
      })
    }

    const session = await getAccountSession()
    const parent = await getParentForUser(session?.primaryUserId ?? context.userId)
    const familyName = [parent?.first_name, parent?.last_name].filter(Boolean).join(" ") || "Family account"

    return new Response(statementToHtml(statement, familyName), {
      headers: {
        ...privateHeaders,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
      },
    })
  } catch (error) {
    if (!(error instanceof BillingError)) console.error("Payment statement failed", error)
    return NextResponse.json(
      { error: error instanceof BillingError ? error.message : "The statement could not be created. Please try again." },
      { status: error instanceof BillingError ? error.status : 502, headers: privateHeaders }
    )
  }
}
