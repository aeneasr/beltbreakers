import { BufferGeometry, Float32BufferAttribute, Group, Points, Quaternion, ShaderMaterial, Vector3 } from 'three'
import type { MatchState } from '../../types'
import { ROOT_ROCKS, seededRandom } from '../../sim/field'
import { SUN_DIR } from '../sky'

// Slivers inside the clusters give the pilot a sense of lateral speed. The
// much larger band outside the playable volume supplies the distant horizon.
export interface Chip {
  pos: Vector3
  radius: number
  q: Quaternion
}

const distantFlakes = () => new ShaderMaterial({
  uniforms: { ratio: { value: 1 } },
  vertexShader: /* glsl */ `
    uniform float ratio;
    attribute vec2 glint;
    varying float energy;
    void main() {
      vec4 view = viewMatrix * vec4(position, 1.);
      gl_Position = projectionMatrix * view;
      gl_PointSize = ratio * clamp(glint.x / max(1., -view.z), 1., 3.3);
      energy = glint.y;
    }`,
  fragmentShader: /* glsl */ `
    varying float energy;
    void main() {
      vec2 p = gl_PointCoord - .5;
      float a = 1. - smoothstep(.26, .55, length(p));
      vec3 glow = mix(vec3(.016, .023, .04), vec3(.87, .675, .47), energy);
      gl_FragColor = vec4(glow, a * .84);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false,
})

const center = new Vector3()
const SHARDS_PER_ROOT = 12

function chip(random: () => number, r: number): Chip {
  const radius = r * (.62 + .18 * (random() + random()))
  const q = new Quaternion(random() - .5, random() - .5, random() - .5, random() - .5).normalize()
  return { pos: center.clone(), radius, q }
}

export class Belt extends Group {
  readonly boulders: { pos: Vector3; radius: number }[] = []
  readonly distant: Chip[] = []
  readonly near: Chip[] = []
  private readonly flakes = new Points(new BufferGeometry(), distantFlakes())
  private seed?: number

  get capacity() {
    return this.boulders.length + this.distant.length + SHARDS_PER_ROOT * ROOT_ROCKS
  }

  constructor() {
    super()
    this.name = 'Orbital debris'
    const random = seededRandom(951289)
    const positions = [], details = []
    // Narrow streams interleave with broad clouds. Keep open space between
    // the knots and a clear line of sight to the solar disc from the menu.
    for (let i = 0; i < 14500; i++) {
      const a = random() * Math.PI * 2
      const thickness = .02 + (Math.sin(a * 11) + 1) * .017
      const boulder = i < 310
      const chunk = i >= 310 && i < 3310
      const spread = boulder ? .255 : chunk ? .155 : thickness
      const r = 4950 + random() * 6320
      const x = Math.sin(a), z = -Math.cos(a)
      const y = .313 * x + .113 * z + .024 * Math.sin(a * 8)
        + (random() - random()) * spread + (i % 6 === 0 ? .08 : 0)
      center.set(x, y, z)
      if (center.dot(SUN_DIR) / center.length() > .993) continue
      center.multiplyScalar(r)
      if (boulder) {
        this.boulders.push({ pos: center.clone(), radius: r * (.0037 + random() ** 3 * .013) })
      } else if (chunk) {
        this.distant.push(chip(random, r * (.00064 + random() ** 3 * .0034)))
      } else {
        positions.push(center.x, center.y, center.z)
        details.push(r * (.52 + random() ** 3 * 1.83), random() ** 3)
      }
    }

    this.flakes.geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    this.flakes.geometry.setAttribute('glint', new Float32BufferAttribute(details, 2))
    this.flakes.onBeforeRender = renderer => {
      this.flakes.material.uniforms.ratio.value = renderer.getPixelRatio()
    }
    this.flakes.renderOrder = -800
    this.add(this.flakes)
  }

  update(low: boolean, state?: MatchState) {
    this.flakes.visible = !low
    if (!state || this.seed === state.seed) return
    this.seed = state.seed
    const random = seededRandom(this.seed ^ 58431)
    this.near.length = 0
    // Debris stays in orbit when the source rock breaks or reforms.
    for (const rock of state.rocks) {
      if (rock.parent !== undefined) continue
      for (let i = 0; i < SHARDS_PER_ROOT; i++) {
        center.set(random() - .5, random() - .5, random() - .5)
          .setLength(rock.radius * (1.3 + random() * 2.6)).add(rock.pos)
        this.near.push(chip(random, .093 + random() ** 3 * 1.13))
      }
    }
  }

  dispose() {
    this.flakes.geometry.dispose()
    this.flakes.material.dispose()
  }
}
