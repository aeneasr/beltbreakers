import {
  AdditiveBlending, BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group,
  LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, Points,
  Quaternion, RepeatWrapping, ShaderMaterial, Vector3, type Scene,
} from 'three'
import { seededRandom } from '../sim/field'
import { SUN_DIR } from './sky'

// Model in a local frame. +Z points toward the flight lanes. Keep both the
// machinery and the host rocks well beyond the player's 2.15 km flight limit.
const yards = [
  { center: new Vector3(3240, -845, 3500), spur: new Vector3(470, 905, 155) },
  { center: new Vector3(-3350, 875, -3540), spur: new Vector3(340, -960, 100) },
].map(({ center, spur }, side) => ({
  center, spur,
  orientation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-center.x, -center.z))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), side ? .11 : -.08)),
}))

// The terrain renderer draws these with its regular inert rock batch. The
// boom and the elevator extend into the host and the broken fragment.
export const stationRocks = yards.flatMap(({ center, spur, orientation: q }, side) => [
  { id: side ? 7 : 3, pos: center, radius: 725, q },
  { id: side ? 9 : 8, pos: spur.clone().applyQuaternion(q).add(center), radius: 287, q },
  { id: side ? 1 : 5, pos: new Vector3(-350, side ? 410 : -440, 350).applyQuaternion(q).add(center),
    radius: 394, q },
])

const steel = 0x7d8388, silver = 0xb4bdc4, iron = 0x343b43, graphite = 0x191f27
const amber = 0xff932d, ivory = 0xffefce
const tau = Math.PI * 2

// Unequal panels, expansion gaps, exposed wear and cooling fins share a
// linear albedo map. Mipmaps filter this pattern down to the distant yards.
function plateMap() {
  const n = 128
  const random = seededRandom(3741)
  const pixels = new Uint8Array(4 * n * n)
  for (let y = 0; y < n; y += 16) {
    for (let x = 0; x < n;) {
      const span = Math.min(n - x, 8 << Math.floor(random() * 3))
      const light = 44 + 175 * random()
      const vent = random() < .18
      for (let u = 0; u < span; ++u) {
        for (let v = 0; v < 16; ++v) {
          const i = ((y + v) * n + x + u) * 4
          const value = !u || !v ? 9 : u === 1 || v === 1 ? 246
            : vent && v % 3 && u > 2 ? 18 : light + random() * 35
          pixels[i] = pixels[i + 1] = pixels[i + 2] = value
          pixels[i + 3] = 255
        }
      }
      x += span
    }
  }
  const map = new DataTexture(pixels, n, n)
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// Each yard uses one static mesh and one wheel. Build flat panels directly
// into the two batches so the individual braces never need scene nodes.
class Structure {
  private readonly positions: number[] = []
  private readonly colors: number[] = []
  private readonly uv: number[] = []
  private readonly indices: number[] = []
  private readonly lamps: number[] = []
  private readonly signals: number[] = []
  private readonly color = new Color()

  light(p: Vector3, hex: number, size: number, blink = false) {
    const c = this.color.setHex(hex)
    this.lamps.push(p.x, p.y, p.z)
    this.signals.push(c.r, c.g, c.b, blink ? -size : size)
  }

  private panel(a: Vector3, b: Vector3, c: Vector3, d: Vector3, shade: number) {
    const i = this.positions.length / 3
    const u = .07 * (i % 13), v = .11 * (i % 9)
    const width = a.distanceTo(d) / 162, height = a.distanceTo(b) / 162
    this.uv.push(u, v, u, v + height, u + width, v + height, u + width, v)
    for (const p of [a, b, c, d]) {
      this.positions.push(p.x, p.y, p.z)
      this.colors.push(this.color.r * shade, this.color.g * shade, this.color.b * shade)
    }
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  // Measure height in the station plane and depth along the docking axis.
  beam(a: Vector3, b: Vector3, h: number, metal: number, depth = h, roll = 0) {
    const axis = b.clone().sub(a).normalize()
    const up = Math.abs(axis.z) > .999 ? new Vector3(0, 1, 0) : new Vector3(-axis.y, axis.x, 0).normalize()
    if (roll) up.applyAxisAngle(axis, roll)
    const front = new Vector3().crossVectors(axis, up).multiplyScalar(depth * .5)
    up.multiplyScalar(h * .5)
    const section = (p: Vector3) => [
      p.clone().sub(up).sub(front), p.clone().add(up).sub(front),
      p.clone().add(up).add(front), p.clone().sub(up).add(front),
    ]
    const l = section(a), r = section(b)
    this.color.setHex(metal)
    this.panel(l[3], l[2], l[1], l[0], .81)
    this.panel(r[0], r[1], r[2], r[3], .81)
    for (let i = 0; i < 4; ++i) {
      const j = (i + 1) % 4
      this.panel(l[i], l[j], r[j], r[i], i === 3 ? .68 : 1)
    }
  }

  truss(a: Vector3, b: Vector3, h: number, depth: number, bays: number, metal: number) {
    const normal = new Vector3(a.y - b.y, b.x - a.x, 0).normalize()
    const across = b.clone().sub(a).cross(normal).normalize()
    const corner = (t: number, side: number, face: number) => {
      const p = a.clone().lerp(b, t).addScaledVector(normal, side * h / 2)
      return p.addScaledVector(across, face * depth / 2)
    }
    const width = Math.max(4, h * .14)
    for (const face of [-1, 1]) {
      for (const side of [-1, 1]) {
        this.beam(corner(0, side, face), corner(1, side, face), width, metal)
      }
      for (let i = 0; i < bays; ++i) {
        const side = i % 2 ? 1 : -1
        this.beam(corner(i / bays, side, face), corner((i + 1) / bays, -side, face),
          width * .66, i % 3 ? steel : iron)
        this.beam(corner(i / bays, face, 1), corner(i / bays, face, -1), width, iron)
      }
    }
  }

  // The tracking joint holds these sheets still relative to the Sun. Build
  // the diagonal stay above its footprint so its shadow lies on the foil
  // without a second shadow pass or a coplanar decal.
  foil(a: Vector3, b: Vector3, c: Vector3, d: Vector3, sun: Vector3, tint: number, flip: boolean) {
    const t = flip ? .22 : .78
    const left = (v: number) => a.clone().lerp(d, t + v)
    const right = (v: number) => b.clone().lerp(c, 1 - t + v)
    this.color.setHex(tint)
    this.panel(a, b, right(-.08), left(-.08), 1)
    this.panel(left(-.08), right(-.08), right(.08), left(.08), .08)
    this.panel(left(.08), right(.08), c, d, 1)
    this.color.setHex(iron)
    this.panel(d, c, b, a, .65)
    const p = left(0).addScaledVector(sun, 26)
    const q = right(0).addScaledVector(sun, 26)
    this.beam(left(0), p, 5, steel)
    this.beam(right(0), q, 5, steel)
    this.beam(p, q, 5, silver)
    this.beam(a, d, 4, iron)
    this.beam(b, c, 4, iron)
  }

  // Faceted pressure shells and stepped collars on the spindle.
  barrel(center: Vector3, z0: number, z1: number, r0: number, r1: number, metal: number) {
    const edge = (i: number, r: number, z: number) =>
      new Vector3(Math.cos(i * tau / 12) * r, Math.sin(i * tau / 12) * r, z).add(center)
    this.color.setHex(metal)
    for (let i = 0; i < 12; ++i) {
      this.panel(edge(i, r0, z0), edge(i + 1, r0, z0), edge(i + 1, r1, z1), edge(i, r1, z1),
        i % 3 ? 1 : .72)
    }
    for (let i = 1; i < 11; i += 2) {
      this.panel(edge(0, r1, z1), edge(i, r1, z1), edge(i + 1, r1, z1), edge(i + 2, r1, z1), .72)
      this.panel(edge(0, r0, z0), edge(i + 2, r0, z0), edge(i + 1, r0, z0), edge(i, r0, z0), .72)
    }
  }

  build(metal: MeshStandardMaterial, lights: ShaderMaterial) {
    const group = new Group()
    const hull = new BufferGeometry()
    hull.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    hull.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    hull.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    hull.setIndex(this.indices)
    hull.computeVertexNormals()
    const windows = new BufferGeometry()
    windows.setAttribute('position', new Float32BufferAttribute(this.lamps, 3))
    windows.setAttribute('signal', new Float32BufferAttribute(this.signals, 4))
    group.add(new Mesh(hull, metal), new Points(windows, lights))
    return group
  }
}

function wheel(yard: Structure, umbra: boolean) {
  const radius = umbra ? 472 : 445
  const segments = umbra ? 12 : 48
  const polar = (i: number, offset = 0, z = 0) =>
    new Vector3(Math.cos(i * tau / segments) * (radius + offset),
      Math.sin(i * tau / segments) * (radius + offset), z)
  const beacon = umbra ? 0xff3215 : amber
  for (let i = 0; i < segments; ++i) {
    for (const z of [-29, 29]) {
      yard.beam(polar(i, 0, z), polar(i + 1, 0, z), 12, silver)
      yard.beam(polar(i, -42, z), polar(i + 1, -42, z), 8, steel)
    }
    yard.beam(polar(i, -48), polar(i, 8), 11, steel, 70)
    yard.beam(polar(i, 0, 29), polar(i + 1, -42, 29), 5, steel)
    if (i % 3 === 1) {
      // Alternating pressure sectors leave the bare cross braces visible.
      yard.beam(polar(i + .04, -19), polar(i + .96, -19), 42, iron, 77)
      // The angled lip catches a moving glint as the pressure ring turns.
      yard.beam(polar(i + .08, -8, 43), polar(i + .91, -8, 43), 22, umbra ? 0x8e291c : silver, 12, .68)
      for (const t of [.18, .34, .68]) yard.light(polar(i + t, -28, 44), ivory, 20)
    }
    if (i % (umbra ? 3 : 8) === 0) {
      yard.beam(polar(i, -64), polar(i, 29), 46, graphite, 102)
      yard.beam(polar(i, -34), polar(i, 8), 54, umbra ? 0xa82e19 : 0xba551e, 114)
      yard.light(polar(i, 26, 54), beacon, 59, true)
      yard.truss(polar(i, -radius + 49), polar(i, -52), 30, 36, 7, iron)
    }
    if (umbra) {
      // Long paired radiators give the Umbra dock a jagged outer contour.
      const reach = i % 3 === 0 ? 116 : 57
      yard.beam(polar(i, 8), polar(i, reach), 17, steel, 36)
      yard.beam(polar(i, reach), polar(i + .45, reach - 54), 46, iron, 69)
      yard.beam(polar(i, reach, 39), polar(i + .36, reach - 44, 39), 11, 0xac2d18)
    }
  }
  const hub = new Vector3()
  yard.barrel(hub, -55, 39, 90, 92, iron)
  yard.barrel(hub, 36, 64, 95, 78, silver)
  yard.barrel(hub, 60, 85, 68, 61, graphite)
  yard.barrel(hub, 84, 99, 46, 42, steel)
  yard.barrel(hub, 97, 108, 36, 31, graphite)
  for (let i = 0; i < 12; ++i) {
    const angle = i * segments / 12
    yard.light(polar(angle, 71 - radius, 69), beacon, i % 3 ? 25 : 39)
    yard.beam(polar(angle, 50 - radius, 72), polar(angle, 91 - radius, 48),
      13, i % 4 ? silver : iron)
    if (i % 3 === 1) {
      yard.light(polar(angle, 28 - radius, 110), ivory, 23)
      yard.truss(polar(angle, 36 - radius, 34), polar(angle, 163 - radius, 3), 24, 27, 4, iron)
    }
  }
}

// A two-joint boom takes the cooling lines out past the turning rim.
// Shallow folds give alternating panels different angles to the sunlight.
function thermalArray(yard: Structure, hub: Vector3, umbra: boolean, sun: Vector3) {
  const elbow = new Vector3(hub.x + 673, hub.y, 181)
  const joint = hub.clone().add(umbra ? new Vector3(947, -48, -252) : new Vector3(875, 298, 58))
  yard.truss(new Vector3(1440, hub.y, 181), elbow, 46, 50, 9, steel)
  yard.truss(elbow, joint, 32, 38, umbra ? 6 : 9, silver)
  yard.barrel(elbow, -38, 36, 34, 30, iron)
  yard.barrel(joint, -41, 46, 38, 36, steel)
  yard.barrel(joint, 44, 60, 33, 24, graphite)

  const normal = (umbra ? new Vector3(.54, -.055, .84) : new Vector3(-.73, .17, .67)).normalize()
  const across = new Vector3(umbra ? -.8 : -.09, 1, 0).cross(normal).normalize()
  const mast = normal.clone().cross(across)
  const tint = umbra ? 0x8791a3 : 0xb56926
  const start = umbra ? -4 : -2, end = umbra ? 2 : 5
  const edge = (i: number, x: number) => joint.clone().addScaledVector(mast, i * 73)
    .addScaledVector(across, x).addScaledVector(normal, i % 2 ? 13 : 0)
  yard.truss(edge(start, 0), edge(end, 0), 39, 38, 13, steel)
  for (const side of [-1, 1]) {
    const inner = side * 26, outer = side * (umbra ? 144 : 106)
    const l = Math.min(inner, outer), r = Math.max(inner, outer)
    for (let i = start; i <= end; ++i) {
      yard.beam(edge(i, 0), edge(i, outer + 6 * side), 6, silver)
      if (i === end) break
      yard.foil(edge(i, l), edge(i, r), edge(i + 1, r), edge(i + 1, l), sun, tint, i % 2 === 0)
    }
  }
}

function scaffold(yard: Structure, spur: Vector3, hub: Vector3, umbra: boolean) {
  const stripe = umbra ? 0x9d2216 : 0xe07829
  const beacon = umbra ? 0xff2411 : 0xffaf39
  const plating = umbra ? 0x686772 : 0xbfc4c1
  const direction = Math.sign(spur.y)
  // The headframe, transfer rail and ore lift sit behind the turning wheel.
  const rail = (x: number, y = 0, z = 0) => new Vector3(x, hub.y + y * direction, 181 + z)
  yard.truss(rail(365), rail(1440), 90, 110, 17, steel)
  for (const y of [-62, 62]) {
    yard.beam(rail(360, y), rail(1487, y), 13, silver, 139)
    yard.beam(rail(360, y - 10, 52), rail(1475, y - 10, 52), 13, graphite, 30)
  }
  for (const x of [697, 824, 901, 1157, 1260, 1400]) {
    yard.beam(rail(x, -66), rail(x, 109), 50, iron, 142)
    yard.beam(rail(x, 42), rail(x, 80), 66, plating, 158)
    yard.beam(rail(x, -43, 74), rail(x, 42, 74), 34, stripe, 21)
    yard.light(rail(x, 116, 72), beacon, 59)
    yard.light(rail(x, -59, 83), amber, 42)
  }
  for (let i = 0; i < 32; ++i) {
    if (i % 5 !== 3) yard.light(rail(641 + 23 * i, 22, 72), i % 3 ? amber : ivory, 23)
  }

  // A braced tower and cable stays carry the inner end of the cantilever.
  const tower = umbra ? 784 : 845
  yard.truss(rail(tower, 34), rail(tower, 405), 60, 68, 7, iron)
  for (const x of [600, 1100, 1399]) {
    yard.beam(rail(tower, 397), rail(x, 76), 4, steel)
  }
  yard.beam(rail(tower, 273), rail(tower, 316), 123, steel, 104)
  yard.beam(rail(tower, 312), rail(tower, 323), 142, plating, 117)
  yard.beam(rail(tower, 405), rail(tower, 503), 8, silver)
  yard.light(rail(tower, 506), beacon, 62, true)
  for (let i = 0; i < 5; ++i) yard.light(rail(tower - 46 + i * 23, 299, 68), ivory, 30)
  const lift = rail(625, 0, 92)
  yard.truss(lift, spur, 88, 98, 12, iron)
  yard.truss(rail(tower, 375), spur, 34, 42, 11, steel)
  for (const level of [.19, .43, .73]) {
    const p = lift.clone().lerp(spur, level)
    yard.beam(p.clone().add(new Vector3(-90, 0, 0)), p.clone().add(new Vector3(95, 0, 0)), 50, steel, 139)
    yard.light(p.add(new Vector3(92, 0, 75)), beacon, 56)
  }

  // Ore leaves the three shafts on the surface rail, then crosses the
  // cantilever to the wheel. The different levels also give a sense of scale.
  const face = (x: number, y = 0, z = 0) => new Vector3(x, (-185 + x * .18) * direction + y, 833 + z)
  yard.truss(face(-385), face(634), 48, 65, 24, steel)
  for (const y of [-34, 34]) yard.beam(face(-413, y), face(656, y), 12, silver, 102)
  yard.truss(face(630), rail(695), 71, 72, 12, iron)
  for (const x of [-315, 58, 412]) {
    const root = new Vector3(x * .74, -80 * direction, 319)
    yard.truss(root, face(x), 120, 110, 8, steel)
    yard.beam(face(x, -97), face(x, 90), 85, iron, 129)
    for (const side of [-1, 1]) {
      yard.beam(face(x + side * 47, -78, 42), face(x + side * 47, 74, 42), 16, iron, 65)
      yard.beam(face(x + side * 47, -71, 78), face(x + side * 47, 66, 78), 20, plating, 9, side * .71)
      yard.beam(face(x + side * 12, -93, 65), face(x + side * 12, 72, 65), 9, steel, 17)
      yard.light(face(x + side * 31, 52, 86), amber, 46)
      yard.light(face(x + side * 33, -20, 86), beacon, 64)
    }
    yard.beam(face(x - 70, 7, 79), face(x + 69, 7, 79), 28, graphite, 22)
    for (let i = -2; i <= 2; ++i) yard.light(face(x + i * 18, 8, 99), ivory, 20)
  }
  // Freight elevator and raised service deck. The columns on each side tie
  // the top of the lift back to the main body of the mine.
  const elevator = umbra ? 356 : -241
  yard.truss(face(elevator, -231), face(elevator, 410), 62, 70, 16, steel)
  yard.truss(face(elevator, -202), new Vector3(elevator * .7, -185, 292), 39, 43, 8, iron)
  yard.truss(face(elevator, 317), new Vector3(elevator * .64, 258, 297), 46, 41, 10, iron)
  yard.beam(face(elevator, -230, 46), face(elevator, 416, 46), 10, silver)
  for (const y of [-217, -101, 154, 298]) {
    yard.beam(face(elevator - 71, y), face(elevator + 65, y), 44, graphite, 127)
    yard.beam(face(elevator - 74, y + 23), face(elevator + 70, y + 23), 12, plating, 145)
    for (const x of [-56, -40, 8, 24, 40]) {
      yard.light(face(elevator + x, y, 75), x < 0 ? ivory : amber, x === 8 ? 20 : 29)
    }
  }
  yard.beam(face(elevator, 383), face(elevator, 536), 10, silver)
  yard.light(face(elevator, 540), beacon, 52, true)
  // The cantilever crane extends past the edge of the rock. Two thinner
  // stays support its outer section.
  const crown = face(575, 359, -94)
  const hook = face(877, 204, -65)
  yard.truss(face(524, -31), crown, 38, 42, 8, steel)
  yard.truss(face(464, 154, -45), hook, 30, 42, 11, silver)
  yard.beam(crown, hook, 5, steel)
  yard.beam(crown, face(703, 182, -48), 5, steel)
  yard.beam(hook, face(877, 51, -65), 5, steel)
  yard.beam(face(877, 53, -65), face(877, 18, -65), 38, stripe, 52)
  yard.light(crown, beacon, 55, true)
  yard.light(hook, amber, 40)
  // The last two collars form the bearing behind the rotating central hub.
  yard.barrel(hub, -426, -197, 118, 98, graphite)
  yard.barrel(hub, -230, -175, 126, 117, steel)
  yard.barrel(hub, -182, -30, 82, 72, iron)
  for (let i = 0; i < 4; ++i) {
    const z = -165 + i * 29
    yard.barrel(hub, z, z + 14, 94, 94, plating)
  }
}

function yardLights() {
  return new ShaderMaterial({
    uniforms: { scale: { value: 1 }, time: { value: 0 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float scale;
      uniform float time;
      attribute vec4 signal;
      varying vec3 glow;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * eye;
        float width = scale * projectionMatrix[1][1] * abs(signal.w) / max(1., -eye.z);
        gl_PointSize = clamp(width, 3., 40.);
        float pulse = signal.w > 0. ? 1. : .19 + .81 * pow(.5 + .5 * cos(time*3.1), 8.);
        glow = signal.rgb * pulse * smoothstep(.5, 3.7, width);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 glow;
      void main() {
        vec2 p = gl_PointCoord - .5;
        float d = dot(p,p);
        float lamp = exp(-d * 119.) + .19 * exp(-d * 16.);
        gl_FragColor = vec4(glow * lamp * 1.7, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

export class Stations {
  private readonly root = new Group()
  private readonly wheels: Group[] = []
  private readonly metal = new MeshStandardMaterial({
    map: plateMap(), metalness: .61, roughness: .46, vertexColors: true,
  })
  private readonly lights = yardLights()

  constructor(private readonly scene: Scene) {
    this.root.name = 'Orbital foundries'
    this.root.visible = false
    yards.forEach(({ center, spur, orientation }, side) => {
      const umbra = side === 1
      const hub = new Vector3(umbra ? 1310 : 1210, umbra ? 390 : -340, 537)
      const fixed = new Structure(), rotor = new Structure()
      scaffold(fixed, spur, hub, umbra)
      thermalArray(fixed, hub, umbra, SUN_DIR.clone().applyQuaternion(orientation.clone().invert()))
      wheel(rotor, umbra)
      const station = fixed.build(this.metal, this.lights)
      station.name = umbra ? 'Umbra works' : 'Helion works'
      station.position.copy(center)
      station.quaternion.copy(orientation)
      const bearing = rotor.build(this.metal, this.lights)
      bearing.position.copy(hub)
      bearing.rotation.y = .18
      station.add(bearing)
      this.wheels.push(bearing)
      this.root.add(station)
    })
    this.root.traverse(node => {
      if (node instanceof Points) {
        node.onBeforeRender = renderer => {
          this.lights.uniforms.scale.value = renderer.domElement.height * .5
        }
      }
    })
    scene.add(this.root)
  }

  update(time: number, visible: boolean) {
    this.root.visible = visible
    if (!visible) return
    this.lights.uniforms.time.value = time
    this.wheels[0].rotation.z = time * .052
    this.wheels[1].rotation.z = .38 - time * .037
  }

  dispose() {
    this.scene.remove(this.root)
    this.root.traverse(node => {
      if (node instanceof Mesh || node instanceof Points) node.geometry.dispose()
    })
    this.metal.map?.dispose()
    this.metal.dispose()
    this.lights.dispose()
  }
}
