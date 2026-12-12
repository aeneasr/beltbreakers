import {
  AdditiveBlending, MathUtils, Mesh, PlaneGeometry, Quaternion, ShaderMaterial,
  Vector3, type PerspectiveCamera, type Scene,
} from 'three'
import { SUN_DIR } from './sky'

export interface GlassSample {
  position: Vector3
  normal: Vector3
}

// Brightest part of the overhead reflection in the environment probe.
export const SKY_REFLECTION = new Vector3(.09, .94, -.3).normalize()

/** Resolve the reflected highlight on the actual curved canopy. The optical
 * halo surrounds the reflection; depth still hides it behind the airframe. */
export class CanopyGlint {
  private readonly halo = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    toneMapped: false, uniforms: { energy: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 coord;
      void main() {
        coord = position.xy;
        vec4 p = modelViewMatrix * vec4(0.,0.,0.,1.);
        p.xy += coord * 1.16;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 coord;
      uniform float energy;
      void main() {
        float d = length(coord);
        float core = 1.8 * exp(-26. * d);
        float light = .63 * exp(-5.4 * d);
        float streak = .36 * exp(-73. * abs(coord.y) - 3.6 * d);
        float ray = .28 * exp(-84. * abs(coord.x + .73 * coord.y) - 5. * d);
        vec3 c = vec3(core) + vec3(1.,.68,.37) * (light + streak + ray);
        gl_FragColor = vec4(c * energy,1.);
      }`,
  }))
  private readonly inverse = new Quaternion()
  private readonly eye = new Vector3()
  private readonly ray = new Vector3()
  private readonly half = new Vector3()
  private readonly normal = new Vector3()

  constructor(private readonly scene: Scene) {
    this.halo.name = 'Canopy reflection'
    this.halo.renderOrder = 52
    this.halo.visible = false
    scene.add(this.halo)
  }

  hide() {
    this.halo.visible = false
  }

  update(samples: GlassSample[], pos: Vector3, rotation: Quaternion,
    camera: PerspectiveCamera, menu: boolean, sunlit = 1) {
    this.hide()
    if (!samples.length || !sunlit) return
    this.inverse.copy(rotation).invert()
    this.eye.subVectors(camera.position, pos).applyQuaternion(this.inverse)
    this.ray.copy(menu ? SKY_REFLECTION : SUN_DIR).applyQuaternion(this.inverse)
    const center = this.halo.position.set(0, 0, 0)
    this.normal.set(0, 0, 0)
    let total = 0, peak = 0
    for (const sample of samples) {
      const { position, normal } = sample
      this.half.subVectors(this.eye, position).normalize()
      if (this.half.dot(normal) < .14) continue
      const alignment = this.half.add(this.ray).normalize().dot(normal)
      if (alignment < .943) continue
      const weight = Math.exp((alignment - 1) * 214)
      peak = Math.max(peak, weight)
      center.addScaledVector(position, weight)
      this.normal.addScaledVector(normal, weight)
      total += weight
    }
    if (!total) return
    center.multiplyScalar(1 / total).addScaledVector(this.normal.normalize(), .075)
      .applyQuaternion(rotation).add(pos)
    // The aft view shows only a glancing reflection above the turbine housing.
    const intensity = MathUtils.smoothstep(peak, .015, .62)
    this.halo.material.uniforms.energy.value = intensity * (menu ? 1.34 : .6 * sunlit)
    this.halo.visible = intensity > 0
  }

  dispose() {
    this.scene.remove(this.halo)
    this.halo.geometry.dispose()
    this.halo.material.dispose()
  }
}
