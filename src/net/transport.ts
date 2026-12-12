interface Ready {
  type: 'ready'
  id: number
  code: string
  token: string
}
export type Signal =
  | { type: 'offer' | 'answer', sdp: string }
  | { type: 'ice', candidate: RTCIceCandidateInit }
export type Relay = (Signal | { type: 'guest' } | { type: 'left' }) & { id: number }

export function sendSignal(socket: WebSocket, message: object) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

export function connect(
  request: object,
  relay: (signal: Relay) => void,
  lost: (reason: string) => void,
  signal?: AbortSignal,
) {
  return new Promise<Ready & { socket: WebSocket }>((resolve, reject) => {
    signal?.throwIfAborted()
    if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser cannot run multiplayer. Try another browser.')
    const link = new URL('/signal', location.href)
    link.protocol = link.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(link)
    const timeout = setTimeout(() => fail('The room service timed out.'), 8000)
    const abort = () => fail('Connection cancelled.')
    signal?.addEventListener('abort', abort, { once: true })
    function cleanup() {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
    }
    function fail(message: string) {
      cleanup()
      socket.close()
      reject(new Error(message))
    }
    socket.onopen = () => sendSignal(socket, request)
    socket.onclose = e => fail(e.reason || 'Room service unavailable. Check your connection.')
    socket.onmessage = ({ data }) => {
      const ready: Ready = JSON.parse(data)
      if (ready.type !== 'ready') return fail('Could not open room.')
      cleanup()
      socket.onclose = e => lost(e.reason || 'Lost the room connection.')
      socket.onmessage = e => relay(JSON.parse(e.data))
      resolve({ ...ready, socket })
    }
  })
}

function iceServers(): RTCIceServer[] {
  const options = import.meta.env.VITE_ICE_SERVERS
  if (options) {
    const configured = JSON.parse(options)
    if (!Array.isArray(configured)) throw new Error('Check VITE_ICE_SERVERS.')
    return configured
  }
  // Loopback tests and local installations can play without a WAN connection.
  return /^(localhost|127\.|\[::1\]|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname)
    ? [] : [{ urls: 'stun:stun.l.google.com:19302' }]
}

type PeerEvents = {
  signal: (message: Signal) => void
  message: (data: string | ArrayBuffer, live: boolean) => void
  lost: (reason: string) => void
  open?: () => void
}

export class Link {
  private connection = new RTCPeerConnection({ iceServers: iceServers() })
  // Both ends negotiate these fixed channel ids. Old position packets need no retries.
  private control = this.connection.createDataChannel('control', { negotiated: true, id: 0 })
  private live = this.connection.createDataChannel('live', {
    negotiated: true, id: 1, ordered: false, maxRetransmits: 0,
  })
  private pending: RTCIceCandidateInit[] = []
  private negotiation = Promise.resolve()
  private expiry?: ReturnType<typeof setTimeout>
  private closed = false
  private handlers: PeerEvents

  constructor(handlers: PeerEvents) {
    this.handlers = handlers
    this.connection.onicecandidate = ({ candidate }) => {
      if (candidate) handlers.signal({ type: 'ice', candidate: candidate.toJSON() })
    }
    this.connection.onconnectionstatechange = () => {
      clearTimeout(this.expiry)
      const state = this.connection.connectionState
      if (state === 'failed' || state === 'closed') this.fail('Peer disconnected.')
      else if (state === 'disconnected') {
        this.expiry = setTimeout(() => this.fail('Peer connection timed out.'), 10000)
      }
    }
    this.control.onopen = () => handlers.open?.()
    for (const channel of [this.control, this.live]) {
      channel.binaryType = 'arraybuffer'
      channel.onclose = () => this.fail('Peer disconnected.')
      channel.onerror = () => this.fail('Peer connection failed.')
      channel.onmessage = ({ data }) => {
        if (this.closed) return
        try {
          if (typeof data === 'string' ? data.length > 65536 : data.byteLength > 65536) {
            throw new Error('Oversized packet.')
          }
          handlers.message(data, channel === this.live)
        } catch {
          this.fail('Invalid peer data. Check both players have the same version.')
        }
      }
    }
  }

  private async describe() {
    await this.connection.setLocalDescription()
    const description = this.connection.localDescription!
    if (description.type === 'offer' || description.type === 'answer') {
      this.handlers.signal({ type: description.type, sdp: description.sdp })
    }
  }

  offer() {
    this.negotiation = this.describe().catch(() => this.fail('Could not make a connection offer.'))
  }

  receive(signal: Signal) {
    this.negotiation = this.negotiation.then(async () => {
      if (this.closed) return
      const pc = this.connection
      if (signal.type === 'ice') {
        if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate)
        else if (this.pending.length < 64) this.pending.push(signal.candidate)
      } else {
        await pc.setRemoteDescription({ type: signal.type, sdp: signal.sdp })
        for (const candidate of this.pending) await pc.addIceCandidate(candidate)
        this.pending.length = 0
        if (signal.type === 'offer') await this.describe()
      }
    }).catch(() => this.fail('Could not negotiate a peer connection.'))
  }

  send(data: string | ArrayBuffer, live = false) {
    if (this.closed) return
    const channel = live ? this.live : this.control
    if (live && (channel.bufferedAmount > 8192 || channel.readyState !== 'open')) return
    if (channel.bufferedAmount > 256 * 1024) return this.fail('Peer fell too far behind.')
    try {
      if (typeof data === 'string') this.control.send(data)
      else channel.send(data)
    } catch {
      this.fail('Lost the peer connection.')
    }
  }

  close() {
    this.closed = true
    clearTimeout(this.expiry)
    this.connection.close()
  }

  private fail(reason: string) {
    if (this.closed) return
    this.close()
    this.handlers.lost(reason)
  }
}
