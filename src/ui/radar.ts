import { Vector3, type PerspectiveCamera } from 'three'
import { BELT_RADIUS } from '../fleet'
import { updateZone, ZONE_LEG, ZONE_TRANSIT, zoneLeg } from '../sim/field'
import type { MatchState, Pilot, Vec3 } from '../types'

const local = new Vector3()
const point = new Vector3()
const origin = { x: 0, y: 0, z: 0 }
const destination = { x: 0, y: 0, z: 0 }
let arrival = -1
let clusters: Vec3[] | undefined

/** Shared by the dial and the distance readout. Preview the next stop
 * five seconds before the zone moves, then until it arrives. */
export function nextZone(state: MatchState) {
  const next = (zoneLeg(state.time) + 1) * ZONE_LEG
  if (next - state.time > ZONE_TRANSIT + 5 + 1e-8) return
  if (clusters !== state.clusters || arrival !== next) {
    clusters = state.clusters
    arrival = next
    updateZone({ ...state, time: next, hotZone: { ...state.hotZone, pos: destination } })
  }
  return destination
}

/**
 * Draw contacts in a radius of 69 units around the current canvas origin.
 * Forward is up. A stem indicates height above or below the ship's plane.
 * Both the cockpit and the chase view supply their own dial and pilot icon.
 */
export function drawRadar(c: CanvasRenderingContext2D, camera: PerspectiveCamera, pilot: Pilot, state: MatchState) {
  const fromBelt = Math.hypot(pilot.pos.x, pilot.pos.y, pilot.pos.z) - BELT_RADIUS
  const scale = 66 / (BELT_RADIUS + Math.max(0, fromBelt) + 60)
  const view = camera.matrixWorldInverse
  const self = local.copy(pilot.pos).applyMatrix4(view)
  const relative = (position: Vec3) =>
    point.copy(position).applyMatrix4(view).sub(self).multiplyScalar(scale)
  const circle = (x: number, y: number, radius: number) => {
    c.beginPath()
    c.arc(x, y, radius, 0, 2 * Math.PI)
  }
  c.save()
  c.lineWidth = 1
  circle(0, 0, 69)
  c.clip()
  c.strokeStyle = '#bcdfff45'
  const center = relative(origin)
  circle(center.x, center.z, BELT_RADIUS * scale)
  c.stroke()
  const { x, z } = relative(state.hotZone.pos)
  const radius = state.hotZone.radius * scale
  const next = nextZone(state)
  if (next) {
    const goal = relative(next)
    const dx = goal.x - x
    const dz = goal.z - z
    const gap = Math.hypot(dx, dz)
    if (gap > radius * .5) {
      c.save()
      // The dial clips both strokes at its rim. Never move a distant zone
      // onto the dial or draw the connector across the current zone.
      if (gap > 2 * radius) {
        const t = radius / gap
        c.strokeStyle = '#ffb64ba6'
        c.setLineDash([1, 3])
        c.beginPath()
        c.moveTo(x + dx * t, z + dz * t)
        c.lineTo(goal.x - dx * t, goal.z - dz * t)
        c.stroke()
      }
      c.strokeStyle = '#ffb64b'
      c.globalAlpha *= .8 * Math.min(1, gap / radius - .5)
      c.setLineDash([3, 3])
      circle(goal.x, goal.z, radius)
      c.stroke()
      c.restore()
    }
  }
  c.fillStyle = '#ffae302f'
  c.strokeStyle = '#ffb64b'
  circle(x, z, radius)
  c.fill()
  c.stroke()
  c.fillStyle = '#daeffc87'
  for (const rock of state.rocks) {
    if (rock.respawn) continue
    const p = relative(rock.pos)
    if (rock.rare) {
      c.fillStyle = '#85adff'
      c.fillRect(p.x - 1.35, p.z - 1.35, 2.7, 2.7)
      c.fillStyle = '#daeffc87'
    } else c.fillRect(p.x - 0.8, p.z - 0.8, 1.6, 1.6)
  }
  for (const contact of state.pilots) {
    if (contact === pilot || contact.respawn) continue
    const p = relative(contact.pos)
    const y = p.z - Math.max(-13, Math.min(p.y * 0.38, 13))
    const ally = contact.team === pilot.team
    c.fillStyle = c.strokeStyle = ally ? '#65f7de' : '#ff695b'
    if (Math.abs(p.z - y) > 2) {
      c.globalAlpha = 0.48
      c.beginPath()
      c.moveTo(p.x, p.z)
      c.lineTo(p.x, y)
      c.stroke()
      c.globalAlpha = 1
    }
    if (ally) {
      circle(p.x, y, 1.8)
    } else {
      c.beginPath()
      c.moveTo(p.x, y - 2.8)
      c.lineTo(p.x + 2.6, y + 1.8)
      c.lineTo(p.x - 2.6, y + 1.8)
    }
    c.fill()
  }
  c.restore()
}
