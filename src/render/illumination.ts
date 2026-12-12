import { Vector3, Vector4, type MeshStandardMaterial, type PerspectiveCamera, type Quaternion } from 'three'
import type { Team } from '../types'
import type { Nozzle } from './engines'

// Only the near ship needs reflected light from the plume. Track the same
// banked Blender outlets that the volume renderer uses. Store the positions
// in camera space so lit fragments can use the existing PBR normal.
export class DriveLight {
  readonly sources = { value: Array.from({ length: 4 }, () => new Vector4()) }
  readonly flux = { value: new Vector3() }
  private readonly point = new Vector3()

  clear() {
    this.flux.value.setScalar(0)
  }

  update(nozzles: Nozzle[], pos: Vector3, rot: Quaternion, power: number, team: Team, camera: PerspectiveCamera) {
    const flux = this.flux.value
    if (team) flux.set(1, .185, .066)
    else flux.set(.138, .56, 1)
    flux.multiplyScalar(1.01 + 6.7 * power)
    const sources = this.sources.value
    for (let i = 0; i < sources.length; i++) {
      const source = sources[i]
      const nozzle = nozzles[i]
      if (!nozzle) {
        source.w = 0
        continue
      }
      const { center, radius } = nozzle
      const p = this.point.copy(center)
      p.z += radius * (.9 + power)
      p.applyQuaternion(rot).add(pos).applyMatrix4(camera.matrixWorldInverse)
      source.set(p.x, p.y, p.z, radius)
    }
  }
}

// Approximate the radiating part of a nozzle or a flash as a sphere.
// As the reflection reaches the source, shade at the closest point on
// that sphere. Renormalise the GGX peak for the larger apparent size.
export const areaLighting = /* glsl */ `
  uniform vec4 outlets[4];
  uniform vec3 flux;

  vec3 areaReflection(vec3 delta, float radius, vec3 N, vec3 V, vec3 R, PhysicalMaterial panel) {
    float dist = max(radius, length(delta));
    vec3 miss = R * max(0., dot(delta, R)) - delta;
    vec3 closest = delta + miss * min(.94, radius / max(.001, length(miss)));
    vec3 L = closest * inversesqrt(max(.000001, dot(closest, closest)));
    float alpha = pow2(panel.roughness);
    float spread = alpha + .5 * radius / dist;
    return BRDF_GGX(L, V, N, panel) * saturate(dot(N, L)) * pow2(alpha / spread);
  }
`

export const radiance = /* glsl */ `
  if (flux.r > 0. && vViewPosition.z < 45.) {
    for (int i = 0; i < 4; ++i) {
      float radius = outlets[i].w;
      vec3 delta = outlets[i].xyz + vViewPosition;
      float distance2 = dot(delta, delta);
      if (radius > 0. && distance2 < 64. * radius * radius) {
        float reach = radius * radius;
        float falloff = reach / max(reach, distance2) * pow2(1. - distance2 / (64. * reach));
        float cosine = saturate((dot(delta, normal) + .38 * radius) * inversesqrt(distance2 + reach));
        vec3 glossAtRim = areaReflection(delta, .78 * radius, normal, geometryViewDir, rayView, material);
        outgoingLight += (glossAtRim + (.32 * cosine) * material.diffuseColor) * falloff * flux;
      }
    }
  }
  #if NUM_POINT_LIGHTS > 0
    for (int i = 0; i < NUM_POINT_LIGHTS; ++i) {
      vec3 delta = pointLights[i].position + vViewPosition;
      float reach = pointLights[i].distance;
      if (dot(delta, delta) < reach * reach) {
        IncidentLight source;
        getPointLightInfo(pointLights[i], geometryPosition, source);
        vec3 flash = areaReflection(delta, .13 * reach, normal, geometryViewDir, rayView, material);
        outgoingLight += .51 * source.color * flash;
      }
    }
  #endif
`

// The luminous well is a separate Blender part. Interpolate its position
// in aperture radii. All three load-dependent intensities still come from
// the emitter material that belongs to this pilot.
export function shadeCore(material: MeshStandardMaterial, nozzles: Nozzle[]) {
  if (!nozzles.length) return
  const wells = nozzles.map(({ center: c, radius }) => new Vector4(c.x, c.y, c.z, radius))
  material.customProgramCacheKey = () => 'belt-emitter-' + wells.length
  material.onBeforeCompile = shader => {
    shader.uniforms.wells = { value: wells }
    shader.vertexShader = 'uniform vec4 wells[' + wells.length + ']; varying vec2 throat;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
        #include <begin_vertex>
        float nearest = 1.e6;
        for (int i = 0; i < ${wells.length}; ++i) {
          vec3 point = (position - wells[i].xyz) / wells[i].w;
          float d2 = dot(point, point);
          if (d2 < nearest) {
            throat = point.xy;
            nearest = d2;
          }
        }
      `)
    shader.fragmentShader = 'varying vec2 throat;\n' +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */ `
        #include <emissivemap_fragment>
        float r2 = dot(throat, throat);
        float centre = exp(-24. * r2);
        float shell = exp(-160. * pow2(r2 - .18));
        totalEmissiveRadiance *= .028 + 2.45 * centre + .15 * shell;
      `)
  }
}
