import { BufferGeometry, Float32BufferAttribute } from 'three'

// One additive draw. Keep the fragments close to each optical element.
// Bounds are in half-screen heights, independent of field of view and aspect.
// Faint tails outside them contribute less than half an 8-bit display unit.
export function glareGeometry() {
  const pos = [], shape = [], tint = []
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
  // Core, streak, aperture ghosts and fringe use types 0 through 3.
  // Type, position on the optical axis, half-width, half-height, red, green, blue.
  for (const [type, center, width, height, r, g, b] of [
    [0, 1, .80, .80, 1, 1, 1],
    [1, 1, 1.85, .052, 1, 1, 1],
    [2, .56, .052, .052, .012,.036,.048],
    [2, .51, .036, .036, .046,.026,.008],
    [2, .848,.012, .012, .15,.081,.02],
    [2, .836,.031, .031, .055,.027,.014],
    [2, .790,.009, .009, .08,.069,.032],
    [2, .705,.025, .025, .03,.057,.086],
    [2,-.36, .105, .105, .016,.023,.012],
    [2,-.38, .076, .076, .012,.007,.002],
    [2,-.83, .168, .168, .012,.018,.028],
    [3,-.82, .25, .25, .012,.007,.003],
  ]) {
    for (const [x, y] of corners) {
      pos.push(x, y, type)
      shape.push(center, width, height)
      tint.push(r, g, b)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geometry.setAttribute('shape', new Float32BufferAttribute(shape, 3))
  geometry.setAttribute('tint', new Float32BufferAttribute(tint, 3))
  return geometry
}

export const glareVertex = /* glsl */ `
uniform vec2 source;
uniform float visibility, aspect;
uniform sampler2D sunMask;
uniform bool checkMask;
attribute vec3 shape, tint;
varying vec2 p;
varying float kind;
varying vec4 light;
// Each filtered sample covers four texels of the 8x8 mask. Omit the
// corners to integrate the circular solar disk in twelve taps.
float transmission() {
  if (!checkMask) return 1.;
  float sum = 0.;
  for (int i = 0; i < 4; ++i) for (int j = 0; j < 4; ++j) {
    vec2 uv = (vec2(i,j) + .5) * .25;
    if (length(uv - .5) < .5) sum += textureLod(sunMask, uv, 0.).a;
  }
  return 1. - sum / 12.;
}
void main() {
  kind = position.z;
  vec2 offset = position.xy * shape.yz;
  p = kind == 2. ? position.xy : offset;
  vec2 offscreen = max(abs(source) - vec2(aspect,1.), 0.);
  float strength = visibility * transmission() * (1. - smoothstep(.004, .46, length(offscreen)));
  if (kind >= 2.) strength *= smoothstep(.04, .6, dot(source,source));
  light = vec4(tint, strength);
  vec2 view = source * shape.x + offset;
  gl_Position = vec4(view.x / aspect, view.y, 0., 1.);
}`

// The lens response sits over foreground geometry, including the pilot's ship.
// Projected occlusion drives this pass independently of atmospheric scattering.
export const glareFragment = /* glsl */ `
varying vec2 p;
varying float kind;
varying vec4 light;

vec3 diffraction() {
  float r = length(p);
  float angle = atan(p.y, p.x + 1.e-6);
  float narrow = cos(5. * angle + .17);
  float fine = .5 + .5 * sin(37. * angle - .9) * cos(18. * angle);
  float rays = .29 * pow(abs(narrow), 10.) + .28 * fine * fine;
  rays *= .69 + .31 * sin(13. * angle + 1.) * cos(2. * angle);
  return vec3(1.,.73,.41) * (rays * exp(-10.2 * r) + .144 * exp(-6.4 * r));
}

vec3 streak() {
  if (dot(p, p) >= 1.85 * 1.85) return vec3(0.);
  vec3 glow = vec3(.39,.55,1.) * .19 * exp(-129. * abs(p.y) - 1.65 * abs(p.x));
  glow += vec3(1.,.57,.22) * .71 * exp(-349. * abs(p.y) - 3.9 * abs(p.x));
  glow += vec3(1.,.48,.13) * .23 * exp(-136. * abs(p.y) - 9. * abs(p.x));
  return glow;
}

void main() {
  vec3 color;
  if (kind < .5) color = diffraction();
  else if (kind < 1.5) color = streak();
  else if (kind < 2.5) {
    vec2 q = abs(p);
    float boundary = max(max(q.x, q.y), (q.x + q.y) * .707107);
    color = light.rgb * (1. - smoothstep(.83, 1., boundary));
  } else {
    color = light.rgb * exp(-97. * abs(length(p) - .21));
  }
  gl_FragColor = vec4(color, light.a);
}`
