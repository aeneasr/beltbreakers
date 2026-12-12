import { FLEET, TEAMS } from '../fleet'
import { idleInput, type Simulation } from '../sim'
import type { FlightInput, GameEvent, MatchState, Profile } from '../types'
import {
  eventPacket, EVENTS, readEvents, readInput, readProfile, readWorld, rosterEntry,
  slotInfo, SLOTS, snapshot, VERSION, worldPacket,
} from './protocol'
import { Timeline } from './timeline'
import { connect, Link, type Relay, sendSignal } from './transport'

export interface HostRoom {
  readonly code: string
  readonly waiting: boolean
  readonly guestCount: number
  readonly readyCount: number
  start(): void
  publish(events: GameEvent[]): void
  restart(sim: Simulation): void
  close(): void
}

export interface GuestRoom {
  readonly code: string
  readonly waiting: boolean
  readonly state: MatchState
  readonly localId: number
  update(input: FlightInput | null, dt: number): GameEvent[]
  setProfile(profile: Profile): void
  setReady(ready: boolean): void
  close(): void
}

type Seat = {
  link: Link
  id: number
  profile?: Profile
  ready: boolean
  timeout: ReturnType<typeof setTimeout>
  lastInput: number
}

const noRoute = 'Cannot reach the host. Check your connection or try another network.'

export async function hostRoom(
  sim: Simulation, onClose: (reason: string) => void, signal?: AbortSignal, preflight = false,
): Promise<HostRoom> {
  const peers = new Map<number, Seat>()
  const pending: GameEvent[] = []
  const acks = new Uint16Array(SLOTS)
  let closed = false
  let waiting = preflight
  let invites = true
  let next = 0
  let queued = false

  function broadcast(data: string | ArrayBuffer, live = false) {
    for (const seat of peers.values()) {
      if (seat.id >= 0) seat.link.send(data, live)
    }
  }

  function flushEvents() {
    if (!pending.length) return
    const data = eventPacket(pending, sim.state.seed)
    pending.length = 0
    broadcast(data)
  }

  function notify(id: number) {
    // Finish the old roster's events before anyone takes over a seat.
    // A newcomer already has these cash totals in the initial world snapshot.
    flushEvents()
    broadcast(JSON.stringify({ type: 'slot', id, entry: rosterEntry(sim.state.pilots[id]) }))
  }

  function release(peer: number) {
    const seat = peers.get(peer)
    if (!seat) return
    peers.delete(peer)
    clearTimeout(seat.timeout)
    seat.link.close()
    if (seat.id >= 0 && !closed) {
      acks[seat.id] = 0
      if (sim.state.left) {
        sim.leave(seat.id)
        notify(seat.id)
      }
    }
  }

  function receive(peer: number, data: string | ArrayBuffer, live: boolean) {
    const seat = peers.get(peer)
    if (closed || !seat) return
    if (live) {
      if (waiting || typeof data === 'string' || seat.id < 0 || !sim.state.left) return
      const packet = readInput(data, sim.state.seed, acks[seat.id])
      if (packet) {
        acks[seat.id] = packet.seq
        seat.lastInput = performance.now()
        sim.input(seat.id, packet.input)
      }
      return
    }
    if (typeof data !== 'string' || data.length > 1024) throw new Error('Invalid control message.')
    const msg = JSON.parse(data)
    if (seat.profile) {
      if (waiting || msg.seed !== sim.state.seed) return
      if (msg.type === 'ready' && !sim.state.left && typeof msg.ready === 'boolean') seat.ready = msg.ready
      if (msg.type === 'refit') {
        const profile = readProfile(msg.profile)
        if (FLEET[profile.ship].team !== FLEET[seat.profile.ship].team) return
        if (sim.state.left && !sim.queueRefit(seat.id, profile)) return
        // Keep the latest choice for a rematch even if the pilot never
        // relaunches. Only a new join can change a callsign or team.
        seat.profile = { ...profile, name: seat.profile.name }
        seat.ready = false
      }
      return
    }
    if (msg.type !== 'hello' || msg.version !== VERSION) {
      seat.link.send(JSON.stringify({ type: 'declined', reason: 'Version mismatch. Refresh both games.' }))
      return
    }
    const profile = readProfile(msg.profile)
    const id = sim.join(profile)
    if (id < 0) {
      const team = TEAMS[FLEET[profile.ship].team]
      const reason = sim.state.left ? team + ' is full. Pick the other team.' : 'Match ended. Wait for the next round.'
      seat.link.send(JSON.stringify({ type: 'declined', reason }))
      return
    }
    clearTimeout(seat.timeout)
    notify(id)
    seat.profile = profile
    seat.id = id
    seat.link.send(worldPacket(sim.state, id, waiting))
    seat.link.send(snapshot(sim.state, acks))
  }

  function relay(message: Relay) {
    const { id } = message
    if (closed) return
    if (message.type === 'guest') {
      if (peers.size >= SLOTS - 1) return sendSignal(socket, { type: 'reject', id })
      try {
        const link = new Link({
          signal: msg => sendSignal(socket, { ...msg, id }),
          message: (data, live) => receive(id, data, live),
          lost: () => release(id),
        })
        peers.set(id, { id: -1, link, timeout: setTimeout(() => release(id), 18000), lastInput: 0, ready: false })
        link.offer()
      } catch {
        if (peers.size) sendSignal(socket, { type: 'reject', id })
        else {
          close()
          onClose('Cannot start multiplayer. Ask the server operator to check the network settings.')
        }
      }
      return
    }
    const seat = peers.get(id)
    if (!seat) return
    // Once joined, the direct link can outlive a closed signalling socket.
    if (message.type === 'left') {
      if (seat.id < 0) release(id)
    } else seat.link.receive(message)
  }

  let retries = 0
  let retry: ReturnType<typeof setTimeout>
  function lost() {
    if (closed) return
    if (invites) {
      invites = false
      broadcast(JSON.stringify({ type: 'invites', enabled: false }))
    }
    // A signalling outage can prevent new joins, but never interrupt direct play.
    if (retries === 4) return
    retry = setTimeout(async () => {
      try {
        const ready = await connect({ type: 'resume', code, token }, relay, lost)
        socket = ready.socket
        retries = 0
        if (closed) return socket.close()
        invites = true
        broadcast(JSON.stringify({ type: 'invites', enabled: true }))
      } catch {
        lost()
      }
    }, 750 * 2 ** retries++)
  }

  let { code, socket, token } = await connect({ type: 'host' }, relay, lost, signal)
  function close() {
    if (closed) return
    closed = true
    clearTimeout(retry)
    // A cut can land between live snapshots. Deliver its events and payouts
    // on the ordered channel before the guest settles the departing pilot.
    // A round that reached the limit already sent its reliable result.
    if (!waiting && sim.state.left && peers.size) {
      flushEvents()
      broadcast(snapshot(sim.state, acks))
    }
    sendSignal(socket, { type: 'end' })
    socket.close()
    // Let connected guests receive the reason and close their side first.
    // Closing a peer connection immediately can discard queued channel data.
    for (const [id, seat] of peers) {
      if (seat.id < 0) release(id)
      else {
        seat.timeout = setTimeout(() => release(id), 1000)
        seat.link.send(JSON.stringify({ type: 'ended' }))
      }
    }
  }

  return {
    get code() { return invites ? code : '' },
    get waiting() { return waiting },
    get guestCount() {
      let joined = 0
      for (const seat of peers.values()) if (seat.id >= 0) joined++
      return joined
    },
    get readyCount() {
      let ready = 0
      for (const seat of peers.values()) if (seat.ready) ready++
      return ready
    },
    start() {
      if (closed || !waiting) return
      waiting = false
      broadcast(JSON.stringify({ type: 'start', seed: sim.state.seed }))
    },
    close,
    publish(events) {
      if (closed || waiting || !peers.size) {
        pending.length = 0
        return
      }
      pending.push(...events)
      const state = sim.state
      if (state.time + 1e-6 < next && state.left) return
      next = state.time + 1 / 15
      const now = performance.now()
      for (const seat of peers.values()) {
        if (seat.id >= 0 && seat.lastInput && now - seat.lastInput > 500) {
          sim.input(seat.id, idleInput(state.pilots[seat.id]))
          seat.lastInput = 0
        }
      }
      // Mine, hit and other events travel reliably and once, independent of snapshot drops.
      flushEvents()
      // When a hidden tab catches up several steps at once, send the newest pose only.
      if (!state.left) broadcast(snapshot(state, acks))
      else if (!queued) {
        queued = true
        queueMicrotask(() => {
          queued = false
          if (!closed && state === sim.state && state.left) broadcast(snapshot(state, acks), true)
        })
      }
    },
    restart(round) {
      waiting = false
      sim = round
      pending.length = next = 0
      acks.fill(0)
      for (const seat of peers.values()) {
        if (seat.profile) {
          seat.id = sim.join(seat.profile)
          seat.lastInput = 0
          seat.ready = false
        }
      }
      const baseline = snapshot(sim.state, acks)
      for (const seat of peers.values()) {
        if (seat.id < 0) continue
        seat.link.send(worldPacket(sim.state, seat.id))
        seat.link.send(baseline)
      }
    },
  }
}

export async function joinRoom(
  code: string, profile: Profile, onClose: (reason: string) => void, signal?: AbortSignal,
  onRoundEnd?: (state: MatchState, localId: number) => void,
): Promise<GuestRoom> {
  code = code.trim().toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(code)) throw new Error('Enter a six-character room code.')
  const pilot = readProfile(profile)
  let link: Link
  let invites = true
  let active: Timeline | undefined
  let incoming: Timeline | undefined
  let waiting = false
  let closed = false
  let pending: GameEvent[] = []
  let fail: (reason: string) => void
  const { id, socket } = await connect({ type: 'join', code }, msg => {
    if (msg.type === 'offer' || msg.type === 'ice') link.receive(msg)
  }, reason => {
    if (!active && !closed) fail(reason)
  }, signal)

  return new Promise<GuestRoom>((resolve, reject) => {
    const timeout = setTimeout(() => fail(noRoute), 17000)
    const abort = () => fail('Connection cancelled.')
    function cleanup() {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
    }
    function close() {
      if (closed) return
      closed = true
      cleanup()
      link?.close()
      socket.close()
    }
    fail = reason => {
      if (closed) return
      close()
      if (active) onClose(reason)
      else reject(new Error(reason))
    }
    if (signal?.aborted) return abort()
    signal?.addEventListener('abort', abort, { once: true })

    function message(data: string | ArrayBuffer, live: boolean) {
      if (typeof data === 'string') {
        if (live) throw new Error('Unexpected text.')
        const msg = JSON.parse(data)
        if (msg.type === 'declined') return fail(String(msg.reason).slice(0, 100))
        if (msg.type === 'ended') return fail('The host ended the match.')
        if (msg.type === 'invites') {
          invites = !!msg.enabled
        } else if (msg.type === 'world') {
          incoming = new Timeline(readWorld(msg), msg.localId)
          waiting = msg.waiting
          pending.length = 0
        } else if (msg.type === 'start' && active && msg.seed === active.state.seed) {
          waiting = false
        } else if (msg.type === 'slot' && active) {
          const slot = active.state.pilots[msg.id]
          if (!Number.isInteger(msg.id) || !slot || msg.id === active.localId) throw new Error('Invalid seat.')
          active.setSlot(msg.id, slotInfo(msg.entry, msg.id), waiting)
        }
        return
      }
      if (incoming) {
        if (live) return
        incoming.receive(data)
        if (incoming.state.time < 0) throw new Error('Missing initial state.')
        active = incoming
        incoming = undefined
        cleanup()
        resolve(room)
      } else if (active && !waiting) {
        if (!live && new DataView(data).getUint8(0) === EVENTS) readEvents(data, active.state, pending)
        else {
          const running = active.state.left > 0
          active.receive(data)
          // A hidden guest may receive results and the next match before its next frame.
          if (running && !active.state.left) onRoundEnd?.(active.state, active.localId)
        }
      }
    }

    const room: GuestRoom = {
      get code() { return invites ? code : '' },
      get waiting() { return waiting },
      close,
      get localId() { return active!.localId },
      get state() { return active!.state },
      setProfile(next) {
        if (!active || waiting || closed) return
        const profile = readProfile(next)
        link.send(JSON.stringify({ type: 'refit', seed: active.state.seed, profile }))
      },
      setReady(ready) {
        if (!active || active.state.left || closed) return
        link.send(JSON.stringify({ type: 'ready', seed: active.state.seed, ready }))
      },
      update(input, dt) {
        if (waiting) return []
        const world = active!
        if (!closed) world.advance(input ?? idleInput(world.state.pilots[world.localId]), dt, packet => link.send(packet, true))
        // Reliable effects may beat a dropped or delayed live update. Show
        // each fracture and payout with its confirmed state, never before it.
        if (pending.length && pending[pending.length - 1].time > world.confirmedTime) {
          return pending.splice(0, pending.findIndex(e => e.time > world.confirmedTime))
        }
        const events = pending
        pending = []
        return events
      },
    }

    try {
      link = new Link({
        signal: msg => sendSignal(socket, { ...msg, id }),
        message,
        lost: fail,
        open: () => link.send(JSON.stringify({ type: 'hello', version: VERSION, profile: pilot })),
      })
    } catch { fail('Cannot start multiplayer. Ask the server operator to check the network settings.') }
  })
}
