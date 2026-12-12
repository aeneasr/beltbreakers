import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { zipSync } from 'three/addons/libs/fflate.module.js'
import { build } from 'vite'
import { FLEET } from '../src/fleet.ts'

// Keep local development settings, including TURN credentials, out of shared builds.
await build({ envDir: false, envPrefix: [] })

const paths = [
  'dist/index.html', 'dist/beltbreakers.svg', 'dist/NOTICE.txt',
  'dist/sky/credits.txt', 'dist/sky/galaxy.webp', 'dist/sky/lunar.webp', 'dist/sky/weather.webp',
  'dist/rocks/relief.bin', 'dist/rocks/regolith.jpg', 'dist/rocks/slate.jpg',
  'server/start.mjs', 'server/http.ts', 'server/signalling.ts',
  'node_modules/ws/package.json', 'node_modules/ws/LICENSE',
  'node_modules/ws/index.js', 'node_modules/ws/wrapper.mjs',
]
for (const { id } of FLEET) {
  paths.push(`dist/fleet/${id}.glb`, `dist/fleet/${id}-lod.glb`, `dist/cockpits/${id}.glb`)
}
for (const directory of ['dist/assets', 'node_modules/ws/lib']) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isFile() && /^[\w.-]+\.(js|css|woff2?|flac|mp3)$/.test(entry.name)) {
      paths.push(directory + '/' + entry.name)
    }
  }
}

const { name, version, type, engines } = JSON.parse(await readFile('package.json', 'utf8'))
const files = {
  'BELTBREAKERS/PLAY.txt': await readFile('scripts/PLAY.txt'),
  'BELTBREAKERS/package.json': Buffer.from(JSON.stringify({ name, version, type, engines, private: true }, null, 2) + '\n'),
}
for (const path of paths.sort()) files['BELTBREAKERS/' + path] = await readFile(path)

// Fixed local calendar time keeps ZIP headers identical across time zones.
const bytes = zipSync(files, { level: 4, mtime: new Date(2000, 0, 1) })
const output = 'release/BELTBREAKERS.zip'
await mkdir('release', { recursive: true })
await writeFile(output, bytes)
console.log(`${output}  ${bytes.length} bytes  SHA-256 ${createHash('sha256').update(bytes).digest('hex')}`)
