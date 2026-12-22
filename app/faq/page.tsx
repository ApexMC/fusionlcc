import FAQCard from "@/components/faq/faq_card";
import { CircleAlert, Minus } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { jsonLdScript, pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: "Frequently Asked Questions",
  description:
    "Answers about class registration, payments, subscriptions, dress code, weather closures, class placement, and makeup classes at Limitless Cheer & Gymnastics.",
  path: "/faq",
});

type FAQ = {
  question: string;
  /** Plain-text answer, used for structured data. */
  answerText: string;
  /** Rendered answer when it needs links; falls back to answerText. */
  answer?: ReactNode;
  important?: boolean;
};

const faqs: FAQ[] = [
  {
    question: "How do I register for classes?",
    answerText:
      "Registering for classes requires creating an account and adding at least one athlete to your profile. Navigate to the Classes page and click the 'Register' button on the class you want to register for. Complete the registration form and submit. Our staff will review your registration and reach out if any additional information is needed. Once your registration is approved, you will receive a confirmation email with details about the class schedule and next steps.",
  },
  {
    question: "How do I pay for gymnastics classes?",
    important: true,
    answerText:
      "Once an enrollment request has been approved by our staff, you can then begin payment for the enrollment on your account dashboard. Payments for gymnastics classes are now structured as monthly subscriptions. This allows for consistent scheduling and replaces the need for manual monthly invoicing. Your first payment is prorated for the time remaining until your class's next billing date. The full monthly amount then renews on the class's scheduled billing day. Once you've subscribed to your class plan, your enrollment becomes active and your athlete is placed on the roster for the session time you selected.",
    answer: <span>Once an enrollment request has been approved by our staff, you can then begin payment for the enrollment on your <Link className="text-purple-400" href="/account">account dashboard</Link>. Payments for gymnastics classes are now structured as monthly subscriptions. This allows for consistent scheduling and replaces the need for manual monthly invoicing. Your first payment is prorated for the time remaining until your class&apos;s next billing date. The full monthly amount then renews on the class&apos;s scheduled billing day. Once you&apos;ve subscribed to your class plan, your enrollment becomes active and your athlete is placed on the roster for the session time you selected.</span>,
  },
  {
    question: "How do I pay for competitive cheer?",
    important: true,
    answerText:
      "Once a cheer enrollment is approved, navigate to your account dashboard to sign the cheer contract. Once signed you can then select Pay on the enrollment to complete Stripe Checkout. Your first payment includes prorated tuition through the next 1st and a prorated cheer fee through the next 15th. After that, the full monthly tuition renews on the 1st and the full monthly cheer fee renews on the 15th.",
    answer: <span>Once a cheer enrollment is approved, navigate to your <Link className="text-purple-400" href="/account">account dashboard</Link> to sign the cheer contract. Once signed you can then select Pay on the enrollment to complete Stripe Checkout. Your first payment includes prorated tuition through the next 1st and a prorated cheer fee through the next 15th. After that, the full monthly tuition renews on the 1st and the full monthly cheer fee renews on the 15th.</span>,
  },
  {
    question: "How do I manage my subscriptions?",
    important: true,
    answerText:
      "You can manage your subscriptions on the Billing page of your account. From there, you can cancel active subscriptions, view invoices, and update saved payment methods.",
    answer: <span>You can manage your subscriptions on the <Link className="text-purple-400" href="/account/billing">Billing page</Link> of your account. From there, you can cancel active subscriptions, view invoices, and update saved payment methods.</span>,
  },
  {
    question: "Is there a dress code for athletes?",
    answerText:
      "Athletes are encouraged to wear athletic attire for their classes. Shorts and a t-shirt or leotard are recommended. Please avoid wearing denim and remove all jewelry before class.",
  },
  {
    question: "What is your inclement weather policy?",
    answerText:
      "In the event of inclement weather, classes at Limitless Cheer and Gymnastics will be cancelled if Tell City Schools cancel their classes due to weather.",
  },
  {
    question: "What class should I enroll my child in?",
    answerText:
      "While our coaching staff will assess every athlete for proper placement, we recommend enrolling your child in a class that matches their current skill level and age group. If you're unsure which class is best, please contact us directly for personalized recommendations based on your child's abilities and interests.",
  },
  {
    question: "What if my child misses a class?",
    answerText:
      "If your child misses a class for any reason, they are welcome to attend any make-up class at their level at any time in the current schedule. If you know your child will miss a class in advance, please report the absence from the Schedule page of your account as soon as possible: tap the class, then report the absence. We can then help you find the next available make-up class.",
    answer: <span>If your child misses a class for any reason, they are welcome to attend any make-up class at their level at any time in the current schedule. If you know your child will miss a class in advance, please report the absence from the <Link className="text-purple-400" href="/account/calendar">Schedule page</Link> of your account as soon as possible: tap the class, then report the absence. We can then help you find the next available make-up class.</span>,
  },
];

const structuredData = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map(({ question, answerText }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answerText },
  })),
};

export default function FAQ() {
  return (
    <div className="flex flex-col flex-1 items-center justify-start bg-zinc-100 dark:bg-zinc-900 font-sans">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdScript(structuredData)}
      />
      <main className="flex flex-1 min-h-[50vh] w-full max-w-3xl flex-col items-center py-16 px-4 justify-center bg-zinc-100 dark:bg-zinc-900">
        <h1 className="text-4xl font-bold text-zinc-800 dark:text-zinc-200 mb-8 text-center">
          Frequently Asked Questions
        </h1>
        {faqs.map(({ question, answerText, answer, important }) => (
          <FAQCard
            key={question}
            icon={
              important ? (
                <CircleAlert className="w-5 h-5 text-yellow-500 dark:text-yellow-500" />
              ) : (
                <Minus className="w-5 h-5 text-black dark:text-white" />
              )
            }
            question={question}
            answer={answer ?? answerText}
          />
        ))}
      </main>
    </div>
  );
}
