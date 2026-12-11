import type { Metadata } from "next"
import Link from "next/link"

import { pageMetadata } from "@/lib/site"

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description:
    "How Fusion - Limitless Cheer Co. collects, uses, and protects information about website visitors, families, and athletes, and how to make a privacy request.",
  path: "/privacy-policy",
})

const linkClassName =
  "rounded-sm font-medium text-purple-700 underline underline-offset-4 hover:text-purple-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-purple-500 dark:text-purple-400 dark:hover:text-purple-300"

const policySections = [
  {
    id: "information-we-collect",
    title: "Information we collect",
    content: (
      <>
        <p>
          We collect information you provide directly, information supplied by a
          parent, guardian, or authorized family account, and information generated
          when you use our website and programs. This includes:
        </p>
        <ul className="list-disc space-y-3 pl-6">
          <li>
            <strong>Account and contact information:</strong> names, email
            addresses, phone numbers, mailing addresses, sign-in credentials, and
            family account relationships.
          </li>
          <li>
            <strong>Athlete and program information:</strong> athlete names, dates
            of birth, gender, phone numbers, shirt sizes, class and team selections,
            tryout requests, enrollment status, schedules, attendance, and related
            notes entered by staff.
          </li>
          <li>
            <strong>Contracts and billing records:</strong> electronic signatures,
            contract acknowledgments, payment and subscription status, invoices,
            credits, discounts, and transaction identifiers.
          </li>
          <li>
            <strong>Communications:</strong> your name, email address, subject,
            message, and other information you choose to send through our contact
            form or in correspondence with us. Please do not send passwords,
            payment card numbers, or unnecessary sensitive information through the
            contact form.
          </li>
          <li>
            <strong>Website and device information:</strong> pages visited,
            referring websites, browser and device type, approximate location,
            performance measurements, and technical logs that may include IP
            addresses and request timestamps.
          </li>
          <li>
            <strong>Staff portal information:</strong> staff profiles, roles, and
            time-clock entries when staff use the website for their work.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "how-we-use-information",
    title: "How we use information",
    content: (
      <ul className="list-disc space-y-3 pl-6">
        <li>Create, authenticate, and manage accounts and authorized family access.</li>
        <li>
          Register athletes, arrange tryouts, manage classes and teams, record
          attendance, and administer program agreements.
        </li>
        <li>
          Process payments, manage subscriptions and account credits, and maintain
          billing and business records.
        </li>
        <li>
          Respond to questions and communicate about enrollments, schedules,
          payments, and other service matters.
        </li>
        <li>
          Support staff administration, understand website usage, improve
          performance, troubleshoot problems, and protect accounts against fraud or
          misuse.
        </li>
        <li>Meet legal obligations, enforce agreements, and resolve disputes.</li>
      </ul>
    ),
  },
  {
    id: "how-we-share-information",
    title: "How we share information",
    content: (
      <>
        <p>
          Information is available to staff and coaches according to their roles
          and responsibilities. If you add an authorized family account, that
          person receives access to your family&apos;s account information,
          athletes, enrollments, and billing features. The primary account owner
          can remove authorized family access from the account dashboard.
        </p>
        <p>
          We share information with providers that help operate the website,
          authenticate users, store records, deliver email, process payments, and
          measure website performance. We may also disclose information when
          required by law or legal process, to protect people or our rights, to
          investigate fraud or security incidents, or at your direction. If our
          business is reorganized or transferred, relevant records may be
          transferred as part of that transaction, subject to applicable law.
        </p>
        <p>
          We do not sell personal information or share it for cross-context
          behavioral advertising. We do not use athlete profiles for targeted
          advertising.
        </p>
      </>
    ),
  },
  {
    id: "payments-and-service-providers",
    title: "Payments and service providers",
    content: (
      <>
        <p>
          Stripe processes online payments and manages payment methods. Payment
          card details are submitted directly to Stripe; our website does not
          store full card numbers or card security codes. We receive the billing
          and transaction information needed to administer your account, such as
          customer and subscription identifiers, amounts, and payment status. See
          the{" "}
          <a href="https://stripe.com/privacy" className={linkClassName}>
            Stripe Privacy Policy
          </a>
          .
        </p>
        <p>
          We use service providers for website hosting, secure account access,
          data storage, communications, payment processing, website analytics, and
          performance monitoring. We share information with these providers as
          needed to deliver those services. Information may be processed in the
          United States and other countries where our providers operate; privacy
          laws may differ from those where you live.
        </p>
      </>
    ),
  },
  {
    id: "cookies-analytics-and-maps",
    title: "Cookies, analytics, and embedded maps",
    content: (
      <>
        <p>
          The website uses cookies and similar browser storage to support
          authentication and account sessions. Local storage also remembers your
          theme preference and a temporary registration cooldown. You can clear or
          block cookies and local storage through your browser settings; doing so
          may sign you out or prevent account features from working correctly.
        </p>
        <p>
          We use analytics and performance monitoring services to understand
          website traffic and improve loading speed. These services report pages
          visited, referring websites, approximate location, device and browser
          information, and loading performance. Traffic analytics use aggregated
          measurements without third-party cookies. Performance monitoring
          collects loading and responsiveness measurements without identifying
          individual visitors.
        </p>
        <p>
          Our footer includes an embedded Google Map. When the map loads, your
          browser connects to Google, which may receive your IP address, browser
          information, and other information and may use cookies under the{" "}
          <a href="https://policies.google.com/privacy" className={linkClassName}>
            Google Privacy Policy
          </a>
          . Browser privacy controls may limit third-party content or tracking. We
          do not currently change our website&apos;s behavior in response to
          browser Do Not Track signals.
        </p>
      </>
    ),
  },
  {
    id: "childrens-privacy",
    title: "Children's privacy",
    content: (
      <>
        <p>
          Our programs serve children, and athlete profiles may contain information
          about children under 13. Account registration and online enrollment are
          intended for parents, guardians, and adult participants. A parent or
          guardian should provide and manage a minor athlete&apos;s information;
          children under 13 should not create an account or submit information on
          their own.
        </p>
        <p>
          Parents and guardians can review and update available athlete details in
          their account and contact us to request access, corrections, or deletion
          of their child&apos;s information. If you believe a child has submitted
          personal information directly without appropriate parental involvement,
          please contact us so we can investigate and take appropriate action,
          including removing information where required. We may need to verify
          your identity and authority to act for the child before fulfilling a
          request.
        </p>
      </>
    ),
  },
  {
    id: "retention-and-security",
    title: "Data retention and security",
    content: (
      <>
        <p>
          We retain information for as long as reasonably needed to provide
          programs and account services, maintain contracts and financial records,
          comply with legal obligations, and resolve disputes. Retention depends on
          the type of information, your relationship with us, and applicable
          requirements. When information is no longer needed, we delete or
          deidentify it, subject to applicable recordkeeping requirements and
          backup cycles. Closing an account may not immediately remove records we
          must retain.
        </p>
        <p>
          We use authentication, access controls, and other reasonable safeguards
          designed to protect information. No website, transmission method, or
          storage system can be guaranteed completely secure. Keep your sign-in
          credentials private, grant family access only to people you trust, and
          contact us if you suspect unauthorized account activity.
        </p>
      </>
    ),
  },
  {
    id: "your-choices-and-requests",
    title: "Your choices and privacy requests",
    content: (
      <>
        <p>
          You can update available family contact and athlete information from
          your{" "}
          <Link href="/account" className={linkClassName}>
            account dashboard
          </Link>
          . You can also ask us to review, correct, provide a copy of, or delete
          personal information, or request account closure, using the contact
          details below. Depending on your location and the laws that apply to us,
          you may have additional rights to access or obtain a portable copy of
          data, withdraw consent, or opt out of certain processing.
        </p>
        <p>
          Use the subject &ldquo;Privacy Request&rdquo; and describe your request.
          We may ask for information reasonably necessary to verify your identity
          or authority before releasing or changing records. We will respond
          within the time required by applicable law and explain any limits or
          reasons we cannot fulfill a request. Some records may need to be kept
          for legal, financial, or security reasons, and deleting information
          needed for enrollment may affect our ability to provide services.
        </p>
        <p>
          If we deny a request, you can ask us to review the decision by contacting
          us again with the subject &ldquo;Privacy Appeal.&rdquo; Include the
          original request and why you believe we should reconsider. We will
          review the appeal and communicate the outcome as required by applicable
          law. You may also contact your state&apos;s privacy regulator; Indiana
          residents can contact the{" "}
          <a
            href="https://www.in.gov/attorneygeneral/consumer-protection-division/"
            className={linkClassName}
          >
            Indiana Attorney General&apos;s Consumer Protection Division
          </a>
          . We will not discriminate against you for exercising rights protected
          by applicable privacy law.
        </p>
      </>
    ),
  },
  {
    id: "other-websites",
    title: "Links to other websites",
    content: (
      <p>
        Our website may link to social media and other third-party websites or
        services. Their collection and use of information are governed by their
        own privacy policies. Review those policies before providing information
        or using those services.
      </p>
    ),
  },
  {
    id: "policy-updates",
    title: "Updates to this policy",
    content: (
      <p>
        We may update this policy as our services, practices, or legal requirements
        change. We will post the revised policy here and update the date above. If
        a change requires additional notice or consent under applicable law, we
        will provide that notice or obtain that consent before applying the change
        as required.
      </p>
    ),
  },
  {
    id: "contact-us",
    title: "Contact us",
    content: (
      <>
        <p>
          For questions about this policy or to make a privacy request, use our{" "}
          <Link href="/contact" className={linkClassName}>
            contact form
          </Link>{" "}
          with the subject &ldquo;Privacy Request&rdquo; or write to:
        </p>
        <address className="not-italic">
          Fusion - Limitless Cheer Co.
          <br />
          Attn: Privacy Requests
          <br />
          218 US Highway 66
          <br />
          Tell City, IN 47586
          <br />
          United States
        </address>
      </>
    ),
  },
]

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
      <div className="mx-auto max-w-4xl px-6 py-12 sm:py-16">
        <header className="mb-8">
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl dark:text-zinc-50">
            Privacy Policy
          </h1>
          <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
            Last updated: <time dateTime="2026-11-04">November 4, 2026</time>
          </p>
          <p className="mt-6 leading-7">
            Fusion - Limitless Cheer Co. (&ldquo;we,&rdquo; &ldquo;us,&rdquo; or
            &ldquo;our&rdquo;) operates fusionlcc.com and provides cheerleading and
            gymnastics programs in Tell City, Indiana. This policy explains how
            we collect, use, share, and protect personal information through our
            website, family and staff portals, program registration, billing, and
            related communications.
          </p>
        </header>

        <nav
          aria-label="Privacy policy sections"
          className="festive-card mb-8 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <h2 className="font-semibold text-zinc-900 dark:text-zinc-50">
            On this page
          </h2>
          <ol className="mt-4 grid list-inside list-decimal gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            {policySections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className={linkClassName}>
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <article
          aria-label="Privacy policy details"
          className="festive-card space-y-10 rounded-2xl border border-zinc-200 bg-white p-6 leading-7 shadow-sm sm:p-10 dark:border-zinc-800 dark:bg-zinc-950"
        >
          {policySections.map((section, index) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-heading`}
              className="scroll-mt-28"
            >
              <h2
                id={`${section.id}-heading`}
                className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
              >
                {index + 1}. {section.title}
              </h2>
              <div className="mt-4 space-y-4">{section.content}</div>
            </section>
          ))}
        </article>
      </div>
    </main>
  )
}
