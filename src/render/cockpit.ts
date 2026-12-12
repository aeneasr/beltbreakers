import {
  AdditiveBlending, CanvasTexture, Group, HemisphereLight, MathUtils,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight,
  Quaternion, RepeatWrapping, Scene, ShaderMaterial, SRGBColorSpace, Vector3, Vector4,
  type BufferGeometry, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { compactCash } from '../economy'
import { bounty, effectiveStats, FLEET, HOT_MULTIPLIER, isBig, mineReward, RARE_MULTIPLIER } from '../fleet'
import { distanceSq, isHot, seededRandom } from '../sim/field'
import type { GameFrame, MatchState, Pilot, TutorialProgress } from '../types'
import { drawRadar } from '../ui/radar'
import { CabinSun } from './cabin-sun'
import { Canopy } from './canopy'
import { PLANET_DIR, SUN_DIR } from './sky'

const full = Math.PI * 2
// Sample halfway from the center of the planet to its sunward tangent.
const daylight = SUN_DIR.clone().addScaledVector(PLANET_DIR, -SUN_DIR.dot(PLANET_DIR))
  .normalize().add(PLANET_DIR).normalize()

// Instrument silhouettes follow the planforms in the Blender reference sheets.
// Each contour describes one half of the fuselage from nose to tail.
const planforms = [
  [4,-86, 13,-81, 25,-21, 61,13, 104,63, 90,69, 42,44, 35,71, 16,71, 10,56],
  [0,-94, 8,-36, 34,-20, 33,-13, 10,-17, 12,12, 49,18, 54,-45, 70,-42, 70,63, 52,72, 49,26, 12,25, 8,61],
  [0,-36, 16,-25, 21,3, 29,-72, 59,-73, 72,-33, 72,57, 55,76, 33,76, 27,45, 10,48],
  [0,-74, 26,-66, 42,-20, 63,-13, 63,26, 91,51, 65,47, 58,72, 35,72, 28,55],
  [0,-96, 17,-32, 57,-1, 84,-21, 101,-66, 100,15, 69,37, 45,31, 31,70, 13,70, 6,55],
  [0,-70, 14,-13, 32,2, 58,-14, 86,-76, 75,-4, 53,31, 28,19, 23,78, 8,78, 8,37],
  [0,-15, 15,0, 29,-49, 49,-88, 59,-47, 69,27, 55,64, 23,76, 12,61],
  [0,-81, 28,-42, 70,-19, 82,43, 61,68, 32,61, 17,78],
]

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}

// Physical stickers and stamped indices catch cabin light independently of
// the LCD backlight. Frame.label in hardware.py lays out the same 4×8 atlas.
function placards() {
  const c = surface(1024, 512)
  const marks = [
    'PORT W1', 'PORT W2', 'PORT W3', 'PORT W4',
    'STBD W1', 'STBD W2', 'STBD W3', 'STBD W4',
    '1','2','3','4','5','6','7','8',
    'CAB AIR', 'FEED', 'NAV 01', 'SYS 02', 'ORE 03', 'PWR IN', 'DRIVE', 'CELL',
    'RIG LOCK', 'ID', 'PORT', 'STBD', 'BUS A', 'BUS B', 'DC 1', 'DC 2',
  ]
  c.textAlign = 'center'
  c.font = 'bold 37px Menlo, monospace'
  marks.forEach((text, i) => {
    const dark = i >= 18 && i <= 23
    c.save()
    c.translate(i % 4 * 256, Math.floor(i / 4) * 64)
    c.fillStyle = dark ? '#151a21' : i === 24 ? '#ecb458' : '#dbd8c8'
    c.fillRect(0, 0, 256, 64)
    c.fillStyle = dark ? '#d9d9c9' : '#171d28'
    if (i === 25) {
      const rand = seededRandom(905)
      for (let x = 20; x < 234; x += 3 + Math.floor(rand() * 5)) {
        c.fillRect(x, 11, 1 + Math.floor(rand() * 3), 42)
      }
    } else {
      c.translate(128, 45)
      if (i >= 8 && i < 16) c.scale(3.6, 1)
      c.fillText(text, 0, 0)
    }
    c.restore()
  })
  const map = new CanvasTexture(c.canvas)
  map.colorSpace = SRGBColorSpace
  map.flipY = false
  map.anisotropy = 4
  return map
}

// One half-metre tile. The same small scratches and grime influence reflectance,
// roughness and height, so the marks show up primarily under grazing light.
function patina() {
  const c = surface(512, 512)
  const pixels = c.createImageData(512, 512)
  const rand = seededRandom(5764)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const value = 205 + rand() * 49
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
    pixels.data[i + 3] = 255
  }
  c.putImageData(pixels, 0, 0)
  c.lineWidth = .55
  c.strokeStyle = '#303030ac'
  c.beginPath()
  for (let i = 0; i < 1600; i++) {
    const x = rand() * 512, y = rand() * 512
    const a = rand() * full
    const len = 1 + rand() ** 3 * 21
    c.moveTo(x, y)
    c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
  }
  c.stroke()
  for (let i = 0; i < 1000; i++) {
    c.fillStyle = i % 3 ? '#292929aa' : '#545454aa'
    c.fillRect(rand() * 512, rand() * 512, 1 + rand() ** 3 * 4, .45 + rand() ** 4 * 3)
  }
  // Fine, parallel scuffs collect where hands and tools drag across a cover.
  for (let i = 0; i < 70; i++) {
    c.save()
    c.translate(rand() * 512, rand() * 512)
    c.rotate(rand() * full)
    c.fillStyle = i % 3 ? '#18181836' : '#ffffff8a'
    for (let j = 0; j < 19; j++) {
      c.fillRect(rand() * 24, rand() * 9, 4 + rand() ** 2 * 35, .29 + rand() ** 3)
    }
    c.restore()
  }
  // Scattered chips expose bare alloy, and wider handling marks break
  // up long uninterrupted glints on the coaming.
  for (let i = 0; i < 80; i++) {
    c.save()
    c.translate(rand() * 512, rand() * 512)
    c.rotate(rand() * full)
    c.scale(.38 + rand() * 2.4, .10 + rand() * .28)
    const smear = c.createRadialGradient(0, 0, 1, 0, 0, 34)
    smear.addColorStop(0, i % 3 ? '#24242428' : '#ffffff73')
    smear.addColorStop(1, '#00000000')
    c.fillStyle = smear
    c.fillRect(-34, -34, 68, 68)
    c.restore()
  }
  const map = new CanvasTexture(c.canvas)
  map.wrapS = map.wrapT = RepeatWrapping
  return map
}

function diffusion() {
  const c = surface(128, 128)
  const gradient = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, '#ffffffb0')
  gradient.addColorStop(.21, '#ffffff3b')
  gradient.addColorStop(.5, '#ffffff13')
  gradient.addColorStop(1, '#ffffff00')
  c.fillStyle = gradient
  c.fillRect(0, 0, 128, 128)
  return new CanvasTexture(c.canvas)
}

// Measure the actual glass faces in the loaded cockpit. Each ship can have
// a different panel angle, atlas region or an empty outboard position.
function fitReflections(geometry: BufferGeometry, lens: number, panels: Vector4[], atlas: Vector4[], spill: PointLight[]) {
  const pos = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  const priority = [0, 0, 0]
  const count = [0, 0, 0]
  let oreEdge = 0
  const point = new Vector3()
  for (const light of spill) light.position.set(0, 0, 0)
  for (const rect of [...panels, ...atlas]) rect.set(0, 0, 0, 0)
  const include = (rect: Vector4, x: number, y: number) => {
    rect.x = Math.min(rect.x, x)
    rect.y = Math.min(rect.y, y)
    rect.z = Math.max(rect.z, x)
    rect.w = Math.max(rect.w, y)
  }
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i), v = uv.getY(i)
    const x = pos.getX(i), depth = -pos.getZ(i)
    // Reflect the brightest screen in each pane. A pair of dials can occupy
    // an empty pane, but must never stretch the UV bounds of a brighter LCD.
    const rank = v < 2 / 3 ? 2 : u > .75 && v < 5 / 6 ? 1 : 0
    const pane = u < .5 && v < 1 / 3 ? 0 : x < 0 ? 1 : 2
    if (!rank || rank < priority[pane]) continue
    if (rank === 2) {
      spill[pane].position.add(point.set(x, pos.getY(i), -depth))
      count[pane]++
    }
    const px = x * lens / depth, py = pos.getY(i) * lens / depth
    // The second row of the atlas contains the dedicated ore display.
    if (rank === 2 && v > 1 / 3) oreEdge = Math.max(oreEdge, Math.abs(px))
    if (rank > priority[pane]) {
      priority[pane] = rank
      panels[pane].set(px, py, px, py)
      atlas[pane].set(u, v, u, v)
    } else {
      include(panels[pane], px, py)
      include(atlas[pane], u, v)
    }
  }
  // Place the diffuse return just in front of each fitted LCD. Empty
  // outboard stations stay dark without changing the shader light count.
  spill.forEach((light, i) => {
    light.intensity = count[i] ? .014 : 0
    if (count[i]) {
      light.position.divideScalar(count[i]).multiplyScalar(.89)
      light.position.y -= .035
    }
  })
  for (const p of panels) {
    if (p.z > p.x && p.w > p.y) p.set((p.x + p.z) * .35, (p.y + p.w) * .235 + .056,
      1 / ((p.z - p.x) * .76), 1 / ((p.w - p.y) * .72))
    else p.set(0, 0, 0, 0)
  }
  // The widest movement of the outer edge is .059 half-heights on
  // Kestrel at full bank. Allow for that motion even at rest.
  return oreEdge ? oreEdge + .065 : Infinity
}

// Draw reflections behind the opaque cabin. The depth test also keeps the
// sun and fracture response off instrument faces and pilot controls.
function windshield(display: Texture, wear: Texture) {
  const glass = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: {
      display: { value: display }, wear: { value: wear },
      panels: { value: [new Vector4(), new Vector4(), new Vector4()] },
      atlas: { value: [new Vector4(), new Vector4(), new Vector4()] },
      head: { value: new Vector4() }, impact: { value: new Vector4(0, 0, 0, 0) },
      impactTint: { value: new Vector3() },
      light: { value: new Vector3() }, sunlit: { value: 1 },
      aspect: { value: 1 }, halfHeight: { value: 1 },
    },
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = position.xy;
        gl_Position = vec4(position.xy, .99999, 1.);
      }`,
    fragmentShader: `
      varying vec2 screen;
      uniform vec3 light, impactTint;
      uniform vec4 panels[3], atlas[3], head, impact;
      uniform float aspect, sunlit, halfHeight;
      uniform sampler2D wear, display;
      void main() {
        vec2 p = vec2(screen.x * aspect, screen.y);
        vec3 ray = normalize(vec3(p * halfHeight, -1.));
        float facing = max(0., dot(light, ray));
        float sun = sunlit * pow(facing, 11.);
        // The instrument image moves with the cabin, the exterior light does not.
        vec2 q = p + head.xy + head.w * vec2(-p.y,p.x) + head.z * p;
        float marks = texture2D(wear, q * .325 + vec2(.15, .53)).r;
        float haze = max(0., .84 - marks);
        vec3 glow = sun * vec3(1.,.86,.68) * (.008 + .38 * haze);
        if (q.y < -.11) {
          int i = abs(q.x) < .24 ? 0 : q.x < 0. ? 1 : 2;
          vec4 panel = panels[i];
          vec2 lens = (q - panel.xy) * panel.zw;
          lens.y -= (.21 * lens.x + .03) * q.x;
          float fringe = 1. - smoothstep(.26, .5, max(abs(lens.x), abs(lens.y)));
          if (fringe > 0. && panel.z > 0.) {
            vec2 uv = mix(atlas[i].xy, atlas[i].zw, lens + .5);
            // Secondary return from the second surface of the laminated window.
            vec3 lcd = texture2D(display, uv, .92).rgb;
            vec3 ghost = texture2D(display, uv + vec2(.004,.006), 2.1).rgb;
            glow += (lcd * .125 + ghost * .052) * fringe * smoothstep(.11,.24,-q.y);
          }
        }
        if (impact.w > 0.) {
          // A moving patch of light on the pane nearest the fracture.
          float side = smoothstep(-.18, .16, impact.x + .075);
          vec2 nearPane = impact.xy / max(.72, -impact.z) + vec2(mix(-.31,.31,side), -.21);
          vec2 offset = q - nearPane;
          float patchLight = exp(-11. * dot(offset, offset)) * smoothstep(.07,.24,length(p));
          glow += impactTint * patchLight * impact.w * (.068 + .39 * haze);
        }
        gl_FragColor = vec4(glow, 1.);
      }`,
  }))
  glass.frustumCulled = false
  return glass
}

/** One quote for the dedicated ore display and the compact radar strip. */
export function targetReadout(state: MatchState, pilot: Pilot, tutorial?: TutorialProgress) {
  const target = pilot.target >= 0 ? state.rocks[pilot.target] : state.pilots[-pilot.target - 2]
  if (!target || target.respawn) {
    return {
      subject: 'SCANNING', caption: tutorial ? 'PRACTICE' : 'EARNED',
      cash: compactCash(tutorial ? state.teamCash[pilot.team] : pilot.earned), health: 0,
    }
  }
  const range = Math.ceil(Math.sqrt(distanceSq(pilot.pos, pilot.end))) + ' M'
  if ('hp' in target) {
    const type = target.parent !== undefined ? 'CHIP' : isBig(target) ? 'BIG' : 'ORE'
    const hot = isHot(target, state)
    return {
      subject: type + ' · ' + range, caption: 'VALUE',
      cash: compactCash(mineReward(target, hot)), health: target.hp / target.maxHp,
      rare: target.rare, hot,
    }
  }
  const max = effectiveStats(target)
  const name = Array.from(target.name)
  const callsign = name.length > 10 ? name.slice(0, 9).join('') + '…' : target.name
  return {
    subject: callsign + ' · ' + range, caption: target.safe ? 'PROTECTED' : 'BOUNTY',
    cash: target.safe ? '—' : compactCash(bounty(target)),
    health: (target.shield + target.hull) / (max.hull + max.shield),
  }
}

/** One live texture drives the glass, gauges and switch legends of every rig.
 * The UV regions are defined in art/cockpits/hardware.py. */
class Instruments {
  oreAspect = Infinity
  private readonly c = surface(1024, 768)
  readonly texture = new CanvasTexture(this.c.canvas)
  private readonly delta = new Vector3()
  private lastTick = -1
  private lastShip = -1

  constructor() {
    this.texture.colorSpace = SRGBColorSpace
    this.texture.flipY = false
    this.texture.anisotropy = 4
  }

  update(frame: GameFrame, pilot: Pilot, camera: PerspectiveCamera) {
    const { c } = this
    const { time } = frame.state
    const tick = Math.floor(time * 12)
    if (tick === this.lastTick && this.lastShip === pilot.ship) return
    this.lastTick = tick
    this.lastShip = pilot.ship
    const ship = effectiveStats(pilot)
    const dark = pilot.team === 1
    const screen = dark ? '#1a0807' : '#0a1a34'
    const primary = dark ? '#ff7657' : '#93ccff'
    const accent = dark ? '#ffd4a2' : '#daedff'
    const dim = dark ? '#993932' : '#4175aa'
    const hull = Math.max(0, pilot.hull / ship.hull)
    const shield = pilot.shield / ship.shield
    const readouts = [Math.ceil(pilot.hull), Math.ceil(pilot.shield), Math.round(pilot.energy * 100) + '%']
    const speed = this.delta.copy(pilot.vel).length()
    const label = (value: string | number, x: number, y: number, size = 19, color = primary, width?: number) => {
      c.fillStyle = color
      c.font = 'bold ' + size + 'px Menlo, monospace'
      c.fillText(String(value), x, y, width)
    }
    const bar = (x: number, y: number, w: number, h: number, amount: number, color = primary) => {
      c.fillStyle = dim
      c.fillRect(x, y, w, h)
      c.fillStyle = color
      c.fillRect(x, y, w * Math.min(1, amount), h)
    }
    const arc = (x: number, y: number, r: number, color: string, start = 0, stop = full) => {
      c.strokeStyle = color
      c.beginPath()
      c.arc(x, y, r, start, stop)
      c.stroke()
    }
    c.fillStyle = screen
    c.fillRect(0, 0, 1024, 768)
    for (const x of [256, 768]) {
      for (const y of [128, 384]) {
        const backlight = c.createRadialGradient(x, y, 4, x, y, 283)
        backlight.addColorStop(0, dark ? '#411817' : '#1c3e6e')
        backlight.addColorStop(.82, dark ? '#26100f' : '#0f2448')
        backlight.addColorStop(1, screen)
        c.fillStyle = backlight
        c.fillRect(x - 256, y - 128, 512, 256)
      }
    }
    c.fillStyle = dim
    c.globalAlpha = .23
    for (let i = 0; i < 1024; i += 32) c.fillRect(i, 0, 1, 675)
    for (let i = 0; i < 672; i += 32) c.fillRect(0, i, 1024, 1)
    c.globalAlpha = 1
    for (const x of [0, 512]) {
      for (const y of [0, 256]) {
        c.fillStyle = dim
        c.fillRect(x + 13, y + 12, 486, 2)
        c.fillRect(x + 13, y + 242, 486, 2)
        for (let i = 0; i < 8; i++) {
          c.fillRect(x + 15 + i * 14, y + 10, 7, 6)
          c.fillRect(x + 394 + i * 14, y + 240, 7, 6)
        }
      }
    }
    c.lineWidth = 2
    c.textAlign = 'center'
    // Keep the same contacts, zone boundaries and range in both camera modes.
    const compact = camera.aspect < this.oreAspect
    c.save()
    c.translate(256, compact ? 108 : 128)
    if (compact) c.scale(.81, .81)
    c.fillStyle = dim
    c.fillRect(-115, -1, 230, 2)
    c.fillRect(-1, -115, 2, 230)
    for (let i = 1; i <= 3; i++) arc(0, 0, i * 36, dim)
    const sweep = frame.settings.reducedMotion ? 0 : time * 1.65
    arc(0, 0, 109, primary, sweep, sweep + .87)
    for (let i = 0; i < 36; i++) {
      const a = i * full / 36
      c.fillStyle = i % 3 ? dim : primary
      c.fillRect(108 * Math.cos(a) - 2, 108 * Math.sin(a) - 2, 4, 4)
    }
    c.save()
    c.scale(108 / 69, 108 / 69)
    c.lineWidth = 1.2
    c.strokeStyle = dim
    c.beginPath()
    c.moveTo(-34, -59)
    c.lineTo(0, 0)
    c.lineTo(34, -59)
    c.stroke()
    drawRadar(c, camera, pilot, frame.state)
    c.restore()
    c.fillStyle = accent
    c.beginPath()
    c.moveTo(0, -12)
    c.lineTo(9, 9)
    c.lineTo(0, 4)
    c.lineTo(-9, 9)
    c.fill()
    c.restore()
    label('HULL', 72, 49)
    label(readouts[0], 72, 90, 38, hull < .3 ? '#ff5533' : accent)
    bar(23, 102, 98, 8, hull)
    label('SHIELD', 72, 159)
    label(readouts[1], 72, 200, 38, accent)
    bar(23, 212, 98, 8, shield)
    label('M / S', 440, 49)
    label(Math.round(speed), 440, 90, 38, accent)
    bar(391, 102, 98, 8, speed / ship.speed)
    label('BOOST', 440, 159)
    label(readouts[2], 440, 200, 38, accent)
    bar(391, 212, 98, 8, pilot.energy)

    // Hull survey. The projected contour is specific to the current ship.
    label(ship.name.toUpperCase(), 768, 37, 23)
    c.save()
    c.translate(765, 128)
    c.scale(1.18, .624)
    c.rotate(-.97)
    c.lineWidth = 1.8
    for (const side of [-1, 1]) {
      const points = planforms[pilot.ship]
      c.strokeStyle = primary
      c.beginPath()
      c.moveTo(0, points[1])
      for (let i = 0; i < points.length; i += 2) c.lineTo(side * points[i], points[i + 1])
      c.lineTo(0, points[points.length - 1])
      c.closePath()
      c.stroke()
      c.save()
      c.clip()
      c.strokeStyle = dim
      for (let i = -10; i <= 10; i++) {
        c.beginPath()
        c.moveTo(i * 10, -85)
        c.lineTo(i * 10, 85)
        c.moveTo(-104, i * 10)
        c.lineTo(104, i * 10)
        c.stroke()
      }
      c.restore()
    }
    c.restore()
    for (let k = 0; k < 2; k++) {
      const x = k ? 954 : 582
      label(k ? 'SHD' : 'SYS', x, 47)
      for (let j = 0; j < 11; j++) {
        c.fillStyle = j / 11 < (k ? shield : hull) ? primary : dim
        c.fillRect(x - 27, 194 - j * 12, 54, 7)
      }
    }
    label('AIRFRAME', 768, 227, 16, primary)

    const { subject, caption, cash, health, rare, hot } = targetReadout(frame.state, pilot, frame.tutorial)
    const blue = '#89bdff', gold = '#ffcb62'
    const signal = rare ? blue : hot ? gold : primary
    const rareTag = RARE_MULTIPLIER + '×', hotTag = HOT_MULTIPLIER + '×'
    const tag = rare ? 'RARE ' + rareTag : hot ? 'HOT ' + hotTag : caption
    if (compact) {
      if (rare && hot) {
        label(rareTag, 164, 232, 32, blue)
        label(cash, 256, 232, 34, accent)
        label(hotTag, 348, 232, 32, gold)
      } else {
        label(tag + ' ' + cash, 256, 232, 32, rare || hot ? signal : accent, 242)
      }
    }
    if (rare && hot) {
      label('RARE ' + rareTag, 289, 313, 25, blue)
      label('HOT ' + hotTag, 421, 313, 25, gold)
    } else label(tag, 355, 313, 26, signal)
    label(cash, 355, 373, 46, accent, 244)
    bar(235, 396, 240, 14, health, signal)
    label(subject, 355, 465, 28, primary, 245)
    label('MINED ' + pilot.mined, 115, 465, 23, primary, 172)
    for (let i = 1; i <= 4; i++) arc(115, 359, i * 20, dim)
    for (let j = 0; j < 24; j++) {
      const angle = j * full / 24
      c.fillStyle = primary
      c.fillRect(115 + Math.cos(angle) * 80 - 2, 359 + Math.sin(angle) * 80 - 2, 4, 4)
    }
    arc(115, 359, 69, primary, sweep, sweep + 2)
    if (health > 0) {
      c.lineWidth = 5
      arc(115, 359, 50, accent, -Math.PI / 2, -Math.PI / 2 + health * full)
      label(Math.round(health * 100) + '%', 115, 369, 31, signal)
    }
    c.lineWidth = 2
    for (let j = 0; j < 2; j++) {
      const x = 192 + j * 384
      label(j ? 'DRIVE' : 'CAPACITOR', x, 553, 24)
      const amount = j ? speed / ship.speed : pilot.energy
      for (let i = 0; i < 19; i++) {
        c.fillStyle = i / 19 < amount ? primary : dim
        c.fillRect(x - 153 + i * 17, 578, 11, 57)
      }
      const dx = 832 + j * 128
      const angle = (j ? shield : amount) * 4.71 + 2.36
      arc(dx, 576, 50, '#facc7d', 2.36, 7.07)
      for (let k = 0; k < 16; k++) {
        const a = k * .314 + 2.36
        c.fillStyle = '#facc7d'
        c.fillRect(dx + Math.cos(a) * 42 - 2, 574 + Math.sin(a) * 42, 4, 4)
      }
      c.strokeStyle = '#fff5db'
      c.beginPath()
      c.moveTo(dx, 576)
      c.lineTo(dx + Math.cos(angle) * 39, 576 + Math.sin(angle) * 39)
      c.stroke()
    }
    c.fillStyle = '#101318'
    c.fillRect(0, 672, 1024, 96)
    const legends = ['PWR', 'NAV', 'AUX', 'BUS', 'TRIM', 'FAN', 'COM', 'AIR',
      'MAN', 'PULL', 'AUTO', 'TEST', 'RCS', 'LOCK', 'LIFT']
    legends.forEach((text, i) => {
      label(text, (i % 8) * 128 + 64, 707 + Math.floor(i / 8) * 48, 29, '#bcbba5')
    })
    this.texture.needsUpdate = true
  }
}

/** Draw the pilot rig after the world, once the renderer has cleared depth. */
export class Cockpit {
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  private readonly scene = new Scene()
  private readonly instruments = new Instruments()
  private readonly wear = patina()
  private readonly tags = placards()
  private readonly soft = diffusion()
  private readonly glass = windshield(this.instruments.texture, this.wear)
  private readonly key = new CabinSun()
  private canvas?: HTMLCanvasElement
  private readonly bounce = new HemisphereLight(0xc3ddff, 0x7b8498, .83)
  private readonly cabin = new PointLight(0x99ccff, .212, 1.5)
  private readonly screens = Array.from({ length: 3 }, () => new PointLight(0x75b9ff, 0, .35))
  private readonly flare = new PointLight(0xffffff, 0, 1.25)
  private readonly reflection = new PointLight(0xb7d4ff, 0, 1.04)
  private readonly inverse = new Quaternion()
  private loaded?: { ship: number; canopy: Canopy }
  private requested = -1
  private pending = Promise.resolve()
  private disposed = false

  constructor() {
    this.cabin.position.set(-.15, .26, -.19)
    this.scene.environmentIntensity = .56
    this.scene.add(this.key, this.key.target, this.bounce, this.cabin, ...this.screens, this.flare,
      this.reflection, this.glass)
  }

  load(ship: number): Promise<void> {
    if (this.disposed || ship === this.requested) return this.pending
    this.requested = ship
    const loading = this.loader.loadAsync('./cockpits/' + FLEET[ship].id + '.glb').then(({ scene }) => {
      if (this.disposed || loading !== this.pending) {
        this.release(scene)
        return
      }
      if (this.loaded) this.release(this.loaded.canopy.model)
      const canopy = new Canopy(scene)
      this.key.shadow.needsUpdate = true
      scene.traverse(obj => {
        if (!(obj instanceof Mesh) || !(obj.material instanceof MeshStandardMaterial)) return
        const m = obj.material
        obj.castShadow = m.name === 'Machined' || m.name === 'Enamel' || m.name === 'Polymer'
        obj.receiveShadow = obj.castShadow || m.name === 'Placards'
        if (m.name === 'Instruments') {
          const pane = this.glass.material.uniforms
          this.instruments.oreAspect = fitReflections(obj.geometry, canopy.eye.projectionMatrix.elements[5],
            pane.panels.value, pane.atlas.value, this.screens)
          m.emissive.set(0xffffff)
          m.emissiveMap = this.instruments.texture
          m.roughness = .52
          m.metalness = .81
        } else if (m.name === 'LightSpill') {
          obj.material = new MeshBasicMaterial({
            map: this.soft, blending: AdditiveBlending, transparent: true,
            vertexColors: true, depthWrite: false, toneMapped: false,
          })
          m.dispose()
        } else if (m.name === 'Annunciator') {
          m.color.set(0x301909)
          m.toneMapped = false
        } else if (m.name === 'Placards') {
          m.map = this.tags
        } else if (m.name === 'Machined' || m.name === 'Enamel') {
          m.map = m.bumpMap = m.roughnessMap = this.wear
          m.bumpScale = .165
          m.roughness = m.name === 'Machined' ? .226 : .406
        }
      })
      this.loaded = { ship, canopy }
      this.scene.add(scene)
    }).catch(error => {
      if (this.pending === loading) this.requested = -1
      throw error
    })
    this.pending = loading
    return loading
  }

  /** Upload the maps and compile the cockpit before the first camera switch. */
  async prepare(renderer: WebGLRenderer, environment: Texture | null) {
    if (this.disposed || !this.loaded) return
    this.scene.environment = environment
    renderer.initTexture(this.instruments.texture)
    renderer.initTexture(this.wear)
    renderer.initTexture(this.tags)
    renderer.initTexture(this.soft)
    if (renderer.extensions.has('KHR_parallel_shader_compile')) {
      await renderer.compileAsync(this.scene, this.loaded.canopy.eye)
    } else {
      renderer.compile(this.scene, this.loaded.canopy.eye)
    }
  }

  /** Set the exact pilot eye once, before the world draws the solar glare. */
  aperture(camera: PerspectiveCamera, frame: GameFrame): number {
    const { loaded } = this
    const pilot = frame.state.pilots[frame.localId]
    if (!loaded || loaded.ship !== pilot.ship) return 1
    this.inverse.copy(camera.quaternion).invert()
    const sunlight = this.glass.material.uniforms.light.value.copy(SUN_DIR).applyQuaternion(this.inverse)
    return loaded.canopy.visibility(sunlight, camera, frame)
  }

  render(renderer: WebGLRenderer, camera: PerspectiveCamera, frame: GameFrame,
    environment: Texture | null, visibility = 1, impact?: PointLight) {
    const { loaded, scene } = this
    const pilot = frame.state.pilots[frame.localId]
    if (!loaded || loaded.ship !== pilot.ship) return
    const { eye } = loaded.canopy
    this.instruments.update(frame, pilot, camera)
    scene.environment = environment
    scene.environmentRotation.setFromQuaternion(this.inverse)
    const pane = this.glass.material.uniforms
    if (!this.canvas) {
      this.canvas = renderer.domElement
      this.canvas.addEventListener('webglcontextlost', this.key.invalidate)
    }
    pane.aspect.value = camera.aspect
    pane.halfHeight.value = 1 / camera.projectionMatrix.elements[5]
    pane.sunlit.value = MathUtils.damp(pane.sunlit.value, visibility, 24, frame.dt)
    this.glass.visible = frame.settings.quality !== 'low'
    // Earthshine rotates with the ship independently of the direct shadows.
    this.bounce.position.copy(PLANET_DIR).applyQuaternion(this.inverse)
    this.bounce.intensity = .38 + .37 * MathUtils.smoothstep(-this.bounce.position.z, -.42, .76)
    // The inside of the canopy reflects a patch of daylight onto the
    // nearest brace. It fades as the bright side of the planet passes aft.
    const { x, y, z } = this.reflection.position.copy(daylight).applyQuaternion(this.inverse)
    this.reflection.position.set(.31 * x, .18 + .23 * y, -.22 + .16 * z)
    this.reflection.intensity = .22 * MathUtils.smoothstep(-z, -.45, .42)
    this.key.update(pane.light.value, pane.sunlit.value, loaded.canopy.model.scale.x, frame.settings.quality)
    this.cabin.color.set(pilot.team ? 0xffd1c1 : 0xc3daff)
    for (const light of this.screens) light.color.set(pilot.team ? 0xff9063 : 0x72b9ff)
    this.reflectImpact(impact, camera)
    pane.head.value.set(eye.position.x * 1.6, eye.position.y, eye.position.z, eye.rotation.z)
    renderer.render(scene, eye)
  }

  private reflectImpact(source: PointLight | undefined, camera: PerspectiveCamera) {
    const { flare } = this
    const impact = this.glass.material.uniforms.impact.value
    flare.intensity = impact.w = 0
    // A shield strike or near cutter contact tints the metal. Only
    // the larger fragment bursts scatter across the full window.
    if (!source?.intensity) return
    const dir = flare.position.subVectors(source.position, camera.position)
    const d2 = Math.max(1, dir.lengthSq())
    const range = d2 / (source.distance * source.distance)
    dir.normalize().applyQuaternion(this.inverse)
    if (source.distance <= 20) {
      if (range > 100) return
      flare.color.copy(source.color).lerp(this.cabin.color, .16)
      flare.intensity = .68 * source.intensity / (500 + d2) * (1 - range / 100) ** 2
      dir.set(dir.x * .64, dir.y * .38 + .02, -.84)
      return
    }
    if (range >= 1) return
    const facing = MathUtils.smoothstep(-dir.z, 0, .44)
    const power = source.intensity / (6 * d2) * (1 - range * range) ** 2 * facing
    impact.set(dir.x, dir.y, dir.z, power)
    // Preserve the amber scattering of ordinary ore and match the blue
    // light from a rare fracture at the same peak brightness.
    const tint = this.glass.material.uniforms.impactTint.value
    const { r, g, b } = source.color
    if (b > r) tint.set(r / b, g / b, 1)
    else tint.set(1, .49, .21)
    flare.color.copy(source.color)
    flare.intensity = .42 * power
    // The light lands on the canopy side of the panel so the top bevels
    // and rails light up while the pilot-facing readouts stay in shadow.
    dir.set(dir.x * .72, dir.y * .45 + .035, -1.02)
  }

  private release(group: Group) {
    group.removeFromParent()
    group.traverse(object => {
      if (object instanceof Mesh) {
        object.geometry.dispose()
        object.material.dispose()
      }
    })
  }

  dispose() {
    this.disposed = true
    if (this.loaded) this.release(this.loaded.canopy.model)
    this.instruments.texture.dispose()
    this.soft.dispose()
    this.glass.geometry.dispose()
    this.glass.material.dispose()
    this.wear.dispose()
    this.tags.dispose()
    this.canvas?.removeEventListener('webglcontextlost', this.key.invalidate)
    this.key.dispose()
    this.cabin.dispose()
    for (const light of this.screens) light.dispose()
    this.flare.dispose()
    this.reflection.dispose()
    this.scene.environment = null
  }
}
