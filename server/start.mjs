import { once } from 'node:events'
import { networkInterfaces } from 'node:os'
import { gameServer } from './http.ts'

const host = process.env.HOST || '0.0.0.0'
const port = Number(process.env.PORT || 4173)
try {
  const server = await gameServer(new URL('../dist/', import.meta.url))
  server.listen(port, host)
  await once(server, 'listening')
  const bound = server.address().port
  const address = host.includes(':') ? '[' + host + ']' : host
  console.log(`Beltbreakers on http://${host === '0.0.0.0' ? 'localhost' : address}:${bound}`)
  if (host === '0.0.0.0') {
    for (const entry of Object.values(networkInterfaces()).flat()) {
      if (entry?.family === 'IPv4' && !entry.internal) console.log(`LAN game on http://${entry.address}:${bound}`)
    }
  }
} catch (error) {
  if (error.code === 'ENOENT') console.error('Run npm run build before starting Beltbreakers.')
  else if (error.code === 'EADDRINUSE') console.error(`Port ${port} is in use. Set PORT to another number.`)
  else console.error(error)
  process.exitCode = 1
}
