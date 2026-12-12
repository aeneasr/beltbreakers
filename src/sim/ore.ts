import { isBig } from '../fleet'
import type { Asteroid, MatchState } from '../types'
import { resolveAim, traceSight } from './aim'
import { distanceSq, seededRandom, ZONE_LEG } from './field'

function markFamily(state: MatchState, root: Asteroid, rare: boolean) {
  root.rare = rare
  for (const rock of state.rocks) if (rock.parent === root.id) rock.rare = rare
}

/** Host only. Each blue deposit belongs to its original cluster. Guests
 * receive the current blue flags with each snapshot. */
export class OreRotation {
  private readonly groups: Asteroid[][] = []
  private readonly availableAt: number[] = []
  private readonly waiting: Asteroid[] = []
  private readonly arriving = new Set<number>()
  private nextTry = 0
  private turn = 0

  register(root: Asteroid, cluster: number) {
    const group = this.groups[cluster] ??= []
    group.push(root)
  }

  // The host calls this only after the parent has passed the return
  // clearance checks. All its original fragments have retired by then.
  returning(state: MatchState, root: Asteroid) {
    // A replacement may have received its blue deposit during the final
    // seconds of an ordinary return. Let the pilot see that new deposit.
    if (!root.rare || this.arriving.delete(root.id)) return
    markFamily(state, root, false)
    this.availableAt[root.id] = state.time + 2 * ZONE_LEG
    this.waiting.push(root)
    this.nextTry = state.time
  }

  retry(state: MatchState) {
    if (!this.waiting.length || state.time < this.nextTry) return
    this.nextTry = state.time + 1
    // Targets still refer to the previous tick. Also protect the current
    // sight, including targets outside cutter range and assisted aim.
    const claimed = new Set<number>()
    for (const p of state.pilots) {
      if (p.respawn) continue
      claimed.add(p.target)
      claimed.add(traceSight(state, p).target)
      claimed.add(resolveAim(state, p).target)
    }

    for (let i = this.waiting.length - 1; i >= 0; i--) {
      const old = this.waiting[i]
      const group = this.groups.find(g => g.includes(old))!
      // Draw a size from the whole cluster before checking availability.
      // Slow-to-return large rocks would otherwise gradually lose blue ore.
      const draw = seededRandom(state.seed ^ (++this.turn * 0x41c64e6d))
      const start = Math.floor(draw() * group.length)
      const large = isBig(group[start])
      let choice: Asteroid | undefined
      let best = -1
      for (let j = 0; j < group.length; j++) {
        const rock = group[(start + j) % group.length]
        if (rock === old || rock.rare || this.availableAt[rock.id] > state.time) continue
        if (rock.respawn) {
          // Prefer an empty slot about to return, never a live split.
          if (rock.respawn > 4 || state.rocks.some(c => c.parent === rock.id && !c.respawn)) continue
        } else if (rock.hp !== rock.maxHp) continue
        if (claimed.has(rock.id) || state.pilots.some(p =>
          !p.respawn && distanceSq(rock.pos, p.pos) < (rock.radius + 100) ** 2)) continue
        const rank = (isBig(rock) === large ? 2 : 0) + (rock.respawn ? 1 : 0)
        if (rank > best) {
          choice = rock
          best = rank
          if (rank === 3) break
        }
      }
      if (choice) {
        if (choice.respawn) this.arriving.add(choice.id)
        markFamily(state, choice, true)
        this.waiting.splice(i, 1)
      }
    }
  }
}
