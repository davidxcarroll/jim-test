'use client'

import { useId } from 'react'

// Cartoon-style shading that makes a round team logo look like a pin-back button:
// hard-edged shapes only, no soft gradients or blur.
// Put PinGloss inside a `relative rounded-full` container, and give that
// container PIN_SHADOW for the outline and lift.

/** Black outline plus a soft, light drop shadow. */
export const PIN_SHADOW = 'shadow-[0_0_0_1px_#000000,0_3px_2px_2px_rgba(0,0,0,0.2)]'

/** Hard-edged shine and shade laid over the logo, drawn in a 100×100 box so it scales with the circle. */
export function PinGloss() {
  const id = useId().replace(/:/g, '')
  const maskId = `pin-shade-${id}`
  const shineId = `pin-shine-${id}`

  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    >
      <defs>
        {/* The face minus a circle nudged up-left leaves a crescent along the bottom right */}
        <mask id={maskId}>
          <circle cx="50" cy="50" r="50" fill="white" />
          <circle cx="45" cy="44" r="49" fill="black" />
        </mask>
        {/* Runs across the oval's short side, which the tilt points toward the bottom right on screen */}
        <linearGradient id={shineId} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="white" stopOpacity="0.9" />
          <stop offset="1" stopColor="white" stopOpacity="0.2" />
        </linearGradient>
      </defs>

      {/* Shade crescent */}
      <circle cx="50" cy="50" r="50" fill="black" fillOpacity="0.28" mask={`url(#${maskId})`} />

      {/* Shine: an oval hugging the top-left edge, tilted to follow the curve */}
      <ellipse
        cx="26.2"
        cy="26.2"
        rx="27"
        ry="13.5"
        transform="rotate(-45 26.2 26.2)"
        fill={`url(#${shineId})`}
      />
    </svg>
  )
}
