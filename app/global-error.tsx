"use client"

import { useEffect } from "react"

// Shown only when the site's own layout fails, so none of the usual styles or
// components are available here.
const buttonStyle: React.CSSProperties = {
  display: "inline-flex",
  minHeight: 44,
  alignItems: "center",
  padding: "0 24px",
  border: "1px solid #9333ea",
  borderRadius: 999,
  background: "#9333ea",
  color: "#fff",
  font: "inherit",
  fontWeight: 700,
  textDecoration: "none",
  cursor: "pointer",
}

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown
  retry: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: 24,
          boxSizing: "border-box",
          background: "#f4f4f5",
          color: "#18181b",
          fontFamily: "system-ui, sans-serif",
          textAlign: "center",
        }}
      >
        <title>Something went wrong | Limitless Cheer &amp; Gymnastics</title>
        <h1 style={{ margin: 0, fontSize: 32 }}>Something went wrong</h1>
        <p style={{ margin: 0, maxWidth: 480, lineHeight: 1.6 }}>
          The Limitless Cheer &amp; Gymnastics site didn&apos;t load. It&apos;s
          usually temporary, so please try again.
        </p>
        <button type="button" onClick={() => retry()} style={buttonStyle}>
          Try Again
        </button>
      </body>
    </html>
  )
}
