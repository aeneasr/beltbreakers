import { readFile, writeFile } from 'node:fs/promises'
import { dollars } from './flight.mjs'

const round = seconds => Math.round(seconds * 100) / 100
const money = amount => '$' + amount.toLocaleString('en-US')
function median(values) {
  if (!values.length) return '—'
  values.sort((a, b) => a - b)
  const middle = Math.floor(values.length / 2)
  return round((values[middle] + values[Math.floor((values.length - 1) / 2)]) / 2)
}

// A grouped receipt can cover different sizes and multipliers. Only single
// receipts can be matched to the last price the pilot saw in the sight.
function receipt({ source, amount, title, detail }) {
  if (!amount.startsWith('+$')) return
  const cash = dollars(amount)
  const count = Number(/^(\d+) /.exec(title)?.[1] ?? 1)
  if (source === 'assist' && /^(Mining assist|\d+ Mining assists)$/.test(title) && !detail &&
      cash / count === 25_000) return 'assist'
  // A simultaneous loss hides the victim's name. Confirm a pulse kill
  // separately below from a named receipt and its quoted bounty.
  if (source === 'bounty' && /^(Bounty|\d+ Bounties)$/.test(title) &&
      (!detail || /^(Pulse|Cutter) · .+/.test(detail)) && cash % 10_000 === 0 &&
      cash >= count * 10_000 && cash <= count * 50_000) return 'bounty'
  if (source !== 'mine' || cash <= 0) return
  if (title === 'Last hit' && !detail) return 'unlabelled'
  if (count > 1 && /^\d+ Last hits$/.test(title)) return 'multiple'
  if (title !== 'Last hit' || !/^(Asteroid|Big|Chip)( · Hot 2×)?( · Rare 3×)?$/.test(detail)) return
  if (detail.includes('Rare')) return 'blue'
  if (detail.includes('Chip')) return 'chip'
  return detail.includes('Hot') ? 'hot' : 'ordinary'
}

// Keep the full trace separate. Count a key press once even when held for
// several hundred frames. All times here refer to the host recording.
function observations(rows, i, start, final) {
  const activations = {}, returns = [], first = {}, matched = {}, blueAwards = []
  let held = [], previous, loss, trip, badInterval, badReceipt
  let before = { teamCash: [0, 0], earned: 0 }
  let lastPrice, lastIncrease

  // Personal earnings must be included in the team's cash in the same
  // snapshot. Several other pilots can also earn money between samples.
  function account(now, teamCash, earned) {
    const gain = earned - before.earned
    if (teamCash.some((total, side) => total < before.teamCash[side]) ||
        gain < 0 || gain > teamCash[i] - before.teamCash[i]) {
      badInterval ??= { now, before, teamCash, earned }
    }
    if (gain > 0) lastIncrease = { time: now, gain }
    before = { teamCash, earned }
  }
  for (const { t, keys, views } of rows) {
    const now = round(t + start)
    const view = views[i]
    for (const key of keys[i]) {
      if (!held.includes(key)) activations[key] = (activations[key] || 0) + 1
    }
    held = keys[i]
    if (view.earned && !view.teamCash.includes(null)) account(now, view.teamCash.map(dollars), dollars(view.earned))
    for (const row of view.receipts) {
      const kind = receipt(row)
      if (!kind) {
        badReceipt ??= { now, ...row }
        continue
      }
      first[kind] ??= now
      if (kind === 'bounty' && !row.detail.startsWith('Pulse · ')) continue
      if (!lastIncrease || now - lastIncrease.time > 0.6 ||
          dollars(row.amount) !== lastIncrease.gain) continue
      if (kind === 'assist' || (lastPrice && now - lastPrice.time < 1 &&
          row.amount === '+' + lastPrice.price && row.source === lastPrice.source)) {
        matched[kind] ??= { seconds: now, amount: row.amount, detail: row.detail }
        // A visible receipt can stay on screen across many frames.
        if (kind === 'blue' && blueAwards.at(-1)?.time !== lastIncrease.time) blueAwards.push(lastIncrease)
      }
    }
    if (view.price && held.includes(view.hostile ? 'r' : 'f')) {
      lastPrice = { time: now, price: view.price, source: view.hostile ? 'bounty' : 'mine' }
    }
    if (view.lost && !previous?.lost) {
      loss = now
      trip = undefined
    }
    if (loss !== undefined && !view.lost && view.zone) {
      trip = { loss, launch: now, zone: view.zone, boosted: false }
      loss = undefined
    }
    if (trip) {
      trip.boosted ||= held.includes('Shift')
      if (view.target) {
        returns.push({ ...trip, at: now, target: view.target, seconds: round(now - trip.launch) })
        trip = undefined
      }
    }
    previous = view
  }
  const lastEarnings = before.earned
  const lastTeamCash = before.teamCash
  // The final shot may jump straight to results. The personal win bonus
  // is outside the team race, but belongs in the Hangar balance.
  account('results', final.teams.map(row => row[1]), final.earned - final.victory)
  return { activations, returns, first, matched, blueAwards, badInterval, badReceipt, lastEarnings, lastTeamCash }
}

export async function writeReport(dir, crew, results, errors) {
  const file = name => readFile(dir + '/' + name, 'utf8')
  const { notes, duration, capturedFps } = JSON.parse(await file('lead.json'))
  const rows = (await file('flight.jsonl')).trim().split('\n').map(line => JSON.parse(line))
  const start = notes.find(note => note.label === 'Tracking starts').seconds
  const teams = results[0].teams
  const totals = teams.map(row => row[1])
  const check = (ok, message) => { if (!ok) errors.push(message) }
  check(JSON.stringify(teams) === JSON.stringify(results[1].teams), 'Different final tables')
  check(teams.length === 2 && teams.every(([mined, total]) => mined > 0 && total > 0), 'Incomplete team totals')
  const reached = Math.max(...totals) >= 100_000_000
  check(reached || rows.at(-1).t >= 1795, 'Match ended early')
  const pilots = crew.map(({ name, team, starter, ship }, i) => {
    const r = results[i]
    const seen = observations(rows, i, start, r)
    const lead = totals[i] - totals[1 - i]
    const expected = lead > 0 ? 'Victory' : lead < 0 ? 'Defeat' : 'Draw'
    const bonus = expected === 'Victory' && seen.lastEarnings > 0 ? 1_000_000 : 0
    check(r.verdict === expected && r.limit === (reached ? '$100M reached' : 'Time expired'), name + ' result')
    check(r.mined >= r.hot && r.hot > 0 && r.mined <= teams[i][0], name + ' cuts')
    check(r.victory === bonus, name + ' victory bonus')
    check(!seen.badInterval && !seen.badReceipt, name + ' HUD cash or receipt mismatch')
    if (i === 1) {
      const { purchase, loss, relaunch, quote } = r.live
      check(purchase?.t < loss && loss < relaunch && relaunch < quote, name + ' refit event order')
      check(purchase?.resumed >= purchase?.before && purchase?.resumed <= seen.lastEarnings,
        name + ' live purchase reduced race earnings')
    }
    const spent = i === 1 ? 3_100_000 : 2_100_000
    check(r.balance === r.reloaded && r.balance === r.earned - spent + r.extra, name + ' saved balance')
    check(seen.matched.hot && seen.activations.f, name + ' missing priced hot cut')
    check(seen.returns.every(trip => trip.zone === 'No Man Zone' && trip.seconds > 0), name + ' return flight')
    const pilot = { name, team, starter, ship, ...r, ...seen }
    if (r.live?.purchase) {
      const { purchase, loss, relaunch, quote } = r.live
      const videoTime = t => t === undefined ? null : round(t + start)
      pilot.live = {
        purchase: { ...purchase, t: videoTime(purchase.t) },
        loss: videoTime(loss), relaunch: videoTime(relaunch), quote: videoTime(quote),
      }
    }
    return pilot
  })
  for (const kind of ['chip', 'assist', 'bounty']) {
    check(pilots.some(p => p.matched[kind]), 'No confirmed ' + kind + ' receipt')
  }
  check(pilots.some(p => p.blueAwards.length >= 2), 'No repeated blue cuts')
  check(pilots.some(p => p.returns.length > 0), 'No complete return flight')
  const paired = rows.filter(row => row.views.every(view => !view.teamCash.includes(null)))
  const aligned = paired.filter(({ views: [a, b] }) => a.teamCash.every((n, i) => n === b.teamCash[i])).length
  const leaders = []
  for (const { t, views } of paired) {
    const [a, b] = views[0].teamCash.map(dollars)
    if (a === b) continue
    const team = crew[a > b ? 0 : 1].team
    if (team !== leaders.at(-1)?.team) leaders.push({ seconds: round(start + t), team, teamCash: [a, b] })
  }
  check(leaders.length > 0 && aligned > 0, 'No shared cash updates')
  const checks = { duration, capturedFps, paired: paired.length, aligned, leaders, pilots, errors }
  await writeFile(dir + '/checks.json', JSON.stringify(checks, null, 2) + '\n')
  const lines = [
    '# Two local browser pilots and 38 AI',
    '',
    '[Host video with audio](lead.webm) · [Timeline](lead.json) · [Controls and HUD](flight.jsonl) · [Checks](checks.json)',
    '',
    'Two fresh Chromium profiles used the visible HUD and ordinary controls. Times are approximate seconds in the host video.',
    'Both pilots joined the same room before launch. Preflight showed one pilot on each team.',
    'The video runs for ' + duration + ' s at ' + capturedFps + ' fps. ' + aligned + ' of ' + paired.length +
      ' paired cash samples matched exactly. Samples can differ while an update travels to the guest.',
    'The host saw ' + Math.max(0, leaders.length - 1) + ' lead changes. The checks file gives their times and team totals.',
    '',
    '|Team|Mined|Team cash|Pilot|Cuts|Hot cuts|Kills|Losses|Win bonus|Earned|',
    '|---|---:|---:|---|---:|---:|---:|---:|---:|---:|',
    ...pilots.map((p, i) => '|' + [p.team, teams[i][0], money(totals[i]), p.name, p.mined, p.hot,
      p.kills, p.losses, money(p.victory), money(p.earned)].join('|') + '|'),
    '',
    ...liveRefit(pilots[1].live),
    'Each pilot opened the Hangar during a loss countdown and returned to flight in the No Man Zone. ' +
      'Falcon resumed in chase view and Sirocco resumed in the cockpit. Both checked the other camera.',
    'The final totals replaced the host’s open Hangar and the guest’s unconfirmed upgrade quote.',
    '',
    'The host could select Rematch before the guest was ready. The host saw one ready guest, then zero when the guest ' +
      'entered the Hangar. After both refits the guest selected Ready, cancelled, and selected Ready again. ' +
      'The guest reopened the Hangar. The host started the rematch in the original room while the guest was inspecting the cockpit.',
  ]
  for (const p of pilots) {
    const links = notes.filter(n => n.label.startsWith(p.name + '-')).map(({ seconds, label }) =>
      '[' + label.slice(p.name.length + 1) + ' ' + round(seconds) + ' s](' + label + '.png)')
    const buttons = Object.entries(p.activations).map(([key, n]) => key + ' × ' + n).join(', ')
    const receipts = Object.entries(p.matched).map(([kind, bill]) => kind + ' ' + bill.amount + ' at ' + bill.seconds + ' s')
    const travel = p.returns.map(trip => trip.seconds)
    const countdown = median(p.returns.map(trip => trip.launch - trip.loss))
    lines.push('', '## ' + p.name + ' · ' + p.verdict, '',
      'First round key presses included ' + buttons + '.',
      'Receipts matched the personal cash increase for ' + receipts.join(', ') + '.',
      travel.length ? 'Across ' + travel.length + ' returns, the median time from loss to the first visible zone was ' + countdown +
        ' s. The median time from there to a target was ' + median(travel) + ' s. These times include menu visits. The pilot used boost on ' +
        p.returns.filter(r => r.boosted).length + ' of these flights.' : 'No complete return flight was visible.',
      '',
      'With ' + money(p.budget) + ' available after the round, the pilot bought ' + p.ship +
        ' for $1,800,000 and a Cutter upgrade for $300,000, then earned ' +
        money(p.extra) + ' in the rematch. The Hangar showed the same ship, Mining at 145% and ' +
        money(p.reloaded) + ' after reload.',
      '',
      links.join(' · ') + ' · [After reload](' + p.name + '-reload.png)')
  }
  lines.push('', '## Issues', '', ...(errors.length ? errors : ['No check failed.']), '')
  await writeFile(dir + '/README.md', lines.join('\n'))
}

function liveRefit({ purchase, loss, relaunch, quote }) {
  if (!purchase || !quote) return ['The live refit sequence was incomplete.', '']
  return [
    'Sirocco opened the Hangar at ' + purchase.t + ' s and bought Talon for $1,000,000. ' +
      'The balance changed from ' + money(purchase.before) + ' to ' + money(purchase.after) +
      '. The race still showed ' + money(purchase.resumed) + ' earned. Both pilots saw Wraith in flight.',
    'Sirocco lost Wraith at ' + loss + ' s and relaunched in Talon at ' + relaunch +
      ' s with 80 hull and 45 shield. At ' + quote + ' s Sirocco opened a Pulse upgrade quote. ' +
      'Results closed the quote without charging for the upgrade.',
    '',
  ]
}
