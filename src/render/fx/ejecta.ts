import { incident } from './incident'
import { attributes, output } from './light'
import { cooldown, mineral } from './mineral'

const particles = attributes + /* glsl */ `
  varying vec3 tint;
  varying float age, seed;
  vec3 ballistic() {
    float t = max(0., seconds - iCenter.w);
    age = clamp(t / iVector.w, 0., 1.);
    seed = fract(dot(iVector.xyz,vec3(.817,.233,.448)));
    tint = iTint.rgb;
    return iCenter.xyz + t * iVector.xyz;
  }
`

const volume = /* glsl */ `
  uniform highp sampler3D grain;
  float noise3(vec3 p) { return texture(grain,p/32.).r; }
`

// The material travels along its launch vector. Screen-space corners
// supply a proxy only. Three samples along the eye ray integrate heated
// powder in world coordinates, even when the pilot banks during the cut.
const cloud = incident + /* glsl */ `
  varying vec3 plane;
  flat varying vec3 scatter, depth, jet;
  flat varying float visibility, powder;
`
export const cloudShader = {
  vertexShader: particles + cloud + /* glsl */ `
    uniform vec3 sunlight;
    void main() {
      vec3 center = ballistic();
      float phase = max(dot(normalize(center-cameraPosition),sunlight),0.);
      scatter = vec3(.005,.007,.011) + vec3(.27,.24,.21) * iSun * (.29 + pow(phase,6.));
      powder = step(0.,iTint.w);
      if (powder > .5 && age >= .65) {
        gl_Position = vec4(2.,2.,2.,1.);
        return;
      }
      float r = abs(iTint.w) * (.24 + .76 * age);
      vec4 view = viewMatrix * vec4(center, 1.);
      visibility = smoothstep(.22, 1.65, -view.z / r);
      jet = normalize(iVector.xyz);
      depth = vec3(0.,0.,1.) * mat3(viewMatrix);
      plane = vec3(position.xy,0.) * mat3(viewMatrix);
      toSource = source.xyz - center - r*plane;
      view.xy += position.xy * min(r, max(0.,-view.z) * .75);
      gl_Position = projectionMatrix * view;
    }
  `,
  fragmentShader: volume + cloud + /* glsl */ `
    varying vec3 tint;
    varying float age, seed;
    void main() {
      float rr = dot(plane,plane);
      if (rr >= 1.) discard;
      // The plume expands faster along the jet than across it.
      float speed = dot(plane,jet);
      float chord = sqrt(1.-rr);
      vec3 p = (plane - .37*speed*jet)*3.1 + jet*(.77*age) + seed * 29.;
      vec3 dz = depth*(.92*chord);
      float mass = .34*noise3(p) + .21*(noise3(p+dz)+noise3(p-dz));
      mass += .17*noise3(p*3.23) + .07*noise3(p*9.41);
      float density = smoothstep(.01,.56,mass - .71*rr + .24*speed*speed - .09) * chord;
      float heat = max(0.,1.-age*1.35);
      float glow = heat*heat*heat * smoothstep(.29,.7,mass) * (1.-rr);
      // Scatter the same finite flash that reaches the surrounding metal.
      float d2 = dot(toSource,toSource);
      float soft = max(.25,.055*source.w);
      float dim = max(0.,1. - d2/max(.001,source.w*source.w));
      vec3 energy = flux * (dim*dim/(d2+soft*soft));
      vec3 ash = (scatter + energy/(46.+4.*energy)) * (.36+mass);
      vec3 color = ash + tint * (glow * 1.38 + heat * .067) + vec3(3.2,2.4,1.9) * glow*glow;
      if (powder > .5) {
        vec3 fine = p * 15.;
        float footprint = max(length(dFdx(fine)), length(dFdy(fine)));
        float grains = (noise3(fine)-.5) * (1.-smoothstep(.32,1.1,footprint));
        float expansion = 1. - smoothstep(.09,.65,age);
        density *= (.73 + .36*grains) * expansion;
        vec3 core = tint.b > tint.r ? vec3(1.44,2.1,2.75) : vec3(2.64,1.87,1.24);
        color = ash * vec3(1.19,1.04,.89) + tint * (glow*.68 + .048*heat) + core * glow*glow;
      }
      gl_FragColor = vec4(color, density * visibility * (1.-age) * .68);
      ${output}
    }
  `,
}

/** Positive size yields a split slab. Negative size yields torn plating.
 * Rotate the lights into the stone frame so the scans never slide. */
const fragment = volume + /* glsl */ `
  varying vec3 localPos, eye;
  flat varying vec3 sunLocal, planetLocal, inward;
  varying float metal, transmission, fresh;
`
export const fragmentShader = {
  vertexShader: particles + fragment + cooldown + incident + /* glsl */ `
    attribute vec4 sector, pigment;
    uniform vec3 sunlight, planet;
    mat3 spin(float a, float b) {
      float c = cos(a), s = sin(a), h = cos(b), k = sin(b);
      return mat3(c*h,s,c*k, -s*h,c,-s*k, -k,0.,h);
    }
    void main() {
      vec3 p = ballistic();
      transmission = iSun;
      metal = step(iTint.w,0.);
      fresh = 0.;
      float radius = abs(iTint.w);
      if (metal > .5) {
        float erode = .67 * noise3(position*1.7 + seed*15.)
                    + .33 * noise3(position*4.3 + seed*21.);
        localPos = position * (.47 + .96 * erode);
        localPos.y = min(localPos.y,.38 + .29 * seed);
        localPos.yz *= vec2(.073,.51+.49*fract(seed*71.));
      } else {
        int kind = int(floor(seed*4.));
        vec3 excess = tint.b > tint.r ? vec3(.05,.13,.21) : vec3(.12,.068,.011);
        tint = coolFault(tint + excess,seconds-iCenter.w,seed);
        fresh = pigment[kind];
        localPos = position * sector[kind];
        localPos.yz *= vec2(.87+.22*fract(seed*37.),.91+.18*fract(seed*71.));
        // A little erosion at chipped corners keeps splinters from sharing
        // exactly the same profile when several tumble past together.
        localPos *= .92 + .16 * noise3(localPos*4.8 + seed*31.);
      }
      float angular = age * (metal>.5 ? 1. : mix(1.48,.46,smoothstep(.15,4.7,radius)));
      mat3 rot = spin(19.*seed+angular*(2.+5.*seed),6.*seed-angular*(1.+6.*fract(seed*13.)));
      float scale = radius * (1.-smoothstep(.59,1.,age));
      scale *= smoothstep(.74, 2.7, length(cameraPosition-p) / radius);
      vec3 world = p + rot * localPos * scale;
      sunLocal = sunlight * rot;
      planetLocal = planet * rot;
      inward = -normalize(iVector.xyz) * rot;
      eye = (cameraPosition-world) * rot;
      toSource = (source.xyz-world) * rot;
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    }
  `,
  fragmentShader: fragment + mineral + /* glsl */ `
    varying vec3 tint;
    varying float age, seed;
    void main() {
      vec3 n = normalize(cross(dFdx(localPos),dFdy(localPos)));
      vec3 v = normalize(eye);
      float face = max(0.,dot(n,inward));
      float hot = max(0.,1.-1.7*age);
      float rock = noise3(localPos * 2.45 + seed * 16.);
      vec3 color;
      if (metal > .5) {
        float grit = noise3(localPos * 10.1);
        vec3 paint = mix(vec3(.09,.10,.12), vec3(.66,.62,.56), step(.55,seed));
        float sun = max(dot(sunLocal, n), 0.);
        float phase = planetLight(dot(n,planetLocal),planetCos);
        vec3 ambient = vec3(.038,.046,.062) + vec3(.19,.24,.31) * phase;
        color = paint * (grit+.29) * (ambient + vec3(1.57,1.39,1.25)*sun*transmission);
        vec3 halfVector = normalize(sunLocal + v);
        color += vec3(1.,.89,.8) * pow(max(dot(n,halfVector),0.),21.) * .57 * transmission;
        color += incidentLight(n,v,paint*(grit+.29),.067);
        color += tint * hot*hot * (.08 + grit) * (.61*face + .085);
      } else {
        vec3 p = localPos * (.34+.21*seed) + vec3(.43,.13,.61) * (seed*16.);
        float crust = smoothstep(.06,.91,fresh + .43*(rock-.5));
        float cavity = .28+.72*smoothstep(.16,.71,rock);
        vec3 scans;
        color = mineralLight(p,n,v,sunLocal,planetLocal,transmission,
                             seed,crust,.61,cavity,scans);
        // A step fracture runs across the slab. A narrower branch
        // leaves that cut and ends within the face.
        float slip = fract(seed*37.41);
        vec3 plane = normalize(vec3(1.-2.*slip,.58-seed,-.43));
        float grit = noise3(localPos*7.7+seed*3.2);
        float stress = .34*(rock-.5) + .088*(grit-.5) + .044*(scans.y-scans.x);
        float fault = dot(localPos,plane) + stress + .29*(seed-.5);
        float branch = dot(localPos,plane.zxy) + .41*(slip-.5) - .78*stress;
        float reach = .11 + .42*fract(seed*53.);
        float taper = (1.-smoothstep(.0,reach,abs(fault))) * smoothstep(.18,.61,slip);
        float d = min(abs(fault),1.6*abs(branch) + .39*max(0.,-fault));
        float width = .004 + .009*smoothstep(.23,.66,scans.x) + .005*crust;
        if (d < abs(fault)) width *= taper;
        float aa = clamp(.4*fwidth(d),.0015,.055);
        float vein = (1.-smoothstep(width-aa,width+aa,d)) * min(1.,width/aa);
        float pockets = smoothstep(.27,.75,scans.y * (.79+crust));
        color *= .48 + .52*smoothstep(width*.33,width+.025,d);
        color += tint * (hot*hot * vein * (.37+.93*pockets) + pow(hot,6.) * face * pockets * .31);
      }
      gl_FragColor = vec4(color, 1.);
      ${output}
    }
  `,
}
