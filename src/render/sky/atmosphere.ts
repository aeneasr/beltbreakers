import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three'

// Distances in km. Extinction coefficients in inverse km. See art/sky/.
const radius = 6371
const height = 108
const top = radius + height
const rayleigh = [.005802, .013558, .0331]
const ozone = [.00065, .001881, .000085]
const mieScatter = .003996
const mieExtinction = .00444
const asymmetry = .8
const transWidth = 64, transHeight = 40
const above = 48, below = 72, width = above + below, rows = 64
const minimumAzimuthCos = -.125

// A ray from altitude h must clear the sphere to reach the sun. Allocate
// more texels near the grazing angle and near sea level.
function grazing(h: number) {
  return -Math.sqrt(h * (2 * radius + h)) / (radius + h)
}

function transmission() {
  const image = new Float32Array(transWidth * transHeight * 4)
  const steps = 48
  for (let y = 0; y < transHeight; ++y) {
    const h = height * (y / (transHeight - 1)) ** 2
    const r = radius + h
    const horizon = grazing(h)
    for (let x = 0; x < transWidth; ++x) {
      const mu = horizon + (1 - horizon) * (x / (transWidth - 1)) ** 2
      const projection = r * mu
      const distance = Math.sqrt(projection ** 2 + top ** 2 - r ** 2) - projection
      let air = 0, haze = 0, absorption = 0
      for (let i = 0; i < steps; ++i) {
        // Quadratic spacing resolves the short aerosol scale near the water.
        const t = (i + .5) / steps
        const s = t * t * distance
        const ds = 2 * t * distance / steps
        const altitude = Math.sqrt(r * r + s * (2 * projection + s)) - radius
        air += Math.exp(-altitude / 8) * ds
        haze += Math.exp(-altitude / 1.2) * ds
        absorption += Math.max(0, 1 - Math.abs(altitude - 25) / 15) * ds
      }
      const at = (y * transWidth + x) * 4
      for (let k = 0; k < 3; ++k) {
        image[at + k] = Math.exp(-rayleigh[k] * air - mieExtinction * haze - ozone[k] * absorption)
      }
    }
  }
  return image
}

// The orbital altitude and the angle from sun to planet are fixed. Every
// view ray is specified by its impact parameter and its azimuth about the
// planet axis. Only the latter changes the incident light along the path.
function scattering(trans: Float32Array, cosPlanet: number, phase: number) {
  const image = new Float32Array(width * rows * 4)
  const observer = radius / Math.sqrt(1 - cosPlanet ** 2)
  const steps = 32
  const sunCos = new Float64Array(rows)
  const molecular = new Float64Array(rows)
  const aerosol = new Float64Array(rows)
  for (let x = 0; x < width; ++x) {
    // Keep sea and sky paths on separate sides of the lookup. One ends at
    // the water. The other traverses both halves of the atmosphere.
    const sky = x < above
    const groundCos = (x - above) / (below - 1)
    const impact = sky ? radius + height * (1 - x / (above - 1))
      : radius * Math.sqrt(1 - groundCos ** 2)
    const center = Math.sqrt(observer ** 2 - impact ** 2)
    const edge = Math.sqrt(top ** 2 - impact ** 2)
    const start = center - edge
    const end = center + (sky ? edge : -radius * groundCos)
    for (let y = 0; y < rows; ++y) {
      // Paths behind this range are in the planet's shadow at visible densities.
      const azimuthCos = minimumAzimuthCos + (1 - minimumAzimuthCos) * y / (rows - 1)
      const nu = (phase * center + azimuthCos * Math.sqrt(1 - phase ** 2) * impact) / observer
      sunCos[y] = nu
      molecular[y] = 3 * (1 + nu * nu) / (16 * Math.PI)
      // Cornette–Shanks aerosol phase function.
      const g = asymmetry
      aerosol[y] = molecular[y] * (2 * (1 - g * g) / (2 + g * g))
        / (1 + g * g - 2 * g * nu) ** 1.5
    }
    const view = [1, 1, 1]
    const weight = [0, 0, 0]
    for (let i = 0; i < steps; ++i) {
      const t = (i + .5) / steps
      const s = start + (end - start) * (sky ? t : t * (2 - t))
      const ds = (end - start) / steps * (sky ? 1 : 2 * (1 - t))
      const r = Math.sqrt(impact * impact + (s - center) ** 2)
      const h = r - radius
      const horizon = grazing(h)
      const air = Math.exp(-h / 8)
      const haze = Math.exp(-h / 1.2)
      const absorption = Math.max(0, 1 - Math.abs(h - 25) / 15)
      for (let k = 0; k < 3; ++k) {
        const extinction = rayleigh[k] * air + mieExtinction * haze + ozone[k] * absorption
        const segment = Math.exp(-extinction * ds)
        weight[k] = view[k] * (1 - segment) / extinction
        view[k] *= segment
      }
      // Bilinear sample of sunlight arriving at this height after absorption.
      const v = Math.sqrt(h / height) * (transHeight - 1)
      const y0 = Math.min(transHeight - 2, Math.floor(v))
      const fy = v - y0
      for (let y = 0; y < rows; ++y) {
        const mu = (s * sunCos[y] - observer * phase) / r
        if (mu <= horizon) continue
        const u = Math.sqrt((mu - horizon) / (1 - horizon)) * (transWidth - 1)
        const x0 = Math.min(transWidth - 2, Math.floor(u))
        const fx = u - x0
        const a = 4 * (y0 * transWidth + x0), b = a + 4 * transWidth
        const at = 4 * (y * width + x)
        const particles = haze * aerosol[y] * mieScatter
        const molecules = air * molecular[y]
        for (let k = 0; k < 3; ++k) {
          const low = trans[a + k] * (1 - fx) + trans[a + 4 + k] * fx
          const high = trans[b + k] * (1 - fx) + trans[b + 4 + k] * fx
          const sun = low * (1 - fy) + high * fy
          image[at + k] += weight[k] * sun * (rayleigh[k] * molecules + particles)
        }
      }
    }
    // Broadband background transmission. Surface lighting uses all three
    // channels from the first table so the setting sun can turn amber.
    for (let y = 0; y < rows; ++y) image[4 * (y * width + x) + 3] = view[1]
  }
  return image
}

function texture(data: Float32Array, w: number, h: number) {
  const pixels = Uint16Array.from(data, DataUtils.toHalfFloat)
  const map = new DataTexture(pixels, w, h, RGBAFormat, HalfFloatType)
  map.magFilter = map.minFilter = LinearFilter
  map.needsUpdate = true
  return map
}

export function atmosphere(cosPlanet: number, phase: number) {
  const trans = transmission()
  const light = scattering(trans, cosPlanet, phase)
  const observer = radius / Math.sqrt(1 - cosPlanet ** 2)
  return {
    extinction: texture(trans, transWidth, transHeight),
    radiance: texture(light, width, rows),
    // Stars have fixed directions. Bake attenuation into their intensity
    // once, using the same view path as the galactic background.
    starlight(cosine: number) {
      if (cosine <= 0) return 1
      const h = observer * Math.sqrt(1 - cosine ** 2) - radius
      if (h >= height) return 1
      const at = Math.min(above - 1, Math.round((1 - h / height) * (above - 1)))
      return light[4 * at + 3]
    },
  }
}

// These are the inverse mappings of the two integrations above. Sample texel
// centers so bilinear filtering cannot bleed the two sides of the limb.
export const airGLSL = /* glsl */ `
uniform sampler2D extinction, radiance;
const float radius = ${radius}.;
const float airHeight = ${height}.;

float grazing(float h) {
  return -sqrt(h * (2. * radius + h)) / (radius + h);
}

vec3 transmittance(float mu, float h) {
  float limit = grazing(h);
  vec2 index = sqrt(vec2(max(0., mu - limit) / (1. - limit), h / airHeight));
  vec2 size = vec2(textureSize(extinction, 0));
  return textureLod(extinction, (.5 + index * (size - 1.)) / size, 0.).rgb;
}

vec3 sunlight(float mu, float h) {
  float limit = grazing(h);
  return transmittance(mu, h) * smoothstep(limit - .005, limit + .005, mu);
}

vec4 scattering(float h, float groundCos, float azimuthCos) {
  float x = h > 0. ? ${above - 1}. * (1. - h / airHeight)
    : ${above}. + ${below - 1}. * groundCos;
  float y = ${rows - 1}. * (azimuthCos - (${minimumAzimuthCos})) / ${1 - minimumAzimuthCos};
  return textureLod(radiance, (vec2(x, y) + .5) / vec2(textureSize(radiance, 0)), 0.);
}

// Integrated path lengths in two thin, emitting shells, in km. At night,
// a grazing view compresses both bands to a few pixels above the limb.
vec3 airglow(float impact2, float pixel) {
  vec4 shell = radius + vec4(86., 90., 95., 100.);
  // Average the square-root chord across a pixel to avoid a flickering
  // line when a very thin layer moves across the screen during a roll.
  vec4 q = shell * shell - impact2;
  float width = 2. * radius * max(.5, pixel);
  vec4 hi = max(vec4(0.), q + width);
  vec4 lo = max(vec4(0.), q - width);
  vec4 lengthToEdge = (hi * sqrt(hi) - lo * sqrt(lo)) / (3. * width);
  float sodium = lengthToEdge.y - lengthToEdge.x;
  float oxygen = lengthToEdge.w - lengthToEdge.z;
  return sodium * vec3(.000168,.000056,.000014)
    + oxygen * vec3(.000006,.000105,.000067);
}
`
