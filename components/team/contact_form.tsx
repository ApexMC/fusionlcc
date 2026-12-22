"use client";

import { useState } from "react";
import Image from "next/image";
import limitlessLogo from "@/public/images/logos/limitless_logo.png";

export default function ContactForm() {
  const [status, setStatus] = useState<
    "idle" | "sending" | "success" | "error"
  >("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(a: React.FormEvent<HTMLFormElement>) {
    a.preventDefault();
    setStatus("sending");
    setMessage("");

    const form = a.currentTarget;
    const formData = new FormData(form);

    const payload = {
      name: String(formData.get("name") || ""),
      email: String(formData.get("email") || ""),
      subject: String(formData.get("subject") || ""),
      message: String(formData.get("message") || ""),
      website: String(formData.get("website") || ""),
    };

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) throw new Error(data?.error || "Failed to send message.");

      setStatus("success");
      setMessage("Thanks! Your message has been sent.");
      form.reset();
    } catch (err: unknown) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  }

  return (
    <form
        onSubmit={onSubmit}
        className="festive-card mt-10 space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <Image
          src={limitlessLogo}
          alt="Contact"
          loading="eager"
          width={125}
          className="h-auto mx-auto"
        />
        <div className="grid gap-5 md:grid-cols-2">
        <div>
            <label htmlFor="contact-name" className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Name
            </label>
            <input
            id="contact-name"
            name="name"
            autoComplete="name"
            maxLength={120}
            required
            className="mt-2 min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base sm:text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-purple-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
            />
        </div>

        <div>
            <label htmlFor="contact-email" className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Email
            </label>
            <input
            id="contact-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className="mt-2 min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base sm:text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-purple-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
            />
        </div>
        </div>

        <div>
        <label htmlFor="contact-subject" className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Subject
        </label>
        <input
            id="contact-subject"
            name="subject"
            maxLength={150}
            required
            className="mt-2 min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base sm:text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-purple-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
        />
        </div>

        <div>
        <label htmlFor="contact-message" className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            Message
        </label>
        <textarea
            id="contact-message"
            name="message"
            maxLength={5000}
            required
            rows={6}
            className="mt-2 w-full resize-none rounded-lg border border-zinc-200 bg-white px-3 py-2 text-base sm:text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-purple-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50"
        />
        </div>

        <div className="hidden" aria-hidden="true">
          <label htmlFor="contact-website">Website</label>
          <input id="contact-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>

        <button
          type="submit"
          disabled={status === "sending"}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-purple-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-purple-600 disabled:opacity-60 dark:text-white dark:hover:bg-purple-700"
          >
          {status === "sending" ? "Sending..." : "Send message"}
        </button>

        {message ? (
        <p
            role={status === "error" ? "alert" : "status"}
            className={`text-sm ${
            status === "success"
                ? "text-emerald-600 dark:text-emerald-400"
                : status === "error"
                ? "text-red-600 dark:text-red-400"
                : "text-zinc-600 dark:text-zinc-400"
            }`}
        >
            {message}
        </p>
        ) : null}
    </form>
  );
}
