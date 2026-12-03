/**
 * Words and pictures for the skis or snowboard choice, shared by the Rider &
 * gear panel and the drop-in pick. No DOM or three.js here, so tests can load it.
 */
import type { Ride } from '../app/riders'

/** Names for the palette colours, for labels and hover tips (the swatch alone says nothing to a screen reader). */
const COLOUR_NAMES: Record<string, string> = {
  '#d42a2f': 'Red', '#f2b705': 'Yellow', '#2f7fe0': 'Blue', '#2e9e4a': 'Green', '#7b3fbf': 'Purple', '#ff7a2a': 'Orange',
  '#1b1f24': 'Black', '#f2f5f8': 'White', '#27313f': 'Navy', '#8a6243': 'Brown', '#e85d9b': 'Pink', '#3fc7c7': 'Teal',
}

export const colourName = (hex: string): string => COLOUR_NAMES[hex.toLowerCase()] ?? hex

/** What the gear rows are called: they say "board" on a snowboard, not "skis". */
export function gearWords(ride: Ride): { section: string; colour: string; graphic: string; accent: string } {
  return ride === 'snowboard'
    ? { section: 'Snowboard', colour: 'Board colour', graphic: 'Board graphic', accent: 'Graphic colour' }
    : { section: 'Skis', colour: 'Ski colour', graphic: 'Ski graphic', accent: 'Graphic colour' }
}

/** One line for what the rider is on: "Skis · Park twin" or "Snowboard". */
export const ridingLine = (ride: Ride, skiLabel: string): string => (ride === 'snowboard' ? 'Snowboard' : `Skis · ${skiLabel}`)

/** What the headwear colour row is called for the headwear worn. */
const HEADWEAR_WORDS: Record<string, string> = { beanie: 'Beanie', pom: 'Beanie', bucket: 'Hat', cap: 'Cap' }
export const headwearColourLabel = (headwear: string): string => `${HEADWEAR_WORDS[headwear] ?? 'Helmet'} colour`

/** A small line drawing of the gear, seen from above: a pair of skis with poles, or one board with its bindings. */
export function rideIcon(ride: Ride): string {
  const open = '<svg class="ride-icon" viewBox="0 0 64 40" width="64" height="40" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
  if (ride === 'snowboard') {
    return (
      open +
      '<rect x="4" y="11" width="56" height="18" rx="9" transform="rotate(-10 32 20)"/>' +
      '<g transform="rotate(-10 32 20)"><rect x="19" y="14" width="6" height="12" rx="2"/><rect x="39" y="14" width="6" height="12" rx="2"/></g>' +
      '</svg>'
    )
  }
  return (
    open +
    '<g transform="rotate(-10 32 20)">' +
    '<rect x="5" y="9" width="54" height="6" rx="3"/><rect x="5" y="25" width="54" height="6" rx="3"/>' +
    '<path d="M28 9v6M34 9v6M28 25v6M34 25v6"/>' +
    '</g>' +
    '<path d="M10 37 50 3M47 8.5l5 3"/>' +
    '</svg>'
  )
}
