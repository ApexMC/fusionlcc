const actionClassName =
  "inline-flex min-h-11 items-center justify-center rounded-full px-6 py-3 font-bold transition focus-visible:ring-2 focus-visible:ring-purple-400 focus-visible:ring-offset-2 focus-visible:outline-none"

export const pageMessageActionClassNames = {
  primary: `${actionClassName} bg-purple-600 text-white hover:bg-purple-700`,
  secondary: `${actionClassName} border border-zinc-300 text-zinc-800 hover:bg-white dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800`,
}

/** A full-page message with next steps, for missing pages and errors. */
export function PageMessage({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <main className="flex min-h-[60vh] flex-1 flex-col items-center justify-center bg-zinc-100 px-6 py-16 text-center dark:bg-zinc-900">
      <p className="text-sm font-bold tracking-[0.2em] text-purple-600 uppercase dark:text-purple-400">
        {eyebrow}
      </p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
        {title}
      </h1>
      <p className="mt-4 max-w-xl text-zinc-600 dark:text-zinc-400">{description}</p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">{children}</div>
    </main>
  )
}
