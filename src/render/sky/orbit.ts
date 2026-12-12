import { airGLSL } from './atmosphere'
import { weatherGLSL } from './weather'

export const spaceVertex = /* glsl */ `
varying vec3 ray;
void main() {
  vec2 slope = (position.xy + projectionMatrix[2].xy) /
      vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  ray = vec3(slope, -1.) * mat3(viewMatrix);
  gl_Position = vec4(position.xy, 1., 1.);
}`

export const spaceFragment = /* glsl */ `
varying vec3 ray;
uniform vec3 solar, planet, moon;
uniform float time, visibility, aperture, cosPlanet, cosMoon, night;
uniform sampler2D galaxy, weather, lunar;

// Analytic derivatives avoid a low-resolution seam where longitude wraps.
vec2 angularGradient(vec3 g, vec3 delta) {
  float radius2 = max(.000001, dot(g.xz, g.xz));
  float longitude = (g.z * delta.x - g.x * delta.z) / radius2;
  return vec2(longitude * .15915494, delta.y * inversesqrt(radius2) * .31830989);
}

vec3 milkyWay(vec3 d) {
  vec3 up = normalize(vec3(-.4, 1., .19));
  vec3 center = normalize(vec3(.20, .27, -1.));
  vec3 across = normalize(cross(center, up));
  vec3 g = vec3(dot(d, across), dot(d, up), dot(d, cross(up, across)));
  vec2 uv = vec2(atan(g.x, g.z) * .15915494, asin(clamp(g.y, -1., 1.)) * .31830989) + .5;
  vec3 light = textureGrad(galaxy, uv, angularGradient(g, dFdx(g)), angularGradient(g, dFdy(g))).rgb;
  vec3 power = light * light;
  power *= power * light;
  float dust = max(.0, light.r - light.b);
  vec3 band = power * vec3(.052, .143, .305);
  band += vec3(.086, .022, .004) * power.r * smoothstep(.075, .27, dust);
  float core = smoothstep(.44, .82, light.g);
  float metering = mix(.42, 1.16, night) * (1. - .74 * smoothstep(.83, .99, dot(d, solar)));
  return vec3(.0026, .0036, .0064) + band * mix(.31, 1.07, core) * metering;
}

${airGLSL}
${weatherGLSL}

vec3 lunarSurface(vec3 n) {
  vec2 uv = vec2(atan(n.x, -n.z) * .15915494 + .82, asin(n.y) * .31830989 + .5);
  vec3 regolith = texture2D(lunar, uv).rgb;
  vec3 average = texture2D(lunar, uv, 2.).rgb;
  float relief = clamp(1. + 2.5 * (regolith.r - average.r), .45, 1.35);
  float incidence = max(0., dot(n, solar));
  vec3 day = vec3(.71, .58, .48) * pow(incidence, .64) * relief;
  vec3 planetshine = vec3(.018, .033, .059) * (.4 + .6 * max(0., dot(n, planet)));
  return vec3(.004, .006, .012) + regolith * regolith * (day + planetshine);
}

void main() {
  vec3 d = normalize(ray);
  float center = dot(d, planet);
  float observer = radius * inversesqrt(1. - cosPlanet * cosPlanet);
  vec3 tangent = (d * center - planet) * observer;
  float impact2 = dot(tangent, tangent);
  float altitude = sqrt(impact2) - radius;
  float satellite = dot(d, moon);
  float pixel = max(.001, .5 * fwidth(altitude));
  float moonPixel = max(1e-6, fwidth(satellite));
  vec3 color = milkyWay(d);

  if (satellite > cosMoon - moonPixel) {
    float chord = sqrt(max(0., satellite * satellite - cosMoon * cosMoon));
    vec3 n = normalize(d * (satellite - chord) - moon);
    color = mix(color, lunarSurface(n), smoothstep(cosMoon - moonPixel, cosMoon + moonPixel, satellite));
  }
  if (center > 0. && altitude < airHeight) {
    float phase = dot(planet, solar);
    float azimuthCos = (dot(d, solar) - center * phase)
      * inversesqrt(max(1.e-7, (1. - center * center) * (1. - phase * phase)));
    float groundCos = sqrt(max(0., 1. - impact2 / (radius * radius)));
    vec4 path = scattering(altitude, groundCos, azimuthCos);
    vec3 air = path.rgb * vec3(7.25, 14.4, 18.1);
    // Faint indirect light still reaches the atmosphere in shadow.
    air += vec3(.006,.014,.028) * (1. - path.a);
    if (night > .01) {
      float visibleHalf = .5 + .5 * smoothstep(-pixel, pixel, altitude);
      air += airglow(impact2, pixel) * (night * visibleHalf);
    }
    color *= path.a;
    float transmittedRed = color.r;
    if (altitude < cirrus + pixel) {
      color = ocean(d, tangent, impact2, altitude, pixel, air, color);
    } else {
      color += air;
    }
    // Broaden the green response of the three spectral samples. Long paths
    // through ozone otherwise give neutral clouds a magenta cast.
    color.g += .145 * max(0., color.r - transmittedRed);
  }

  float angle = length(d - solar);
  float disc = 1. - smoothstep(.005, .0075, angle);
  float glow = .00055 / (.000081 + angle * angle);
  color += vec3(1., .691, .398) * (disc * 8. + glow * visibility * mix(.15, 1., aperture));
  gl_FragColor = vec4(color, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export const starVertex = /* glsl */ `
attribute vec3 params;
uniform float pixelRatio, night;
varying vec2 star;
void main() {
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  gl_Position = p.xyww;
  // Keep the Gaussian broad enough to sample during a turn. Conserve total
  // energy when its projected diameter falls below the pixel filter width.
  float size = params.y * pixelRatio * 6.;
  gl_PointSize = max(size, 6.35);
  star = params.xz;
  float exposure = mix(.29 + .16 * star.x * star.x, 1.08, night);
  star.x *= exposure * size * size / (gl_PointSize * gl_PointSize);
}`

export const starFragment = /* glsl */ `
varying vec2 star;
void main() {
  vec2 q = gl_PointCoord - .5;
  float r = dot(q,q);
  float falloff = exp(-80. * r) + exp(-19. * r) * .19 * star.x;
  vec3 color = mix(vec3(.54,.75,1.), vec3(1.,.72,.47), smoothstep(.42,.88,star.y));
  gl_FragColor = vec4(color, star.x * falloff);
  #include <colorspace_fragment>
}`
