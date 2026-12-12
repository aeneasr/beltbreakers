import {
  CircleGeometry, DataTexture, DirectionalLight, DoubleSide, DynamicDrawUsage, EquirectangularReflectionMapping,
  FloatType, HemisphereLight, InstancedBufferAttribute, InstancedMesh, LinearSRGBColorSpace, MathUtils, Matrix4,
  MeshBasicMaterial, MeshDepthMaterial, PCFShadowMap, Quaternion, RGBAFormat, Vector3,
  type Scene, type WebGLRenderer,
} from 'three'
import { MAX_ACTIVE_ROCKS } from '../sim/field'
import type { MatchState, Settings, Vec3 } from '../types'
import { PLANET_COS, PLANET_DIR, SOLAR_DIAMETER, SUN_DIR } from './sky'
import { SKY_REFLECTION } from './glint'
import type { SurfaceMaps } from './rocks'
import { rockLayer } from './rocks/layers'
import { surfaceSampling } from './rocks/shaders'
import { rotation } from './rocks/surface'
import { stationRocks } from './stations'

const shadowCapacity = MAX_ACTIVE_ROCKS + stationRocks.length
const sunSlope = Math.tan(SOLAR_DIAMETER * Math.PI / 360)
const key = new Vector3(-.53, .59, -.60).normalize()
const side = new Vector3(.58, .79, -.19).normalize()

// Each wedge of the silhouette follows one ray in the plane perpendicular
// to sunlight. A raised ridge on either hemisphere can extend past the
// equator. Maximize its projected height over those two arcs.
const contour = /* glsl */ `
  vec3 transformed = vec3(0.);
  float softness = max(.0001, body.y);
  edge = 1. / (2. * softness);
  if (dot(position.xy, position.xy) > .5) {
    vec3 radial = turn(position);
    vec3 along = turn(vec3(0.,0.,1.));
    float width = altitude(radial, body.x);
    for (int i = 1; i <= 8; ++i) {
      float slope = float(i) * .075;
      vec3 offset = along * slope;
      float h = max(altitude(radial + offset, body.x), altitude(radial - offset, body.x));
      width = max(width, h * inversesqrt(1. + slope * slope));
    }
    transformed = position * (width + softness);
    edge = 0.;
  }
`

function eclipseMaterial(terrain: SurfaceMaps['terrain']) {
  const depth = new MeshDepthMaterial()
  depth.customProgramCacheKey = () => 'belt-shadow'
  depth.onBeforeCompile = shader => {
    shader.uniforms.terrain = terrain
    shader.vertexShader = surfaceSampling + /* glsl */ `
      attribute vec2 body;
      attribute vec4 spin;
      varying float edge;
      vec3 turn(vec3 v) {
        return v + 2. * cross(spin.xyz, cross(spin.xyz, v) + spin.w * v);
      }
    ` + shader.vertexShader.replace('#include <begin_vertex>', contour)
    // Let PCF integrate a fractional edge across the width of the
    // solar disk. Close bodies cast sharper shadows than remote ones.
    shader.fragmentShader = 'varying float edge;\n' +
      shader.fragmentShader.replace('#include <alphatest_fragment>', /* glsl */ `
        if (edge < 1.) {
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
          if (dither >= smoothstep(0.,1.,edge)) discard;
        }
      `)
  }
  return depth
}

// The specular environment has the same sky orientation as the distant planet.
// Keep it static. Stars, screen glare and the ship itself must not illuminate the hull.
function reflections() {
  const width = 512, height = width / 2
  const pixels = new Float32Array(width * height * 4)
  const ray = new Vector3()
  const normal = new Vector3()
  let i = 0
  for (let y = 0; y < height; ++y) {
    const lat = ((y + .5) / height - .5) * Math.PI
    const cosLat = Math.cos(lat)
    for (let x = 0; x < width; ++x) {
      const lon = ((x + .5) / width - .5) * 2 * Math.PI
      ray.set(cosLat * Math.cos(lon), Math.sin(lat), cosLat * Math.sin(lon))
      const sun = ray.dot(SUN_DIR)
      // Intersect the actual planetary cap. Facing the planet is not enough
      // for a blue reflection. The sampled ocean also has to face the sun.
      const center = ray.dot(PLANET_DIR)
      const altitude = center - PLANET_COS
      const chord = Math.sqrt(Math.max(0, center * center - PLANET_COS * PLANET_COS))
      normal.copy(ray).multiplyScalar(center - chord).sub(PLANET_DIR).normalize()
      const incidence = normal.dot(SUN_DIR)
      const lit = MathUtils.smoothstep(incidence, -.23, .16)
      const sea = MathUtils.smoothstep(altitude, 0, .23) * (.08 + .92 * lit)
      const air = Math.abs(altitude)
      const arc = Math.exp(-air * 73) * (.09 + 7.6 * lit)
      const haze = Math.exp(-air * 14) * (.07 + 1.42 * lit)
      const glint = Math.max(0, sun - 2 * incidence * normal.dot(ray)) ** 36 * sea
      const corona = Math.max(0, sun) ** 128 * 1.6
      const rim = Math.max(0, sun) ** 1280 * 20
      // Dust belt reflected in the canopy. Use longitude waves so the seam closes.
      const belt = Math.exp(-Math.abs(ray.y + .28 * ray.x + .05 * Math.sin(4 * lon)) * 14)
        * (.27 + .11 * Math.cos(11 * lon) + .09 * Math.sin(19 * lon))
      // Glancing warm reflections from sunlit ice and orbital infrastructure.
      // A broken strip rolls across the glass as the canopy turns.
      const arcDistance = Math.abs(ray.x + .3 * ray.z - .03)
      const dome = Math.max(0, ray.dot(SKY_REFLECTION))
      const gaps = .72 + .24 * Math.sin(32 * lat) + .13 * Math.sin(73 * lat)
      const kick = Math.max(0, ray.dot(side))
      const specular = dome ** 12 * (.13 + 6 * gaps * Math.exp(-64 * arcDistance)
        + .7 * Math.exp(-25 * Math.abs(arcDistance - .21))) + dome ** 730 * 16
        + kick ** 38 * (.54 + 23 * Math.exp(-31 * Math.abs(ray.y + .5 * ray.z - .685)))
      pixels[i++] = .023 + .21 * sea + .46 * haze + .86 * arc + 4 * glint + corona + rim + belt + 1.17 * specular
      pixels[i++] = .033 + .47 * sea + .93 * haze + 1.3 * arc + 2.7 * glint + .81 * corona + .86 * rim + .8 * belt + specular
      pixels[i++] = .058 + .89 * sea + 1.6 * haze + 1.9 * arc + 1.7 * glint + .62 * corona + .64 * rim + .72 * belt + .89 * specular
      pixels[i++] = 1
    }
  }
  const texture = new DataTexture(pixels, width, height, RGBAFormat, FloatType)
  texture.mapping = EquirectangularReflectionMapping
  texture.colorSpace = LinearSRGBColorSpace
  texture.needsUpdate = true
  return texture
}

export class Lighting {
  private readonly probe = reflections()
  private readonly sun = new DirectionalLight(0xfff9f1, 5.35)
  // The hangar's side light casts a second, softer shadow while
  // the hull is on display. Leave the sun in its real sky position.
  private readonly strip = new DirectionalLight(0xfff2e7, 5.16)
  private readonly bounce = new HemisphereLight(0xa6c0dc, 0x252731, .39)
  private readonly shadows = new InstancedMesh(
    new CircleGeometry(1, 128),
    new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide }),
    shadowCapacity,
  )
  private readonly rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), SUN_DIR)
  private readonly body = new InstancedBufferAttribute(new Float32Array(shadowCapacity * 2), 2)
  private readonly spin = new InstancedBufferAttribute(new Float32Array(shadowCapacity * 4), 4)
  private readonly shadowBuffers = [this.shadows.instanceMatrix, this.body, this.spin]
  private readonly orientation = new Quaternion()
  private readonly matrix = new Matrix4()
  private readonly pos = new Vector3()
  private readonly scale = new Vector3()
  private readonly canvas: HTMLCanvasElement

  constructor(private readonly scene: Scene, renderer: WebGLRenderer, terrain: SurfaceMaps['terrain']) {
    scene.environment = this.probe
    scene.environmentIntensity = .61
    this.bounce.position.copy(PLANET_DIR)
    // The old framebuffer and depth texture belong to the lost context.
    // Release them before Three creates a new set of WebGL handles.
    this.canvas = renderer.domElement
    this.canvas.addEventListener('webglcontextlost', this.clearShadow)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    for (const light of [this.strip, this.sun]) {
      light.castShadow = true
      // Restrict the shadow frustum to the one spacecraft close to the camera.
      const camera = light.shadow.camera
      camera.left = camera.bottom = -10
      camera.top = camera.right = 10
      camera.near = 4
      camera.far = 48
      camera.updateProjectionMatrix()
      light.shadow.bias = -.000075
      light.shadow.normalBias = .008
      light.shadow.radius = light === this.sun ? 1.5 : 3.5
      light.shadow.mapSize.setScalar(1536)
    }
    for (const attribute of this.shadowBuffers) attribute.setUsage(DynamicDrawUsage)
    this.shadows.geometry.setAttribute('body', this.body)
    this.shadows.geometry.setAttribute('spin', this.spin)
    this.shadows.customDepthMaterial = eclipseMaterial(terrain)
    this.shadows.castShadow = true
    this.shadows.frustumCulled = false
    this.shadows.visible = false
    scene.add(this.strip, this.strip.target, this.sun, this.sun.target, this.bounce, this.shadows)
  }

  private readonly clearShadow = () => {
    for (const light of [this.strip, this.sun]) {
      light.shadow.map?.dispose()
      light.shadow.map = null
    }
  }

  update(center: Vec3, quality: Settings['quality'], state?: MatchState) {
    const { sun } = this
    sun.target.position.copy(center)
    sun.position.copy(center).addScaledVector(SUN_DIR, 24)
    this.strip.visible = !state
    if (this.strip.visible) {
      this.strip.target.position.copy(center)
      this.strip.position.copy(center).addScaledVector(key, 24)
    }
    const resolution = quality === 'low' ? 768 : quality === 'high' ? 2048 : 1536
    if (sun.shadow.mapSize.x !== resolution) {
      sun.shadow.mapSize.setScalar(resolution)
      this.strip.shadow.mapSize.setScalar(resolution)
      this.clearShadow()
    }
    // Project the silhouettes onto the local orthographic shadow map. A rock
    // can sweep its shadow over the hull without dimming distant stations.
    const discs = this.shadows
    discs.count = 0
    if (state) {
      for (const rock of state.rocks) {
        if (!rock.respawn) this.project(center, rock, state.time)
      }
      for (const rock of stationRocks) this.project(center, rock, state.time, rock.q)
    }
    discs.visible = discs.count > 0
    if (discs.visible) {
      // Upload only the casters that intersect the ship's shadow frustum.
      for (const attribute of this.shadowBuffers) {
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0, discs.count * attribute.itemSize)
        attribute.needsUpdate = true
      }
    }
  }

  private project(center: Vec3, rock: {pos: Vec3; radius: number; id: number}, time: number, fixed?: Quaternion) {
    const depth = this.pos.subVectors(rock.pos, center).dot(SUN_DIR)
    const i = this.shadows.count
    if (depth <= 0 || i === this.shadows.instanceMatrix.count) return
    const gap2 = this.pos.lengthSq() - depth * depth
    const penumbra = depth * sunSlope
    if (gap2 > (1.15 * rock.radius + penumbra + 10) ** 2) return
    const q = this.orientation
    if (fixed) q.copy(fixed)
    else rotation(q, rock.id, time)
    q.invert().multiply(this.rotation)
    this.spin.setXYZW(i, q.x, q.y, q.z, q.w)
    this.body.setXY(i, rockLayer(rock.id), penumbra / rock.radius)
    this.pos.copy(rock.pos).addScaledVector(SUN_DIR, 11 - depth)
    this.shadows.setMatrixAt(i, this.matrix.compose(this.pos, this.rotation, this.scale.setScalar(rock.radius)))
    this.shadows.count++
  }

  dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.clearShadow)
    this.scene.environment = null
    this.scene.remove(this.strip, this.strip.target, this.sun, this.sun.target, this.bounce, this.shadows)
    this.strip.dispose()
    this.sun.dispose()
    this.probe.dispose()
    this.shadows.geometry.dispose()
    this.shadows.material.dispose()
    this.shadows.customDepthMaterial?.dispose()
    this.shadows.dispose()
  }
}
