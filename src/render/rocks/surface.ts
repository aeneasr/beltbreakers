import { DataArrayTexture, LinearFilter, Quaternion, Ray, Vector3, type PerspectiveCamera } from 'three'
import type { Asteroid, Settings, Vec3 } from '../../types'
import { rockLayer, SHAPES } from './layers'

export const GRID = 256
const SIDE = GRID + 1
const STRIDE = SIDE * SIDE * 4

// Keep the immutable CPU copy for beam projection. It also backs the texture,
// so the two views of a rock never disagree because of a different noise seed.
let data: Uint8Array | undefined
export async function loadSurfaces() {
  const response = await fetch('./rocks/relief.bin')
  if (!response.ok) throw new Error('Cannot load the asteroid surfaces')
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length !== STRIDE * SHAPES) throw new Error('Invalid asteroid surface size')
  data = bytes
  const map = new DataArrayTexture(bytes, SIDE, SIDE, SHAPES)
  map.magFilter = map.minFilter = LinearFilter
  map.needsUpdate = true
  map.addEventListener('dispose', () => {
    if (data === bytes) data = undefined
  })
  return map
}

const axis = new Vector3()
export function rotation(out: Quaternion, id: number, time: number) {
  // The first seam faces the launch corridor, with its ledges in sunlight.
  const phase = id === 0 ? 4.45 : id * 2.4
  axis.set(Math.cos(18.9 * id), Math.sin(2.42 * id + 0.72), Math.cos(id * 1.33)).normalize()
  return out.setFromAxisAngle(axis, phase + (0.017 + (id % 8) * 0.006) * time)
}

interface Detail {
  level: number
  blend: number
}

/** Use the same grid and transition fraction for drawing and beam contact. */
export function rockDetail(out: Detail, size: number, quality: Settings['quality'], inert: boolean) {
  const low = quality === 'low'
  const first = inert ? 0 : 1
  const last = inert ? 2 : low ? 5 : 6
  const density = inert ? (low ? 86 : 168) : (low ? 13 : quality === 'high' ? 34 : 24)
  const resolution = first + Math.log2(size * density)
  out.level = Math.max(first, Math.min(last, Math.ceil(resolution)))
  const t = Math.max(0, Math.min(1, (resolution - out.level + 1) / .45))
  out.blend = out.level === first ? 0 : 1 - t * t * (3 - 2 * t)
}

const detail = { level: 6, blend: 0 }
const a = new Vector3(), b = new Vector3(), c = new Vector3()
const ab = new Vector3(), bc = new Vector3(), ca = new Vector3()
const normal = new Vector3(), edge = new Vector3(), hit = new Vector3()
const radial = new Ray()

function vertex(out: Vector3, bytes: Uint8Array, layer: number, i: number) {
  const x = (i % SIDE) * 2 / GRID - 1
  const y = Math.floor(i / SIDE) * 2 / GRID - 1
  const z = 1 - Math.abs(x) - Math.abs(y)
  const fold = Math.max(0, -z)
  return out.set(x - Math.sign(x) * fold, y - Math.sign(y) * fold, z)
    .setLength(.7 + bytes[layer * STRIDE + 4 * i] / 510)
}

// A displaced vertex stays on its original ray. Each coarse triangle
// therefore still covers the same angular patch. Its three edge midpoints
// move along the edges during a transition. Test the four actual faces.
function radius(bytes: Uint8Array, layer: number, p: Vector3, grid = detail) {
  const n = (4 << grid.level) / (grid.blend > 0 ? 2 : 1)
  const inv = 1 / (Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) || 1)
  const fold = Math.max(0, -p.z * inv)
  const u = (1 + p.x * inv + (p.x < 0 ? -fold : fold)) * n / 2
  const v = (1 + p.y * inv + (p.y < 0 ? -fold : fold)) * n / 2
  const x = Math.max(0, Math.min(n - 1, Math.floor(u)))
  const y = Math.max(0, Math.min(n - 1, Math.floor(v)))
  const dx = GRID / n, dy = dx * SIDE
  const i = x * dx + y * dy
  const diagonal = (x < n / 2) === (y < n / 2)
  const ia = diagonal ? i + dx : i
  const ib = diagonal ? i + dy : i + dx + dy
  const ic = diagonal ? (u - x + v - y > 1 ? i + dx + dy : i)
    : (u - x > v - y ? i + dx : i + dy)
  vertex(a, bytes, layer, ia)
  vertex(b, bytes, layer, ib)
  vertex(c, bytes, layer, ic)
  radial.direction.copy(p).normalize()
  if (grid.blend > 0 && grid.blend < 1) {
    vertex(ab, bytes, layer, (ia + ib) / 2).lerp(edge.lerpVectors(a, b, .5), grid.blend)
    vertex(bc, bytes, layer, (ib + ic) / 2).lerp(edge.lerpVectors(b, c, .5), grid.blend)
    vertex(ca, bytes, layer, (ic + ia) / 2).lerp(edge.lerpVectors(c, a, .5), grid.blend)
    if (radial.intersectTriangle(a, ab, ca, false, hit) ||
        radial.intersectTriangle(b, bc, ab, false, hit) ||
        radial.intersectTriangle(c, ca, bc, false, hit) ||
        radial.intersectTriangle(ab, bc, ca, false, hit)) return hit.length()
  }
  normal.crossVectors(edge.subVectors(b, a), hit.subVectors(c, a))
  return normal.dot(a) / normal.dot(radial.direction)
}

const finest = { level: 6, blend: 0 }
export function surfaceRadius(layer: number, direction: Vector3) {
  return data ? radius(data, layer, direction, finest) : 1
}

export function insideRock(layer: number, point: Vector3, grid: Detail) {
  return !!data && point.length() <= radius(data, layer, point, grid)
}

const start = new Vector3(), ray = new Vector3(), sample = new Vector3()
const orientation = new Quaternion()

/** Project the simulation's sphere hit onto the rotating, displaced surface.
 * Historical effects without a camera use the full resolution mesh. */
export function rockContact(out: Vector3, rock: Asteroid, origin: Vec3, end: Vec3, time: number,
  camera?: PerspectiveCamera, quality: Settings['quality'] = 'high') {
  if (!data) return out.copy(end)
  const index = rockLayer(rock.id)
  if (camera) {
    const distance = Math.max(1, camera.position.distanceTo(rock.pos))
    rockDetail(detail, rock.radius * camera.projectionMatrix.elements[5] / distance, quality, false)
  } else {
    detail.level = 6
    detail.blend = 0
  }
  rotation(orientation, rock.id, time).invert()
  start.subVectors(origin, rock.pos).divideScalar(rock.radius).applyQuaternion(orientation)
  ray.subVectors(end, origin).normalize().applyQuaternion(orientation)
  const along = -start.dot(ray)
  const offsetSq = start.lengthSq() - along * along
  const near = Math.max(0, along - Math.sqrt(Math.max(0, 1.15 ** 2 - offsetSq)))
  let low = near
  for (let i = 1; i <= 24; ++i) {
    let high = near + (along - near) * i / 24
    sample.copy(start).addScaledVector(ray, high)
    if (sample.lengthSq() > .36 && sample.length() > radius(data, index, sample)) {
      low = high
      continue
    }
    for (let j = 0; j < 7; j++) {
      const middle = (low + high) / 2
      sample.copy(start).addScaledVector(ray, middle)
      if (sample.length() > radius(data, index, sample)) low = middle
      else high = middle
    }
    sample.copy(start).addScaledVector(ray, low)
    if (sample.lengthSq() < 1e-12) sample.set(0, 0, 1)
    return out.copy(sample).setLength(radius(data, index, sample)).applyQuaternion(orientation.invert())
      .multiplyScalar(rock.radius).add(rock.pos)
  }
  // Favor the nearest visible ridge when a shot skims past a recess.
  let best = -Infinity
  for (let i = 0; i <= 24; ++i) {
    const step = .035 * i
    sample.copy(start).addScaledVector(ray, along - step)
    const scale = radius(data, index, sample) / sample.length()
    const score = scale + .045 * step
    if (score > best) {
      out.copy(sample).multiplyScalar(scale)
      best = score
    }
  }
  return out.applyQuaternion(orientation.invert()).multiplyScalar(rock.radius).add(rock.pos)
}
