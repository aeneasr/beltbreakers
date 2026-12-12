export const SHAPES = 16

/** Rotate each set of sixteen by two places. The largest stones in the
 * eight outer clusters then have different profiles, and a full field
 * uses each shape nine times. Layer selection never changes in flight. */
export function rockLayer(id: number) {
  return (id + 2 * Math.floor(id / SHAPES)) % SHAPES
}
