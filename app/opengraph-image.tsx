import { ImageResponse } from "next/og"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

export const alt =
  "Limitless Cheer & Gymnastics — cheer, tumbling, and gymnastics in Tell City, Indiana"
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = "image/png"

export default async function Image() {
  const logo = await readFile(
    join(process.cwd(), "public/images/logos/limitless_logo.png")
  )
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background:
            "radial-gradient(circle at 50% 0%, #6b21a8 0%, #2e1065 45%, #171717 100%)",
          color: "white",
        }}
      >
        <img src={logoSrc} width={450} height={238} alt="" />
        <div
          style={{
            marginTop: 24,
            fontSize: 64,
            fontWeight: 700,
            letterSpacing: -1,
          }}
        >
          Limitless Cheer & Gymnastics
        </div>
        <div
          style={{
            marginTop: 16,
            fontSize: 32,
            color: "#e9d5ff",
          }}
        >
          Cheer · Tumbling · Gymnastics — Tell City, Indiana
        </div>
      </div>
    ),
    size
  )
}
