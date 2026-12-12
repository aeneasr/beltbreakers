import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, LoadingManager, MathUtils, Mesh,
  MirroredRepeatWrapping, PerspectiveCamera, Points, RepeatWrapping, ShaderMaterial,
  TextureLoader, Vector2, Vector3, WebGLRenderTarget, type Scene, type Texture, type WebGLRenderer,
} from 'three'
import { seededRandom, SUN_SLOPE } from '../sim/field'
import type { Effects } from './fx'
import { atmosphere } from './sky/atmosphere'
import { spaceVertex, spaceFragment, starVertex, starFragment } from './sky/orbit'
import { glareGeometry, glareVertex, glareFragment } from './sky/glare'

export const SUN_DIR = new Vector3(SUN_SLOPE.x, SUN_SLOPE.y, -1).normalize()
export const SOLAR_DIAMETER = .6 // degrees
export const SOLAR_LAYER = 1
export const PLANET_DIR = new Vector3(.44, -.856, -.269).normalize()
export const PLANET_COS = Math.cos(67 * Math.PI / 180)
const moonDir = new Vector3(.56, .38, 1).normalize()
const moonCos = Math.cos(6.6 * Math.PI / 180)

// Unresolved stars use point spread functions at native pixel scale. Keep them
// fixed on the celestial sphere, outside the two solid planetary silhouettes.
function makeStars(transmission: (cosine: number) => number) {
  const random = seededRandom(87)
  const pos = [], params = []
  const dir = new Vector3()
  for (let i = 0; i < 27_000; ++i) {
    const angle = random() * Math.PI * 2
    const y = 2 * random() - 1
    const radius = Math.sqrt(1 - y * y)
    dir.set(radius * Math.sin(angle), y, radius * Math.cos(angle))
    const cosine = dir.dot(PLANET_DIR)
    if (cosine > PLANET_COS || dir.dot(moonDir) > moonCos) continue
    const magnitude = random() ** 9
    const energy = (.12 + .72 * magnitude) * (1 - MathUtils.smoothstep(dir.dot(SUN_DIR), .936, .998))
    pos.push(dir.x, dir.y, dir.z)
    params.push(energy * transmission(cosine), .59 + .73 * magnitude, random())
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geometry.setAttribute('params', new Float32BufferAttribute(params, 3))
  const stars = new Points(geometry, new ShaderMaterial({
    vertexShader: starVertex, fragmentShader: starFragment,
    uniforms: { pixelRatio: { value: 1 }, night: { value: 0 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  }))
  stars.name = 'Starlight'
  stars.frustumCulled = false
  stars.renderOrder = -1000
  stars.onBeforeRender = renderer => {
    stars.material.uniforms.pixelRatio.value = renderer.getPixelRatio()
  }
  return stars
}

/** Everything beyond the asteroid belt shares one world-space sky. */
export class Sky {
  private readonly backdrop: Mesh<BufferGeometry, ShaderMaterial>
  private readonly glare: Mesh<BufferGeometry, ShaderMaterial>
  private readonly stars: Points<BufferGeometry, ShaderMaterial>
  private readonly visibility = { value: 1 }
  private readonly center = new Vector2()
  private readonly projected = new Vector3()
  private readonly solarEye = new PerspectiveCamera(SOLAR_DIAMETER, 1, .6, 15_000)
  private readonly sunMask = new WebGLRenderTarget(8, 8, { depthBuffer: false })
  private readonly checkMask = { value: false }
  private readonly textures: Texture[]
  readonly time = { value: 0 }
  readonly ready: Promise<void>
  readonly weather: Texture

  constructor(private readonly scene: Scene) {
    // Let each map become visible as it arrives. A single missing texture must
    // keep the other layers available and must not block launch.
    const manager = new LoadingManager()
    this.ready = new Promise(resolve => { manager.onLoad = resolve })
    const loader = new TextureLoader(manager)
    const galaxy = loader.load('./sky/galaxy.webp')
    const weather = this.weather = loader.load('./sky/weather.webp')
    const lunar = loader.load('./sky/lunar.webp')
    const air = atmosphere(PLANET_COS, PLANET_DIR.dot(SUN_DIR))
    this.stars = makeStars(air.starlight)
    this.textures = [galaxy, weather, lunar, air.extinction, air.radiance]
    galaxy.wrapS = lunar.wrapS = weather.wrapS = RepeatWrapping
    weather.wrapT = MirroredRepeatWrapping
    weather.anisotropy = 4

    const triangle = new BufferGeometry()
    triangle.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    const material = new ShaderMaterial({
      vertexShader: spaceVertex,
      fragmentShader: spaceFragment,
      depthWrite: false,
      uniforms: {
        planet: { value: PLANET_DIR }, cosPlanet: { value: PLANET_COS },
        moon: { value: moonDir }, cosMoon: { value: moonCos },
        solar: { value: SUN_DIR }, visibility: this.visibility, aperture: { value: 1 }, time: this.time,
        galaxy: { value: galaxy }, weather: { value: weather }, lunar: { value: lunar },
        extinction: { value: air.extinction }, radiance: { value: air.radiance },
        night: this.stars.material.uniforms.night,
      },
    })
    this.backdrop = new Mesh(triangle, material)
    this.backdrop.name = 'Nysa'
    this.backdrop.frustumCulled = false
    // Draw the far plane after foreground solids for early depth rejection.
    this.backdrop.renderOrder = 1000

    this.solarEye.lookAt(SUN_DIR)
    this.solarEye.layers.set(SOLAR_LAYER)
    this.glare = new Mesh(glareGeometry(), new ShaderMaterial({
      vertexShader: glareVertex,
      fragmentShader: glareFragment,
      transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      uniforms: {
        source: { value: this.center }, aspect: { value: 1 }, visibility: { value: 1 },
        sunMask: { value: this.sunMask.texture }, checkMask: this.checkMask,
      },
    }))
    this.glare.name = 'Solar diffraction'
    this.glare.frustumCulled = false
    this.glare.renderOrder = 3000
    scene.add(this.backdrop, this.stars, this.glare)
  }

  update(camera: PerspectiveCamera, dt: number, visible = 1, aperture = 1) {
    this.checkMask.value = false
    this.visibility.value = visible
    const sun = this.projected.copy(SUN_DIR).transformDirection(camera.matrixWorldInverse)
    // The short exposure for a sunlit shot hides most faint stars. Open up
    // gradually on a turn away from the sun, close faster on the return.
    const night = this.stars.material.uniforms.night
    const target = 1 - MathUtils.smoothstep(-sun.z, .08, .83)
    night.value = this.time.value ? MathUtils.damp(night.value, target, target > night.value ? 1.8 : 7, dt) : target
    this.time.value += dt
    const front = sun.z < -.05
    if (front) {
      sun.applyMatrix4(camera.projectionMatrix)
      this.center.set(sun.x * camera.aspect, sun.y)
      this.glare.material.uniforms.aspect.value = camera.aspect
    }
    // A cabin strut cuts the direct rays immediately. The light around
    // the sun remains visible through the glass on either side.
    this.backdrop.material.uniforms.aperture.value = aperture
    const direct = visible * aperture
    this.glare.material.uniforms.visibility.value = direct
    this.glare.visible = front && direct > .001
      && Math.abs(sun.x) < 1 + .5 / camera.aspect && Math.abs(sun.y) < 1.5
  }

  /** Draw the actual debris silhouettes as seen from the pilot toward the
   * sun. Every opaque hit writes alpha one, independent of depth or heat. */
  occlude(renderer: WebGLRenderer, camera: PerspectiveCamera, effects: Effects, warming: boolean) {
    if (!warming && !this.glare.visible) return
    const solids = effects.solarCasters(camera.position, warming)
    if (!solids) return
    this.solarEye.position.copy(camera.position)
    const target = renderer.getRenderTarget()
    const alpha = renderer.getClearAlpha()
    renderer.setRenderTarget(this.sunMask)
    renderer.setClearAlpha(0)
    try {
      renderer.clear(true, false, false)
      renderer.render(solids, this.solarEye)
      this.checkMask.value = true
    } finally {
      renderer.setClearAlpha(alpha)
      renderer.setRenderTarget(target)
    }
  }

  dispose() {
    this.sunMask.dispose()
    this.scene.remove(this.backdrop, this.stars, this.glare)
    this.backdrop.geometry.dispose()
    this.stars.geometry.dispose()
    this.stars.material.dispose()
    this.backdrop.material.dispose()
    this.glare.geometry.dispose()
    this.glare.material.dispose()
    for (const texture of this.textures) texture.dispose()
  }
}
