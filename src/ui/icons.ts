import type { Team } from '../types'
import emblem from '/beltbreakers.svg?raw'

// Keep thin control strokes distinct from the filled faction silhouettes at HUD scale.
const paths = {
  single: '<path d="M12 2 22 21l-10-4-10 4Z M12 11v6"/>',
  multiplayer: '<circle cx="9" cy="8" r="4"/><path d="M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M16 4a4 4 0 0 1 0 8m2 2a5 5 0 0 1 4 5v1"/>',
  hangar: '<path d="M2 20V8l10-5 10 5v12h-4V10H6v10Z M9 13h6m-6 3h6m-6 3h6"/>',
  settings: '<path d="M10 2h4l.6 2.3 2 .9 2.1-1.3 2.5 3.4-1.8 1.8.6 2.2 2 1.2-.8 4-2.5-.1-1.5 1.7.4 2.5-3.8 1.4-1.8-1.9-1.8 1.9-3.8-1.4.4-2.5-1.5-1.7-2.5.1-.8-4 2-1.2.6-2.2-1.8-1.8 2.5-3.4 2.1 1.3 2-.9Z"/><circle cx="12" cy="12" r="3.5"/>',
  pilot: '<path d="M4 13V9a8 8 0 0 1 16 0v4l-2 2-1 5-5 2-5-2-1-5Z M5 9h14l-2 5-5 1-5-1Z M9.5 18h5"/>',
  credits: '<ellipse cx="12" cy="6" rx="9" ry="3.5"/><path d="M3 6v12a9 3.5 0 0 0 18 0V6M3 12a9 3.5 0 0 0 18 0"/>',
  ore: '<path d="m3 8 7-6 9 4 3 9-8 7-10-4Z M3 8l9 3 7-5m-7 5 2 11"/>',
  edit: '<path d="m14 5 3-3 5 5-3 3m-5-5L3 16l-1 6 6-1 11-11m-5-5 5 5"/>',
  download: '<path d="M3 15v6h18v-6M12 2v13m-5-5 5 5 5-5"/>',
  upload: '<path d="M3 15v6h18v-6M12 16V3M7 8l5-5 5 5"/>',
  controls: '<rect x="2" y="5" width="20" height="14" rx="1"/><path d="M5 9h2m2 0h2m2 0h2m2 0h2M5 12h2m2 0h2m2 0h2m2 0h2M8 15h8"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  enter: '<path d="M4 12h16M14 6l6 6-6 6"/>',
  close: '<path d="m5 5 14 14m0-14L5 19"/>',
  resume: '<path d="M6 3v18l15-9Z"/>',
  leave: '<path d="M12 3H3v18h9M9 12h13m-5-5 5 5-5 5"/>',
  link: '<path d="m8 10-3 3a4.2 4.2 0 0 0 6 6l3-3m2-2 3-3a4.2 4.2 0 0 0-6-6l-3 3m-1 7 6-6"/>',
  replay: '<path d="M4 11a8 8 0 1 1 2 7M4 5v6h6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  plus: '<path d="M3 12h18M12 3v18"/>',
} as const

export type Icon = keyof typeof paths

export function icon(name: Icon): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round">${paths[name]}</svg>`
}

export function teamIcon(team: Team): string {
  const mark = team === 0
    ? '<path d="M1 22a15 15 0 0 1 30 0h-4a11 11 0 0 0-22 0Zm7 0a8 8 0 0 1 16 0ZM3 25h26l-3 3H6Z"/>'
    : '<path d="m0 4 12 6 4 13 4-13 12-6-6 14-4-4-6 16-6-16-4 4Zm16 11-3-9 3-4 3 4Z"/>'
  return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 32 32" fill="currentColor">${mark}</svg>`
}


// Cut corners and open strokes echo the split asteroid.
const letters = {
  B: 'M0 0H59L69 10V30L62 37L71 46V66L61 76H0ZM19 16V30H50V16ZM19 45V60H52V45Z',
  E: 'M0 0H66L56 16H0ZM0 30H56V45H19V60H66L56 76H0Z',
  L: 'M0 0H19V59H64L54 76H0Z',
  T: 'M0 0H70L60 17H42V76H23V17H0Z',
  R: 'M0 0H60L70 10V37L59 48H51L72 76H49L29 48H19V76H0V31H51V16H0Z',
  A: 'M0 76L29 0H54L82 76H61L56 61H25L20 76ZM31 45H51L41 16Z',
  K: 'M0 0H19V29H29L50 0H73L44 37L74 76H50L29 47H19V76H0Z',
  S: 'M12 0H71L60 16H19V30H59L70 41V65L59 76H0L11 60H51V46H11L0 35V12Z',
}

// The favicon and wordmark share the same 112-unit height. Inline the artwork
// so the emblem and letters appear in the same frame on each return to the menu.
export const wordmark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1076 112" aria-hidden="true">
  ${emblem.replace(/<\/?svg\b[^>]*>/g, '')}
  <g transform="translate(149 18) skewX(-11)" fill="currentColor" fill-rule="evenodd">
    ${([...'BELTBREAKERS'] as (keyof typeof letters)[]).map((letter, i) =>
      `<path transform="translate(${[0, 81, 155, 214, 293, 374, 456, 524, 616, 699, 775, 856][i]} 0)" d="${letters[letter]}"/>`).join('')}
  </g>
</svg>`
