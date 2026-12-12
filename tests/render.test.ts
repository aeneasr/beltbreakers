import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Quaternion, Scene, Vector3, type WebGLRenderer } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { FLEET, isBig } from '../src/fleet'
import { ChaseCamera, hullPixels } from '../src/render/camera'
import { solarVisibility } from '../src/render/eclipse'
import { Engines, Thrust, type Nozzle } from '../src/render/engines'
import { Effects } from '../src/render/fx'
import { DriveLight } from '../src/render/illumination'
import { Lighting } from '../src/render/light'
import { Resolution } from '../src/render/resolution'
import { Silhouette } from '../src/render/silhouette'
import { SUN_DIR } from '../src/render/sky'
import { idleInput, Simulation } from '../src/sim'
import { integrateFlight } from '../src/sim/flight'
import { fracture } from '../src/sim/split'
import type { GameFrame } from '../src/types'

function exterior(id: string) {
  const file = readFileSync(new URL(`../public/fleet/${id}.glb`, import.meta.url))
  const jsonEnd = 20 + file.readUInt32LE(12)
  const gltf = JSON.parse(file.toString('utf8', 20, jsonEnd))
  const outlets: Nozzle[] = []
  for (const node of gltf.nodes) {
    if (node.name?.startsWith('NOZZLE_')) {
      outlets.push({ center: new Vector3().fromArray(node.translation), radius: node.extras.radius })
    }
  }
  return { gltf, outlets, binary: file.subarray(jsonEnd + 8) }
}

test('shared hull texture names identify byte-identical images in the shipped glTF files', () => {
  const originals = new Map<string, { hull: string; bytes: Buffer }>()
  const shared = new Set<string>()
  for (const craft of FLEET) {
    const { gltf, binary } = exterior(craft.id)
    for (const texture of gltf.textures) {
      const image = gltf.images[texture.source]
      const name = texture.name || image.name
      if (!name) continue
      const { byteOffset = 0, byteLength } = gltf.bufferViews[image.bufferView]
      const bytes = binary.subarray(byteOffset, byteOffset + byteLength)
      const original = originals.get(name)
      if (original) {
        assert.ok(original.bytes.equals(bytes), `${craft.name} has a different image under the shared name ${name}`)
        if (original.hull !== craft.id) shared.add(name)
      } else originals.set(name, { hull: craft.id, bytes })
    }
  }
  assert.ok(shared.size > 0)
})

test('auto preserves native 1080p and budgets high-density displays separately from high', () => {
  const display = new Resolution()
  assert.equal(display.ratio(1920, 1080, 1, 'auto', 0), 1)
  for (const [w, h] of [[1512, 982], [3840, 2160], [1728, 1117]]) {
    const ratio = display.ratio(w, h, 2, 'auto', 0)
    const pixels = Math.floor(w * ratio) * Math.floor(h * ratio)
    assert.ok(pixels <= 2560 * 1440 && pixels > 3_670_000)
    assert.equal(display.ratio(w, h, 2, 'high', 0), 2)
    assert.ok(display.ratio(w, h, 2, 'low', 0) <= 1)
  }
})

test('isolated hitches do not resize a frame, sustained pressure reduces scale and recovery is slower', () => {
  const display = new Resolution()
  let now = 100
  function draw(count: number, hz: number) {
    let ratio = 0
    for (let i = 0; i < count; ++i) {
      now += 1000 / hz
      ratio = display.ratio(1512, 982, 2, 'auto', now)
    }
    return ratio
  }
  const original = draw(5, 60)
  for (let i = 0; i < 10; ++i) {
    draw(1, 10)
    assert.equal(draw(90, 60), original)
  }
  assert.equal(draw(75, 30), original)
  assert.equal(draw(30, 30), original)
  assert.equal(display.scatter, false)
  const reduced = draw(210, 30)
  assert.ok(reduced < original && reduced >= 1)
  assert.equal(draw(600, 60), reduced)
  assert.equal(draw(1000, 60), original)
  assert.equal(display.scatter, false)
  assert.equal(draw(2100, 60), original)
  assert.equal(display.scatter, true)
  const floor = draw(1200, 30)
  assert.ok(Math.abs(1512 * 982 * floor * floor - 1280 * 720) < 1)
})

test('auto preserves native 720p, holds above 43 Hz and responds to severe pressure in 1080p', () => {
  for (const [width, height] of [[390, 844], [1280, 720], [1920, 1080]]) {
    const display = new Resolution()
    let now = 100
    function advance(seconds: number, fps: number) {
      let scale = 1
      for (let i = 0; i < fps * seconds; ++i) {
        now += 1000 / fps
        scale = display.ratio(width, height, 1, 'auto', now)
      }
      return scale
    }
    assert.equal(advance(10, 44), 1)
    assert.equal(advance(2, 20), 1)
    const underLoad = advance(2, 20)
    const limit = advance(20, 20)
    if (height === 1080) {
      assert.ok(underLoad < 1)
      assert.equal(width * limit, 1280)
      assert.equal(height * limit, 720)
    } else {
      assert.equal(limit, 1)
    }
    assert.equal(display.ratio(width, height, 1, 'high', now), 1)
  }
})

test('low holds 1080p through short stalls, adapts down to 720p and restores detail slowly', () => {
  const display = new Resolution()
  let now = 100
  function fly(seconds: number, fps: number) {
    let scale = 1
    for (let i = 0; i < fps * seconds; ++i) {
      now += 1000 / fps
      scale = display.ratio(1920, 1080, 2, 'low', now)
      assert.equal(display.scatter, false)
      assert.ok(scale <= 1 && scale >= 2 / 3)
    }
    return scale
  }
  assert.equal(fly(2, 24), 1)
  const reduced = fly(2, 24)
  assert.ok(reduced < 1)
  assert.equal(fly(16, 24), 2 / 3)
  assert.equal(fly(12, 60), 2 / 3)
  assert.ok(fly(8, 60) > 2 / 3)
  assert.equal(fly(110, 60), 1)

  assert.ok(fly(5, 24) < 1)
  assert.equal(display.ratio(1920, 1080, 2, 'high', now), 2)
  assert.equal(display.scatter, true)
  assert.ok(fly(5, 24) < 1)
  assert.equal(display.ratio(1920, 1080, 1, 'auto', now), 1)
  assert.equal(display.scatter, true)
})

test('rear power follows forward thrust and the opposite side fires briefly during a strafe', () => {
  const sim = new Simulation(876)
  const dt = 1 / 60
  for (const [ship, craft] of FLEET.entries()) {
    const pilot = sim.state.pilots[sim.join({ name: craft.name, ship })]
    const input = idleInput(pilot)
    const drive = new Thrust()
    let time = 0
    drive.update(pilot, 876, time)
    function fly(ticks: number) {
      for (let i = 0; i < ticks; ++i) {
        integrateFlight(pilot, input, dt)
        time += dt
        drive.update(pilot, 876, time)
      }
    }
    input.forward = 1
    fly(60)
    assert.ok(drive.power > .95)
    input.boost = true
    fly(30)
    assert.ok(drive.power > 1)
    input.boost = false
    input.forward = 0
    input.strafe = -1
    fly(9)
    assert.ok(drive.power < .1 && drive.side > .5)
    fly(40)
    assert.ok(Math.abs(drive.side) < .1)
    input.strafe = 1
    fly(9)
    assert.ok(drive.side < -.5)
    input.strafe = 0
    input.forward = -1
    fly(60)
    assert.ok(drive.power < .01)
    assert.equal(drive.brake, 0)
    input.boost = true
    fly(1)
    pilot.deaths++
    pilot.boost = false
    pilot.vel = { x: 0, y: 0, z: 0 }
    drive.update(pilot, 876, time + dt)
    assert.equal(drive.power, 0)
    assert.equal(drive.side, 0)
    assert.equal(drive.brake, 0)
  }
})

test('release fires two brief forward jets, but running out of boost with forward held does not', () => {
  const scene = new Scene()
  const engines = new Engines(scene)
  const jets = scene.children.find(object => object instanceof InstancedMesh)
  assert.ok(jets)
  const sim = new Simulation(876)
  for (const [ship, craft] of FLEET.entries()) {
    const pilot = sim.state.pilots[sim.join({ name: craft.name, ship })]
    const input = idleInput(pilot)
    const drive = new Thrust()
    let tick = 0
    function fly(ticks: number) {
      for (let i = 0; i < ticks; ++i) {
        integrateFlight(pilot, input, 1 / 60)
        drive.update(pilot, sim.state.seed, ++tick / 60)
      }
      engines.begin(1 / 60)
      engines.steer(pilot, new Vector3(), new Quaternion().copy(pilot.rot), drive)
      engines.finish()
    }

    input.forward = 1
    input.boost = true
    for (let i = 0; i < 190; ++i) {
      fly(1)
      assert.equal(jets.count, 0)
    }
    assert.equal(pilot.boost, false)
    input.boost = false
    input.forward = 0
    fly(6)
    assert.equal(jets.count, 2)
    const local = new Quaternion().copy(pilot.rot).invert()
    const origins: number[] = []
    for (let i = 0; i < 2; ++i) {
      const matrix = new Matrix4()
      jets.getMatrixAt(i, matrix)
      const origin = new Vector3().setFromMatrixPosition(matrix).applyQuaternion(local)
      const direction = new Vector3(0, 0, 1).transformDirection(matrix).applyQuaternion(local)
      assert.ok(direction.z < 0 && origin.x * direction.x > 0)
      origins.push(origin.x)
    }
    assert.ok(origins[0] * origins[1] < 0)
    fly(24)
    assert.equal(jets.count, 0)
  }
  engines.dispose()
})

function observingPilot(ship: number) {
  const sim = new Simulation(876)
  const localId = sim.join({ ship, name: 'Observer' })
  const { state } = sim
  for (const p of state.pilots) if (p.id !== localId) p.respawn = 60
  const frame: GameFrame = {
    state, localId, dt: 1 / 60, paused: false, events: [],
    settings: { volume: 0, music: 0, sensitivity: 1, invertY: false,
      reducedMotion: false, quality: 'auto', cockpit: false },
  }
  return { sim, frame }
}

function openingBreak() {
  const { sim, frame } = observingPilot(0)
  const { state, localId } = frame
  sim.input(localId, { ...idleInput(state.pilots[localId]), fire: 1 })
  for (let tick = 0; tick < 180; tick++) {
    frame.events = sim.step(frame.dt)
    if (frame.events.some(e => e.kind === 'mine' && e.actor === localId && e.target === 0)) {
      sim.input(localId, idleInput(state.pilots[localId]))
      return { sim, frame }
    }
  }
  assert.fail('Opening asteroid did not split')
}

test('a same-field jump clears a mining flash before its normal fade ends', () => {
  const { sim, frame } = openingBreak()
  const { state, localId } = frame
  const camera = new PerspectiveCamera()
  camera.position.copy(state.pilots[localId].pos)
  const effects = new Effects(new Scene(), {
    terrain: { value: null }, slate: { value: null }, regolith: { value: null },
  })
  try {
    effects.update(frame, camera)
    frame.events = sim.step(frame.dt)
    effects.update(frame, camera)
    assert.ok(effects.impact.intensity > 0)
    frame.events = sim.step(frame.dt)
    effects.update(frame, camera, true)
    assert.equal(effects.impact.intensity, 0)
    assert.ok(effects.sources.every(light => !light.intensity))
  } finally {
    effects.dispose()
  }
})

test('chip shadows follow a split, clear on expiry and include the last chip in a dense belt', t => {
  const { sim, frame } = openingBreak()
  const { state } = sim
  const chip = state.rocks.find(r => r.parent === 0 && !r.respawn)
  assert.ok(chip)
  const scene = new Scene()
  const renderer = { domElement: new EventTarget(), shadowMap: {} } as unknown as WebGLRenderer
  const lighting = new Lighting(scene, renderer, { value: null })
  t.after(() => lighting.dispose())
  const discs = scene.children.find(obj => obj instanceof InstancedMesh)
  assert.ok(discs)
  // Isolate this chip from other occluders without altering the simulation.
  const eye = new PerspectiveCamera()
  const old = new Vector3().copy(chip.pos)
  eye.position.copy(old).addScaledVector(SUN_DIR, -50)
  frame.state = { ...state, rocks: [chip] }
  const project = () => {
    frame.state.time = state.time
    lighting.update(eye.position, 'auto', frame.state)
    assert.equal(discs.count, 1)
    const matrix = new Matrix4()
    discs.getMatrixAt(0, matrix)
    return new Vector3().setFromMatrixPosition(matrix)
  }
  const start = project()
  assert.equal(solarVisibility(eye, frame, []), 0)
  for (let tick = 0; tick < 72; tick++) sim.step(frame.dt)
  const shift = project().sub(start)
  assert.ok(shift.length() > 5)
  assert.ok(shift.distanceTo(new Vector3().subVectors(chip.pos, old).projectOnPlane(SUN_DIR)) < .0001)
  eye.position.copy(chip.pos).addScaledVector(SUN_DIR, -50)
  assert.equal(solarVisibility(eye, frame, []), 0)
  for (let tick = 0; tick < 1200 && !chip.respawn; tick++) sim.step(frame.dt)
  assert.ok(chip.respawn)
  lighting.update(eye.position, 'auto', frame.state)
  assert.equal(discs.count, 0)
  assert.equal(discs.visible, false)
  assert.equal(solarVisibility(eye, frame, []), 1)

  // Force several families into the same shadow frustum along the sun axis.
  const contributors = state.rocks.map(() => new Set<number>())
  for (const root of state.rocks) if (isBig(root)) fracture(state, root, contributors, () => .5)
  const chips = state.rocks.filter(r => r.parent !== undefined && !r.respawn)
  assert.ok(chips.length > 16)
  chips.forEach((r, i) => { r.pos = SUN_DIR.clone().multiplyScalar(30 + i * 18) })
  lighting.update(new Vector3(), 'auto', { ...state, rocks: chips })
  assert.equal(discs.count, chips.length)
})

test('a Swift wing eclipses the sun, clears with bank and never covers its own cockpit', async () => {
  const file = readFileSync(new URL('../public/fleet/swift-lod.glb', import.meta.url))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')
  const mesh = scene.getObjectByProperty('isMesh', true)
  assert.ok(mesh instanceof Mesh)
  const { frame } = observingPilot(1)
  const pilot = frame.state.pilots[frame.localId]
  const eye = new PerspectiveCamera(62, 16 / 9, .6, 15_000)
  const hulls: Silhouette[] = []
  hulls[pilot.ship] = new Silhouette()
  hulls[pilot.ship].add(mesh.geometry)
  frame.state.rocks = []
  // The passing Swift stays 2.7 m from the sight line for both attitudes.
  pilot.rot = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), SUN_DIR)
  const wing = new Vector3(1, 0, 0).applyQuaternion(pilot.rot)
  pilot.pos = SUN_DIR.clone().multiplyScalar(18).addScaledVector(wing, 2.7)
  const sunlight = () => solarVisibility(eye, frame, hulls)
  assert.equal(sunlight(), 0)
  pilot.bank = .5
  assert.equal(sunlight(), 1)
  pilot.bank = 0
  frame.settings.cockpit = true
  assert.equal(sunlight(), 1)

  // A second hull at the same projected edge must cover each ray only once.
  frame.settings.cockpit = false
  pilot.pos = SUN_DIR.clone().multiplyScalar(50).addScaledVector(wing, 3)
  const partial = sunlight()
  assert.ok(partial > 0 && partial < 1)
  const wingman = frame.state.pilots[1]
  Object.assign(wingman, { pos: pilot.pos, rot: pilot.rot, bank: 0, ship: pilot.ship, respawn: 0 })
  assert.equal(sunlight(), partial)
  frame.settings.cockpit = true
  assert.equal(sunlight(), partial)
  wingman.respawn = 1
  assert.equal(sunlight(), 1)
})

test('off-axis ship size agrees with direct projection of both ends of a 12 m hull', () => {
  const camera = new PerspectiveCamera(62, 16 / 9, .6, 15000)
  camera.position.set(7, 45, -17)
  camera.rotateY(.65)
  camera.updateMatrixWorld()
  for (const x of [0, 45, 99]) {
    const center = camera.localToWorld(new Vector3(x, 0, -117))
    const axis = new Vector3().subVectors(center, camera.position).cross(camera.up).normalize()
    const tail = center.clone().addScaledVector(axis, 6).project(camera)
    const nose = center.clone().addScaledVector(axis, -6).project(camera)
    const measured = Math.abs(tail.x - nose.x) * 960
    assert.ok(Math.abs(hullPixels(camera, 1080, center, 12) - measured) < 1)
  }
})

test('chase framing clears the first seam and follows the relaunch in both viewport orientations', () => {
  for (const aspect of [16 / 9, 390 / 844]) {
    const camera = new PerspectiveCamera(62, aspect, .6, 15000)
    const chase = new ChaseCamera()
    const sim = new Simulation(876)
    const localId = sim.join({ ship: 0, name: 'Observer' })
    const pilot = sim.state.pilots[localId]
    const frame: GameFrame = {
      localId, dt: 1 / 60, paused: false, state: sim.state, events: [],
      settings: { volume: 0, music: 0, sensitivity: 1, invertY: false,
        reducedMotion: false, quality: 'auto', cockpit: false },
    }
    chase.update(camera, frame, 10.214)
    const seam = new Vector3().copy(pilot.end).project(camera)
    const center = new Vector3().copy(pilot.pos).project(camera)
    assert.ok(Math.abs(seam.y) < .07 && Math.abs(seam.x) < .01)
    assert.ok(center.y < seam.y - .28 && center.y > -.8)
    const before = camera.position.clone()
    pilot.respawn = frame.dt
    chase.update(camera, frame, 10.214)
    frame.events = sim.step(frame.dt)
    chase.update(camera, frame, 10.214)
    assert.ok(camera.position.distanceTo(before) > 1000)
    assert.ok(camera.position.distanceTo(pilot.pos) < 50)
  }
})

test('banked engines keep the same aperture under boost and light only active outlets', () => {
  const scene = new Scene()
  const engines = new Engines(scene)
  const jets = scene.children.find(object => object instanceof InstancedMesh)
  assert.ok(jets)
  const light = new DriveLight()
  const camera = new PerspectiveCamera()
  const pos = new Vector3(810, 36, -1730)
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 1.4)
  camera.position.copy(pos).add(new Vector3(5, 9, 17))
  camera.lookAt(pos)
  camera.updateMatrixWorld()
  const matrix = new Matrix4()
  for (const [ship, craft] of FLEET.entries()) {
    const { outlets } = exterior(craft.id)
    const cruise: Vector3[] = []
    let power = 0
    for (const thrust of [0, 1, 1.8]) {
      engines.begin(1 / 60)
      engines.add(outlets, pos, rotation, ship, thrust, 0)
      engines.finish()
      light.update(outlets, pos, rotation, thrust, craft.team, camera)
      assert.ok(light.flux.value.lengthSq() > power)
      power = light.flux.value.lengthSq()
      const active = light.sources.value.filter(source => source.w > 0)
      assert.equal(active.length, jets.count, craft.name)
      for (const [i, source] of active.entries()) {
        jets.getMatrixAt(i, matrix)
        const scale = new Vector3().setFromMatrixScale(matrix)
        if (thrust === 1) cruise[i] = scale
        if (thrust > 1) assert.deepEqual(scale, cruise[i], `${craft.name} outlet ${i} changed size under boost`)
        const point = new Vector3(source.x, source.y, source.z)
          .applyMatrix4(camera.matrixWorld).applyMatrix4(matrix.invert())
        assert.ok(Math.hypot(point.x, point.y) < .002 && point.z > 0 && point.z < 4, craft.name)
      }
    }
  }
  light.clear()
  assert.equal(light.flux.value.lengthSq(), 0)
  engines.dispose()
})

test('all eight ships keep engine rims above the controls through bank reversals and view changes', () => {
  const yaw = new Vector3(0, 1, 0), roll = new Vector3(0, 0, 1)
  const aim = new Quaternion(), turn = new Quaternion(), point = new Vector3()
  for (const [ship, craft] of FLEET.entries()) {
    const { gltf, outlets } = exterior(craft.id)
    let span = 0
    for (const node of gltf.nodes) {
      if (node.mesh === undefined) continue
      for (const part of gltf.meshes[node.mesh].primitives) {
        const bounds = gltf.accessors[part.attributes.POSITION]
        span = Math.max(span, bounds.max[0] - bounds.min[0])
      }
    }
    assert.ok(outlets.length >= 2 && span > 0)
    for (const aspect of [16 / 9, 390 / 844]) for (const reducedMotion of [false, true]) {
      const camera = new PerspectiveCamera(62, aspect, .6, 15000)
      const chase = new ChaseCamera()
      const sim = new Simulation(876)
      const localId = sim.join({ ship, name: 'Observer' })
      const pilot = sim.state.pilots[localId]
      const input = idleInput(pilot)
      const frame: GameFrame = {
        localId, dt: 1 / 60, paused: false, state: sim.state, events: [],
        settings: { volume: 0, music: 0, sensitivity: 1, invertY: false,
          reducedMotion, quality: 'auto', cockpit: false },
      }
      const previous = new Vector3()
      for (let tick = 0; tick < 120; tick++) {
        input.strafe = tick === 0 ? 0 : tick < 40 ? 1 : tick < 100 ? -1 : 0
        input.rot = aim.copy(pilot.rot).multiply(turn.setFromAxisAngle(yaw, -.4 * input.strafe))
        integrateFlight(pilot, input, frame.dt)
        chase.update(camera, frame, span, outlets)
        point.copy(pilot.pos).project(camera)
        if (tick) assert.ok(previous.distanceTo(point) < .04, `${craft.name} jumped at tick ${tick}`)
        previous.copy(point)
        for (const nozzle of outlets) for (let i = 0; i < 12; i++) {
          const angle = i * Math.PI / 6
          point.set(Math.sin(angle), Math.cos(angle), 0).multiplyScalar(nozzle.radius * 1.3)
            .add(nozzle.center).applyAxisAngle(roll, pilot.bank).applyQuaternion(pilot.rot)
            .add(pilot.pos).project(camera)
          assert.ok(Math.abs(point.x) < 1 && point.y > -.83, `${craft.name} clipped at tick ${tick}`)
        }
        if (tick === 35 || tick === 90) {
          const before = camera.position.clone()
          frame.dt = 0
          frame.settings.cockpit = true
          chase.update(camera, frame, span, outlets)
          assert.ok(camera.position.distanceTo(pilot.pos) < 2)
          frame.settings.cockpit = false
          chase.update(camera, frame, span, outlets)
          assert.ok(camera.position.distanceTo(before) < .001)
          frame.dt = 1 / 60
        }
      }
    }
  }
})
