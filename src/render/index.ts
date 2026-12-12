import {
  ACESFilmicToneMapping, MathUtils, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three'
import type { GameFrame, Settings } from '../types'
import { ChaseCamera } from './camera'
import { Cockpit } from './cockpit'
import { solarVisibility } from './eclipse'
import { Silhouette } from './silhouette'
import { Effects } from './fx'
import { Lighting } from './light'
import { Optics } from './optics'
import { Resolution } from './resolution'
import { Rocks } from './rocks'
import { Ships } from './ships'
import { Shots } from './shots'
import { Showroom } from './showroom'
import { Sky, SUN_DIR } from './sky'
import { Stations } from './stations'

type Cabin = { ship: number; view: Cockpit; ready: boolean }

export class GameRenderer {
  readonly ready: Promise<void>
  readonly camera = new PerspectiveCamera(56, 1, .6, 15_000)
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly ships: Ships
  private readonly hulls: Silhouette[] = []
  private readonly sky = new Sky(this.scene)
  private readonly rocks = new Rocks(this.scene)
  private readonly effects = new Effects(this.scene, this.rocks.surfaceMaps)
  private readonly stations = new Stations(this.scene)
  private cabin: Cabin = { ship: -1, view: new Cockpit(), ready: false }
  private spare?: Cabin
  private readonly optics = new Optics()
  private readonly resolution = new Resolution()
  private readonly chase = new ChaseCamera()
  private readonly stage: Showroom
  private readonly lights: Lighting
  private readonly shots?: Shots
  private loaded = false
  private warmed = false
  private inFlight = false
  private resetPending = false
  private menuSettings?: Settings
  private preview?: GameFrame
  private requested = -1
  private width = 0
  private height = 0
  private disposed = false

  constructor(canvas: HTMLCanvasElement, initialShip = 0) {
    const renderer = this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    renderer.outputColorSpace = SRGBColorSpace
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1
    renderer.setClearColor(0x03070e)
    renderer.autoClear = false
    this.lights = new Lighting(this.scene, renderer, this.rocks.surfaceMaps.terrain)
    this.ships = new Ships(this.scene, renderer, this.camera, this.sky)
    this.stage = new Showroom(canvas)
    this.stations.update(0, false)
    this.ready = Promise.all([this.requestPreview(initialShip), this.rocks.ready, this.sky.ready])
      .then(() => {
        this.loaded = true
        if (this.ships.model(initialShip)) canvas.dataset.preview = 'ready'
      })
    const params = new URLSearchParams(location.search)
    if (params.get('hud') === '0' || params.has('cam')) {
      this.shots = new Shots(params.get('cam') || 'hero', id => this.load(id), () => this.resetFlight())
    }
  }

  // Keep the deployed cockpit while the player browses another ship. At
  // relaunch the spare can become the live cabin without a second transfer.
  private cabinFor(ship: number, activate: boolean) {
    if (this.cabin.ship === ship) return this.cabin
    const spare = this.spare
    if (spare?.ship === ship) {
      if (activate) {
        this.spare = this.cabin
        this.cabin = spare
      }
      return spare
    }
    // A guest may relaunch while looking at the old ship in the hangar.
    // Preserve whichever cabin is on screen during an incoming assignment.
    const keepLive = this.preview && this.requested === this.cabin.ship
    const reuse = activate && !keepLive ? this.cabin : spare
    const next = { ship, view: reuse?.view ?? new Cockpit(), ready: false }
    if (activate) {
      if (keepLive) this.spare = this.cabin
      this.cabin = next
    } else this.spare = next
    return next
  }

  private async loadCabin(cabin: Cabin) {
    await cabin.view.load(cabin.ship)
    cabin.ready = true
  }

  hasCockpit(ship: number) {
    return this.cabin.ship === ship && this.cabin.ready
  }

  async preload(ship: number) {
    const hull = this.ships.load(ship)
    // A delayed purchase must not replace a different preview in progress.
    const busy = this.preview && this.requested !== ship && this.requested === this.spare?.ship
    await Promise.all([hull, !busy && this.loadCabin(this.cabinFor(ship, false))])
  }

  private async requestPreview(ship: number, preview?: GameFrame) {
    this.requested = ship
    this.preview = preview
    const state = this.renderer.domElement.dataset
    state.preview = !preview && this.ships.model(ship) ? 'ready' : 'loading'
    try {
      if (preview) await this.loadCabin(this.cabinFor(ship, false))
      else await this.ships.load(ship)
      if (this.loaded && this.requested === ship && this.preview === preview) state.preview = 'ready'
    } catch (error) {
      // A missed transfer must not lock pilots out of the hangar. Leave
      // the sky visible and retry on reselection or explicit launch.
      if (this.requested === ship && this.preview === preview) state.preview = 'failed'
      console.warn('Ship preview unavailable', error)
    }
  }

  async load(ship: number) {
    const cabin = this.cabinFor(ship, true)
    const models = this.hulls.length ? [] : this.ships.prepareBattle(ship, this.menuSettings?.quality !== 'low')
    const [hulls] = await Promise.all([models, this.ready, this.ships.load(ship), this.loadCabin(cabin)])
    if (this.disposed || cabin !== this.cabin) return
    hulls.forEach((source, id) => {
      if (!source || this.hulls[id]) return
      this.effects.prepareHull(id, source)
      const hull = new Silhouette()
      hull.add(source)
      this.hulls[id] = hull
    })
    // Prepare invisible effect batches, distant ships and cockpit materials
    // before starting the game clock. None should stall the first exchange.
    await Promise.all([
      this.renderer.extensions.has('KHR_parallel_shader_compile')
        ? this.renderer.compileAsync(this.scene, this.camera)
        : this.renderer.compile(this.scene, this.camera),
      cabin.view.prepare(this.renderer, this.scene.environment),
    ])
    if (this.disposed || cabin !== this.cabin) return
    const settings = this.menuSettings
    if (!this.warmed && !this.inFlight && settings && this.requested === ship) {
      // Some drivers defer building the native pipeline until the first
      // actual draw. Exercise both cameras in a single pixel, then restore
      // the full loading view before the browser presents this frame.
      const { renderer } = this
      const frame = this.stage.approach(ship, settings, false)
      // Exercise the shadow of a passing asteroid in the private preload scene.
      frame.state.rocks[0].pos = new Vector3().copy(frame.state.pilots[frame.localId].pos).addScaledVector(SUN_DIR, 120)
      renderer.setScissor(0, 0, 1, 1)
      renderer.setScissorTest(true)
      try {
        this.play(frame)
        renderer.clearDepth()
        cabin.view.aperture(this.camera, frame)
        cabin.view.render(renderer, this.camera, frame, this.scene.environment)
      } finally {
        renderer.setScissorTest(false)
      }
      this.menu(ship, 0, settings)
      this.warmed = true
    }
    if (!this.preview && ship === this.requested) this.renderer.domElement.dataset.preview = 'ready'
  }

  private begin(settings: Settings, active = false) {
    const { renderer } = this
    const canvas = renderer.domElement
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight)
    if (width !== this.width || height !== this.height) this.resolution.reset()
    const dpr = this.resolution.ratio(width, height, window.devicePixelRatio, settings.quality,
      active ? performance.now() : 0)
    if (width !== this.width || height !== this.height || dpr !== renderer.getPixelRatio()) {
      this.width = width
      this.height = height
      renderer.setDrawingBufferSize(width, height, dpr)
      this.camera.aspect = width / height
    }
    renderer.clear()
  }

  menu(ship: number, dt: number, settings: Settings, hangar = false, cockpitPreview = false): GameFrame | void {
    this.menuSettings = settings
    if (this.disposed || !this.loaded) return
    if (this.shots) {
      dt *= this.shots.scale
      const demo = this.shots.frame(dt, settings)
      if (demo) {
        this.play(demo)
        return demo
      }
      ship = this.shots.ship
      hangar = false
    }
    const interior = hangar && cockpitPreview
    if (ship !== this.requested || !!this.preview !== interior) {
      if (interior) this.resetFlight()
      void this.requestPreview(ship, interior ? this.stage.approach(ship, settings, true) : undefined)
    }
    if (this.preview) {
      this.preview.dt = dt
      this.preview.state.time += dt
      this.play(this.preview)
      return
    }
    if (this.inFlight) {
      this.inFlight = false
      this.resolution.reset()
      this.effects.reset()
      this.stations.update(0, false)
    }
    const { camera, stage } = this
    this.begin(settings)
    camera.position.set(0, 0, 0)
    camera.quaternion.identity()
    camera.fov = 56 - 5.5 * MathUtils.smoothstep(camera.aspect, 1.3, 1.62)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const model = this.ships.model(ship)
    if (model) stage.update(camera, model.hull, dt, settings, hangar)
    this.lights.update(stage.position, settings.quality)
    this.ships.menu(ship, stage.position, stage.rotation, dt, !hangar && !this.shots && settings.quality !== 'low')
    this.rocks.menu(camera, dt, settings)
    this.sky.update(camera, dt)
    this.renderer.render(this.scene, camera)
    this.optics.render(this.renderer, settings.quality)
  }

  /** A jump can happen between draws. Apply all pending resets together
   * before the next frame, even when the tutorial keeps the same seed. */
  resetFlight() {
    this.resetPending = true
  }

  play(frame: GameFrame) {
    if (this.disposed || !this.loaded) return
    if (this.preview && this.preview !== frame) {
      this.preview = undefined
      this.requested = -1
      this.inFlight = false
    }
    const jumped = this.inFlight && this.resetPending
    this.resetPending = false
    if (!this.inFlight || jumped) {
      this.inFlight = true
      this.stage.leave()
      this.chase.reset()
      this.ships.resetFlight()
    }
    const { renderer, camera } = this
    const { state, localId, dt, settings } = frame
    const pilot = state.pilots[localId]
    const warming = renderer.getScissorTest()
    this.begin(settings, frame !== this.preview && !frame.paused && !warming)
    const craft = this.ships.model(pilot.ship)
    this.chase.update(camera, frame, craft?.span ?? 10, craft?.nozzles)
    if (this.shots?.name === 'wide') {
      const { x, y, z } = pilot.pos
      camera.position.set(x - 24, y + 9, z + 29)
      camera.lookAt(x + 7, y + 4, z - 69)
      camera.updateMatrixWorld()
    }
    this.rocks.play(camera, frame, jumped)
    const visible = solarVisibility(camera, frame, this.hulls, this.rocks.hidden)
    this.lights.update(pilot.pos, settings.quality, state)
    const fromCockpit = settings.cockpit && !pilot.respawn
    const cockpit = frame === this.preview && this.spare?.ship === pilot.ship ? this.spare.view : this.cabin.view
    const aperture = fromCockpit ? cockpit.aperture(camera, frame) : 1
    this.sky.update(camera, dt, visible, aperture)
    this.stations.update(state.time, true)
    // The chase camera and canopy can cross a rock's shadow at different times.
    const canopyLight = fromCockpit || pilot.respawn ? 0 : solarVisibility(camera, frame, this.hulls, undefined, pilot.pos)
    this.ships.play(frame, canopyLight)
    if (frame !== this.preview) {
      this.effects.update(frame, camera, jumped)
      this.rocks.illuminate(camera, this.ships.driveLight, this.effects.sources)
    } else if (jumped) this.effects.reset()
    if (warming) this.effects.warmup()
    this.sky.occlude(renderer, camera, this.effects, warming)
    renderer.render(this.scene, camera)
    if (fromCockpit) {
      renderer.clearDepth()
      cockpit.render(renderer, camera, frame, this.scene.environment, visible,
        frame === this.preview ? undefined : this.effects.impact)
    }
    if (!warming) this.optics.render(renderer, this.resolution.scatter ? settings.quality : 'low')
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.shots?.dispose()
    this.stage.dispose()
    this.cabin.view.dispose()
    this.spare?.view.dispose()
    this.optics.dispose()
    this.hulls.length = 0
    this.ships.dispose()
    this.effects.dispose()
    this.stations.dispose()
    this.rocks.dispose()
    this.sky.dispose()
    this.lights.dispose()
    this.renderer.dispose()
  }
}
