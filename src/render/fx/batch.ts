import {
  AdditiveBlending, BufferGeometry, Data3DTexture, DynamicDrawUsage,
  InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute,
  LinearFilter, Mesh, NormalBlending, PlaneGeometry, RedFormat, RepeatWrapping,
  ShaderMaterial, type IUniform, type Object3D,
} from 'three'
import type { Vec3 } from '../../types'

export type RGB = readonly [number, number, number]
const STRIDE = 13
const UNIT_Z = { x: 0, y: 0, z: 1 }

/** A wrapping volume lets dust turn and disperse without repeating a sprite. */
export function grainVolume(random: () => number) {
  const width = 32
  const values = Uint8Array.from({ length: width ** 3 }, () => random() * 256)
  const texture = new Data3DTexture(values, width, width, width)
  texture.format = RedFormat
  texture.magFilter = texture.minFilter = LinearFilter
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping
  texture.needsUpdate = true
  return texture
}

interface Layer {
  name: string
  order: number
  shader: { vertexShader: string; fragmentShader: string }
  capacity: number
  geometry?: BufferGeometry
  blend?: 'opaque' | 'dust'
}

/** One persistent draw per material. Particle records hold origin and launch
 * velocity, so flight needs only a time uniform once the burst is uploaded. */
export class Batch {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private readonly buffer: InstancedInterleavedBuffer
  private readonly data: Float32Array
  private used = 0
  private recycle = 0
  private dirty = false

  constructor(parent: Object3D, uniforms: Record<string, IUniform>, layer: Layer) {
    const shape = layer.geometry ?? new PlaneGeometry(2, 2)
    const geometry = new InstancedBufferGeometry()
    for (const name of ['position','sector','pigment']) {
      if (shape.hasAttribute(name)) geometry.setAttribute(name, shape.getAttribute(name))
    }
    geometry.setIndex(shape.index)
    this.data = new Float32Array(STRIDE * layer.capacity)
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE).setUsage(DynamicDrawUsage)
    for (const [i, name] of ['iCenter', 'iVector', 'iTint'].entries()) {
      geometry.setAttribute(name, new InterleavedBufferAttribute(this.buffer, 4, i * 4))
    }
    geometry.setAttribute('iSun', new InterleavedBufferAttribute(this.buffer, 1, 12))
    const material = new ShaderMaterial({
      ...layer.shader, uniforms,
      transparent: layer.blend !== 'opaque',
      blending: layer.blend ? NormalBlending : AdditiveBlending,
      depthWrite: layer.blend === 'opaque',
    })
    material.name = layer.name
    this.mesh = new Mesh(geometry, material)
    this.mesh.name = layer.name
    this.mesh.renderOrder = layer.order
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    parent.add(this.mesh)
  }

  clear() {
    this.used = this.recycle = 0
    this.mesh.visible = false
  }

  /** Swap in the final live record when a particle expires. */
  expire(time: number) {
    const a = this.data
    for (let i = this.used - STRIDE; i >= 0; i -= STRIDE) {
      if (time < a[i + 3] + a[i + 7]) continue
      this.used -= STRIDE
      if (i !== this.used) {
        a.copyWithin(i, this.used, this.used + STRIDE)
        this.dirty = true
      }
    }
  }

  add(p: Vec3, start: number, v: Vec3, duration: number, color: RGB, size: number, sunlight = 1) {
    const a = this.data
    let i = this.used
    if (i === a.length) {
      i = this.recycle
      this.recycle = (i + STRIDE) % a.length
    } else {
      this.used += STRIDE
    }
    a[i] = p.x; a[i + 1] = p.y; a[i + 2] = p.z; a[i + 3] = start
    a[i + 4] = v.x; a[i + 5] = v.y; a[i + 6] = v.z; a[i + 7] = duration
    a[i + 8] = color[0]; a[i + 9] = color[1]; a[i + 10] = color[2]; a[i + 11] = size
    a[i + 12] = sunlight
    this.dirty = true
  }

  commit() {
    this.mesh.visible = this.used > 0
    this.mesh.geometry.instanceCount = this.used / STRIDE
    if (!this.dirty || !this.used) return
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0, this.used)
    this.buffer.needsUpdate = true
    this.dirty = false
  }

  warmup() {
    if (this.used) return
    // One finite record for the scissored draw. Do not retain it in the
    // active set. The next commit hides the batch or replaces the record.
    this.add(UNIT_Z, 0, UNIT_Z, 1, [0, 0, 0], 1)
    this.commit()
    this.used = 0
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
