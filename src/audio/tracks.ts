export const tracks = {
  'First Light': new URL('./first-light.mp3', import.meta.url).href,
  'Solar Sail': new URL('./solar-sail.mp3', import.meta.url).href,
  'Ion Run': new URL('./ion-run.mp3', import.meta.url).href,
  Nysa: new URL('./nysa.mp3', import.meta.url).href,
} as const

export type Track = keyof typeof tracks
export const defaultTrack: Track = 'First Light'
