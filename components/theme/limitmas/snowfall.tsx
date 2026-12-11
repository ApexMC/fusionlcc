"use client"

import * as React from "react"

// Matches the cards that limitmas.css gives a snow cap.
const CARD_SELECTOR = '.festive-card, [data-slot="card"]'
const CARD_REFRESH_MS = 1_000
// About how far the snow on a card rises above its top edge.
const SNOW_SURFACE_PX = 7
const PIXELS_PER_FLAKE = 22_000
const MAX_FLAKES = 70

type Flake = {
  x: number
  y: number
  radius: number
  speed: number
  opacity: number
  sway: number
  phase: number
}

function createFlake(width: number, y: number): Flake {
  // Small flakes are further away: slower and fainter.
  const depth = Math.random()

  return {
    x: Math.random() * width,
    y,
    radius: 0.9 + depth * 1.9,
    speed: 16 + depth * 26,
    opacity: 0.35 + depth * 0.45,
    sway: 6 + Math.random() * 12,
    phase: Math.random() * Math.PI * 2,
  }
}

// Snow drifts down between the cards and lands on top of them. Flakes are never
// drawn over a card, so they stay out of the way of text and forms.
function startSnowfall(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d")
  if (!context) return () => {}

  let width = 0
  let height = 0
  let flakes: Flake[] = []
  let cards: Element[] = []
  let cardsReadAt = -Infinity
  let previousTime = performance.now()
  let frame = 0

  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = width * scale
    canvas.height = height * scale
    context!.setTransform(scale, 0, 0, scale, 0, 0)

    const count = Math.min(
      MAX_FLAKES,
      Math.round((width * height) / PIXELS_PER_FLAKE)
    )
    flakes = Array.from(
      { length: count },
      (_, index) => flakes[index] ?? createFlake(width, Math.random() * height)
    )
  }

  function draw(time: number) {
    // Capped so flakes do not jump after the tab was in the background.
    const elapsed = Math.min(time - previousTime, 50) / 1_000
    previousTime = time

    if (time - cardsReadAt > CARD_REFRESH_MS) {
      cards = Array.from(document.querySelectorAll(CARD_SELECTOR))
      cardsReadAt = time
    }

    const cardRects = cards
      .map((card) => card.getBoundingClientRect())
      .filter((rect) => rect.width && rect.bottom > 0 && rect.top < height)

    context!.clearRect(0, 0, width, height)
    context!.fillStyle = "#fff"

    flakes.forEach((flake, index) => {
      flake.y += flake.speed * elapsed
      flake.phase += elapsed
      const x = flake.x + Math.sin(flake.phase) * flake.sway

      const landed = cardRects.some(
        (rect) =>
          x > rect.left &&
          x < rect.right &&
          flake.y > rect.top - SNOW_SURFACE_PX &&
          flake.y < rect.bottom
      )

      if (landed || flake.y > height + flake.radius) {
        flakes[index] = createFlake(width, -5 - Math.random() * 40)
        return
      }

      context!.globalAlpha = flake.opacity
      context!.beginPath()
      context!.arc(x, flake.y, flake.radius, 0, Math.PI * 2)
      context!.fill()
    })

    frame = window.requestAnimationFrame(draw)
  }

  resize()
  window.addEventListener("resize", resize)
  frame = window.requestAnimationFrame(draw)

  return () => {
    window.removeEventListener("resize", resize)
    window.cancelAnimationFrame(frame)
    context.clearRect(0, 0, width, height)
  }
}

export default function Snowfall() {
  const canvasRef = React.useRef<HTMLCanvasElement>(null)

  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    let stop = () => {}

    function update() {
      stop()
      stop = reducedMotion.matches ? () => {} : startSnowfall(canvas!)
    }

    update()
    reducedMotion.addEventListener("change", update)

    return () => {
      reducedMotion.removeEventListener("change", update)
      stop()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 size-full print:hidden"
    />
  )
}
