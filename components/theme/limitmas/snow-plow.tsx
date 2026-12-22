"use client"

import * as React from "react"

// Every so often a little plow drives along the top of one card, clears the snow
// behind it and pushes the pile off the far edge. The cleared stretch is the
// first mask layer of the card's ::before in limitmas.css, steered by --plow-*
// properties set on the card. Afterwards the snow there builds back up.

// Matches the cards that limitmas.css gives a snow cap.
const CARD_SELECTOR = '.festive-card, [data-slot="card"]'
// Clear of the sticky navbar (80px tall), with room for the plow above the card.
const MIN_CARD_TOP = 124
const MIN_CARD_WIDTH = 180
const FIRST_PLOW_MS: Range = [6_000, 12_000]
const BETWEEN_PLOWS_MS: Range = [25_000, 45_000]
const RETRY_MS: Range = [5_000, 5_000]
const REGROW_MS = 30_000
// Half a pixel of snow at a time.
const REGROW_STEPS = 34

// The drawing faces right: 50x32, wheels resting on y=31, blade front at x=49.
const PLOW_WIDTH = 50
const PLOW_GROUND = 31
const BLADE_FRONT = 49
const EXHAUST = { x: 15.4, y: 7.6 }
const PILE_WIDTH = 24
const PILE_HEIGHT = 15
// Card coordinates: y=0 is the card's top edge. The wheels sink 1px into the
// packed snow the plow leaves.
const GROUND_Y = 1
// The card's ::before, which holds the snow, starts 4px left of and 18px above
// the card. The plow clears its snow down to 1px above the card's edge.
const SNOW_OVERHANG_X = 4
const CLEARED_FLOOR = 17
const GRAVITY = 900

const ENTER_S = 0.6
const READY_S = 0.5
const PAUSE_S = 1
const REVERSE_S = 0.9
const EXIT_S = 0.5

type Range = [number, number]
type Phase = "enter" | "ready" | "plow" | "pause" | "reverse" | "exit"

type Parts = {
  root: HTMLDivElement
  stage: HTMLDivElement
  puffs: HTMLDivElement
  plow: HTMLDivElement
  body: SVGGElement
  wheels: SVGGElement[]
  pile: HTMLDivElement
  bits: HTMLDivElement
}

// A clump of snow. u is its distance from the edge the plow started at.
type Bit = {
  element: HTMLDivElement
  u: number
  y: number
  vu: number
  vy: number
  radius: number
  angle: number
  spin: number
  // Clumps tossed ahead melt into the snow at this height; the rest fall off.
  settleY: number | null
  meltedAt: number | null
  age: number
}

const PLOW_PROPERTIES = ["--plow-x", "--plow-a", "--plow-b", "--plow-floor"]

const random = (min: number, max: number) => min + Math.random() * (max - min)
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))
const easeOutBack = (t: number) =>
  1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2
const easeInOut = (t: number) => t * t * (3 - 2 * t)

function clearCard(card: HTMLElement) {
  PLOW_PROPERTIES.forEach((name) => card.style.removeProperty(name))
}

// The plow is drawn in page coordinates, so it scrolls with the page as part of
// it. A card that scrolls inside its own box or is pinned in place (fixed or
// sticky) would leave it behind, so those are skipped.
function movesWithPage(card: HTMLElement) {
  for (
    let element: HTMLElement | null = card;
    element && element !== document.body;
    element = element.parentElement
  ) {
    const style = getComputedStyle(element)
    if (style.position === "fixed" || style.position === "sticky") return false
    if (
      element !== card &&
      /auto|scroll/.test(style.overflowX + style.overflowY)
    ) {
      return false
    }
  }
  return true
}

// A snowy card that is on screen, wide enough to drive along, and not covered.
function pickCard(skip: Map<HTMLElement, number>, previous: Element | null) {
  const cards = document.querySelectorAll<HTMLElement>(CARD_SELECTOR)
  const candidates = Array.from(cards).filter((card) => {
    if (skip.has(card)) return false
    const rect = card.getBoundingClientRect()

    return (
      rect.width >= MIN_CARD_WIDTH &&
      rect.left >= 0 &&
      rect.right <= window.innerWidth &&
      rect.top >= MIN_CARD_TOP &&
      rect.top <= window.innerHeight - 40 &&
      // Lower cards in a stack have no snow.
      getComputedStyle(card, "::before").backgroundImage.includes("snow-cap") &&
      movesWithPage(card) &&
      // Nothing, such as a dialog, is over the card's top edge.
      [0.15, 0.5, 0.85].every((at) => {
        const hit = document.elementFromPoint(
          rect.left + rect.width * at,
          rect.top + 3
        )
        return hit !== null && card.contains(hit)
      })
    )
  })

  const fresh = candidates.filter((card) => card !== previous)
  const pool = fresh.length ? fresh : candidates
  return pool[Math.floor(Math.random() * pool.length)] ?? null
}

// Drives one plow across one card. Calls onEnd when it is done or the card goes
// away; the returned function stops it early without calling onEnd.
function runPlow(
  card: HTMLElement,
  parts: Parts,
  onEnd: (completed: boolean) => void
) {
  const { root, stage, puffs, plow, body, wheels, pile, bits: bitLayer } =
    parts
  const direction = Math.random() < 0.5 ? 1 : -1
  const style = getComputedStyle(card)
  const radiusOf = (value: string) => Math.min(24, parseFloat(value) || 0)
  const [startRadius, endRadius] = (
    direction > 0
      ? [style.borderTopLeftRadius, style.borderTopRightRadius]
      : [style.borderTopRightRadius, style.borderTopLeftRadius]
  ).map(radiusOf)

  let width = card.getBoundingClientRect().width
  const speed = clamp(width / 9, 40, 75)

  // Distances along the card from the start edge. plowU is the plow's back.
  let plowU = Math.max(startRadius - 9, -2)
  let clearU = plowU + BLADE_FRONT - 2
  let reverseFrom = 0
  let traveled = 0
  let pileSize = 0
  let shed = 0
  const bits: Bit[] = []

  let phase: Phase = "enter"
  let phaseTime = 0
  let puffIn = 0.3
  let spillIn = 0.6
  let previousTime = performance.now()
  let frame = 0
  let ended = false
  let shownClearX = ""
  let shownOffset = ""

  const toX = (u: number) => (direction > 0 ? u : width - u)
  const pileBack = () => plowU + BLADE_FRONT - 3
  // Snow pushed past this point on the far corner goes over the edge.
  const edgeU = () => width - endRadius * 0.45
  const stopFront = () => edgeU() - 5

  function setPhase(next: Phase) {
    phase = next
    phaseTime = 0
  }

  // The card's top edge, curving down over the far corner.
  function surfaceAt(u: number) {
    const cornerStart = width - endRadius
    if (u <= cornerStart) return 0
    if (u >= width) return Infinity
    const along = u - cornerStart
    return endRadius - Math.sqrt(endRadius * endRadius - along * along)
  }

  function addBit(
    u: number,
    y: number,
    vu: number,
    vy: number,
    radius: number,
    settleY: number | null = null
  ) {
    const element = document.createElement("div")
    element.className = "limitmas-plow-bit"
    element.style.width = element.style.height = `${radius * 2}px`
    bitLayer.append(element)
    bits.push({
      element,
      u,
      y,
      vu,
      vy,
      radius,
      angle: random(0, 360),
      spin: random(-400, 400),
      settleY,
      meltedAt: null,
      age: 0,
    })
  }

  function animateOnce(
    layer: HTMLDivElement,
    className: string,
    keyframes: Keyframe[],
    duration: number
  ) {
    const element = document.createElement("div")
    element.className = className
    layer.append(element)
    element.animate(keyframes, { duration, easing: "ease-out" }).onfinish = () =>
      element.remove()
  }

  function puff(drop: number) {
    const plowX = direction > 0 ? plowU : width - plowU - PLOW_WIDTH
    const x =
      plowX + (direction > 0 ? EXHAUST.x : PLOW_WIDTH - EXHAUST.x) - 3
    const y = GROUND_Y - PLOW_GROUND + EXHAUST.y + drop - 3
    animateOnce(
      puffs,
      "limitmas-plow-puff",
      [
        { transform: `translate(${x}px, ${y}px) scale(0.5)`, opacity: 1 },
        {
          transform: `translate(${x - direction * 7}px, ${y - 12}px) scale(2)`,
          opacity: 0,
        },
      ],
      1_100
    )
  }

  // A clump tossed off the top of the pile into the snow ahead.
  function spill() {
    addBit(
      pileBack() + PILE_WIDTH * pileSize * random(0.5, 0.8),
      GROUND_Y - PILE_HEIGHT * pileSize * random(0.6, 0.9),
      speed + random(10, 35),
      random(-45, -15),
      random(0.9, 1.7),
      -random(3, 6)
    )
  }

  // The front of the pile crumbles over the corner as the plow nears it.
  function shedOverEdge() {
    const front = pileBack() + PILE_WIDTH * pileSize
    if (front <= edgeU()) return

    const fitted = Math.max(0.3, (edgeU() - pileBack()) / PILE_WIDTH)
    shed += Math.max(0, pileSize - fitted)
    pileSize = Math.min(pileSize, fitted)
    while (shed > 0.06) {
      shed -= 0.06
      addBit(
        edgeU() - random(0, 3),
        GROUND_Y - random(2, Math.max(2.5, PILE_HEIGHT * pileSize)),
        speed + random(5, 40),
        random(-25, 5),
        random(1.3, 2.8)
      )
    }
  }

  // The last push: the pile and the snow on the corner go over the edge.
  function dump() {
    const back = pileBack()
    const count = Math.round(5 + pileSize * 9)
    for (let i = 0; i < count; i++) {
      addBit(
        back + random(2, Math.max(3, PILE_WIDTH * pileSize)),
        GROUND_Y - random(1.5, Math.max(2, PILE_HEIGHT * pileSize)),
        random(25, 75),
        random(-40, 0),
        random(1.3, 3.2)
      )
    }
    for (let i = 0; i < 5; i++) {
      addBit(
        width - random(-2, endRadius + 2),
        random(-7, 1),
        random(20, 60),
        random(-30, 0),
        random(1.1, 2.4)
      )
    }

    const x = toX(width + 3) - 13
    animateOnce(
      bitLayer,
      "limitmas-plow-poof",
      [
        { transform: `translate(${x}px, -13px) scale(0.4)`, opacity: 0.9 },
        {
          transform: `translate(${x + direction * 6}px, -3px) scale(1.6)`,
          opacity: 0,
        },
      ],
      700
    )

    pileSize = 0
    clearU = width + 10
  }

  function updateBits(dt: number) {
    for (let index = bits.length - 1; index >= 0; index--) {
      const bit = bits[index]
      bit.age += dt

      if (bit.meltedAt === null) {
        bit.vy += GRAVITY * dt
        bit.u += bit.vu * dt
        bit.y += bit.vy * dt
        bit.angle += bit.spin * dt
        if (bit.settleY !== null && bit.u > width - endRadius) bit.settleY = null

        if (bit.settleY !== null) {
          if (bit.vy > 0 && bit.y >= bit.settleY) {
            bit.y = bit.settleY
            bit.meltedAt = bit.age
          }
        } else {
          const surface = surfaceAt(bit.u) - bit.radius
          if (bit.y > surface) {
            // Sliding: slowing on the flat, speeding up down the corner.
            bit.y = surface
            bit.vy = 0
            bit.vu =
              bit.u > width - endRadius
                ? bit.vu + 250 * dt
                : Math.max(18, bit.vu * (1 - 1.5 * dt))
          }
        }
      }

      const opacity =
        bit.meltedAt === null
          ? 1 - (bit.y - 30) / 60
          : 1 - (bit.age - bit.meltedAt) / 0.35
      if (opacity <= 0 || bit.age > 3) {
        bit.element.remove()
        bits.splice(index, 1)
        continue
      }

      bit.element.style.opacity = String(Math.min(1, opacity))
      bit.element.style.transform = `translate(${toX(bit.u) - bit.radius}px, ${
        bit.y - bit.radius
      }px) rotate(${bit.angle * direction}deg)`
    }
  }

  function render(
    rect: DOMRect,
    opacity: number,
    drop: number,
    moving: boolean,
    time: number
  ) {
    // The card's place on the page. Both rects are read in the same frame, so
    // scrolling does not change it: only the card moving on the page does.
    const origin = root.getBoundingClientRect()
    const offset = `translate3d(${rect.left - origin.left}px, ${
      rect.top - origin.top
    }px, 0)`
    if (offset !== shownOffset) {
      stage.style.transform = offset
      shownOffset = offset
    }

    const plowX = direction > 0 ? plowU : width - plowU - PLOW_WIDTH
    plow.style.opacity = String(opacity)
    plow.style.transform = `translate3d(${plowX}px, ${
      GROUND_Y - PLOW_GROUND + drop
    }px, 0) scaleX(${direction})`

    // The wheels roll with the distance; the body rocks a little on its springs.
    const wheelAngle = (traveled / 4) * (180 / Math.PI)
    wheels.forEach((wheel) => {
      wheel.style.transform = `rotate(${wheelAngle}deg)`
    })
    const bob = moving
      ? Math.sin(traveled * 1.1) * 0.4
      : Math.sin(time / 16) * 0.25
    body.style.transform = `translateY(${bob}px)`

    pile.style.visibility = pileSize > 0.02 ? "visible" : "hidden"
    pile.style.transform = `translate3d(${toX(pileBack())}px, ${
      GROUND_Y - PILE_HEIGHT
    }px, 0) scale(${direction * pileSize}, ${pileSize})`

    const clearX = `${(toX(clearU) + SNOW_OVERHANG_X).toFixed(1)}px`
    if (clearX !== shownClearX) {
      card.style.setProperty("--plow-x", clearX)
      shownClearX = clearX
    }
  }

  function finish(completed: boolean, notify: boolean) {
    if (ended) return
    ended = true
    window.cancelAnimationFrame(frame)
    puffs.replaceChildren()
    bitLayer.replaceChildren()
    pile.style.visibility = "hidden"
    root.style.visibility = ""
    if (!completed) clearCard(card)
    if (notify) onEnd(completed)
  }

  function step(time: number) {
    // Capped so nothing jumps after the tab was in the background.
    const dt = Math.min(time - previousTime, 50) / 1_000
    previousTime = time
    const rect = card.getBoundingClientRect()
    if (!card.isConnected || !rect.width) return finish(false, true)

    width = rect.width
    phaseTime += dt
    let opacity = 1
    let drop = 0
    let moving = false

    if (phase === "enter") {
      // Lands with a little bounce, packing down the snow under and behind it.
      const t = Math.min(phaseTime / ENTER_S, 1)
      opacity = Math.min(1, t * 2)
      drop = -10 * (1 - easeOutBack(t))
      card.style.setProperty("--plow-floor", `${(CLEARED_FLOOR * t).toFixed(1)}px`)
      if (t === 1) setPhase("ready")
    } else if (phase === "ready") {
      if (phaseTime >= READY_S) setPhase("plow")
    } else if (phase === "plow") {
      // Pulls away gently and slows a little as the pile grows.
      const distance =
        speed * Math.min(1, phaseTime / 0.6) * (1 - 0.2 * pileSize) * dt
      plowU += distance
      traveled += distance
      moving = true
      pileSize = Math.min(1, pileSize + distance / 140)

      if (plowU + BLADE_FRONT >= stopFront()) {
        plowU = stopFront() - BLADE_FRONT
        dump()
        setPhase("pause")
      } else {
        clearU = plowU + BLADE_FRONT - 2
        shedOverEdge()
        spillIn -= dt
        if (spillIn <= 0 && pileSize > 0.4) {
          spill()
          spillIn = random(0.35, 0.8)
        }
      }
    } else if (phase === "pause") {
      if (phaseTime >= PAUSE_S) {
        reverseFrom = plowU
        setPhase("reverse")
      }
    } else if (phase === "reverse") {
      const t = Math.min(phaseTime / REVERSE_S, 1)
      const next = reverseFrom - 16 * easeInOut(t)
      traveled += next - plowU
      plowU = next
      moving = true
      if (t === 1) setPhase("exit")
    } else {
      const t = Math.min(phaseTime / EXIT_S, 1)
      opacity = 1 - t
      if (t === 1) return finish(true, true)
    }

    puffIn -= dt
    if (puffIn <= 0 && phase !== "exit") {
      puff(drop)
      puffIn = moving ? 0.3 : 0.55
    }

    updateBits(dt)
    render(rect, opacity, drop, moving, time)
    frame = window.requestAnimationFrame(step)
  }

  card.style.setProperty("--plow-a", direction > 0 ? "270deg" : "0deg")
  card.style.setProperty("--plow-b", direction > 0 ? "360deg" : "90deg")
  card.style.setProperty("--plow-floor", "0px")
  render(card.getBoundingClientRect(), 0, 0, false, previousTime)
  root.style.visibility = "visible"
  frame = window.requestAnimationFrame(step)

  return () => finish(false, false)
}

// One plow at a time, on a different card each time where there is a choice.
function startPlows(parts: Parts) {
  // Cards whose snow is building back up, with the timer doing it.
  const regrowing = new Map<HTMLElement, number>()
  let previousCard: Element | null = null
  let stopPlow: (() => void) | null = null
  let timer = 0

  function schedule([min, max]: Range) {
    timer = window.setTimeout(tryPlow, random(min, max))
  }

  function tryPlow() {
    const card = document.hidden ? null : pickCard(regrowing, previousCard)
    if (!card) return schedule(RETRY_MS)

    previousCard = card
    stopPlow = runPlow(card, parts, (completed) => {
      stopPlow = null
      if (completed) regrow(card)
      schedule(BETWEEN_PLOWS_MS)
    })
  }

  // Fresh snow builds up again on the cleared stretch. On a timer because an
  // animation would restyle and repaint the card on every frame.
  function regrow(card: HTMLElement) {
    let step = 0
    const interval = window.setInterval(() => {
      step += 1
      if (step < REGROW_STEPS) {
        const floor = CLEARED_FLOOR * (1 - step / REGROW_STEPS)
        card.style.setProperty("--plow-floor", `${floor.toFixed(1)}px`)
        return
      }

      window.clearInterval(interval)
      clearCard(card)
      regrowing.delete(card)
    }, REGROW_MS / REGROW_STEPS)
    regrowing.set(card, interval)
  }

  schedule(FIRST_PLOW_MS)

  return () => {
    window.clearTimeout(timer)
    stopPlow?.()
    regrowing.forEach((interval, card) => {
      window.clearInterval(interval)
      clearCard(card)
    })
    regrowing.clear()
  }
}

export default function SnowPlow() {
  const rootRef = React.useRef<HTMLDivElement>(null)
  const stageRef = React.useRef<HTMLDivElement>(null)
  const puffsRef = React.useRef<HTMLDivElement>(null)
  const plowRef = React.useRef<HTMLDivElement>(null)
  const bodyRef = React.useRef<SVGGElement>(null)
  const rearWheelRef = React.useRef<SVGGElement>(null)
  const frontWheelRef = React.useRef<SVGGElement>(null)
  const pileRef = React.useRef<HTMLDivElement>(null)
  const bitsRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    const root = rootRef.current
    const stage = stageRef.current
    const puffs = puffsRef.current
    const plow = plowRef.current
    const body = bodyRef.current
    const rearWheel = rearWheelRef.current
    const frontWheel = frontWheelRef.current
    const pile = pileRef.current
    const bits = bitsRef.current
    if (
      !root ||
      !stage ||
      !puffs ||
      !plow ||
      !body ||
      !rearWheel ||
      !frontWheel ||
      !pile ||
      !bits
    ) {
      return
    }

    const parts = {
      root,
      stage,
      puffs,
      plow,
      body,
      wheels: [rearWheel, frontWheel],
      pile,
      bits,
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    let stop = () => {}

    function update() {
      stop()
      stop = reducedMotion.matches ? () => {} : startPlows(parts)
    }

    update()
    reducedMotion.addEventListener("change", update)

    return () => {
      reducedMotion.removeEventListener("change", update)
      stop()
    }
  }, [])

  // Pinned to the top of the page rather than the screen, so the browser scrolls
  // the plow along with its card instead of it catching up a frame later. As wide
  // as the page and clipped there, so snow falling past a card at the edge of the
  // screen cannot make the page scroll sideways.
  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="pointer-events-none invisible absolute top-0 left-0 z-40 h-0 w-full overflow-x-clip print:hidden"
    >
      <div ref={stageRef} className="absolute top-0 left-0">
        <div ref={puffsRef} />
        <div ref={plowRef} className="absolute top-0 left-0 h-8 w-[50px]">
          <PlowDrawing
            bodyRef={bodyRef}
            rearWheelRef={rearWheelRef}
            frontWheelRef={frontWheelRef}
          />
        </div>
        <div
          ref={pileRef}
          className="invisible absolute top-0 left-0 h-[15px] w-6 origin-bottom-left"
        >
          <PileDrawing />
        </div>
        <div ref={bitsRef} />
      </div>
    </div>
  )
}

function Wheel({ ref }: { ref: React.Ref<SVGGElement> }) {
  return (
    <g ref={ref} className="limitmas-plow-wheel">
      <circle r="4" fill="#1d1f24" />
      <circle r="2.1" fill="#b9c0c9" />
      <path d="M-1.5 0H1.5M0-1.5V1.5" stroke="#6b7280" strokeWidth=".75" />
    </g>
  )
}

// A red plow truck with a Christmas tree in its bed, facing right.
function PlowDrawing({
  bodyRef,
  rearWheelRef,
  frontWheelRef,
}: {
  bodyRef: React.Ref<SVGGElement>
  rearWheelRef: React.Ref<SVGGElement>
  frontWheelRef: React.Ref<SVGGElement>
}) {
  return (
    <svg width="50" height="32" viewBox="0 0 50 32" overflow="visible">
      <defs>
        <radialGradient id="limitmas-plow-beacon">
          <stop stopColor="#ffb02e" stopOpacity=".85" />
          <stop offset="1" stopColor="#ffb02e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="limitmas-plow-headlight">
          <stop stopColor="#fff3b0" stopOpacity=".8" />
          <stop offset="1" stopColor="#fff3b0" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g ref={bodyRef}>
        {/* Exhaust pipe and the tree in the bed */}
        <rect x="14.6" y="7.8" width="1.7" height="7" rx=".6" fill="#6b7280" />
        <path d="M10 4.4 13.4 9.5H11.8L14.5 13.9H5.5L8.2 9.5H6.6Z" fill="#2f9e5b" />
        <path
          d="M10 2.4l.6 1.2 1.3.2-.95.9.25 1.3L10 5.4l-1.2.6.25-1.3-.95-.9 1.3-.2Z"
          fill="#ffd54a"
        />
        <circle cx="9.2" cy="8.4" r=".65" fill="#ff5a5a" />
        <circle cx="11.4" cy="11.6" r=".65" fill="#6cc1ff" />
        <circle cx="8" cy="12.3" r=".65" fill="#ffcf5c" />
        {/* Bed and tail light */}
        <rect x="3.4" y="13.4" width="13.8" height="7.4" rx="1.3" fill="#d63a3a" />
        <rect x="3.4" y="13.4" width="13.8" height="1.4" rx=".7" fill="#ef6262" />
        <rect x="2.8" y="15.2" width="1.2" height="2.4" rx=".5" fill="#ff3b3b" />
        {/* Cab and hood, window, door */}
        <path
          d="M16.6 21V9.3C16.6 7.6 17.7 6.5 19.4 6.5H27.3C28.6 6.5 29.5 7.2 29.9 8.4L31.7 13.6H37.6C39 13.6 40 14.6 40 16V21Z"
          fill="#e04646"
        />
        <path d="M18.7 8.6H27C27.5 8.6 27.9 8.9 28.1 9.4L29.4 13.2H18.7Z" fill="#bfe2ff" />
        <path
          d="M20.4 12.4 22.6 9.4M22.5 12.6 24 10.5"
          stroke="#fff"
          strokeOpacity=".8"
          strokeWidth=".7"
          strokeLinecap="round"
        />
        <path d="M24.4 14.6V19.6" stroke="#b02d2d" strokeWidth=".6" />
        <rect x="25.3" y="15.4" width="1.7" height=".7" rx=".35" fill="#b02d2d" />
        {/* Snow on the roof and the flashing beacon */}
        <path
          d="M17 7.4C17.3 5.6 19 5 20.5 5.6 21.6 4.8 23.3 5.1 23.6 6.4Z"
          fill="#f4f8fc"
        />
        <rect x="24.3" y="5.2" width="3.2" height="1.5" rx=".5" fill="#374151" />
        <path d="M24.7 5.4C24.7 3.5 27.1 3.5 27.1 5.4Z" fill="#ffb02e" />
        <circle
          className="limitmas-plow-beacon"
          cx="25.9"
          cy="4.5"
          r="4.4"
          fill="url(#limitmas-plow-beacon)"
        />
        {/* Chassis, wheel arches, bumper and headlight */}
        <rect x="2.8" y="19.6" width="38.6" height="4.6" rx="1.6" fill="#a82c2c" />
        <path d="M7 27a5 5 0 0 1 10 0ZM27 27a5 5 0 0 1 10 0Z" fill="#6e1c1c" />
        <rect x="39.2" y="18.8" width="2.6" height="3.8" rx=".8" fill="#9aa3ad" />
        <circle cx="39.3" cy="16.3" r="3.4" fill="url(#limitmas-plow-headlight)" />
        <circle cx="39.3" cy="16.3" r="1.05" fill="#fff6c8" />
        {/* Blade on its arm */}
        <rect x="41.2" y="20.4" width="2.6" height="1.7" rx=".4" fill="#4b5563" />
        <path
          d="M43 11.8C45.6 11.2 48 11.6 49.2 12.8 46.4 18.4 46.4 24.4 49.2 30.6H42.8C41.5 24.4 41.6 18 43 11.8Z"
          fill="#f4b42c"
          stroke="#c88412"
          strokeWidth=".6"
          strokeLinejoin="round"
        />
        <path
          d="M47.4 13.8C45.4 18.6 45.4 24.2 47.4 29.4"
          stroke="#ffd773"
          strokeWidth=".8"
          fill="none"
          strokeLinecap="round"
        />
      </g>
      <g transform="translate(12 27)">
        <Wheel ref={rearWheelRef} />
      </g>
      <g transform="translate(32 27)">
        <Wheel ref={frontWheelRef} />
      </g>
    </svg>
  )
}

// The snow piled against the blade, its back against the blade, facing right.
function PileDrawing() {
  return (
    <svg width="24" height="15" viewBox="0 0 24 15" overflow="visible">
      <defs>
        <linearGradient id="limitmas-plow-pile" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#cbd8e8" />
        </linearGradient>
      </defs>
      <path
        d="M0 15V3.4C1.5 1.4 3.6.7 5.6 1.6 7.4.2 10.2.5 11.6 2.5 14 2 16 3.3 16.6 5.5 19.2 5.8 20.9 7.7 21.2 10 22.8 10.9 23.7 12.6 23.8 15Z"
        fill="url(#limitmas-plow-pile)"
      />
      <path
        d="M1.8 4.4C3.2 3.2 4.8 2.9 6.2 3.5M8.4 3.1C9.6 2.2 11 2.3 12 3.3M13.2 6.3C14.6 5.9 16 6.5 16.6 7.6M17.4 9.2C18.6 9 19.8 9.6 20.2 10.6"
        stroke="#fff"
        strokeWidth=".8"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="22.4" cy="13.6" r="1" fill="#e3ebf5" />
      <circle cx="19" cy="13.9" r=".7" fill="#dbe5f1" />
    </svg>
  )
}
