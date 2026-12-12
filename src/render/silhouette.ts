import { Box3, Ray, Vector3, type BufferGeometry } from 'three'

type Batch = { bounds: Box3; geometry: BufferGeometry; start: number; end: number }

// Meshopt keeps nearby triangles together. Cull short runs against the whole
// solar disk before testing individual rays on the remaining triangles.
export class Silhouette {
  readonly ray = new Ray()
  radius = 0
  private readonly batches: Batch[] = []
  private readonly candidates: Batch[] = []
  private readonly pad = new Box3()
  private readonly a = new Vector3()
  private readonly b = new Vector3()
  private readonly c = new Vector3()
  private readonly hit = new Vector3()

  add(geometry: BufferGeometry) {
    const index = geometry.index!
    const positions = geometry.getAttribute('position')
    const stride = 3 * 12
    let extent = this.radius * this.radius
    for (let start = 0; start < index.count; start += stride) {
      const end = Math.min(start + stride, index.count)
      const bounds = new Box3()
      for (let j = start; j < end; j++) {
        this.a.fromBufferAttribute(positions, index.getX(j))
        bounds.expandByPoint(this.a)
        extent = Math.max(extent, this.a.lengthSq())
      }
      this.batches.push({ bounds, geometry, start, end })
    }
    this.radius = Math.sqrt(extent)
  }

  overlaps(margin: number) {
    this.candidates.length = 0
    for (const batch of this.batches) {
      this.pad.copy(batch.bounds).expandByScalar(margin)
      if (this.ray.intersectsBox(this.pad)) this.candidates.push(batch)
    }
    return this.candidates.length > 0
  }

  blocked(near = 0) {
    const { ray, a, b, c } = this
    for (const { bounds, geometry, start, end } of this.candidates) {
      if (!ray.intersectsBox(bounds)) continue
      const index = geometry.index!
      const pos = geometry.getAttribute('position')
      for (let j = start; j < end; j += 3) {
        a.fromBufferAttribute(pos, index.getX(j))
        b.fromBufferAttribute(pos, index.getX(j + 1))
        c.fromBufferAttribute(pos, index.getX(j + 2))
        if (!ray.intersectTriangle(a, b, c, true, this.hit)) continue
        if (this.hit.distanceToSquared(ray.origin) >= near * near) return true
      }
    }
    return false
  }
}
