import assert from 'node:assert/strict'
import test from 'node:test'
import { Quaternion, Vector3 } from 'three'
import { BELT_RADIUS, isBig, RANGE, TEAM_SIZE } from '../src/fleet'
import { idleInput, Simulation } from '../src/sim'
import { resolveAim, traceSight } from '../src/sim/aim'
import { createField, distanceSq, isHot, MAX_ACTIVE_ROCKS, ROOT_ROCKS, seededRandom } from '../src/sim/field'
import { chipSecondsLeft, fracture, positionChips } from '../src/sim/split'
import type { Asteroid, Pilot } from '../src/types'

const dt = 1 / 60

test('both teams get a clear blue seam at equal range, and rare ore also occurs in the outer clusters', () => {
  const layouts = new Set<string>()
  for (let seed = 0; seed < 32; seed++) {
    const { state } = new Simulation(seed)
    const roots = state.rocks.filter(r => r.parent === undefined)
    const blue = roots.filter(r => r.rare)
    assert.equal(roots.length, ROOT_ROCKS)
    assert.equal(blue.length, 14)
    assert.deepEqual(state.rocks, createField(seed).rocks)
    layouts.add(blue.map(r => r.id).join(','))
    assert.ok(blue.some(r => !isHot(r, state)))
    const ranges = [0, TEAM_SIZE].map((id, side) => {
      const pilot = state.pilots[id]
      const seam = state.rocks[4 + side]
      assert.equal(seam.rare, true)
      assert.equal(seam.maxHp, state.rocks[4].maxHp)
      assert.ok(isHot(seam, state))
      const hit = traceSight(state, pilot, seam.pos)
      assert.equal(hit.target, seam.id)
      assert.ok(hit.distance < RANGE)
      const forward = Math.abs(seam.pos.z - pilot.pos.z)
      const lateral = Math.hypot(seam.pos.x - pilot.pos.x, seam.pos.y - pilot.pos.y)
      assert.ok(lateral > forward * 0.25 && lateral < forward * 0.45)
      return hit.distance
    })
    assert.equal(ranges[0], ranges[1])
  }
  assert.equal(layouts.size, 32)
})

test('simultaneous splits stay in the belt and leave clearance between every solid surface', () => {
  for (const seed of [0, 7, 37, 124, 876, 1458, 2267, 0xffff_ffff]) {
    const { state } = new Simulation(seed)
    const { rocks } = state
    const slots = rocks.length
    const contributors = rocks.map(() => new Set<number>())
    for (const r of rocks) {
      if (r.parent !== undefined) continue
      const pieces = rocks.filter(p => p.parent === r.id)
      if (!isBig(r)) {
        assert.equal(pieces.length, 0)
        continue
      }
      assert.ok(pieces.length === 2 || pieces.length === 3)
      assert.ok(pieces.every(p => p.respawn && !p.hp))
      r.hp = 0
      fracture(state, r, contributors, seededRandom(seed))
      assert.ok(r.respawn > 0)
      for (const piece of pieces) {
        assert.equal(piece.respawn, 0)
        assert.equal(piece.hp, piece.maxHp)
        assert.equal(piece.rare, r.rare)
        assert.ok(piece.radius < r.radius && piece.maxHp < r.maxHp)
        assert.ok(!isBig(piece))
      }
    }
    const visible = rocks.filter(r => !r.respawn)
    assert.equal(rocks.length, slots)
    assert.ok(visible.length <= MAX_ACTIVE_ROCKS)
    for (const age of [0, 0.3, 0.6, 1.2, 15]) {
      positionChips(rocks, age)
      for (const [i, r] of visible.entries()) {
        assert.ok(Math.hypot(r.pos.x, r.pos.y, r.pos.z) + r.radius <= BELT_RADIUS + 1e-8)
        for (let j = 0; j < i; j++) {
          const other = visible[j]
          assert.ok(distanceSq(r.pos, other.pos) > (r.radius + other.radius) ** 2)
        }
      }
    }
  }
})

function openSeam(seed: number, ship: number) {
  const sim = new Simulation(seed)
  const { pilots, rocks } = sim.state
  const p = pilots[sim.join({ name: 'Breaker', ship })]
  for (const other of pilots) if (other !== p) other.respawn = Infinity
  const parent = rocks[p.target]
  const pair = rocks.filter(rock => rock.parent === parent.id)
  assert.equal(pair.length, 2)
  sim.input(p.id, { ...idleInput(p), fire: 1 })
  for (let i = 0; i < 120 && !parent.respawn; i++) sim.step(dt)
  assert.equal(p.mined, 1)
  assert.ok(parent.respawn > 0 && pair.every(c => !c.respawn))
  return { sim, p, pair, parent }
}

function pointAt(sim: Simulation, p: Pilot, rock: Asteroid, firing: boolean) {
  const heading = new Vector3().subVectors(rock.pos, p.pos).normalize()
  const rot = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), heading)
  sim.input(p.id, { ...idleInput(p), rot, fire: firing ? 1 : 0 })
}

test('a centered cutter misses the new pair, then either pilot can turn to mine both pieces', () => {
  // A background rock draws the assisted ray toward a fresh piece on
  // these two maps. Aiming straight must still go between the pieces.
  for (const [seed, ship] of [[1190, 0], [1848, 4]]) {
    const { sim, p, pair } = openSeam(seed, ship)
    const { rocks } = sim.state
    const gap = distanceSq(pair[0].pos, pair[1].pos)
    const preview = structuredClone(rocks)
    positionChips(preview, 0.5)
    for (let tick = 0; tick < 30; tick++) {
      const aim = resolveAim(sim.state, p)
      for (const child of pair) {
        assert.notEqual(aim.target, child.id)
        assert.equal(traceSight(sim.state, p, child.pos).target, child.id)
      }
      sim.step(dt)
    }
    assert.ok(distanceSq(pair[0].pos, pair[1].pos) > gap)
    for (const c of pair) {
      assert.equal(c.hp, c.maxHp)
      assert.ok(distanceSq(preview[c.id].pos, c.pos) < 1e-12)
    }
    for (const c of pair) {
      pointAt(sim, p, c, true)
      for (let tick = 0; tick < 90 && !c.respawn; tick++) sim.step(dt)
      assert.ok(c.respawn && !c.hp)
    }
    assert.equal(p.mined, 3)
    assert.ok(rocks.filter(r => r.parent !== undefined).every(r => r.respawn))
  }
})

test('an active cut can finish past expiry before the parent returns', () => {
  const { sim, p, pair, parent } = openSeam(876, 0)
  const { rocks } = sim.state
  const [cut, untouched] = pair
  assert.equal(chipSecondsLeft(rocks, parent), Infinity)
  assert.equal(chipSecondsLeft(rocks, cut), 16)
  sim.input(p.id, idleInput(p))
  for (let i = 0; i < 15 * 60; i++) sim.step(dt)
  assert.ok(Math.abs(chipSecondsLeft(rocks, untouched) - 1) < 1e-8)
  pointAt(sim, p, cut, false)
  for (let i = 0; i < 50; i++) sim.step(dt)
  pointAt(sim, p, cut, true)
  for (let i = 0; i < 20; i++) sim.step(dt)
  assert.ok(cut.hp > 0 && cut.hp < cut.maxHp && !cut.respawn)
  assert.ok(untouched.respawn && !untouched.hp)
  assert.equal(chipSecondsLeft(rocks, cut), 0)
  assert.equal(chipSecondsLeft(rocks, untouched), Infinity)
  assert.ok(parent.respawn > 0)
  for (let i = 0; i < 40; i++) sim.step(dt)
  assert.equal(p.mined, 2)
  assert.ok(cut.respawn && parent.respawn)
  assert.equal(chipSecondsLeft(rocks, cut), Infinity)
  sim.input(p.id, idleInput(p))
  for (let i = 0; i < 4 * 60; i++) sim.step(dt)
  assert.equal(parent.respawn, 0)
  assert.equal(parent.hp, parent.maxHp)
  assert.ok(pair.every(c => c.respawn))
})

test('a miner can take a full blue split but the same return route pays ordinary rates next time', () => {
  for (const [id, ship] of [[14, 0], [79, 4]]) {
    const sim = new Simulation(876)
    const { rocks, pilots } = sim.state
    const p = pilots[sim.join({ name: 'Prospector', ship })]
    for (const other of pilots) if (other !== p) other.respawn = Infinity
    // At this seed both return lanes look onto a large blue asteroid.
    const root = rocks[id]
    const chips = rocks.filter(r => r.parent === id)
    const initial = new Set(rocks.filter(r => r.rare && r.parent === undefined))
    p.pos = { ...root.pos, z: root.pos.z + (p.team ? -180 : 180) }
    function mine(target: Asteroid) {
      pointAt(sim, p, target, true)
      for (let tick = 0; tick < 240; tick++) {
        const event = sim.step(dt).find(e => e.kind === 'mine')
        if (event) {
          sim.input(p.id, idleInput(p))
          assert.equal(event.target, target.id)
          return event.cash
        }
      }
      assert.fail('The pilot could not mine the selected rock.')
    }

    assert.equal(mine(root), 600_000)
    for (let i = 0; i < 90; i++) sim.step(dt)
    assert.deepEqual(chips.map(mine), [180_000, 180_000, 180_000])
    assert.ok(root.rare && chips.every(c => c.rare))
    for (let attempt = 0; attempt < 2; attempt++) {
      const earned = p.earned
      for (let i = 0; i < 1250 && root.respawn; i++) sim.step(dt)
      assert.equal(p.earned, earned)
      assert.equal(root.respawn, 0)
      assert.ok(!root.rare && chips.every(c => !c.rare))
      const current = rocks.filter(r => r.rare && r.parent === undefined)
      assert.equal(current.length, initial.size)
      assert.equal(current.filter(r => !initial.has(r)).length, 1)
      assert.equal(mine(root), 200_000)
    }
  }
})

test('an occupied cluster waits for a safe replacement without changing a claimed or damaged rock', () => {
  const sim = new Simulation(12)
  const { rocks, pilots } = sim.state
  const p = pilots[sim.join({ name: 'Lookout', ship: 0 })]
  for (const other of pilots) if (other !== p) other.respawn = Infinity
  // A prior cut protects every other ordinary candidate. Leave one full
  // rock in sight. The blue rock will finish its return on the next step.
  const [candidate, , , , old] = rocks
  for (const r of rocks) if (!r.rare && r !== candidate && r.parent === undefined) r.hp--
  old.hp = 0
  old.respawn = dt
  sim.step(dt)
  assert.equal(p.target, candidate.id)
  assert.ok(!old.rare && !candidate.rare)
  assert.equal(rocks.filter(r => r.rare && r.parent === undefined).length, 13)

  // Move beside the candidate, then keep the sight on it from outside
  // cutter range. Neither condition should cause a price change.
  p.pos = { ...candidate.pos, x: candidate.pos.x + 90 }
  for (let i = 0; i < 75; i++) sim.step(dt)
  assert.notEqual(p.target, candidate.id)
  assert.ok(!candidate.rare)
  p.pos = { ...candidate.pos, z: candidate.pos.z + RANGE + 45 }
  for (let i = 0; i < 75; i++) sim.step(dt)
  assert.equal(traceSight(sim.state, p).target, candidate.id)
  assert.notEqual(p.target, candidate.id)
  assert.ok(!candidate.rare)
  p.pos.x += 500
  for (let i = 0; i < 75; i++) sim.step(dt)
  assert.ok(candidate.rare && !old.rare)
  assert.equal(rocks.filter(r => r.rare && r.parent === undefined).length, 14)
  assert.deepEqual(sim.state.teamCash, [0, 0])
})

test('a hidden replacement keeps its new deposit when it comes back into view', () => {
  const sim = new Simulation(123)
  const { rocks, pilots } = sim.state
  for (const p of pilots) p.respawn = Infinity
  // All other ordinary candidates have already been cut. Only one
  // empty slot can carry the next deposit in the central cluster.
  for (const r of rocks) if (!r.rare && r.parent === undefined) r.hp--
  const old = rocks[4], next = rocks[0]
  old.hp = next.hp = 0
  old.respawn = dt
  next.respawn = 3
  sim.step(dt)
  assert.ok(next.respawn && next.rare && !old.rare)
  for (let i = 0; i < 190; i++) sim.step(dt)
  assert.equal(next.respawn, 0)
  assert.ok(next.rare && !old.rare)
  assert.ok(rocks.filter(r => r.parent === next.id).every(r => r.rare && r.respawn))
})

test('successive waves of blue returns keep the supply and avoid recent locations', () => {
  const large = [0, 0, 0]
  for (let seed = 0; seed < 100; seed++) {
    const sim = new Simulation(seed)
    const { state } = sim
    for (const p of state.pilots) p.respawn = Infinity
    const roots = state.rocks.filter(r => r.parent === undefined)
    const retired = new Set<number>()
    for (let wave = 0; wave < 3; wave++) {
      // Bring the entire field to the end of one cooldown. This puts
      // both deposits in each rich cluster in competition for a new site.
      state.time += 20
      for (const r of roots) if (r.rare) {
        retired.add(r.id)
        r.hp = 0
        r.respawn = dt
      }
      sim.step(dt)
      const current = roots.filter(r => r.rare)
      assert.equal(current.length, 14)
      assert.ok(current.every(r => !r.respawn && !retired.has(r.id)))
      // The central cluster includes the opening pair and the next ten
      // central rocks. Slots 2 and 3 are the distant approach gates.
      assert.equal(current.filter(r => r.id < 2 || (r.id >= 4 && r.id < 14)).length, 2)
      large[wave] += current.filter(isBig).length
    }
  }
  // A rule that always uses the first idle small rock eventually removes
  // every opportunity for a rare split. Check every wave independently.
  assert.ok(large.every(count => count > 0))
})
