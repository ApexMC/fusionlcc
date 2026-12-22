import { ContactDetails } from "@/components/contact_details";
import ContactForm from "@/components/team/contact_form";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: "Contact Us",
  description:
    "Contact Limitless Cheer & Gymnastics at 218 US Highway 66, Tell City, IN 47586. Send us a question about classes, competitive cheer, or registration.",
  path: "/contact",
});

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-900">
      <section className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="text-3xl text-center font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Contact Us
        </h1>
        <ContactDetails />
        <ContactForm />
      </section>
    </main>
  );
}