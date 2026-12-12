import { createReadStream } from 'node:fs'
import { readFile, realpath, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import { attachSignalling } from './signalling.ts'

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.flac': 'audio/flac',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
}

const compress = promisify(gzip)

function acceptsGzip(header = '') {
  const encodings = header.toLowerCase().split(',').map(entry => entry.trim())
  const match = encodings.find(entry => /^gzip($|[ ;])/.test(entry))
    ?? encodings.find(entry => /^\*($|[ ;])/.test(entry))
  return match && !/;\s*q\s*=\s*0(\.0*)?\s*$/.test(match)
}

export async function gameServer(directory: string | URL) {
  const root = await realpath(directory)
  await stat(resolve(root, 'index.html'))
  // Share the first compression job across simultaneous joins. Only the small
  // set of bundles and ship models benefit enough to keep them in memory.
  const cache = new Map<string, { tag: string, data: Promise<Buffer> }>()
  function compressed(file: string, tag: string) {
    const cached = cache.get(file)
    if (cached?.tag === tag) return cached.data
    if (cache.size >= 48) cache.delete(cache.keys().next().value!)
    const data = readFile(file).then(raw => compress(raw, { level: 4 }))
    cache.set(file, { tag, data })
    data.catch(() => cache.delete(file))
    return data
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    try {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
      const file = await realpath(resolve(root, path === '/' ? 'index.html' : '.' + path))
      if (!file.startsWith(root + sep)) return res.writeHead(404).end()
      const info = await stat(file)
      if (!info.isFile()) return res.writeHead(404).end()
      const extension = extname(file)
      const packable = ['.js', '.css', '.glb'].includes(extension) && info.size > 512 && info.size < 8 * 1024 * 1024
      if (packable) res.setHeader('Vary', 'Accept-Encoding')
      const pack = packable && acceptsGzip(req.headers['accept-encoding'])
      const etag = 'W/"' + info.size + '-' + Math.floor(info.mtimeMs) + (pack ? '-gzip"' : '"')
      res.setHeader('ETag', etag)
      res.setHeader('Cache-Control', 'no-cache')
      if (req.headers['if-none-match'] === etag) return res.writeHead(304).end()
      const bytes = pack ? await compressed(file, etag) : undefined
      if (bytes) res.setHeader('Content-Encoding', 'gzip')
      res.writeHead(200, {
        'Content-Type': contentTypes[extension] ?? 'application/octet-stream',
        'Content-Length': bytes?.length ?? info.size,
      })
      if (req.method === 'HEAD') return res.end()
      if (bytes) return res.end(bytes)
      const data = createReadStream(file)
      data.on('error', () => res.destroy())
      res.on('close', () => data.destroy())
      data.pipe(res)
    } catch {
      res.writeHead(404).end()
    }
  })
  server.on('upgrade', (req, socket) => {
    if (req.url !== '/signal') socket.destroy()
  })
  attachSignalling(server)
  return server
}
