import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh,
  Matrix4, Quaternion, Vector3, type ShaderMaterial, type Vector4,
} from 'three'
import type { Asteroid, Vec3 } from '../../types'
import { rockLayer } from './layers'
import { rotation } from './surface'

// Each quadrant must split on its own octahedral fold. Odd vertices store
// the endpoints of the next smaller mesh edge for the vertex shader.
function makeGrid(n: number) {
  const count = (n + 1) ** 2
  const position = new BufferAttribute(new Float32Array(3 * count), 3)
  const parents = new BufferAttribute(new Float32Array(4 * count), 4)
  const Index = count > 65535 ? Uint32Array : Uint16Array
  const indices = new Index(6 * n * n)
  const step = 2 / n
  let k = 0
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const a = i + (n + 1) * j
      const x = step * i - 1, y = step * j - 1
      // The third component identifies the grid spacing for the fade
      // from the coarse surface to its first fine relief layer.
      position.setXYZ(a, x, y, step)
      const dx = (i & 1) * step, dy = (j & 1) * step * (x * y > 0 ? -1 : 1)
      parents.setXYZW(a, x - dx, y - dy, x + dx, y + dy)
      if (i === n || j === n) continue
      const b = a + 1, c = a + n + 1, d = c + 1
      const fold = (i < n / 2) === (j < n / 2)
      indices[k++] = a
      indices[k++] = b
      indices[k++] = fold ? c : d
      indices[k++] = fold ? c : a
      indices[k++] = fold ? b : d
      indices[k++] = fold ? d : c
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('parents', parents)
  geometry.setIndex(new BufferAttribute(indices, 1))
  return geometry
}

const center = new Vector3(), scale = new Vector3(), transform = new Matrix4()
const local = new Quaternion()

export class SurfaceBatch extends InstancedMesh<BufferGeometry, ShaderMaterial> {
  private readonly geology: InstancedBufferAttribute
  private readonly beam: InstancedBufferAttribute
  private readonly blocker: InstancedBufferAttribute
  private readonly frame: InstancedBufferAttribute
  private readonly cleavage: InstancedBufferAttribute

  constructor(n: number, capacity: number, material: ShaderMaterial) {
    super(makeGrid(n), material, capacity)
    this.name = 'Asteroid terrain ' + n
    // The CPU culls each sphere before enqueueing it.
    this.frustumCulled = false
    this.count = 0
    this.instanceMatrix.setUsage(DynamicDrawUsage)
    const attribute = (name: string) => {
      const buffer = new InstancedBufferAttribute(new Float32Array(4 * capacity), 4).setUsage(DynamicDrawUsage)
      this.geometry.setAttribute(name, buffer)
      return buffer
    }
    this.geology = attribute('geology')
    this.beam = attribute('beam')
    this.blocker = attribute('caster')
    this.frame = attribute('casterFrame')
    this.cleavage = attribute('cleavage')
  }

  push(id: number, pos: Vec3, radius: number, q: Quaternion, blend: number,
    heat: number, kind: number, contact: Vector3, time: number, caster?: Asteroid, split?: Vector4) {
    const i = this.count++
    transform.compose(center.copy(pos), q, scale.setScalar(radius))
    this.setMatrixAt(i, transform)
    this.geology.setXYZW(i, rockLayer(id), heat, kind, blend)
    if (split) this.cleavage.setXYZW(i, split.x, split.y, split.z, split.w)
    else this.cleavage.setXYZW(i, 0, 0, 0, 0)
    this.beam.setXYZW(i, contact.x, contact.y, contact.z, caster ? rockLayer(caster.id) : -1)
    if (caster) {
      center.subVectors(caster.pos, pos).divideScalar(radius).applyQuaternion(local.copy(q).invert())
      this.blocker.setXYZW(i, center.x, center.y, center.z, caster.radius / radius)
      rotation(local, caster.id, time).invert().multiply(q)
      this.frame.setXYZW(i, local.x, local.y, local.z, local.w)
    }
  }

  flush() {
    this.visible = this.count > 0
    if (!this.visible) return
    for (const attr of [this.geology, this.beam, this.blocker, this.frame, this.cleavage, this.instanceMatrix]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, attr.itemSize * this.count)
      attr.needsUpdate = true
    }
  }

  dispose() {
    this.geometry.dispose()
    super.dispose()
  }
}
