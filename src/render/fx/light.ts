// iCenter / iVector / iTint share an instance record. Light effects use
// world positions and linear colors. Fracture packs the original transform.
export const attributes = /* glsl */ `
  attribute vec4 iCenter, iVector, iTint;
  attribute float iSun;
  uniform float seconds;
`

export const output = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

// Clip against the eye plane before finding the transverse axis. Without this,
// a stream crossing behind the player can expand to cover the whole frame.
const ribbon = /* glsl */ `
  varying vec3 uvLine;
  varying vec4 tint;
  void segment(vec3 tail, vec3 head, float size, float pixelFloor) {
    vec3 a = (viewMatrix * vec4(tail, 1.)).xyz;
    vec3 b = (viewMatrix * vec4(head, 1.)).xyz;
    if (max(-a.z, -b.z) < .15) {
      gl_Position = vec4(2., 2., 2., 1.);
      return;
    }
    if (a.z > -.15) a = mix(a,b,(a.z + .15) / (a.z-b.z));
    if (b.z > -.15) b = mix(b,a,(b.z + .15) / (b.z-a.z));
    vec2 axis = b.xy / -b.z - a.xy / -a.z;
    float len = length(axis);
    vec2 along = len > 1e-6 ? axis / len : vec2(1.,0.);
    uvLine.x = position.x * .5 + .5;
    vec3 center = mix(a, b, uvLine.x);
    // Measure the transverse falloff on screen even when the cutter
    // extends from right under the pilot to the opposite side of the belt.
    uvLine.yz = vec2(position.y,1.) * -center.z;
    float width = max(pixelFloor, min(size / -center.z, .016));
    // End-on sparks remain round as the projected length approaches zero.
    center.xy += -center.z * (width * position.y * vec2(-along.y,along.x)
                       + along * position.x * max(0., .45 * width - .5 * len));
    gl_Position = projectionMatrix * vec4(center, 1.);
  }
`

export const beamShader = {
  vertexShader: attributes + ribbon + /* glsl */ `
    varying vec3 wave;
    void main() {
      tint = iTint;
      bool missed = iCenter.w < 0.;
      float floorWidth = iVector.w >= 0. ? .0073 : missed ? .006 : .0093;
      segment(iCenter.xyz, iVector.xyz, abs(iCenter.w), floorWidth);
      // The instrument deck hides most of a cockpit beam's near end.
      float reach = length(iCenter.xyz - cameraPosition) < 4. ? 2.45 : 1.;
      wave = vec3(uvLine.x * length(iVector.xyz - iCenter.xyz), iVector.w,
                  missed ? (1. - (1. - uvLine.x) * reach) * uvLine.z : -1.);
      if (missed) tint.w *= .36;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 uvLine;
    varying vec3 wave;
    varying vec4 tint;
    uniform float seconds;
    void main() {
      float x = uvLine.x;
      float phase = wave.x * .86 - seconds * 56.;
      float modulation = .88 + .08 * sin(phase) + .04 * sin(phase * 2.45);
      float y = uvLine.y / uvLine.z;
      float radial = abs(y) * modulation;
      float r2 = radial * radial;
      float width = clamp(.5 * fwidth(y), .125, .28);
      float hot = exp(-1.7 * r2 / (width * width));
      float halo = .55 * exp(-14. * r2) + .24 * exp(-4.4 * r2);
      if (wave.y >= 0.) {
        // A brief flash excites the full path. The hot front bunches
        // near contact and leaves a cooler tail along the same ray.
        float delta = x - (.25 + .92*wave.y);
        float jet = exp(-delta*delta*(delta > 0. ? 128. : 21.));
        float trail = smoothstep(-.57,.0,delta)*(1.-smoothstep(.0,.11,delta));
        float flash = .085 + .48*exp(-5.*wave.y);
        float radiance = (.64*hot + .38*halo) * flash
                       + hot*(jet*1.52+.46*trail) + halo*(jet*.74+.31*trail);
        vec3 plasma = mix(tint.rgb,vec3(2.,1.89,1.66),(.23+.53*jet)*hot);
        gl_FragColor = vec4(plasma,tint.w*radiance*(1.-smoothstep(.76,1.,radial)));
        ${output}
        return;
      }
      float energy = modulation;
      // Fade a miss in screen space, before the streams converge. Otherwise
      // their additive overlap can look like a hit on a distant asteroid.
      energy *= 1. - smoothstep(.19,.84,wave.z / uvLine.z);
      vec3 plasma = mix(tint.rgb, vec3(1.7), hot * .64);
      gl_FragColor = vec4(plasma, tint.w * energy * (hot + halo) * (1.-smoothstep(.76,1.,radial)));
      ${output}
    }
  `,
}

const streakFragment = /* glsl */ `
  varying vec3 uvLine;
  varying vec4 tint;
  void main() {
    // A round luminous head with a tapered motion trail. Both ends of the
    // exposure reach zero, including grains crossing close to the camera.
    float x = uvLine.x;
    float along = (x-.68) / (x < .68 ? .68 : .32);
    float across = uvLine.y / (uvLine.z * (.46 + .54*x));
    float core = max(0.,1. - along*along - across*across);
    float glow = core * core * (1. + .43 * core * core);
    gl_FragColor = vec4(tint.rgb, tint.a * glow);
    ${output}
  }
`

export const sparkShader = {
  vertexShader: attributes + ribbon + /* glsl */ `
    void main() {
      float age = max(0., seconds - iCenter.w);
      float heat = clamp(1. - age / iVector.w, 0., 1.);
      vec3 p = iCenter.xyz + iVector.xyz * age;
      float distanceToEye = length(cameraPosition-p);
      float brightness = heat * 1.38 * smoothstep(1.5,10.,distanceToEye);
      vec3 core = iTint.b > 1. ? vec3(.73,.85,1.) : vec3(1.,.51,.21);
      tint = vec4(mix(iTint.rgb * .18, iTint.rgb + core * pow(heat,8.), heat), brightness);
      float size = min(abs(iTint.w), distanceToEye * .008);
      if (iTint.w < 0.) {
        // Sunlight catches the occasional tumbling grain after the sparks cool.
        float glint = .5 + .5*sin(dot(iVector.xyz,vec3(.82,.13,.71)) + 23.*age);
        float light = .23*heat + iSun*(.17+.91*pow(glint,4.));
        tint = vec4(iTint.rgb,brightness*light);
        segment(p - iVector.xyz * min(age + .001, .003), p, size, .0015);
      } else {
        segment(p - iVector.xyz * min(age + .003, .017), p, size, .0024);
      }
    }
  `,
  fragmentShader: streakFragment,
}

/** Place motes in repeating world space. Only the center of each cell is
 * visible, so passing through the wrap plane never teleports a bright mote. */
export const dustShader = {
  vertexShader: attributes + ribbon + /* glsl */ `
    uniform vec3 drift;
    uniform float rush;
    void main() {
      vec3 rel = mod(iCenter.xyz - cameraPosition + 64.,128.) - 64.;
      float distanceFade = smoothstep(3.,11.,length(rel)) * (1.-smoothstep(27.,64.,length(rel)));
      vec3 p = cameraPosition + rel;
      tint = vec4(iTint.rgb, iCenter.w * distanceFade * (.19 + .52 * rush));
      segment(p + drift * iVector.x, p, iTint.w, .0015);
    }
  `,
  fragmentShader: streakFragment,
}

// An optical streak and asymmetric lobes around a compact, white center.
export const flashShader = {
  vertexShader: attributes + /* glsl */ `
    varying vec2 disk;
    varying vec4 tint, profile;
    void main() {
      vec4 center = viewMatrix * vec4(iCenter.xyz, 1.);
      float r = min(iCenter.w, max(0., -center.z) * .55);
      disk = position.xy * vec2(iVector.z,1.);
      tint = vec4(iTint.rgb, iTint.w * smoothstep(.25,1.3,-center.z));
      profile = iVector;
      center.xy += disk * r;
      gl_Position = projectionMatrix * center;
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec2 disk;
    varying vec4 tint, profile;
    void main() {
      float r = length(disk);
      vec2 n = disk / max(r,.0001);
      float lobes = 1. + .24 * dot(profile.xy, n) + .18 * (n.x*n.y);
      float dist = r * lobes;
      float core = (1. - smoothstep(.024, .106, dist)) * step(0.,profile.w);
      float bloom = .88*exp(-dist * 5.) + .42*exp(-dist*16.);
      float flare = abs(profile.w) * exp(-abs(disk.y)*95. - abs(disk.x)*2.1);
      float diffraction = exp(-abs(dot(disk,vec2(.43,.903)))*48. - r*3.1)
                        + exp(-abs(dot(disk,vec2(.903,-.43)))*48. - r*3.1);
      float fade = 1.-smoothstep(.7,1.,max(abs(disk.x)/profile.z,abs(disk.y)));
      vec3 corona = mix(tint.rgb, vec3(1.7,1.45,1.15), .33 * exp(-r*4.));
      float energy = core + bloom + flare + diffraction * abs(profile.w) * .19;
      gl_FragColor = vec4(mix(corona,vec3(3.),core),tint.a * energy * fade);
      ${output}
    }
  `,
}
