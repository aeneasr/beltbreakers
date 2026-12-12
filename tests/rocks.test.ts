import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { type TestContext } from 'node:test'
import { Matrix4, PerspectiveCamera, Quaternion, Ray, Scene, ShaderMaterial, Texture, TextureLoader, Triangle, Vector3 } from 'three'
import { idleInput, Simulation } from '../src/sim'
import { Rocks } from '../src/render/rocks'
import { solarVisibility } from '../src/render/eclipse'
import { SOLAR_DIAMETER, SUN_DIR } from '../src/render/sky'
import { createField, MAX_ACTIVE_ROCKS, ROOT_ROCKS, seededRandom } from '../src/sim/field'
import { chipSecondsLeft, fracture, reserveChips } from '../src/sim/split'
import { Belt } from '../src/render/rocks/belt'
import { SHAPES } from '../src/render/rocks/layers'
import { SurfaceBatch } from '../src/render/rocks/lod'
import { GRID, loadSurfaces, rockContact, rockDetail, rotation } from '../src/render/rocks/surface'
import type { GameFrame, Settings } from '../src/types'

const bytes = readFileSync(new URL('../public/rocks/relief.bin', import.meta.url))
const side = GRID + 1
const offset = (layer: number, x: number, y: number) => 4 * ((layer * side + y) * side + x)

test('all sixteen shipped surfaces fit the collision envelope and join at every folded edge', () => {
  assert.equal(SHAPES, 16)
  assert.equal(bytes.length, SHAPES * side * side * 4)
  const layers = new Set<string>()
  for (let layer = 0; layer < SHAPES; layer++) {
    const start = offset(layer, 0, 0)
    const data = bytes.subarray(start, start + side * side * 4)
    for (let j = 0; j < data.length; j += 4) {
      assert.ok(.7 + data[j] / 510 <= 1.15)
    }
    for (const edge of [0, GRID]) {
      for (let i = 0; i <= GRID; i++) {
        const sample = (x: number, y: number) => bytes.readUInt32LE(offset(layer, x, y))
        assert.equal(sample(i, edge), sample(GRID - i, edge))
        assert.equal(sample(edge, i), sample(edge, GRID - i))
      }
    }
    layers.add(data.toString('base64'))
  }
  assert.equal(layers.size, SHAPES)
})

test('the eight large anchors use distinct layers and all children and shadows use valid layers', () => {
  const { rocks } = createField(876)
  const grid = new SurfaceBatch(16, rocks.length, new ShaderMaterial())
  const { geology, beam } = grid.geometry.attributes
  const anchors = new Set<number>()
  const chips = new Set<number>()
  const counts = Array<number>(SHAPES).fill(0)
  for (const rock of rocks) {
    const caster = rocks[(rock.id + 1) % rocks.length]
    grid.push(rock.id, rock.pos, rock.radius, rotation(new Quaternion(), rock.id, 0), 0,
      0, 0, new Vector3(), 0, caster)
    const layer = geology.getX(rock.id)
    if (rock.parent !== undefined) chips.add(layer)
    else {
      counts[layer]++
      if (rock.radius >= 35) anchors.add(layer)
    }
  }
  assert.equal(geology.getX(0), 0)
  assert.equal(geology.getX(1), 1)
  assert.equal(anchors.size, 8)
  assert.deepEqual(chips, new Set(Array.from({ length: SHAPES }, (_, i) => i)))
  assert.deepEqual(counts, Array(SHAPES).fill(9))
  for (const rock of rocks) {
    assert.equal(beam.getW(rock.id), geology.getX((rock.id + 1) % rocks.length))
  }
  grid.dispose()
  grid.material.dispose()
})

// Read the renderer's real triangle indices and parent attributes. Use
// points strictly inside each face so an adjacent face cannot pass by luck.
function face(grid: SurfaceBatch, layer: number, ordinal: number, blend: number) {
  const { position, parents } = grid.geometry.attributes
  function displaced(u: number, v: number) {
    const z = 1 - Math.abs(u) - Math.abs(v)
    const lift = Math.min(0, z)
    const height = bytes[offset(layer, (u + 1) * GRID / 2, (v + 1) * GRID / 2)]
    return new Vector3(u + Math.sign(u) * lift, v + Math.sign(v) * lift, z).setLength(.7 + height / 510)
  }
  function corner(index: number) {
    const j = grid.geometry.index!.getX(3 * ordinal + index)
    return displaced(position.getX(j), position.getY(j)).multiplyScalar(1 - blend)
      .addScaledVector(displaced(parents.getX(j), parents.getY(j)), .5 * blend)
      .addScaledVector(displaced(parents.getZ(j), parents.getW(j)), .5 * blend)
  }
  return new Triangle(corner(0), corner(1), corner(2))
}

const center = new Vector3(137, 21, -213)
const camera = new PerspectiveCamera(90, 1)
const stone = { id: 0, radius: 19, pos: center, hp: 100, maxHp: 100, respawn: 0 }

test('a centered cutter ends on drawn faces across rotations, grid sizes and transitions', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes))
  const map = await loadSurfaces()
  const material = new ShaderMaterial()
  const cases: [Settings['quality'], number, number][] = [
    ['low', 37, 8], ['auto', 21, 16], ['auto', 11, 32], ['auto', 5.4, 64],
    ['low', 1.4, 128], ['high', 1.85, 256], ['high', 1.24, 256],
  ]
  for (const [quality, distance, n] of cases) {
    camera.position.copy(center).addScaledVector(new Vector3(0, 0, 1), distance * stone.radius)
    const grid = new SurfaceBatch(n, SHAPES, material)
    const detail = { level: 0, blend: 0 }
    rockDetail(detail, camera.projectionMatrix.elements[5] / distance, quality, false)
    assert.equal(4 << detail.level, n)
    for (let slot = 0; slot < SHAPES; slot++) {
      stone.id = 32 + slot
      const time = 3.9 * slot
      const spin = rotation(new Quaternion(), stone.id, time)
      grid.push(stone.id, center, stone.radius, spin, detail.blend, 0, 0, new Vector3(), time)
      const layer = grid.geometry.attributes.geology.getX(slot)
      for (let i = 0; i < 53; ++i) {
        const ordinal = (i * 1607 + layer * 137) % (2 * n * n)
        const { a, b, c } = face(grid, layer, ordinal, detail.blend)
        const point = a.multiplyScalar(.23).addScaledVector(b, .35).addScaledVector(c, .42)
          .applyQuaternion(spin).multiplyScalar(stone.radius)
        const origin = point.clone().setLength(3 * stone.radius).add(center)
        const end = point.clone().setLength(stone.radius).add(center)
        const hit = rockContact(new Vector3(), stone, origin, end, time, camera, quality)
        assert.ok(hit.distanceTo(point.add(center)) < 1e-6, 'detached cutter at ' + [layer, n, ordinal])
      }
    }
    grid.dispose()
  }
  map.dispose()
  material.dispose()
})

test('grazing contacts stay on a ridge even where the collision sphere covers a hollow', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes))
  const map = await loadSurfaces()
  const material = new ShaderMaterial()
  const grid = new SurfaceBatch(32, 1, material)
  camera.position.copy(center).add(new Vector3(0, 0, stone.radius * 8))
  const nearest = new Vector3()
  for (let layer = 0; layer < SHAPES; layer++) {
    stone.id = layer
    const time = 1.2 * layer
    const inverse = rotation(new Quaternion(), layer, time).invert()
    const mesh = Array.from({ length: 2048 }, (_, j) => face(grid, layer, j, 0))
    for (const angle of [0, .7, 1.2, 1.56, 1.57]) {
      const end = new Vector3(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(stone.radius).add(center)
      const origin = end.clone().add(new Vector3(0, 0, 120))
      const hit = rockContact(new Vector3(), stone, origin, end, time, camera, 'auto')
        .sub(center).divideScalar(stone.radius).applyQuaternion(inverse)
      assert.ok(mesh.some(tri => tri.closestPointToPoint(hit, nearest).distanceTo(hit) < 1e-6))
    }
  }
  map.dispose()
  grid.dispose()
  material.dispose()
})

test('solar transmission follows the rendered terrain at the same grazing distance on each shape', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes))
  const map = await loadSurfaces()
  const grid = new SurfaceBatch(32, 1, new ShaderMaterial())
  t.after(() => {
    map.dispose()
    grid.dispose()
    grid.material.dispose()
  })
  const { state } = new Simulation(876)
  const frame: GameFrame = {
    state, localId: 0, dt: 1 / 60, events: [], paused: false,
    settings: { volume: 0, music: 0, sensitivity: 1, invertY: false, reducedMotion: false, quality: 'auto', cockpit: false },
  }
  const eye = new PerspectiveCamera(90, 1)
  const right = SUN_DIR.clone().cross(new Vector3(0, 1, 0)).normalize()
  const up = right.clone().cross(SUN_DIR)
  const slope = Math.tan(SOLAR_DIAMETER * Math.PI / 360)
  const pos = SUN_DIR.clone().multiplyScalar(8).addScaledVector(right, .95).multiplyScalar(24)
  const rock = { ...state.rocks[0], radius: 24, pos }
  state.rocks = [rock]
  state.time = 21
  const gridSize = { level: 0, blend: 0 }
  rockDetail(gridSize, rock.radius / pos.length(), frame.settings.quality, false)
  assert.equal(4 << gridSize.level, 32)
  const fractions: number[] = []
  for (let id = 0; id < SHAPES; ++id) {
    rock.id = id
    const inverse = rotation(new Quaternion(), id, state.time).invert()
    const mesh = Array.from({ length: 2048 }, (_, j) => face(grid, id, j, gridSize.blend))
    const ray = new Ray(pos.clone().divideScalar(-rock.radius).applyQuaternion(inverse))
    const hit = new Vector3()
    let clear = 0, total = 0
    // An independent square grid of rays through the disk intersects the
    // shipped triangles directly, without using the renderer's height test.
    for (let x = -5; x <= 5; ++x) for (let y = -5; y <= 5; ++y) {
      if (x * x + y * y > 30) continue
      ++total
      ray.direction.copy(SUN_DIR).addScaledVector(right, slope * x / 5.5)
        .addScaledVector(up, slope * y / 5.5).normalize().applyQuaternion(inverse)
      if (!mesh.some(tri => ray.intersectTriangle(tri.a, tri.b, tri.c, false, hit))) ++clear
    }
    const visible = solarVisibility(eye, frame, [])
    assert.ok(Math.abs(visible - clear / total) < .1, 'sunlit fraction on layer ' + id)
    fractions.push(visible)
  }
  assert.ok(Math.min(...fractions) === 0 && Math.max(...fractions) === 1)
  rock.id = fractions.indexOf(0)
  // The canopy can leave a shadow while the chase camera is still in it.
  const pilot = right.clone().multiplyScalar(-24)
  assert.equal(solarVisibility(eye, frame, [], undefined, pilot), 1)
  assert.equal(solarVisibility(eye, frame, [], new Set([rock.id])), 1)
  rock.respawn = 1
  assert.equal(solarVisibility(eye, frame, []), 1)
})

async function opening(t: TestContext) {
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes))
  t.mock.method(TextureLoader.prototype, 'loadAsync', async () => new Texture())
  const scene = new Scene()
  const rocks = new Rocks(scene)
  t.after(() => rocks.dispose())
  await rocks.ready
  const sim = new Simulation(876)
  const { state } = sim
  const localId = sim.join({ ship: 0, name: 'Observer' })
  const pilot = state.pilots[localId]
  for (const other of state.pilots) if (other !== pilot) other.respawn = 60
  const frame: GameFrame = {
    state, localId, dt: 1 / 60, events: [], paused: false,
    settings: { volume: 0, music: 0, sensitivity: 1, invertY: false, reducedMotion: false, quality: 'auto', cockpit: true },
  }
  const eye = new PerspectiveCamera(65, 16 / 9, .1, 15000)
  function surfaces(jumped = false) {
    eye.position.copy(pilot.pos)
    eye.updateMatrixWorld()
    rocks.play(eye, frame, jumped)
    const draws = []
    for (const obj of scene.children) if (obj instanceof SurfaceBatch) {
      const { geology, beam, cleavage } = obj.geometry.attributes
      for (let i = 0; i < obj.count; ++i) {
        if (geology.getZ(i) < 0) continue
        const matrix = new Matrix4()
        obj.getMatrixAt(i, matrix)
        draws.push({
          position: new Vector3().setFromMatrixPosition(matrix), radius: matrix.getMaxScaleOnAxis(),
          heat: geology.getY(i), cut: new Vector3().fromBufferAttribute(beam, i),
          kind: geology.getZ(i), face: new Vector3().fromBufferAttribute(cleavage, i),
          glow: cleavage.getW(i), matrix,
        })
      }
    }
    return draws
  }
  return { scene, sim, frame, pilot, surfaces }
}

test('a cut keeps its local position while it cools, and a camera jump drops its heat', async t => {
  const { sim, frame, pilot, surfaces } = await opening(t)
  sim.input(frame.localId, { ...idleInput(pilot), fire: 1 })
  frame.events = sim.step(frame.dt)
  const target = sim.state.rocks[pilot.target]
  assert.ok(target)
  const contact = (jumped = false) => {
    const draw = surfaces(jumped).find(d => d.position.distanceTo(target.pos) < .001)
    assert.ok(draw)
    return draw
  }
  const { heat, cut } = contact()
  assert.ok(heat > 0 && cut.length() > .7 && cut.length() < 1.15)
  pilot.fire = 0
  sim.state.time += .05
  const cooling = contact()
  assert.equal(cooling.heat, heat / 2)
  assert.deepEqual(cooling.cut, cut)
  assert.equal(contact(true).heat, 0)
  pilot.fire = 1
  assert.ok(contact().heat > 0)
  pilot.fire = 0
  sim.state.time += .35
  assert.equal(contact().heat, 0)
})

test('a live split replaces the root with full-size blue targets and cools their inward faces', async t => {
  const { sim, frame, pilot, surfaces } = await opening(t)
  const { state, localId } = frame
  const parent = state.rocks[0]
  parent.rare = true
  const children = state.rocks.filter(r => r.parent === parent.id)
  assert.ok(children.length >= 2)

  const initial = surfaces().filter(d => d.position.distanceTo(parent.pos) < .001)
  assert.equal(initial.length, 1)
  assert.equal(initial[0].kind, 3)
  assert.equal(initial[0].face.lengthSq(), 0)
  sim.input(localId, { ...idleInput(pilot), fire: 1 })
  for (let tick = 0; tick < 240 && !parent.respawn; ++tick) sim.step(frame.dt)
  assert.ok(parent.respawn)
  const born = surfaces()
  assert.ok(!born.some(d => d.position.distanceTo(parent.pos) < .001))
  const cuts = children.map(child => {
    const draw = born.find(d => d.position.distanceTo(child.pos) < .001)
    assert.ok(draw)
    assert.ok(Math.abs(child.radius - draw.radius) < .001)
    assert.equal(draw.kind, 3)
    assert.equal(draw.glow, 1)
    const direction = new Vector3().subVectors(parent.pos, child.pos).normalize()
    assert.ok(draw.face.clone().transformDirection(draw.matrix).distanceTo(direction) < .001)
    return draw.face
  })
  sim.input(localId, idleInput(pilot))
  for (let tick = 0; tick < 60; ++tick) sim.step(frame.dt)
  state.hotZone.radius = 0
  const cold = surfaces()
  children.forEach((child, i) => {
    const draw = cold.find(d => d.position.distanceTo(child.pos) < .001)
    assert.ok(draw)
    assert.equal(draw.kind, 2)
    assert.equal(draw.glow, 0)
    assert.ok(draw.face.distanceTo(cuts[i]) < .001)
  })
})

test('all live chips fit in view without adding debris for their reserved slots', async t => {
  const { scene, pilot, frame, surfaces } = await opening(t)
  const { state } = frame
  const belt = scene.children.find(obj => obj instanceof Belt)
  assert.ok(belt)
  // The return corridor puts the entire combat sphere inside this camera.
  pilot.pos = { x: 0, y: 0, z: 1680 }
  const roots = state.rocks.filter(r => r.parent === undefined)
  for (const root of roots) root.radius = 34
  state.rocks = roots.slice()
  assert.equal(surfaces().length, ROOT_ROCKS)
  const debris = belt.near.length
  const random = seededRandom(++state.seed)
  reserveChips(state.rocks, random)
  assert.equal(surfaces().length, ROOT_ROCKS)
  assert.equal(belt.near.length, debris)
  const contributors = state.rocks.map(() => new Set<number>())
  for (const root of roots) fracture(state, root, contributors, random)
  const draws = surfaces()
  assert.equal(draws.length, MAX_ACTIVE_ROCKS)
  assert.ok(draws.every(d => d.face.lengthSq() > .99))
  const last = state.rocks.at(-1)!
  assert.ok(draws.some(d => d.position.distanceTo(last.pos) < .001))
})

test('a returning root gathers inert fragments, waits for the cutter and resumes at full size', async t => {
  const { scene, sim, frame, pilot, surfaces } = await opening(t)
  const { state, localId } = frame
  const root = state.rocks[0]
  for (const other of state.rocks) if (other !== root) other.respawn = Infinity
  const cue = () => scene.children.filter((obj): obj is SurfaceBatch =>
    obj instanceof SurfaceBatch && obj.material.transparent && obj.count > 0)

  const fire = (down: boolean) => sim.input(localId, { ...idleInput(pilot), fire: down ? 1 : 0 })
  fire(true)
  for (let i = 0; i < 180 && !root.respawn; ++i) sim.step(frame.dt)
  assert.ok(root.respawn)
  surfaces()
  assert.equal(cue().length, 0)
  fire(false)
  for (let i = 0; i < 1200 && root.respawn > .30; ++i) sim.step(frame.dt)
  assert.equal(surfaces().length, 0)
  assert.ok(cue().length)
  for (const batch of cue()) {
    assert.equal(batch.material.depthWrite, false)
    for (let i = 0; i < batch.count; ++i) assert.ok(batch.geometry.attributes.geology.getZ(i) < 0)
  }

  fire(true)
  for (let i = 0; i < 30; ++i) sim.step(frame.dt)
  assert.ok(root.respawn > .5 && root.respawn <= 1)
  assert.equal(surfaces(true).length, 0)
  assert.ok(cue().length)
  const saved = pilot.pos
  pilot.pos = { ...root.pos, z: root.pos.z + root.radius + 12 }
  surfaces()
  assert.equal(cue().length, 0)
  pilot.pos = saved
  fire(false)
  for (let i = 0; i < 61; ++i) sim.step(frame.dt)
  const live = surfaces()
  assert.equal(live.length, 1)
  assert.ok(live[0].position.distanceTo(root.pos) < .001)
  assert.ok(Math.abs(live[0].radius - root.radius) < .001)
  assert.equal(cue().length, 0)
})

test('only the unclaimed chip crumbles when its sibling stays under the cutter', async t => {
  const { scene, sim, frame, pilot, surfaces } = await opening(t)
  const { state, localId } = frame
  const root = state.rocks[0]
  for (const other of state.rocks) if (other !== root) other.respawn = Infinity
  const debris = () => scene.children.filter((obj): obj is SurfaceBatch =>
    obj instanceof SurfaceBatch && obj.material.transparent && obj.count > 0)

  const fire = () => sim.input(localId, { ...idleInput(pilot), fire: 1 })
  fire()
  for (let i = 0; i < 180 && !root.respawn; ++i) sim.step(frame.dt)
  sim.input(localId, idleInput(pilot))
  const [cut, loose] = state.rocks.filter(r => r.parent === root.id)
  for (let i = 0; i < 1200 && chipSecondsLeft(state.rocks, cut) > .12; ++i) sim.step(frame.dt)
  pilot.pos = { ...cut.pos, z: cut.pos.z + 75 }
  const earnings = pilot.earned
  assert.equal(surfaces().length, 2)
  assert.ok(debris().length)

  fire()
  for (let i = 0; i < 10; ++i) frame.events = sim.step(frame.dt)
  assert.ok(loose.respawn)
  assert.equal(pilot.earned, earnings)
  const live = surfaces()
  assert.equal(live.length, 1)
  assert.ok(live[0].position.distanceTo(cut.pos) < .001)
  assert.ok(Math.abs(live[0].radius - cut.radius) < .001)
  assert.ok(debris().length)
  for (const batch of debris()) {
    assert.equal(batch.material.depthWrite, false)
    const { geology } = batch.geometry.attributes
    for (let i = 0; i < batch.count; ++i) {
      assert.ok(geology.getZ(i) < 0)
      assert.equal(geology.getY(i), 0)
    }
  }

  // A camera jump clears the loose grit. Keep cutting past the deadline,
  // then show the paid state before its reliable mine event arrives.
  assert.equal(surfaces(true).length, 1)
  assert.equal(debris().length, 0)
  frame.events = []
  let receipt = frame.events
  for (let i = 0; i < 60 && !cut.respawn; ++i) {
    surfaces()
    receipt = sim.step(frame.dt)
  }
  assert.equal(receipt.filter(e => e.kind === 'mine' && e.target === cut.id).length, 1)
  assert.equal(surfaces().length, 0)
  assert.equal(debris().length, 0)
  frame.events = receipt
  surfaces()
  assert.equal(debris().length, 0)
})
