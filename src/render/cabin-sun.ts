import { DirectionalLight, MathUtils, Vector3 } from 'three'
import type { Settings } from '../types'

/** In the pilot's coordinate system, canopy and desk are stationary.
 * Only sunlight direction and the horizontal fit change the shadow. */
export class CabinSun extends DirectionalLight {
  private readonly last = new Vector3()
  private lastScale = 0

  constructor() {
    super(0xffe6c6, 0)
    this.castShadow = true
    // A 1.5 m radius encloses the pressure shell, even in the widest cabin.
    this.target.position.set(0, -.074, -.79)
    const { shadow } = this
    const { camera } = shadow
    camera.left = camera.bottom = -1.5
    camera.right = camera.top = 1.5
    camera.near = .5
    camera.far = 3.5
    camera.updateProjectionMatrix()
    shadow.autoUpdate = false
    shadow.bias = -.000035
    shadow.normalBias = .00055
    shadow.radius = .86
  }

  update(ray: Vector3, exposure: number, scale: number, quality: Settings['quality']) {
    // The aft pressure bulkhead and fuselage below the sill block the sun.
    const forward = .08 + .92 * MathUtils.smoothstep(-ray.z, -.78, .29)
    this.intensity = 5.24 * exposure * forward * MathUtils.smoothstep(ray.y, -.26, .19)
    this.position.copy(this.target.position).addScaledVector(ray, 2)
    const { shadow } = this
    const size = quality === 'low' ? 512 : quality === 'high' ? 1024 : 768
    if (shadow.needsUpdate || !shadow.map || scale !== this.lastScale || size !== shadow.mapSize.x ||
        (this.intensity > .001 && ray.distanceToSquared(this.last) > 1e-7)) {
      shadow.mapSize.setScalar(size)
      shadow.needsUpdate = true
      this.last.copy(ray)
      this.lastScale = scale
    }
  }

  readonly invalidate = () => {
    this.shadow.map?.dispose()
    this.shadow.map = null
  }
}
