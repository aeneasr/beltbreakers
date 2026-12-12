import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'

const sheets = [
  ['hangar', 'Hangar previews', '01-hangar', 'Exterior', '02-preview', 'Cockpit'],
  ['flight', 'Solo flight', '05-idle', 'Chase view at rest', '06-flight-deck', 'Flight deck'],
  ['motion', 'Bank and boost', '07-bank', 'Bank', '08-boost', 'Boost'],
]

// Decode captures in a separate blank tab after the game closes. The labels
// sit outside the images. Take pixel samples before resizing for the sheet.
async function compose({ title, frames, note, crop }) {
  const panel = document.createElement('canvas')
  panel.width = 2640
  panel.height = 1680
  const ctx = panel.getContext('2d')
  ctx.fillStyle = '#07101b'
  ctx.fillRect(0, 0, panel.width, panel.height)
  ctx.fillStyle = '#edf5ff'
  ctx.font = 'bold 28px sans-serif'
  ctx.fillText(title, 16, 43)
  ctx.font = '20px sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText('Controlled run   /   1440 × 810   /   ' + note, 2624, 43)
  const src = document.createElement('canvas')
  src.width = 1440
  src.height = 810
  const raw = src.getContext('2d', { willReadFrequently: true })
  const samples = {}

  // Sample the hull or instrument panel. Exclude menus and the opening hints.
  function sample(x, y, w, h) {
    const { data } = raw.getImageData(x, y, w, h)
    const rgb = []
    for (let row = 0; row < h; row += 12) for (let col = 0; col < w; col += 12) {
      const i = 4 * (row * w + col)
      rgb.push(data[i], data[i + 1], data[i + 2])
    }
    return rgb
  }

  // Fit a line through the engine mouths above the hints. At full power
  // their centers are nearly white. Look for a colored rim in the same tile.
  function bank(helion) {
    const { data } = raw.getImageData(470, 542, 496, 200)
    const columns = []
    let sx = 0, sy = 0, xx = 0, xy = 0
    for (let y = 0; y < 200; y += 8) for (let x = 0; x < 496; x += 8) {
      let core = 0, rim = 0
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
        const p = 4 * ((y + j) * 496 + x + i)
        const r = data[p], g = data[p + 1], b = data[p + 2]
        const primary = helion ? b : r, other = helion ? r : b
        if (primary > 205 && g > 56 && primary - other > 75) rim++
        else if (primary > 224 && g > 202 && other > 154) core++
      }
      if (core + rim < 30 || core < 8 || rim < 4) continue
      columns.push(x)
      sx += x
      sy += y
      xx += x * x
      xy += x * y
    }
    const count = columns.length
    if (!count) return null
    const slope = (count * xy - sx * sy) / (count * xx - sx * sx) || 0
    const left = columns.filter(x => x < sx / count - 24).length
    const right = columns.filter(x => x > sx / count + 24).length
    return { count, left, right, x: Math.round(474 + sx / count), y: Math.round(546 + sy / count), slope: +slope.toFixed(3) }
  }

  for (const [i, frame] of frames.entries()) {
    const image = new Image()
    image.src = 'data:image/jpeg;base64,' + frame.jpeg
    await image.decode()
    if (image.width !== src.width || image.height !== src.height) throw Error(frame.file + ' has the wrong size')
    raw.drawImage(image, 0, 0)
    const helion = frame.team === 'Helion'
    if (['01-hangar', 'oblique', 'underside'].includes(frame.view)) samples[frame.file] = sample(720, 242, 460, 230)
    if (frame.view === '05-idle') samples[frame.file] = sample(520, 554, 400, 160)
    if (frame.view === '02-preview' || frame.view === '06-flight-deck') samples[frame.file] = sample(80, 580, 1280, 168)
    if (frame.view === '07-bank' || frame.view === '05-idle') samples[frame.file + ':bank'] = bank(helion)
    const x = 16 + (i % 4) * 656, y = 64 + Math.floor(i / 4) * 404
    if (crop) ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, x, y, 640, 360)
    else ctx.drawImage(image, x, y, 640, 360)
    ctx.textAlign = 'left'
    ctx.fillStyle = helion ? '#71deff' : '#ff8b76'
    ctx.fillText([frame.team, frame.name, frame.role].join('   /   '), x + 8, y + 386)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#edf5ff'
    ctx.fillText(frame.label, x + 632, y + 386)
  }
  return { jpeg: panel.toDataURL('image/jpeg', 0.94).split(',')[1], samples }
}

export const difference = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length

// Require three tiles on each side, separated by at least 48 px, with
// at least ten degrees of tilt in the commanded direction.
export function showsBank(bank, team) {
  if (!bank || bank.left < 3 || bank.right < 3) return false
  const tilt = team === 'Helion' ? bank.slope : -bank.slope
  const centered = Math.abs(bank.x - 720) < 100 && bank.y > 580 && bank.y < 726
  return centered && tilt > Math.tan(10 * Math.PI / 180)
}

export async function fleetSheet(tab, dir, name, title, note, frames, crop) {
  const images = await Promise.all(frames.map(async frame => ({
    ...frame, jpeg: await readFile(dir + '/' + frame.file, 'base64'),
  })))
  const output = await tab.evaluate(compose, { title, frames: images, note, crop })
  await writeFile(dir + '/' + name + '.jpg', output.jpeg, 'base64')
  return output.samples
}

export async function compareFleet(browser, dir, report) {
  const tab = await browser.newPage()
  const ships = [...report.flights].sort((a, b) => a.price - b.price || a.team.localeCompare(b.team))
  const file = (ship, view) => report.frames.find(f => f.ship === ship.name && f.view === view).file
  const samples = {}
  const note = 'Converted test balance $' + report.credits.toLocaleString('en-US')
  for (const [sheet, title, first, left, second, right] of sheets) {
    const frames = []
    for (const ship of ships) {
      const { name, team, role } = ship
      for (const [view, label] of [[first, left], [second, right]]) {
        frames.push({ name, team, role, view, label, file: file(ship, view) })
      }
    }
    Object.assign(samples, await fleetSheet(tab, dir, sheet, title, note, frames))
  }
  await tab.close()

  // The mean RGB difference is in 8-bit channel values. Allow for live
  // radar contacts and lighting, but require a distinct panel per model.
  for (const [i, ship] of ships.entries()) {
    const panel = samples[file(ship, '06-flight-deck')]
    ship.panelDifference = +difference(panel, samples[file(ship, '02-preview')]).toFixed(2)
    assert.ok(ship.panelDifference < 14, ship.name + ' cockpit differs from its preview')
    for (const view of ['01-hangar', '05-idle', '06-flight-deck']) {
      for (const other of ships.slice(0, i)) {
        const delta = difference(samples[file(ship, view)], samples[file(other, view)])
        assert.ok(delta > 14, [view, ship.name, 'looks identical to', other.name].join(' '))
      }
    }
    const idle = samples[file(ship, '05-idle') + ':bank']
    const bank = samples[file(ship, '07-bank') + ':bank']
    ship.exhaust = bank
    assert.ok(!showsBank(idle, ship.team), ship.name + ' appears banked at rest')
    assert.ok(showsBank(bank, ship.team),
      ship.name + ' bank is unclear. Inspect ' + file(ship, '07-bank') + ' ' + JSON.stringify(bank))
  }
}
