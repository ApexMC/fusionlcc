import { Mail, MapPin, Phone } from "lucide-react"

import {
  BUSINESS_ADDRESS,
  BUSINESS_EMAIL,
  BUSINESS_MAP_URL,
  BUSINESS_PHONE,
} from "@/lib/site"

const { streetAddress, addressLocality, addressRegion, postalCode } = BUSINESS_ADDRESS

const contactMethods = [
  BUSINESS_PHONE
    ? {
        label: "Call us",
        value: BUSINESS_PHONE,
        href: `tel:${BUSINESS_PHONE.replace(/[^0-9+]/g, "")}`,
        icon: Phone,
      }
    : null,
  BUSINESS_EMAIL
    ? {
        label: "Email us",
        value: BUSINESS_EMAIL,
        href: `mailto:${BUSINESS_EMAIL}`,
        icon: Mail,
      }
    : null,
  {
    label: "Get directions",
    value: `${streetAddress}, ${addressLocality}, ${addressRegion} ${postalCode}`,
    href: BUSINESS_MAP_URL,
    icon: MapPin,
  },
].filter((method) => method !== null)

/** Tappable ways to reach the gym. Phone and email appear once set in lib/site. */
export function ContactDetails() {
  return (
    <ul className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      {contactMethods.map(({ label, value, href, icon: Icon }) => {
        const opensNewTab = href.startsWith("https:")

        return (
          <li key={label} className="flex-1 sm:min-w-56">
            <a
              href={href}
              target={opensNewTab ? "_blank" : undefined}
              rel={opensNewTab ? "noopener noreferrer" : undefined}
              className="flex h-full min-h-16 items-center gap-3 rounded-xl border border-zinc-200 bg-white p-4 text-sm shadow-sm transition hover:border-purple-400 focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-purple-500"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-purple-100 text-purple-600 dark:bg-purple-500/15 dark:text-purple-300">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-zinc-900 dark:text-zinc-50">
                  {label}
                </span>
                <span className="block break-words text-zinc-600 dark:text-zinc-400">
                  {value}
                </span>
              </span>
            </a>
          </li>
        )
      })}
    </ul>
  )
}
