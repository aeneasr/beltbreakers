import { Vector3, Vector4, type PerspectiveCamera, type PointLight } from 'three'
import type { DriveLight } from '../illumination'

// One emitter for the nearby drive cluster and the six sources already
// selected by Effects. Keep a compact array of only the active lights.
const MAX_LIGHTS = 7

export class IncidentLight {
  readonly count = { value: 0 }
  readonly centers = { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4()) }
  readonly flux = { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4()) }
  readonly aft = new Vector3()
  private readonly origin = new Vector3()

  update(camera: PerspectiveCamera, drive: DriveLight, sources: readonly PointLight[]) {
    let count = 0
    const rgb = drive.flux.value
    if (rgb.x > 0) {
      // The outlets are close together relative to the illuminated terrain.
      // Sum their apparent areas and use the area-weighted center of emission.
      let area = 0
      const center = this.origin.setScalar(0)
      for (const { x, y, z, w } of drive.sources.value) {
        const a = w * w
        center.x += a * x
        center.y += a * y
        center.z += a * z
        area += a
      }
      if (area > 0) {
        center.divideScalar(area).applyMatrix4(camera.matrixWorld)
        const radius = Math.sqrt(area)
        center.addScaledVector(this.aft, 1.5 * radius)
        const radiated = 6.2 * area
        this.centers.value[count].set(center.x, center.y, center.z, 16 * radius)
        this.flux.value[count++].set(rgb.x * radiated, rgb.y * radiated, rgb.z * radiated, 1.23 * radius)
      }
    }
    for (const { intensity, distance, position, color } of sources) {
      if (intensity <= 0 || distance <= 0) continue
      if (count === MAX_LIGHTS) break
      this.centers.value[count].set(position.x, position.y, position.z, distance)
      this.flux.value[count++].set(color.r * intensity, color.g * intensity,
        color.b * intensity, Math.max(.25, distance * .055))
    }
    this.count.value = count
  }
}

export const localLight = /* glsl */ `
uniform int sourceCount;
uniform vec4 origins[${MAX_LIGHTS}]; // world center, range in meters
uniform vec4 flux[${MAX_LIGHTS}];    // linear RGB intensity, emitter radius

// Three probes toward a finite emitter. The angular radius of a nearby
// source softens its shadow as the obstruction moves away from the face.
float localShadow(vec3 q, vec3 l, float distance, float sourceRadius) {
  float seen = 1.;
  float limit = min(.67, distance / radius);
  float stepSize = min(.052, .10*limit);
  float angle = sourceRadius / distance;
  for (int i = 0; i < 3; i++) {
    vec3 check = q + stepSize * l;
    float height = length(check) - altitude(check,rock.x);
    float penumbra = .002 + stepSize * angle;
    seen = min(seen,smoothstep(-penumbra,penumbra,height+.002));
    stepSize *= 2.74;
  }
  return seen;
}

vec3 illuminate(vec3 q, vec3 n, vec3 v, vec3 albedo, float ore, float cavity) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < sourceCount; i++) {
    vec3 delta = origins[i].xyz - worldPoint;
    float d2 = dot(delta,delta);
    float range = origins[i].w;
    if (d2 >= range*range) continue;
    float dist = sqrt(max(.0001,d2));
    vec3 l = localFrame * (delta / dist);
    float r = flux[i].w;
    float cosine = clamp((dot(n,l)*dist + .31*r) * inversesqrt(d2+r*r),0.,1.);
    if (cosine <= 0.) continue;
    float mask = 1. - d2 / (range*range);
    float energy = mask * mask / (d2 + r*r);
    float transmission = localShadow(q,l,dist,r);
    vec3 h = v + l;
    float nh = clamp(dot(n,h)*inversesqrt(max(.00001,dot(h,h))),0.,1.);
    float glint = exp2(19.*(nh - 1.)) * (.015 + .16*ore);
    sum += flux[i].rgb * (albedo*.418 + glint) * (energy * cosine * transmission);
  }
  return sum * (.25 + .75*cavity);
}
`
