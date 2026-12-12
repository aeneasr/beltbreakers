import {
  DynamicDrawUsage, Frustum, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Sphere, Texture,
  Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { FLEET, TEAM_SIZE } from '../fleet'
import type { GameFrame } from '../types'
import { hullPixels } from './camera'
import { coat, pitting } from './coatings'
import { Engines, Thrust, type Nozzle } from './engines'
import { CanopyGlint, type GlassSample } from './glint'
import { DriveLight, shadeCore } from './illumination'
import type { Sky } from './sky'

interface Model {
  id: number
  root: Group
  nozzles: Nozzle[]
  glass: GlassSample[]
  batches: { mesh: InstancedMesh; local: Matrix4 }[]
  hull: Vector3[]
  span: number
}

// Engine emitters have their own throttle. Everything else, including all
// large texture maps, stays shared across copies of the same spacecraft.
function copyHull(model: Model) {
  const group = model.root.clone()
  const emitters: { material: MeshStandardMaterial; full: number; idle: number }[] = []
  group.traverse(node => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return
    const name = node.material.name
    const core = / (flux|jet)$/i.test(name)
    if (!core && !/ (drive|aperture)$/i.test(name)) return
    const material = node.material = node.material.clone()
    if (core) shadeCore(material, model.nozzles)
    emitters.push({ material, full: material.emissiveIntensity, idle: core ? .098 : .044 })
  })
  return {
    id: model.id, group, emitters,
    dispose() {
      group.removeFromParent()
      for (const { material } of emitters) material.dispose()
    },
  }
}

function freeModel(model: Model) {
  for (const { mesh } of model.batches) {
    mesh.removeFromParent()
    mesh.dispose()
  }
  const textures = new Set<Texture>()
  model.root.traverse(node => {
    if (!(node instanceof Mesh)) return
    node.geometry.dispose()
    for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const value of Object.values(mat)) if (value instanceof Texture) textures.add(value)
      mat.dispose()
    }
  })
  for (const texture of textures) {
    texture.dispose()
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close()
  }
}

const axis = new Vector3(0, 0, 1)
const unit = new Vector3(1, 1, 1)

function canPrefetch() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string }
  }
  return !connection?.saveData && (!connection?.effectiveType || connection.effectiveType === '4g')
}

/** Ship templates share immutable glTF resources. Each distant hull type is one
 * batch per material, even if all twenty pilots choose the same ship. */
export class Ships {
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  private readonly high: (Model | undefined)[] = []
  private readonly low: (Model | undefined)[] = []
  private readonly loads = new Map<string, Promise<void>>()
  private readonly streamed = new Map<number, Promise<void>>()
  private readonly sources = new Map<string, Texture['source']>()
  private readonly detailed = new Uint8Array(TEAM_SIZE * 2)
  private readonly copies = new Map<number, ReturnType<typeof copyHull>>()
  private readonly frustum = new Frustum()
  private readonly sphere = new Sphere(new Vector3(), 12)
  private readonly matrix = new Matrix4()
  private readonly instance = new Matrix4()
  private readonly rot = new Quaternion()
  private readonly bank = new Quaternion()
  private readonly engines: Engines
  readonly driveLight = new DriveLight()
  private readonly wear = pitting()
  private readonly thrust = Array.from({ length: TEAM_SIZE * 2 }, () => new Thrust())
  private readonly glint: CanopyGlint
  private previewDelay = 1
  private disposed = false

  constructor(private readonly scene: Scene, private readonly renderer: WebGLRenderer,
    private readonly camera: PerspectiveCamera, private readonly sky: Sky) {
    this.engines = new Engines(scene)
    this.glint = new CanopyGlint(scene)
  }

  private async decode(id: number, url: string, low: boolean) {
    const { scene: root } = await this.loader.loadAsync(url)
    const model: Model = { id, root, nozzles: [], glass: [], batches: [], hull: [], span: 0 }
    const uploads = new Set<Texture>()
    if (this.disposed) return freeModel(model)
    root.updateMatrixWorld(true)
    root.traverse(node => {
      if (node.name.startsWith('NOZZLE_')) {
        model.nozzles.push({ center: node.getWorldPosition(new Vector3()), radius: node.userData.radius })
      }
      if (!(node instanceof Mesh)) return
      if (low) {
        const mesh = new InstancedMesh(node.geometry, node.material, TEAM_SIZE)
        mesh.frustumCulled = false
        mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        mesh.count = 0
        mesh.visible = false
        model.batches.push({ mesh, local: node.matrixWorld.clone() })
        this.scene.add(mesh)
        return
      }
      node.castShadow = node.receiveShadow = true
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        const canopy = /visor|canopy/i.test(material.name)
        if (canopy) {
          material.roughness = .092
          material.metalness = .49
          const { position, normal } = node.geometry.attributes
          for (let i = 0; i < position.count; ++i) {
            model.glass.push({
              position: new Vector3().fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld),
              normal: new Vector3().fromBufferAttribute(normal, i).transformDirection(node.matrixWorld),
            })
          }
        }
        if (material instanceof MeshStandardMaterial && (canopy || !material.emissive.getHex())) {
          coat(material, this.sky, FLEET[id].team, canopy, this.driveLight, this.wear)
        }
        for (const map of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap]) {
          if (!map || uploads.has(map)) continue
          // All Umbra paints and both Helion trim maps repeat across hulls.
          // Keep the glTF sampler and UV transform but share one GPU upload.
          const shared = map.name && this.sources.get(map.name)
          if (shared && shared !== map.source) {
            const image = map.image
            map.source = shared
            if (image !== shared.data && typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close()
          } else if (map.name) {
            this.sources.set(map.name, map.source)
          }
          map.anisotropy = 4
          uploads.add(map)
        }
      }
      // Sample the actual hull, not the corners of a box. A swept delta and
      // two long engine nacelles occupy very different silhouettes in a turn.
      const positions = node.geometry.attributes.position
      const stride = Math.ceil(positions.count / 1000)
      for (let i = 0; i < positions.count; i += stride) {
        const p = new Vector3().fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld)
        model.span = Math.max(model.span, 2 * Math.abs(p.x))
        model.hull.push(p)
      }
    })
    if (low) this.low[id] = model
    else {
      if (this.streamed.has(id)) {
        // The large surface maps and the first material variant otherwise
        // land on the same frame as the flyby. Prime them while still far away.
        const { renderer } = this
        if (renderer.extensions.has('KHR_parallel_shader_compile')) {
          await renderer.compileAsync(root, this.camera, this.scene)
        } else {
          renderer.compile(root, this.camera, this.scene)
        }
        if (this.disposed) return freeModel(model)
        for (const texture of uploads) renderer.initTexture(texture)
      }
      this.high[id] = model
    }
  }

  load(id: number, low = false) {
    const url = `${import.meta.env.BASE_URL}fleet/${FLEET[id].id}${low ? '-lod' : ''}.glb`
    let task = this.loads.get(url)
    if (!task) {
      task = this.decode(id, url, low).catch(error => {
        this.loads.delete(url)
        throw error
      })
      this.loads.set(url, task)
    }
    return task
  }

  private stream(id: number) {
    if (this.high[id]) return
    let task = this.streamed.get(id)
    if (!task) {
      task = this.load(id).catch(error => console.warn('Optional hull unavailable', error))
      this.streamed.set(id, task)
    }
    return task
  }

  async prepareBattle(ship: number, detailed: boolean) {
    this.previewDelay = 0
    const silhouettes = Promise.all(FLEET.map(async (_, id) => {
      await this.load(id, true)
      return this.low[id]?.batches[0]?.mesh.geometry
    }))
    if (!detailed || !canPrefetch()) return silhouettes
    // Every class can be in view during the first engagement. Use the
    // loading screen for the costly uploads, with silhouettes available
    // when the link cannot deliver a detailed hull in time.
    const nearby = Promise.all(FLEET.map((_, id) => id !== ship ? this.stream(id) : undefined))
    const hulls = await silhouettes
    let timer = 0
    await Promise.race([nearby, new Promise<void>(resolve => { timer = window.setTimeout(resolve, 350) })])
    window.clearTimeout(timer)
    return hulls
  }

  model(id: number) {
    return this.high[id]
  }

  private begin(dt: number) {
    this.driveLight.clear()
    this.engines.begin(dt)
    this.glint.hide()
    for (const copy of this.copies.values()) copy.group.visible = false
    for (const model of this.low) {
      if (!model) continue
      for (const { mesh } of model.batches) {
        mesh.visible = false
        mesh.count = 0
      }
    }
  }

  private place(model: Model, pilot: number, pos: Vector3, rot: Quaternion, power: number) {
    if (model.batches.length) {
      this.matrix.compose(pos, rot, unit)
      for (const { mesh, local } of model.batches) {
        mesh.setMatrixAt(mesh.count++, this.instance.multiplyMatrices(this.matrix, local))
        mesh.visible = true
      }
    } else {
      let copy = this.copies.get(pilot)
      if (!copy || copy.id !== model.id) {
        copy?.dispose()
        copy = copyHull(model)
        this.copies.set(pilot, copy)
        this.scene.add(copy.group)
      }
      copy.group.visible = true
      copy.group.position.copy(pos)
      copy.group.quaternion.copy(rot)
      for (const { material, full, idle } of copy.emitters) {
        material.emissiveIntensity = full * (idle + (1 - idle) * Math.min(power, 1))
      }
    }
    this.engines.add(model.nozzles, pos, rot, model.id, power, pilot)
  }

  menu(id: number, pos: Vector3, rot: Quaternion, dt: number, preload: boolean) {
    this.begin(dt)
    const model = this.high[id]
    if (model) {
      if (preload && this.previewDelay > 0) {
        this.previewDelay -= dt
        if (this.previewDelay <= 0 && canPrefetch()) {
          const other = FLEET.findIndex(c => c.role === 'Vanguard' && c.team !== FLEET[id].team)
          if (other >= 0) this.stream(other)
        }
      }
      this.place(model, -1, pos, rot, .94)
      this.driveLight.update(model.nozzles, pos, rot, .94, FLEET[id].team, this.camera)
      this.glint.update(model.glass, pos, rot, this.camera, true)
    }
    this.engines.finish()
  }

  resetFlight() {
    for (const drive of this.thrust) drive.reset()
    this.detailed.fill(0)
  }

  play(frame: GameFrame, sunlit: number) {
    const { state, localId, dt, settings } = frame
    const { camera } = this
    this.begin(dt)
    const height = Math.min(this.renderer.domElement.height, 1440)
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const pilot of state.pilots) {
      const own = pilot.id === localId
      const drive = this.thrust[pilot.id]
      if (pilot.respawn > 0) {
        drive.reset()
        continue
      }
      const pos = this.sphere.center.copy(pilot.pos)
      if (!own && !this.frustum.intersectsSphere(this.sphere)) continue
      const pixels = hullPixels(camera, height, pos, FLEET[pilot.ship].length)
      const detailed = settings.quality !== 'low'
      // Keep the fine hull longer on departure to avoid switching twice.
      const near = own || (detailed && pixels > (this.detailed[pilot.id] ? 58 : 76))
      this.detailed[pilot.id] = Number(near)
      if (own || (detailed && pixels > 50)) this.stream(pilot.ship)
      const model = near && this.high[pilot.ship] || this.low[pilot.ship] || this.high[pilot.ship]
      if (!model) continue
      this.rot.copy(pilot.rot).multiply(this.bank.setFromAxisAngle(axis, pilot.bank))
      drive.update(pilot, state.seed, state.time)
      if (own) this.driveLight.update(model.nozzles, pos, this.rot, drive.power, pilot.team, camera)
      if (own && settings.cockpit) continue
      this.place(model, pilot.id, pos, this.rot, drive.power)
      if (own && !settings.reducedMotion) this.engines.steer(pilot, pos, this.rot, drive)
      if (own) this.glint.update(model.glass, pos, this.rot, camera, false, sunlit)
    }
    for (const model of this.low) {
      if (!model) continue
      for (const { mesh } of model.batches) if (mesh.count) mesh.instanceMatrix.needsUpdate = true
    }
    this.engines.finish()
  }

  dispose() {
    this.disposed = true
    for (const copy of this.copies.values()) copy.dispose()
    this.copies.clear()
    for (const model of [...this.low, ...this.high]) if (model) freeModel(model)
    this.sources.clear()
    this.engines.dispose()
    this.glint.dispose()
    this.wear.dispose()
  }
}
