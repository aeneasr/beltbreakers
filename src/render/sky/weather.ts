export const weatherProjection = /* glsl */ `
// The low deck and high cirrus advect separately across the visible cap.
// Projecting about the sub-observer meridian keeps both poles out of frame.
vec2 weatherUV(vec3 n) {
  vec3 x = normalize(vec3(-planet.y, planet.x, 0.));
  vec3 y = cross(planet, x);
  vec2 p = vec2(dot(n, x), dot(n, y));
  return vec2(.295 + time * .000011, .498) + p * vec2(.99, 1.73) / (1. + 2.8 * dot(p, p));
}
`

export const weatherGLSL = /* glsl */ `
${weatherProjection}
const float cloudBase = 2.4;
const float lowDeck = 5.;
const float crown = 8.6;
const float cirrus = 11.;

float highCloud(vec3 n) {
  vec2 uv = weatherUV(n) * vec2(2.77, -2.35) + vec2(.17 + .000078 * time, .41);
  return texture2D(weather, uv).r;
}

// Distance from a point at height h to the next shell along the solar ray.
// Curvature limits shadow length even when the sun is just above the sea.
vec3 towardSun(vec3 n, float h, float nextHeight) {
  float r = radius + h;
  float m = max(grazing(h), dot(n, solar)) * r;
  float s = sqrt(m * m + (nextHeight - h) * (2. * r + nextHeight - h)) - m;
  return normalize(r * n + solar * s);
}

float fresnel(float c) {
  const float waterIndex = 1.333;
  float refracted = sqrt(1. - (1. - c * c) / (waterIndex * waterIndex));
  float s = (c - waterIndex * refracted) / (c + waterIndex * refracted);
  float p = (waterIndex * c - refracted) / (waterIndex * c + refracted);
  return .5 * (s * s + p * p);
}

// Smith masking for a Beckmann slope distribution, Walter et al. (2007).
float masking(float cosine, float variance) {
  float a = cosine * inversesqrt(max(.000001, variance * (1. - cosine * cosine)));
  if (a >= 1.6) return 1.;
  return a * (3.535 + 2.181 * a) / (1. + a * (2.276 + 2.577 * a));
}

float sunglint(vec3 n, vec3 d, float viewCos, float sunCos, float wind) {
  if (sunCos <= 0.) return 0.;
  vec3 halfVector = normalize(solar - d);
  float slopeCos = max(.1, dot(n, halfVector));
  float c2 = slopeCos * slopeCos;
  // Cox–Munk mean square slope for an isotropic ocean, wind in m/s.
  float variance = .003 + .00512 * wind;
  float probability = exp((c2 - 1.) / (c2 * variance)) / (3.141593 * variance * c2 * c2);
  float visible = masking(viewCos, variance) * masking(sunCos, variance);
  return fresnel(dot(solar, halfVector)) * probability * visible / (4. * max(.001, viewCos));
}

vec3 atHeight(vec3 tangent, vec3 d, float impact2, float h) {
  float shell = radius + h;
  return normalize(tangent - d * sqrt(max(0., shell * shell - impact2)));
}

// Approximate the fraction of path radiance left in front of a cloud using
// the optical thickness between that layer and the camera in each channel.
vec3 foreground(vec3 light, vec3 layerT, vec3 seaT) {
  return light * clamp((1. - layerT) / max(vec3(.001), 1. - seaT), 0., 1.);
}

// The same bank shadows the sea and the air above it. At a low solar
// elevation, the shadow in the air is closer to the cloud than its image
// on the water. Keep the indirect light after each layer enters night.
vec3 seaLight(vec3 sea, vec3 foot, vec3 d, float viewCos, float sunCos,
              vec3 seaT, vec3 air, float thinShadow) {
  float day = smoothstep(-.15, .06, sunCos);
  vec3 water = vec3(.002,.005,.012) + vec3(.011,.033,.072) * day;
  if (sunCos <= -.016) return water * .79 * seaT + .87 * air;

  float shadow = texture2D(weather, weatherUV(towardSun(sea, 0., lowDeck)), .42).r;
  float shaft = texture2D(weather, weatherUV(towardSun(foot, cloudBase, lowDeck)), 1.25).r;
  float direct = (1. - .979 * smoothstep(.045, .645, shadow)) * (1. - .39 * thinShadow);
  float through = smoothstep(.10, .26, viewCos) * smoothstep(.105, .68, shaft);
  float airLight = smoothstep(-.016, .043, dot(foot, solar));
  float surfaceLight = smoothstep(0., .045, sunCos);
  float nearSea = mix(.91, .83 + .17 * direct, surfaceLight);
  float skyLight = mix(.87, nearSea - .275 * through, airLight);

  float wind = 3.8 + 8.5 * texture2D(weather, weatherUV(sea) * vec2(12., 22.)).r;
  float glint = sunglint(sea, d, viewCos, sunCos, wind);
  water *= mix(.79, .53 + .47 * direct, surfaceLight);
  water += vec3(6.6,5.9,5.2) * sunlight(sunCos, 0.) * glint * direct;
  return water * seaT + air * skyLight;
}

// Near the horizon a pixel covers a long strip of the weather map.
// Split it along the projected planet radius and filter each half.
vec2 bankDensity(vec2 uv, vec2 radial) {
  vec2 x = dFdx(uv), y = dFdy(uv);
  vec2 halfSpan = .5 * (x * radial.x + y * radial.y);
  vec2 width = y * radial.x - x * radial.y;
  return vec2(textureGrad(weather, uv - .5 * halfSpan, halfSpan, width).r,
              textureGrad(weather, uv + .5 * halfSpan, halfSpan, width).r);
}

vec3 ocean(vec3 d, vec3 tangent, float impact2, float altitude, float pixel,
           vec3 air, vec3 background) {
  vec3 sea = atHeight(tangent, d, impact2, 0.);
  vec3 low = atHeight(tangent, d, impact2, lowDeck);
  vec3 high = atHeight(tangent, d, impact2, cirrus);
  float sunCos = dot(sea, solar);
  float viewCos = max(.001, -dot(sea, d));
  vec3 seaT = transmittance(viewCos, 0.);
  vec3 upperSun = sunlight(dot(high, solar), cirrus);

  // The unlit side needs only a silhouette and the high veil.
  vec2 uv = weatherUV(low);
  vec2 radial = vec2(dFdx(altitude), dFdy(altitude));
  radial = dot(radial, radial) > .000001 ? normalize(radial) : vec2(0., 1.);
  vec2 base = bankDensity(uv, radial);
  float cloud = dot(base, vec2(.5));
  float fine = texture2D(weather, uv * vec2(4.7, 3.9) + .13, .12).r;
  float cover = smoothstep(.09, .86, cloud * (.98 + .50 * fine))
    * (1. - smoothstep(lowDeck - pixel, lowDeck + pixel, altitude));
  float height = lowDeck;
  float ambient = .888;
  vec3 bank = low;
  vec3 direct = vec3(0.);
  float thinShadow = 0.;
  vec3 foot = atHeight(tangent, d, impact2, cloudBase);
  if (sunCos > -.072) {
    // At a shallow viewing angle the ray crosses three different parts of
    // the weather field on the way down. Only dense clouds reach the crown.
    vec3 peak = atHeight(tangent, d, impact2, crown);
    vec3 mass = vec3(dot(bankDensity(weatherUV(foot), radial), vec2(.5)), cloud,
                     dot(bankDensity(weatherUV(peak), radial), vec2(.5)));
    vec3 opacity = smoothstep(vec3(.095,.21,.405), vec3(.58,.68,.82),
                              mass + .18 * (fine - .21)) * vec3(.53,.78,.94);
    vec3 heights = vec3(cloudBase, lowDeck, crown);
    opacity *= 1. - smoothstep(heights - pixel, heights + pixel, vec3(altitude));
    // Integrate front to back. Use the visible mass at each height to
    // calculate the point where light leaves the cloud toward the camera.
    opacity.x *= 1. - opacity.y;
    opacity.xy *= 1. - opacity.z;
    float dawn = smoothstep(-.072, -.025, sunCos);
    opacity = mix(vec3(0., cover, 0.), opacity, dawn);
    cover = dot(opacity, vec3(1.));
    vec3 weight = opacity / max(.001, cover);
    height = lowDeck + dot(heights - lowDeck, weight);
    bank = atHeight(tangent, d, impact2, height);

    // Compare the local slope and the next ridge toward the sun. The ray
    // rises by roughly L times the local solar elevation over distance L.
    const float nearKm = 6., farKm = 24.;
    vec2 nearUV = weatherUV(normalize(low + solar * (nearKm / radius)));
    vec2 farUV = weatherUV(normalize(low + solar * (farKm / radius)));
    vec2 nearMass = bankDensity(nearUV, radial);
    vec2 farMass = bankDensity(farUV, radial);
    vec2 relief = base - nearMass + .145 * (fine - .21);
    float incidence = dot(bank, solar);
    // The central part of the opacity profile rises about 10.7 km
    // per unit of weather density. Compare all heights in density units.
    float slope = incidence / 10.7;
    vec2 rise = max(nearMass - base - nearKm * slope, farMass - base - farKm * slope);
    vec2 clearPath = 1. - .76 * smoothstep(.005, .205, rise);
    vec2 exposure = mix(clearPath, vec2(1.), .64 * weight.z);
    vec2 face = clamp(1. + 6.05 * relief, .18, 2.8);
    thinShadow = highCloud(towardSun(low, lowDeck, cirrus));
    // Forward scattering at the sunward edge. Henyey-Greenstein with
    // g = .4, normalized at a scattering cosine of .9.
    float phase = .44 / (1.16 - .8 * dot(d, solar));
    vec2 rim = smoothstep(.045, .26, relief) * (.44 + .56 * weight.z) * phase * sqrt(phase);
    // Average reflected light after shading each half of the footprint.
    ambient = mix(.888, .59 + dot(.24 * face + .22 * exposure, vec2(.5)), dawn);
    vec3 beam = sunlight(incidence, height);
    direct = (.48 * beam * dot(face, exposure) + .47 * upperSun * dot(rim, exposure))
      * (1. - .54 * thinShadow);
  }
  vec3 surface = seaLight(sea, foot, d, viewCos, sunCos, seaT, air, thinShadow);
  vec3 color = mix(surface, background + air, smoothstep(-pixel, pixel, altitude));
  float fill = smoothstep(-.154, .046, dot(bank, solar));
  vec3 indirect = vec3(.006,.011,.021) + vec3(.09,.15,.227) * fill;
  vec3 bankT = transmittance(max(0., -dot(bank, d)), height);
  vec3 deck = (indirect * ambient + direct) * bankT + foreground(air, bankT, seaT);
  color = mix(color, deck, cover);

  vec3 highT = transmittance(max(0., -dot(high, d)), cirrus);
  vec3 ice = (indirect + 1.15 * upperSun) * highT + foreground(air, highT, seaT);
  float wisp = highCloud(high);
  float veil = .39 * wisp * wisp * (1. - smoothstep(cirrus - pixel, cirrus + pixel, altitude));
  return mix(color, ice, veil);
}
`
