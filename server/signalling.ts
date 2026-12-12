import { randomBytes, randomInt } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { EventEmitter } from 'node:events'
import type { Duplex } from 'node:stream'
import type { Plugin } from 'vite'
import { WebSocket, WebSocketServer } from 'ws'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const roomsLimit = 1024
const peersLimit = 39

interface Room {
  code: string
  token: string
  host: WebSocket | null
  guests: Map<number, WebSocket>
  nextId: number
  expiry?: NodeJS.Timeout
}

function send(socket: WebSocket | null | undefined, data: object) {
  if (socket?.readyState !== WebSocket.OPEN) return
  if (socket.bufferedAmount > 512 * 1024) return socket.terminate()
  socket.send(JSON.stringify(data))
}

function sameOrigin(request: IncomingMessage) {
  if (!request.headers.origin) return true
  try {
    const origin = new URL(request.headers.origin)
    return /^https?:$/.test(origin.protocol) && origin.host === request.headers.host
  } catch {
    return false
  }
}

/** One host and at most 39 guest introductions. The service never receives player profiles or world updates. */
export function attachSignalling(server: EventEmitter) {
  const rooms = new Map<string, Room>()
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 32768 })
  const waitingForPong = new WeakSet<WebSocket>()
  function remove(room: Room) {
    clearTimeout(room.expiry)
    rooms.delete(room.code)
    for (const guest of room.guests.values()) guest.close(4001, 'Room closed')
  }
  function allocate() {
    let code: string
    do code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
    while (rooms.has(code))
    return code
  }
  sockets.on('connection', socket => {
    let room: Room | undefined
    let id = 0  // The host is always zero. Guest ids are private to this room.
    let budget = 100
    let last = Date.now()
    const handshake = setTimeout(() => socket.close(4000, 'Request timed out'), 10000)
    socket.on('error', () => socket.terminate())
    socket.on('pong', () => waitingForPong.delete(socket))
    socket.on('close', () => {
      clearTimeout(handshake)
      if (!room || rooms.get(room.code) !== room) return
      if (id) {
        room.guests.delete(id)
        send(room.host, { type: 'left', id })
      } else {
        room.host = null
        // Keep the code briefly if a working RTC session loses its signal socket.
        const orphan = room
        orphan.expiry = setTimeout(() => remove(orphan), 30000).unref()
      }
    })
    socket.on('message', (raw, binary) => {
      if (socket.readyState !== WebSocket.OPEN) return
      const now = Date.now()
      const rate = room && !id ? 300 : 20
      budget = Math.min(rate * 5, budget + rate * (now - last) / 1000) - 1
      last = now
      if (binary || budget < 0) return socket.close(4000, 'Invalid traffic')
      const reject = (message: string) => socket.close(4000, message)
      let msg
      try { msg = JSON.parse(raw.toString()) }
      catch { return reject('Invalid request') }
      if (!msg || typeof msg.type !== 'string') return reject('Invalid message')
      if (!room) {
        clearTimeout(handshake)
        if (msg.type === 'host') {
          if (rooms.size >= roomsLimit) return reject('Server busy. Try again later.')
          const code = allocate()
          room = { code, token: randomBytes(24).toString('hex'), host: socket, guests: new Map(), nextId: 1 }
          rooms.set(code, room)
        } else {
          const existing = rooms.get(msg.code)
          if (!existing) return reject('Room not found. Check the code.')
          if (msg.type === 'resume') {
            if (existing.host || existing.token !== msg.token) return reject('Cannot resume this room.')
            room = existing
            clearTimeout(room.expiry)
            room.host = socket
          } else if (msg.type === 'join') {
            if (!existing.host) return reject('Host offline. Try again shortly.')
            if (existing.guests.size >= peersLimit) return reject('Room full. All 40 pilots are connected.')
            room = existing
            id = room.nextId++
            room.guests.set(id, socket)
            send(socket, { type: 'ready', code: room.code, id })
            send(room.host, { type: 'guest', id })
            return
          } else return reject('Unknown operation')
        }
        // A host can need offers and several ICE candidates for all 39 guests at once.
        budget = 1500
        send(socket, { type: 'ready', code: room.code, token: room.token })
        return
      }
      if (!id && msg.type === 'end') {
        remove(room)
        socket.close()
        return
      }
      const target = id ? room.host : room.guests.get(msg.id)
      const peer = id || msg.id
      if (!target) return
      if (msg.type === (id ? 'answer' : 'offer') && typeof msg.sdp === 'string') {
        send(target, { type: msg.type, id: peer, sdp: msg.sdp })
      } else if (msg.type === 'ice' && typeof msg.candidate?.candidate === 'string' && msg.candidate.candidate.length < 4096) {
        const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = msg.candidate
        send(target, { type: 'ice', id: peer, candidate: { candidate, sdpMid, sdpMLineIndex, usernameFragment } })
      } else if (msg.type === 'reject' && !id) {
        target.close(4000, 'Room full. All 40 pilots are connected.')
      } else reject('Invalid signal')
    })
  })

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (waitingForPong.has(socket)) socket.terminate()
      else if (socket.readyState === WebSocket.OPEN) {
        waitingForPong.add(socket)
        socket.ping()
      }
    }
  }, 20000).unref()
  function upgrade(request: IncomingMessage, stream: Duplex, head: Buffer) {
    // Vite handles upgrades for its own hot-reload socket.
    if (request.url !== '/signal') return
    if (!sameOrigin(request)) return stream.destroy()
    sockets.handleUpgrade(request, stream, head, ws => sockets.emit('connection', ws, request))
  }
  function dispose() {
    server.off('upgrade', upgrade)
    server.off('close', dispose)
    clearInterval(heartbeat)
    for (const room of rooms.values()) remove(room)
    for (const socket of sockets.clients) socket.terminate()
    sockets.close()
  }
  server.on('upgrade', upgrade)
  server.on('close', dispose)
  return dispose
}

export function signalling(): Plugin {
  return {
    name: 'sunder-signalling',
    configureServer({ httpServer }) {
      if (httpServer) attachSignalling(httpServer)
    },
    configurePreviewServer({ httpServer }) {
      attachSignalling(httpServer)
    },
  }
}
