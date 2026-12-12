import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type MeshStandardMaterial } from 'three'
import { seededRandom } from '../sim/field'
import type { Team } from '../types'
import { PLANET_COS, PLANET_DIR, SUN_DIR, type Sky } from './sky'
import { weatherProjection } from './sky/weather'
import { areaLighting, radiance, type DriveLight } from './illumination'

// Scorch, bare metal and scuff masks. Store the coverage of each mark
// so its energy survives mip filtering at chase-camera distances.
export function pitting() {
  const side = 512
  const pixels = new Uint8Array(4 * side * side)
  const random = seededRandom(9246)
  const dab = (x: number, y: number, channel: number, value: number) => {
    const i = 4 * ((x & (side - 1)) + (y & (side - 1)) * side) + channel
    pixels[i] = Math.max(pixels[i], Math.min(255, value))
  }
  for (let n = 0; n < 2170; ++n) {
    const x = Math.floor(random() * side), y = Math.floor(random() * side)
    const radius = .68 + 4.1 * random() ** 7
    const length = radius * (2.1 + 12 * random())
    const slope = random() * .28 - .14
    const extent = Math.ceil(2.1 * radius)
    const contrast = .31 + .69 * random()
    for (let j = -extent; j < length; j++) {
      for (let i = -extent; i <= extent; i++) {
        const dx = (i - j * slope) / radius, dy = j / radius
        const r2 = dx * dx + dy * dy
        const tail = Math.max(0, 1 - dx * dx * .28 - (j < 0 ? dy * dy * .45 : j / length))
        if (tail > 0) dab(x + i, y + j, 0, contrast * (158 + 98 * random()) * tail * tail)
        if (r2 < .33 + random()) dab(x + i, y + j, 1, (174 + 81 * random()) * contrast)
      }
    }
  }
  // Shallow parallel gouges catch the sun at grazing angles.
  for (let n = 0; n < 880; n++) {
    const x = random() * side, y = random() * side, angle = 3.14 * random()
    const sx = Math.cos(angle), sy = Math.sin(angle)
    const length = 2 + 41 * random() ** 4
    const contrast = 95 + 159 * random()
    for (let i = 0; i < length; i++) {
      if (random() > .13) dab(Math.floor(x + i * sx), Math.floor(y + i * sy), 2, contrast * random())
    }
  }
  const map = new DataTexture(pixels, side, side)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  map.anisotropy = 4
  return map
}

// Keep pale ceramic distinct from the uncovered metal underneath. The
// normal map describes wear much smaller than a pixel at most distances.
// Integrate those normal slopes before evaluating the specular peak.
const finish = /* glsl */ `
  float ceramic = 1. - smoothstep(.16, .63, metalnessFactor);
  vec3 dxSlope = dFdx(normal), dySlope = dFdy(normal);
  float variance = max(dot(dxSlope, dxSlope), dot(dySlope, dySlope));
  float blurred = min(.016, .21 * variance);
  roughnessFactor = sqrt(sqrt(pow4(roughnessFactor) + blurred));
  vec3 weights = faceN * faceN;
  weights *= weights;
  weights /= max(.0001, dot(weights, vec3(1.)));
  vec3 p = plate / 5.1;
  vec3 abrasion = weights.x * texture2D(scars, p.yz).rgb
                + weights.y * texture2D(scars, p.xz).rgb
                + weights.z * texture2D(scars, p.xy).rgb;
  float oxide = min(1., abrasion.r * 1.40 + .96 * abrasion.b);
  float chip = min(1., .96 * abrasion.g + .18 * abrasion.b);
  float lightness = dot(diffuseColor.rgb, vec3(.213,.715,.072));
  float paint = smoothstep(.08, .51, diffuseColor.r);
  vec3 china = vec3(.93,.90,.82) * lightness;
  diffuseColor.rgb = mix(diffuseColor.rgb, china, .27 * paint);
  diffuseColor.rgb *= mix(vec3(1.), vec3(.78,.745,.677), paint);
  diffuseColor.rgb *= mix(vec3(1.), vec3(.38,.29,.26), oxide);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.079,.067,.062), chip);
  metalnessFactor = mix(metalnessFactor, .84, chip);
  roughnessFactor = mix(min(1.,roughnessFactor + .23 * oxide + .055 * ceramic), .265, chip);
`

// Earthshine reaches the downward-facing surfaces first. Open space
// above the craft contributes only a low level of diffuse illumination.
const depth = /* glsl */ `
  float skyward = dot(normal * mat3(viewMatrix), planet);
  float incidentPlanet = smoothstep(-.86, .59, skyward);
  reflectedLight.indirectDiffuse *= mix(.51, 1.02, incidentPlanet);
  vec3 ray = reflect(-geometryViewDir, normal);
  float horizon = min(1., 1. + dot(ray, nonPerturbedNormal));
  reflectedLight.indirectSpecular *= pow2(horizon) * mix(.60, 1.02, incidentPlanet);
`

// A filtered, narrow specular lobe rides on top of the glTF roughness.
// The directional light already contains the local shadow test. Use it
// again here so a panel in eclipse cannot pick up a second, unshaded sun.
const coating = /* glsl */ `
  vec3 rayView = reflect(-geometryViewDir, normal);
  vec3 rayWorld = rayView * mat3(viewMatrix);
  float viewCos = saturate(dot(geometryViewDir, normal));
  float fresnel = .035 + .965 * pow4(1. - viewCos) * (1. - viewCos);
  float surfaceSpread = material.roughness * material.roughness;
  vec3 dxRay = dFdx(rayView), dyRay = dFdy(rayView);
  float footprint = max(dot(dxRay, dxRay), dot(dyRay, dyRay));
  float gloss = 1. - smoothstep(.18, .79, material.roughness);
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
    // The thin outer varnish stays smoother than chipped base paint. It
    // resolves narrow reflections on the near hull that would otherwise
    // disappear into the roughness mip used for the underlying material.
    float varnish = gloss * (1. - smoothstep(25., 70., vViewPosition.z)) * mix(.56, 1., material.metalness);
    if (varnish > .01) {
      vec3 reflection = getIBLRadiance(geometryViewDir, normal, .084 + .17 * surfaceSpread);
      float filmWeight = (.08 + .51 * fresnel) * varnish;
      outgoingLight = mix(outgoingLight, reflection, filmWeight);
    }
  #endif
  #if NUM_DIR_LIGHTS > 0
    float incidence = saturate(dot(normal, directLight.direction));
    float offset = 1. - saturate(dot(rayView, directLight.direction));
    float width = .00073 + .0068 * surfaceSpread;
    float spread = width + .16 * footprint;
    float peak = exp(-offset / spread) * width / spread;
    float polished = mix(.19, 1., material.metalness);
    outgoingLight += directLight.color * incidence * peak * polished *
                     gloss * (.48 + 1.7 * fresnel);
  #endif

  // The finest blue line on the limb is narrower than one cell of the
  // prefiltered environment. Integrate its footprint on polished edges.
  float center = dot(planet, rayWorld);
  float height = center - capCos;
  float limbWidth = .006 + .12 * surfaceSpread + .38 * fwidth(height);
  float limb = exp(-abs(height) / limbWidth) * .018 / limbWidth;
  vec3 tangentNormal = normalize(rayWorld * capCos - planet);
  float day = smoothstep(-.28, .22, dot(tangentNormal, orbitSun));
  outgoingLight += vec3(.32, .82, 1.65) * day * fresnel * gloss * limb;
`

// A laminated anti-reflective pane shows different interference colours
// as incidence changes. The apparent phase is evaluated at red, green and
// blue wavelengths for a thin layer with an index of refraction near 1.5.
const glass = /* glsl */ `
  float transmitted = sqrt(.55 + .45 * viewCos * viewCos);
  vec3 tint = .5 + .5 * cos(vec3(11.13, 12.95, 14.74) * transmitted);
  vec3 cool = vec3(.006, .012, .017) + tint * vec3(.026, .057, .045);
  vec3 warm = vec3(.016, .006, .006) + tint * vec3(.057, .029, .028);
  vec3 film = mix(cool, warm, copper);
  outgoingLight += film * (.19 + .92 * (1. - viewCos)) * (.34 + .66 * day);

  // Reflect the planet cap in the curved glass. Integrate the narrow limb
  // over one reflected pixel so that the line survives a bank.
  float blur = clamp(1.42 * limbWidth, .019, .16);
  float visibleCap = smoothstep(-blur, blur, height);
  if (visibleCap > 0.) {
    float chord = sqrt(max(0., center * center - capCos * capCos));
    vec3 surface = normalize(rayWorld * (center - chord) - planet);
    float incidenceOnSea = dot(surface, orbitSun);
    float daylight = smoothstep(-.13, .11, incidenceOnSea);
    float lod = clamp(1.8 + log2(1. + 183. * sqrt(footprint)), 2., 8.);
    float cloud = textureLod(weather, weatherUV(surface), lod).r;
    float bank = smoothstep(.08, .73, cloud);
    vec3 water = vec3(.015, .056, .177);
    vec3 clouds = vec3(.63, .77, .95);
    vec3 ocean = mix(water, clouds, bank);
    vec3 night = vec3(.012, .036, .083) * (.8 + .6 * bank);
    vec3 atmosphere = vec3(.038, .12, .225) * exp(-5. * max(0., height));
    vec3 earthshine = mix(night, ocean, daylight) + atmosphere * (.58 + .42 * day);
    outgoingLight += earthshine * (.086 + .87 * fresnel) * visibleCap;
  }
  outgoingLight += vec3(.018, .056, .086) * (1. - .6 * day) * limb * (.39 + .61 * fresnel);

  // The laminate also scatters light from the rest of the planet.
  // Integrate the visible part of its disk over the pane's hemisphere.
  // Where it crosses the tangent plane, the projected boundary has
  // a circular arc along the horizon and an elliptical arc along the limb.
  vec3 paneNormal = normal * mat3(viewMatrix);
  float facing = dot(paneNormal, planet);
  float disk = 1. - capCos * capCos;
  float extent = sqrt(disk);
  if (facing > -extent) {
    float area = disk * facing;
    if (facing < extent) {
      float crossing = sqrt(max(0., disk - facing * facing));
      float ratio = capCos * inversesqrt(1. - facing * facing);
      float arc = acos(min(1., ratio));
      float tilt = acos(clamp(-facing * ratio / extent, -1., 1.));
      area = max(0., (arc + area * tilt - capCos * crossing) * RECIPROCAL_PI);
    }
    float sunlight = dot(paneNormal, orbitSun);
    float coatingWeight = .55 + .45 * sqrt(1. - viewCos);
    vec3 neutral = mix(vec3(.196, .367, .526), vec3(.337, .292, .325), copper);
    vec3 glassColor = neutral * (.82 + .36 * tint);
    float fraction = area / (.87 + 1.83 * area);
    outgoingLight += glassColor * fraction * coatingWeight * (.65 + .35 * smoothstep(-1., .55, sunlight));
  }
`

/** Preserve the original material, wear maps and vertex occlusion. Only
 * detailed meshes resolve these reflections at normal play distances. */
export function coat(material: MeshStandardMaterial, sky: Sky, team: Team, canopy: boolean, light: DriveLight, wear: DataTexture) {
  material.customProgramCacheKey = () => canopy ? 'belt-canopy' : 'belt-hull'
  material.onBeforeCompile = shader => {
    shader.uniforms.planet = { value: PLANET_DIR }
    shader.uniforms.orbitSun = { value: SUN_DIR }
    shader.uniforms.capCos = { value: PLANET_COS }
    shader.uniforms.outlets = light.sources
    shader.uniforms.flux = light.flux
    let uniforms = 'uniform vec3 planet, orbitSun;\nuniform float capCos;\n'
    if (canopy) {
      shader.uniforms.copper = { value: team }
      shader.uniforms.weather = { value: sky.weather }
      shader.uniforms.time = sky.time
      uniforms += 'uniform float copper, time;\nuniform sampler2D weather;\n' + weatherProjection
    } else {
      shader.uniforms.scars = { value: wear }
      const inputs = 'varying vec3 plate, faceN;\n'
      uniforms += inputs + 'uniform sampler2D scars;\n'
      shader.vertexShader = inputs + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n plate = position; faceN = normal;',
      )
    }
    shader.fragmentShader = uniforms + shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + areaLighting)
      .replace('#include <lights_physical_fragment>', (canopy ? '' : finish) + '\n#include <lights_physical_fragment>')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + (canopy ? '' : depth))
      .replace('#include <opaque_fragment>', coating + (canopy ? glass : '') + radiance + '\n#include <opaque_fragment>')
  }
}
