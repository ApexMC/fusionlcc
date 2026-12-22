"use client"

import * as React from "react"

// The snow on every card deepens a little at a time after the site loads, and
// then stays. limitmas.css draws it from --snow-depth, which starts there at
// START_DEPTH.
//
// This is a timer rather than a CSS animation on purpose. An animation of
// --snow-depth restyles and repaints every card on every frame, even with
// steps(), which made scrolling choppy. This repaints them once per step.
const START_DEPTH = 0.55
const STEPS = 40
const STEP_MS = 1_875

export function SnowBuildup() {
  React.useEffect(() => {
    const root = document.documentElement
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    let step = 0
    let timer = 0

    function show() {
      const depth = START_DEPTH + (1 - START_DEPTH) * (step / STEPS)
      root.style.setProperty("--snow-depth", depth.toFixed(3))
    }

    function stop() {
      window.clearInterval(timer)
      root.style.removeProperty("--snow-depth")
    }

    function update() {
      stop()
      // limitmas.css shows the full depth for reduced motion.
      if (reducedMotion.matches) return

      show()
      if (step >= STEPS) return
      timer = window.setInterval(() => {
        step += 1
        show()
        if (step >= STEPS) window.clearInterval(timer)
      }, STEP_MS)
    }

    update()
    reducedMotion.addEventListener("change", update)

    return () => {
      reducedMotion.removeEventListener("change", update)
      stop()
    }
  }, [])

  return null
}
