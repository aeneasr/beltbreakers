import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { InstancedBufferGeometry, Mesh, PerspectiveCamera, Scene } from 'three'
import { isBig } from '../src/fleet'
import { eventPacket, readEvents } from '../src/net/protocol'
import { Effects } from '../src/render/fx'
import { idleInput, Simulation } from '../src/sim'
import type { GameFrame } from '../src/types'

function flight(t: TestContext) {
  const sim = new Simulation(876)
  const localId = sim.join({ name: 'Observer', ship: 0 })
  const { state } = sim
  for (const p of state.pilots) if (p.bot) p.respawn = 90
  for (const rock of state.rocks) rock.respawn = 90
  const pilot = state.pilots[localId]
  pilot.pos = { x: 277, y: 427, z: 208 }
  pilot.rot = { x: 0, y: 0, z: 0, w: 1 }
  pilot.safe = 0
  const camera = new PerspectiveCamera()
  camera.position.copy(pilot.pos)
  camera.position.z += 19
  const frame: GameFrame = {
    state, localId, dt: 1 / 60, events: [], paused: false,
    settings: { volume: 0, music: 0, sensitivity: 1, invertY: false,
      reducedMotion: false, quality: 'high', cockpit: false },
  }
  const scene = new Scene()
  const effects = new Effects(scene, {
    terrain: { value: null }, slate: { value: null }, regolith: { value: null },
  })
  t.after(() => effects.dispose())
  function geometry(name: string) {
    const obj = scene.getObjectByName(name)
    assert.ok(obj instanceof Mesh && obj.geometry instanceof InstancedBufferGeometry)
    return obj.geometry
  }
  function step() {
    frame.events = sim.step(frame.dt)
    effects.update(frame, camera)
  }
  return { sim, frame, pilot, camera, effects, geometry, step }
}

function release(t: TestContext, rare: boolean) {
  const take = flight(t)
  const { sim, pilot, frame, step } = take
  const root = frame.state.rocks.find(r => isBig(r) && !!r.rare === rare)
  assert.ok(root)
  root.respawn = 0
  root.pos = { ...pilot.pos, z: pilot.pos.z - 64 }
  sim.input(pilot.id, { ...idleInput(pilot), fire: 1 })
  for (let i = 0; i < 250 && !pilot.mined; i++) step()
  assert.ok(frame.events.some(e => e.kind === 'mine' && e.target === root.id))
  sim.input(pilot.id, idleInput(pilot))
  return { ...take, root }
}

test('a rock in front of a fracture masks the ship flash without dimming the source on the debris', t => {
  const { effects, frame, camera, pilot, root } = release(t, false)
  const source = effects.sources[0]
  const raw = source.intensity
  const clear = effects.impact.intensity
  assert.ok(clear > 0 && clear < raw)
  const blocker = frame.state.rocks.find(r => r.parent === undefined && r !== root)!
  blocker.radius = 13
  blocker.respawn = 0
  blocker.pos = { ...pilot.pos, z: pilot.pos.z - 32 }
  // Sample the same instant at three different amounts of cover.
  frame.events = []
  effects.update(frame, camera)
  assert.equal(effects.impact.intensity, 0)
  assert.equal(source.intensity, raw)
  blocker.pos.x += 12
  effects.update(frame, camera)
  assert.ok(effects.impact.intensity > 0 && effects.impact.intensity < clear)
  blocker.pos.x += 23
  effects.update(frame, camera)
  assert.equal(effects.impact.intensity, clear)
  assert.equal(source.intensity, raw)
})

test('a blue split sends out small cobalt fragments that clear while its mineable pieces remain', t => {
  const { frame, effects, root, geometry, step } = release(t, true)
  const children = frame.state.rocks.filter(r => r.parent === root.id && !r.respawn)
  assert.ok(children.length >= 2)
  const smallest = Math.min(...children.map(rock => rock.radius))
  const rock = geometry('Fractured crust')
  const slabs = geometry('Slabs and plating')
  const { iTint } = slabs.attributes
  assert.equal(rock.instanceCount, 1)
  assert.ok(slabs.instanceCount > 0)
  assert.ok(effects.impact.color.b > effects.impact.color.r)
  for (let i = 0; i < slabs.instanceCount; ++i) {
    assert.ok(iTint.getZ(i) > iTint.getX(i))
    assert.ok(2 * iTint.getW(i) < smallest)
  }
  for (let tick = 0; tick < 72; ++tick) step()
  assert.equal(rock.instanceCount, 0)
  assert.equal(slabs.instanceCount, 0)
  assert.ok(children.every(r => !r.respawn && r.hp > 0 && r.rare))
})

test('a late fracture keeps the original ore color after the next seam changes', t => {
  for (const rare of [true, false]) {
    const { frame, effects, root, camera, geometry } = release(t, rare)
    const packet = eventPacket(frame.events, frame.state.seed)
    // Let a newer ore snapshot reach the guest before the reliable receipt.
    root.rare = !rare
    effects.reset()
    frame.events = []
    readEvents(packet, frame.state, frame.events)
    effects.update(frame, camera)
    const crust = geometry('Fractured crust')
    const slabs = geometry('Slabs and plating')
    assert.equal(crust.instanceCount, 1)
    assert.equal(crust.attributes.iTint.getY(0) < 0, rare)
    assert.ok(slabs.instanceCount > 0)
    const tint = slabs.attributes.iTint
    assert.equal(tint.getZ(0) > tint.getX(0), rare)
    frame.events = []
    frame.state.time += .08
    effects.update(frame, camera)
    for (const light of [effects.impact, effects.sources[0]]) {
      assert.ok(light.intensity > 0)
      assert.equal(light.color.b > light.color.r, rare)
    }
  }
})

test('a second pulse reaches the shield during the audio cooldown and hull hits leave no new field', t => {
  const { sim, frame, pilot, geometry, effects, step } = flight(t)
  const enemy = frame.state.pilots[sim.join({ name: 'Rival', ship: 7 })]
  enemy.respawn = enemy.safe = 0
  enemy.pos = { ...pilot.pos, z: pilot.pos.z - 37 }
  sim.input(pilot.id, { ...idleInput(pilot), fire: 2 })
  const field = geometry('Shield discharge')
  let first = 0, pulses = 0, broken = false, hull = false
  for (let i = 0; i < 80 && !hull; ++i) {
    step()
    if (!frame.events.some(e => e.kind === 'pulse' && e.target === -enemy.id - 2)) continue
    ++pulses
    const { r, g, b } = effects.impact.color
    if (pulses === 1) {
      first = field.instanceCount
      assert.ok(first > 0 && b > r)
    } else if (pulses === 2) {
      assert.ok(!frame.events.some(e => e.kind === 'hit'))
      assert.equal(field.instanceCount, first * 2)
      assert.ok(b > r)
    } else if (frame.events.some(e => e.kind === 'shield')) {
      broken = true
      assert.equal(field.instanceCount, first * 2)
      assert.ok(g > b && b > r)
    } else if (broken) {
      hull = true
      assert.equal(field.instanceCount, first)
      assert.ok(r > b)
    }
  }
  assert.ok(broken && hull)
})

test('a guest catching up across a refit cannot attach old strikes to the replacement ship', t => {
  const { sim, frame, pilot, camera, effects, geometry } = flight(t)
  const enemy = frame.state.pilots[sim.join({ name: 'Rival', ship: 7 })]
  enemy.respawn = enemy.safe = 0
  enemy.pos = { ...pilot.pos, z: pilot.pos.z - 37 }
  assert.ok(sim.queueRefit(enemy.id, { name: enemy.name, ship: 4 }))
  sim.input(pilot.id, { ...idleInput(pilot), fire: 2 })
  // A hidden guest can receive several snapshots before drawing again.
  for (let i = 0; i < 300 && enemy.ship !== 4; ++i) {
    const events = sim.step(frame.dt)
    if (events.length) readEvents(eventPacket(events, frame.state.seed), frame.state, frame.events)
    if (enemy.respawn) sim.input(pilot.id, idleInput(pilot))
  }
  assert.ok(frame.events.some(e => e.kind === 'shield'))
  assert.ok(frame.events.some(e => e.kind === 'spawn' && e.actor === enemy.id))
  assert.equal(enemy.ship, 4)
  effects.update(frame, camera)
  assert.equal(geometry('Shield discharge').instanceCount, 0)
  assert.equal(geometry('Cutters and pulses').instanceCount, 0)
  assert.equal(effects.impact.intensity, 0)
  sim.input(enemy.id, { ...idleInput(enemy), fire: 1 })
  frame.events = sim.step(frame.dt)
  effects.update(frame, camera)
  assert.ok(geometry('Cutters and pulses').instanceCount > 0)
})
