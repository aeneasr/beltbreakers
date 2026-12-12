import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Mesh, PerspectiveCamera, Quaternion, Vector3, WebGLRenderTarget } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { FLEET } from '../src/fleet'
import { CabinSun } from '../src/render/cabin-sun'
import { Canopy } from '../src/render/canopy'
import { ChaseCamera } from '../src/render/camera'
import { targetReadout } from '../src/render/cockpit'
import { idleInput, Simulation } from '../src/sim'
import { aim } from '../src/sim/aim'
import { TutorialFlight } from '../src/tutorial/flight'
import type { GameFrame } from '../src/types'

async function cockpit(id: string) {
  const file = await readFile(new URL(`../public/cockpits/${id}.glb`, import.meta.url))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')
  return scene
}

test('The flight deck quotes a rare hot fracture and its chip, then clears the old target', () => {
  const sim = new Simulation(1917)
  const { state } = sim
  const pilot = state.pilots[sim.join({ ship: 0, name: 'Pilot' })]
  const rock = state.rocks[pilot.target]
  rock.rare = true
  rock.hp = 1
  const opening = targetReadout(state, pilot)
  assert.ok(opening.rare && opening.hot)
  assert.equal(opening.cash, '$1.2M')
  assert.match(opening.subject, /^BIG /)
  sim.input(pilot.id, { ...idleInput(pilot), fire: 1 })
  const mine = sim.step(1 / 60).find(event => event.kind === 'mine' && event.actor === pilot.id)
  assert.equal(mine?.cash, 1_200_000)
  // The reticle can still refer to the broken rock on the payout frame.
  const cleared = targetReadout(state, pilot)
  assert.equal(cleared.caption, 'EARNED')
  assert.equal(cleared.health, 0)
  const chip = state.rocks.find(child => child.parent === rock.id && !child.respawn)!
  const direction = new Vector3().subVectors(chip.pos, pilot.pos).normalize()
  pilot.rot = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), direction)
  aim(state, pilot)
  const next = targetReadout(state, pilot)
  assert.ok(next.rare && next.hot)
  assert.equal(next.cash, '$360K')
  assert.match(next.subject, /^CHIP /)
})

test('The flight deck distinguishes protected ships and active miner bounties', () => {
  const sim = new Simulation(1917)
  const { state } = sim
  const pilot = state.pilots[sim.join({ ship: 4, name: 'Pilot' })]
  const rival = state.pilots[sim.join({ ship: 0, name: 'Miner' })]
  rival.pos = { ...pilot.pos, z: pilot.pos.z + 60 }
  aim(state, pilot)
  const safe = targetReadout(state, pilot)
  assert.equal(safe.caption, 'PROTECTED')
  assert.doesNotMatch(safe.cash, /\$/)
  rival.safe = 0
  rival.mined = 8
  rival.lifeMined = 2
  const live = targetReadout(state, pilot)
  assert.match(live.subject, /^Miner · 55 M$/)
  assert.equal(live.caption, 'BOUNTY')
  assert.equal(live.cash, '$30K')
})

test('All flight decks show the practice total while scanning and the live price on contact', () => {
  for (const ship of FLEET.keys()) {
    const flight = new TutorialFlight({ name: 'Pilot', ship })
    const { state, pilot, progress } = flight
    const read = () => targetReadout(state, pilot, progress)
    function completeTarget(fire: 1 | 2) {
      const start = flight.revision
      for (let i = 0; i < 32 && flight.revision === start; i++) {
        flight.advance(.25, { ...idleInput(pilot), fire }, false)
      }
      assert.equal(flight.revision, start + 1)
    }

    assert.equal(read().cash, '$200K')
    completeTarget(1)
    flight.resetObjective() // Face a chip.
    assert.equal(read().cash, '$60K')
    completeTarget(1)
    flight.resetObjective() // Face the rival.
    assert.equal(read().cash, '$40K')
    completeTarget(2)
    assert.equal(progress.stage, 'return')
    assert.equal(read().subject, 'SCANNING')
    assert.equal(read().caption, 'PRACTICE')
    assert.equal(read().cash, '$300K')
  }
})

test('Kestrel braces eclipse the solar disc at both edges during boost and roll', async () => {
  const canopy = new Canopy(await cockpit('kestrel'))
  const sim = new Simulation(1917)
  const localId = sim.join({ ship: 0, name: 'Pilot' })
  const frame: GameFrame = {
    localId, state: sim.state, dt: 3, paused: false, events: [],
    settings: { volume: 0, music: 0, sensitivity: 1, invertY: false, reducedMotion: false, cockpit: true, quality: 'high' },
  }
  const pilot = frame.state.pilots[localId]
  const camera = new PerspectiveCamera(60, 1280 / 720)
  const chase = new ChaseCamera()
  // The recorded sun center was at (1036, 241) in a 1280 × 720 pilot view.
  function sample(x: number) {
    const sun = new Vector3(x / 640 - 1, 1 - 241 / 360, .5)
      .applyMatrix4(camera.projectionMatrixInverse).normalize()
    return canopy.visibility(sun, camera, frame)
  }
  chase.update(camera, frame, 10)
  assert.equal(sample(1002), 1)
  pilot.boost = true
  chase.update(camera, frame, 10)
  assert.ok(sample(1002) < .5)
  for (const x of [1036, 244]) assert.equal(sample(x), 0)
  for (const x of [160, 310, 960, 1120]) assert.equal(sample(x), 1)
  for (const x of [192, 280, 1000, 1088]) {
    const fraction = sample(x)
    assert.ok(fraction > 0 && fraction < 1, `missing partial solar exposure at x=${x}`)
  }
  pilot.bank = .64
  chase.update(camera, frame, 10)
  assert.equal(sample(1000), 1)
  pilot.bank = -.64
  chase.update(camera, frame, 10)
  assert.equal(sample(1000), 0)
})

test('The shadow camera encloses every cabin through a full turn', async () => {
  const sun = new CabinSun()
  sun.update(new Vector3(1, .6, .3).normalize(), 1, 1, 'high')
  const { camera } = sun.shadow
  const center = sun.target.position
  const depth = sun.position.distanceTo(center)
  // The sphere inside all six camera planes fits at every angle.
  const radius = Math.min(camera.right, -camera.left, camera.top, -camera.bottom,
    depth - camera.near, camera.far - depth)
  const point = new Vector3()
  for (const { id } of FLEET) {
    const model = await cockpit(id)
    let span = 0
    model.traverse(obj => {
      if (!(obj instanceof Mesh)) return
      const positions = obj.geometry.getAttribute('position')
      for (let i = 0; i < positions.count; i++) {
        span = Math.max(span, point.fromBufferAttribute(positions, i).distanceTo(center))
      }
    })
    assert.ok(span > 0 && span < radius, `${id} extends ${span} m from the shadow center`)
  }
  sun.dispose()
})

test('Cabin shadows follow a turn, a narrow viewport and quality changes, and stay cached in eclipse', () => {
  const sun = new CabinSun()
  const direction = new Vector3(.8, .6, 0)
  const { shadow } = sun
  sun.update(direction, 1, 1, 'high')
  const high = shadow.mapSize.x
  assert.ok(sun.castShadow && !shadow.autoUpdate && shadow.needsUpdate)

  // After drawing the map, Three clears the update flag.
  shadow.map = new WebGLRenderTarget(high, high)
  shadow.needsUpdate = false
  sun.update(direction, .6, 1, 'high')
  assert.ok(!shadow.needsUpdate)
  direction.x *= -1
  sun.update(direction, 0, 1, 'high')
  assert.equal(sun.intensity, 0)
  assert.ok(!shadow.needsUpdate)
  sun.update(direction, 1, 1, 'high')
  assert.ok(shadow.needsUpdate && sun.intensity > 0)

  shadow.needsUpdate = false
  sun.update(direction, 1, .8, 'high')
  assert.ok(shadow.needsUpdate)
  shadow.needsUpdate = false
  sun.update(direction, 1, .8, 'auto')
  const auto = shadow.mapSize.x
  assert.ok(shadow.needsUpdate && auto < high)
  shadow.needsUpdate = false
  sun.update(direction, 1, .8, 'low')
  assert.ok(shadow.needsUpdate && shadow.mapSize.x < auto)
  sun.invalidate()
  assert.equal(shadow.map, null)
  sun.dispose()
})
