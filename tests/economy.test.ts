import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BACKUP_MAX_BYTES, CAREER_KEY, Career, compactCash, formatCash, shipPrice, upgradePrice } from '../src/economy'
import { ASSIST_REWARD, FLEET, MAX_LEVEL, MINE_REWARD, TEAM_SIZE, effectiveStats } from '../src/fleet'
import { Simulation, idleInput } from '../src/sim'
import type { Upgrades } from '../src/types'

function disk() {
  const data = new Map<string, string>()
  let writes = 0
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      writes++
      data.set(key, value)
    },
    get writes() { return writes },
  }
}

test('dollar labels keep exact payouts and never show a win below the goal', () => {
  assert.equal(formatCash(0), '$0')
  assert.equal(formatCash(1_200_000), '$1,200,000')
  assert.equal(formatCash(100_005_000), '$100,005,000')
  assert.equal(compactCash(0), '$0')
  assert.equal(compactCash(900), '$900')
  assert.equal(compactCash(25_000), '$25K')
  assert.equal(compactCash(1_250_000), '$1.25M')
  assert.equal(compactCash(99_995_000), '$99.995M')
  assert.equal(compactCash(99_999_999), '$99.999999M')
  assert.equal(compactCash(100_000_000), '$100M')
  assert.equal(compactCash(1_250_000_000), '$1.25B')
})

test('a large hot asteroid buys a cutter that fractures the same rock faster after reload', async () => {
  const store = disk()
  function openingFracture(seed: number) {
    const career = new Career(store)
    const sim = new Simulation(seed)
    const id = sim.join(career.profile('Nova'))
    const pilot = sim.state.pilots[id]
    sim.input(id, { ...idleInput(pilot), fire: 1 })
    for (let tick = 0; tick < 240 && !pilot.mined; tick++) {
      sim.step(1 / 60)
      career.settle(seed, id, pilot.earned)
    }
    assert.equal(pilot.mined, 1)
    assert.equal(pilot.hotMined, 1)
    assert.equal(pilot.earned, 400_000)
    return sim.state.time
  }

  const stockTime = openingFracture(123)
  const hangar = new Career(store)
  assert.equal(hangar.credits, 400_000)
  assert.equal(await hangar.upgrade(0, 'cutter'), true)
  assert.equal(hangar.credits, 100_000)
  assert.ok(openingFracture(123) < stockTime)
})

test('one delayed update pays for a blue chip and a rival bounty before a mid-round departure', () => {
  const store = disk()
  const career = new Career(store)
  const sim = new Simulation(919)
  const { seed, pilots, rocks } = sim.state
  const pilot = pilots[sim.join(career.profile('Nova'))]
  const rival = pilots[sim.join({ name: 'Ion', ship: 4 })]
  rocks[0].rare = true
  rocks[0].hp = 1
  sim.input(pilot.id, { ...idleInput(pilot), fire: 1 })
  sim.step(1 / 60)
  assert.equal(career.settle(seed, pilot.id, pilot.earned), 1_200_000)

  const chip = rocks.find(rock => rock.parent === 0)
  assert.ok(chip)
  pilot.pos = { ...chip.pos, z: chip.pos.z + 60 }
  chip.hp = 1
  sim.step(1 / 60)
  assert.equal(pilot.earned, 1_560_000)

  rival.lifeMined = 4
  rival.safe = rival.shield = 0
  rival.hull = 1
  rival.pos = { ...pilot.pos, z: pilot.pos.z - 32 }
  sim.input(pilot.id, { ...idleInput(pilot), fire: 2 })
  sim.step(1 / 60)
  assert.equal(pilot.kills, 1)
  assert.equal(career.settle(seed, pilot.id, pilot.earned), 410_000)
  assert.equal(career.settle(seed, pilot.id, pilot.earned), 0)
  career.endFlight()
  assert.equal(new Career(store).credits, 1_610_000)
})

test('a mid-round ship purchase preserves a late assist and the gross race totals through relaunch', async () => {
  const store = disk()
  const career = new Career(store)
  const sim = new Simulation(919)
  const { seed, pilots, rocks, teamCash } = sim.state
  const pilot = pilots[sim.join(career.profile('Nova'))]
  const wing = pilots[sim.join({ name: 'Ion', ship: 0 })]
  const rival = pilots[sim.join({ name: 'Echo', ship: 4 })]
  for (const p of pilots) if (p.bot) p.respawn = 10
  rocks[0].rare = true
  rocks[0].hp = 1
  sim.input(pilot.id, { ...idleInput(pilot), fire: 1 })
  sim.step(1 / 60)
  const settle = () => career.settle(seed, pilot.id, pilot.earned)
  assert.equal(settle(), 1_200_000)

  // Leave a cut in progress while this pilot shops and the round continues.
  const chip = rocks.find(rock => rock.parent === 0)
  assert.ok(chip)
  chip.hp = 2
  pilot.pos = { ...chip.pos, z: chip.pos.z + 120 }
  wing.pos = { ...chip.pos, z: chip.pos.z + 70 }
  sim.step(1 / 60)
  sim.input(pilot.id, idleInput(pilot))
  assert.ok(await career.buy(1))
  assert.ok(await career.equip(1))
  assert.ok(sim.queueRefit(pilot.id, career.profile('Nova')))
  assert.equal(career.credits, 200_000)
  assert.equal(pilot.ship, 0)
  assert.equal(pilot.earned, 1_200_000)
  assert.equal(teamCash[0], 1_200_000)

  sim.input(wing.id, { ...idleInput(wing), fire: 1 })
  sim.step(1 / 60)
  sim.input(wing.id, idleInput(wing))
  assert.equal(settle(), 25_000)
  assert.equal(teamCash[0], 1_585_000)

  // The new ship launches after a real loss. Its pilot keeps the same tally.
  pilot.safe = pilot.shield = 0
  pilot.hull = 1
  rival.pos = { ...pilot.pos, z: pilot.pos.z - 32 }
  sim.input(rival.id, { ...idleInput(rival), fire: 2 })
  sim.step(1 / 60)
  assert.equal(pilot.deaths, 1)
  sim.input(rival.id, idleInput(rival))
  for (let i = 0; i < 125 && pilot.respawn; i++) sim.step(1 / 60)
  assert.equal(pilot.ship, 1)
  assert.equal(pilot.earned, 1_225_000)
  assert.equal(teamCash[0], 1_585_000)
  assert.equal(settle(), 0)
  assert.equal(new Career(store).credits, 225_000)
})

test('a final rare hot fracture and win can exceed the race goal and pay only once', () => {
  const store = disk()
  const career = new Career(store)
  const sim = new Simulation(123)
  const id = sim.join(career.profile('Nova'))
  const { seed, teamCash, pilots, rocks } = sim.state
  const pilot = pilots[id]
  teamCash.fill(99_995_000)
  pilot.earned = teamCash[0]
  assert.equal(career.settle(seed, id, pilot.earned), 99_995_000)
  assert.equal(career.settle(seed, id, 102_200_000), 0)
  rocks[0].rare = true
  rocks[0].hp = 1
  sim.input(id, { ...idleInput(pilot), fire: 1 })
  sim.step(1 / 60)
  assert.deepEqual(teamCash, [101_195_000, 99_995_000])
  assert.equal(pilot.earned, 102_195_000)
  assert.equal(career.settle(seed, id, pilot.earned), 2_200_000)
  assert.equal(career.settle(seed, id, pilot.earned), 0)
  assert.equal(career.settle(seed, id, 102_200_000), 0)
  assert.equal(store.writes, 2)
  const next = new Career(store)
  assert.equal(next.credits, 102_195_000)
  assert.equal(next.settle(seed + 1, id, 102_199_999), 102_199_999)
  assert.equal(new Career(store).credits, 204_394_999)
})

test('a winning assist buys an interceptor even if the only snapshot received is the final one', async () => {
  const store = disk()
  const career = new Career(store)
  const sim = new Simulation(919)
  const { seed, teamCash, pilots, rocks } = sim.state
  const helper = pilots[sim.join(career.profile('Nova'))]
  const finisher = pilots[sim.join({ name: 'Ion', ship: 0 })]
  finisher.pos = { ...helper.pos, z: 165 }
  teamCash[0] = 99_575_000
  rocks[0].hp = 2
  sim.input(helper.id, { ...idleInput(helper), fire: 1 })
  sim.step(1 / 60)
  sim.input(helper.id, idleInput(helper))
  sim.input(finisher.id, { ...idleInput(finisher), fire: 1 })
  sim.step(1 / 60)
  assert.equal(helper.mined, 0)
  assert.equal(finisher.mined, 1)
  assert.equal(teamCash[0], 100_000_000)
  assert.equal(career.settle(seed, helper.id, helper.earned), 1_025_000)
  assert.ok(await career.buy(1))
  assert.equal(career.settle(seed, helper.id, helper.earned), 0)
  assert.equal(new Career(store).credits, 25_000)
})

test('pays missed assists and finishes once across delayed snapshots, rematches and rejoining', () => {
  const store = disk()
  const career = new Career(store)
  assert.equal(career.settle(0, 0, ASSIST_REWARD), ASSIST_REWARD)
  const total = 2 * MINE_REWARD + ASSIST_REWARD
  assert.equal(career.settle(0, 0, total), 2 * MINE_REWARD)
  assert.equal(career.settle(0, 0, MINE_REWARD), 0)
  assert.equal(career.settle(0, 0, total), 0)
  assert.equal(new Career(store).credits, total)
  assert.equal(career.settle(1, 0, MINE_REWARD), MINE_REWARD)
  assert.equal(career.settle(0, 0, total), 0)
  career.endFlight()
  assert.equal(career.settle(1, 0, MINE_REWARD), MINE_REWARD)
  assert.equal(new Career(store).credits, total + 2 * MINE_REWARD)
})

test('ignores malformed snapshots without poisoning valid payouts', () => {
  const career = new Career(null)
  for (const bad of [NaN, Infinity, -1, 2.5, 1_000_000_000]) {
    assert.equal(career.settle(42, 0, bad), 0)
  }
  assert.equal(career.settle(42, TEAM_SIZE * 2, MINE_REWARD), 0)
  assert.equal(career.settle(42, -1, MINE_REWARD), 0)
  assert.equal(career.settle(NaN, 0, MINE_REWARD), 0)
  assert.equal(career.credits, 0)
  assert.equal(career.settle(42, 0, MINE_REWARD), MINE_REWARD)
})

test('both teams start with a free ship. A purchase unlocks the selected hull only', async () => {
  const store = disk()
  const career = new Career(store)
  assert.deepEqual(FLEET.filter((_, id) => career.owned(id)).map(s => s.name), ['Kestrel', 'Wraith'])
  assert.deepEqual(FLEET.map((_, id) => shipPrice(id)), [
    0, 1_000_000, 1_800_000, 2_800_000, 0, 1_000_000, 1_800_000, 2_800_000,
  ])
  assert.equal(await career.equip(4), true)
  const price = shipPrice(1)
  assert.equal(price, 10 * MINE_REWARD)
  career.settle(20, 20, price - ASSIST_REWARD)
  assert.equal(await career.buy(1), false)
  assert.equal(await career.equip(1), false)
  assert.equal(await career.upgrade(1, 'cutter'), false)
  assert.equal(career.credits, price - ASSIST_REWARD)
  career.settle(20, 20, 2 * price)
  assert.equal(await career.buy(1), true)
  assert.equal(career.equipped, 4)
  assert.equal(await career.buy(1), false)
  assert.equal(await career.buy(0), false)
  assert.equal(await career.equip(1), true)
  assert.equal(career.credits, price)

  const loaded = new Career(store)
  assert.equal(loaded.owned(5), false)
  assert.equal(loaded.profile('Pilot').ship, 1)
  assert.equal(loaded.credits, price)
  for (const bad of [-1, FLEET.length, NaN, 1.5]) {
    assert.equal(await loaded.buy(bad), false)
    assert.equal(await loaded.equip(bad), false)
    assert.equal(await loaded.upgrade(bad, 'hull'), false)
  }
  assert.equal(loaded.equipped, 1)
  assert.equal(loaded.credits, price)
})

test('upgrades persist per hull and raise actual flight stats up to the cap', async () => {
  const store = disk()
  const career = new Career(store)
  assert.deepEqual([0, 1, 2, 3].map(upgradePrice), [300_000, 700_000, 1_400_000, 0])
  career.settle(1, 0, upgradePrice(0))
  assert.equal(await career.upgrade(0, 'cutter'), true)
  assert.equal(career.credits, 0)
  assert.equal(await career.upgrade(0, 'cutter'), false)
  assert.equal(career.upgrades(0).cutter, 1)
  career.settle(1, 0, 12_000_000)
  const parts: (keyof Upgrades)[] = ['hull', 'engine', 'cutter', 'pulse']
  for (const part of parts) {
    for (let i = career.upgrades(0)[part]; i < MAX_LEVEL; i++) {
      const before: number = career.credits
      assert.equal(await career.upgrade(0, part), true)
      assert.equal(career.credits, before - upgradePrice(i))
    }
    const balance: number = career.credits
    assert.equal(await career.upgrade(0, part), false)
    assert.equal(career.credits, balance)
  }
  const loaded = new Career(store)
  const flight = loaded.profile('Pilot')
  const stats = effectiveStats(flight)
  for (const key of ['mining', 'combat', 'hull', 'shield', 'speed', 'turn'] as const) {
    assert.ok(stats[key] > FLEET[0][key], key)
  }
  flight.upgrades!.cutter = 0
  assert.equal(loaded.upgrades(0).cutter, MAX_LEVEL)
  assert.equal(await loaded.equip(4), true)
  assert.deepEqual(effectiveStats(loaded.profile('Pilot')), FLEET[4])
})

test('two tabs convert the old balance once and cannot spend a stale upgrade price', async () => {
  const store = disk()
  store.setItem('sunder.career.v1', JSON.stringify({ credits: 1000 }))
  const a = new Career(store)
  const b = new Career(store)
  assert.equal(a.credits, 1_000_000)
  assert.equal(b.credits, 1_000_000)
  a.settle(7, 0, 400_000)
  b.settle(7, 20, 600_000)
  assert.equal(b.credits, 2_000_000)
  assert.equal(await a.upgrade(0, 'engine'), true)
  assert.equal(await b.upgrade(0, 'engine'), false)
  assert.equal(b.upgrades(0).engine, 1)
  assert.equal(await b.upgrade(0, 'engine', 0), false)
  assert.equal(b.credits, 2_000_000 - upgradePrice(0))
  assert.equal(await b.buy(1), true)
  assert.equal(await a.buy(1), false)
  assert.equal(a.credits, 2_000_000 - upgradePrice(0) - shipPrice(1))
  assert.equal(await a.upgrade(0, 'engine'), true)
  b.refresh()
  assert.equal(b.credits, 0)
  assert.equal(b.upgrades(0).engine, 2)
  assert.equal(new Career(store).credits, 0)
})

test('recovers from broken JSON, invalid equipment, credit values and out of range levels', () => {
  const store = disk()
  store.setItem(CAREER_KEY, '{bad')
  const career = new Career(store)
  assert.equal(career.credits, 0)
  assert.equal(career.owned(4), true)
  career.settle(1, 0, MINE_REWARD)
  assert.equal(new Career(store).credits, MINE_REWARD)

  store.setItem(CAREER_KEY, JSON.stringify({
    credits: -550, equipped: 7,
    ships: [{ cutter: 9999, pulse: -1, hull: '2' }, true, [], null],
  }))
  career.refresh()
  assert.equal(career.credits, 0)
  assert.equal(career.equipped, 0)
  assert.equal(career.owned(1), false)
  assert.equal(career.owned(2), false)
  assert.equal(career.owned(4), true)
  assert.deepEqual(career.upgrades(0), { cutter: MAX_LEVEL, hull: 0, pulse: 0, engine: 0 })
})

test('play continues in memory if browser storage is blocked or fills up', async () => {
  const denied = () => { throw new Error('Storage unavailable') }
  for (const store of [null, { getItem: denied, setItem: denied }, { getItem: () => null, setItem: denied }]) {
    const career = new Career(store)
    career.settle(15, 20, shipPrice(5) + upgradePrice(0))
    assert.equal(career.persistent, false)
    assert.equal(await career.buy(5), true)
    assert.equal(await career.equip(5), true)
    assert.equal(await career.upgrade(5, 'hull'), true)
    assert.equal(career.credits, 0)
    assert.equal(career.upgrades(5).hull, 1)
  }
})

test('legacy saves and backups convert once, retain equipment and accept new payouts', async () => {
  // Recorded version 1 backup with an equipped Reaver and a level 1 cutter.
  const file = '{"format":"sunder.career","version":1,"save":{"credits":2900,"equipped":6,"ships":[' +
    '{"hull":0,"engine":0,"cutter":0,"pulse":0},null,null,null,{"hull":0,"engine":0,"cutter":0,"pulse":0},null,' +
    '{"hull":0,"engine":0,"cutter":1,"pulse":0},null]},"checksum":"1370ab19"}'
  const store = disk()
  const legacy = JSON.stringify(JSON.parse(file).save)
  store.setItem('sunder.career.v1', legacy)
  const career = new Career(store)
  assert.equal(career.credits, 2_900_000)
  const converted = career.exportBackup()
  assert.equal(JSON.parse(converted).version, 2)
  assert.equal(JSON.parse(converted).save.credits, 2_900_000)
  const same = career.previewBackup(file)
  assert.equal(same.identical, true)
  assert.equal(await same.restore(), false)
  assert.equal(store.writes, 1)
  assert.equal(career.settle(112, 20, 1_200_000), 1_200_000)
  assert.ok(await career.upgrade(6, 'cutter'))
  const loaded = new Career(store)
  assert.equal(loaded.credits, 3_400_000)
  assert.equal(loaded.equipped, 6)
  assert.equal(loaded.upgrades(6).cutter, 2)
  const prior = loaded.previewBackup(file)
  assert.equal(prior.incoming.credits, 2_900_000)
  assert.equal(prior.current.credits, 3_400_000)
  assert.ok(await prior.restore())
  assert.equal(loaded.credits, 2_900_000)
  assert.equal(loaded.upgrades(6).cutter, 1)
  assert.equal(new Career(store).exportBackup(), converted)
  assert.equal(store.getItem('sunder.career.v1'), legacy)
  const other = new Career(disk())
  assert.throws(() => other.previewBackup(file.replace('2900', '2901')), /backup/i)
  assert.ok(await other.previewBackup(converted).restore())
  assert.equal(other.credits, 2_900_000)
  assert.equal(other.previewBackup(file).identical, true)
})

test('a confirmed transfer replaces a different hangar and keeps the original intact', async () => {
  const home = disk()
  const source = new Career(home)
  source.settle(17, 0, 5_000_000)
  assert.ok(await source.buy(6))
  assert.ok(await source.equip(6))
  assert.ok(await source.upgrade(6, 'cutter'))
  assert.ok(await source.upgrade(6, 'cutter'))
  assert.ok(await source.upgrade(0, 'engine'))
  const file = source.exportBackup()
  const destination = disk()
  const local = new Career(destination)
  local.settle(9, 0, 1_200_000)
  assert.ok(await local.buy(1))
  const before = destination.writes
  const preview = local.previewBackup(file)
  assert.equal(preview.identical, false)
  assert.deepEqual(preview.current, { credits: 200_000, equipped: 0, ships: 3, upgrades: 0 })
  assert.deepEqual(preview.incoming, { credits: 1_900_000, equipped: 6, ships: 3, upgrades: 3 })
  assert.equal(destination.writes, before)
  assert.equal(local.owned(6), false)
  preview.incoming.credits = 9999
  assert.deepEqual(await Promise.all([preview.restore(), preview.restore()]), [true, false])
  const loaded = new Career(destination)
  assert.equal(loaded.owned(1), false)
  assert.equal(loaded.upgrades(0).engine, 1)
  assert.equal(loaded.credits, 1_900_000)
  assert.deepEqual(effectiveStats(loaded.profile('Nova')), effectiveStats(source.profile('Nova')))
  const duplicate = loaded.previewBackup(file)
  assert.equal(duplicate.identical, true)
  assert.equal(await duplicate.restore(), false)
  assert.equal(destination.writes, before + 1)
  assert.equal(local.settle(9, 0, 1_200_000), 0)
  assert.equal(local.settle(9, 0, 1_200_000 + MINE_REWARD), MINE_REWARD)
  assert.equal(await preview.restore(), false)
  assert.equal(new Career(destination).credits, 1_900_000 + MINE_REWARD)
  assert.equal(new Career(home).exportBackup(), file)
})

test('cancelled and stale restore previews do not erase another tab’s work', async () => {
  const diskB = disk()
  const career = new Career(diskB)
  const otherTab = new Career(diskB)
  career.settle(88, 0, 1_700_000)
  const file = new Career(null).exportBackup()
  const cancel = new AbortController()
  const initial = career.previewBackup(file)
  cancel.abort()
  assert.equal(await initial.restore(cancel.signal), false)
  assert.equal(await initial.restore(), false)
  assert.equal(diskB.writes, 1)
  const purchase = career.previewBackup(file)
  assert.ok(await otherTab.upgrade(0, 'hull'))
  assert.equal(await purchase.restore(), false)
  const payment = career.previewBackup(file)
  otherTab.settle(88, 2, MINE_REWARD)
  assert.equal(await payment.restore(), false)
  assert.equal(diskB.writes, 3)
  assert.equal(new Career(diskB).credits, 1_500_000)
  assert.equal(career.upgrades(0).hull, 1)
})

test('rejects invalid, edited and oversized files before any write', () => {
  const source = new Career(null)
  source.settle(20, 0, 125)
  const file = source.exportBackup()
  const store = disk()
  const local = new Career(store)
  const parsed = JSON.parse(file)
  const save = parsed.save
  const patch = (fields: object) => JSON.stringify({ ...parsed, save: { ...save, ...fields } })
  for (const bad of [
    '', 'null', '[]', file.slice(0, -1), JSON.stringify(save),
    JSON.stringify({ ...parsed, format: 'other' }), JSON.stringify({ ...parsed, version: 3 }),
    JSON.stringify({ ...parsed, checksum: null }), patch({ unknown: '' }),
    patch({ credits: 150 }), patch({ credits: -1 }), patch({ credits: Number.MAX_SAFE_INTEGER + 1 }),
    patch({ equipped: 2 }), patch({ ships: [] }), patch({ ships: save.ships.slice(1) }),
    patch({ ships: [{ ...save.ships[0], cutter: 4 }, ...save.ships.slice(1)] }),
    file + ' '.repeat(BACKUP_MAX_BYTES), file + '\u3000'.repeat(BACKUP_MAX_BYTES / 2),
  ]) {
    assert.throws(() => local.previewBackup(bad), /backup/i)
  }
  assert.equal(store.writes, 0)
  assert.equal(local.credits, 0)
})
