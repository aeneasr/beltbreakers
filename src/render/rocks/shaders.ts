import { localLight } from './incident'
import { GRID } from './surface'
import { planetLight, stoneLight } from './photometry'

// Each face of the octahedron is a power-of-two triangular grid. Sampling
// texel centers means even the coarsest grid shares points with the finest.
export const surfaceSampling = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray terrain;

vec4 surface(vec3 p, float layer) {
  p /= dot(abs(p), vec3(1.));
  vec2 oct = p.xy;
  if (p.z < 0.) oct = (1. - abs(oct.yx)) * (step(vec2(0.), oct) * 2. - 1.);
  return textureLod(terrain, vec3(.5 + oct * (${GRID}. / ${2 * (GRID + 1)}.), layer), 0.);
}
float altitude(vec3 p, float layer) {
  return .7 + .5 * surface(p, layer).r;
}
`

const terrain = surfaceSampling + /* glsl */ `
varying vec3 point;
varying vec3 normalLocal;
varying vec3 eye;
flat varying float radius;
flat varying mat3 localFrame;
varying vec3 worldPoint;
flat varying vec3 sunLocal;
flat varying vec3 planetLocal;
flat varying vec4 rock;
flat varying vec4 lit;
flat varying vec4 shadowBody;
flat varying vec4 shadowFrame;
flat varying vec4 splitFace;
`

export const rockVertex = terrain + /* glsl */ `
uniform vec3 sunlight;
uniform vec3 planet;
attribute vec4 geology; // relief slice, heat, flags (1 hot, 2 rare, negative inert), LOD blend
attribute vec4 beam;    // cutter contact, occluder layer (-1 when clear)
attribute vec4 cleavage; // exposed face at ejection, initial heat
attribute vec4 caster;
attribute vec4 casterFrame;
attribute vec4 parents;

vec3 displace(vec2 oct) {
  vec3 dir = vec3(oct, 1. - abs(oct.x) - abs(oct.y));
  dir.xy -= sign(dir.xy) * max(0., -dir.z);
  return normalize(dir) * altitude(dir, geology.x);
}

void main() {
  vec3 p = displace(position.xy);
  if (geology.w > 0.) {
    // As the asteroid recedes, odd vertices slide to the coarser triangle
    // edge. The next mesh has exactly the same outline at the switch.
    p = mix(p, (displace(parents.xy) + displace(parents.zw)) * .5, geology.w);
  }
  vec3 dir = normalize(p);
  vec3 tangent = normalize(cross(dir, abs(dir.z) < .96 ? vec3(0,0,1) : vec3(0,1,0)));
  vec3 bitangent = cross(dir,tangent);
  float e = .016;
  float x = altitude(dir + tangent * e, geology.x) - altitude(dir - tangent * e, geology.x);
  float y = altitude(dir + bitangent * e, geology.x) - altitude(dir - bitangent * e, geology.x);
  normalLocal = normalize(dir * (2. * e * length(p)) - tangent * x - bitangent * y);
  radius = length(instanceMatrix[0].xyz);
  mat3 toLocal = transpose(mat3(instanceMatrix)) / radius;
  sunLocal = toLocal * sunlight;
  planetLocal = toLocal * planet;
  lit = beam;
  shadowBody = caster;
  shadowFrame = casterFrame;
  splitFace = cleavage;
  // The 64-cell surface is the first with fine grains and slope detail.
  // Introduce them as its vertices move away from their parent edges.
  rock = vec4(geology.xyz, position.z == 2./64. ? 1. - geology.w : 1.);
  point = p;
  // The unplayable outer ring includes flat shards from a larger breakup.
  vec3 shape = geology.z == -1. ? vec3(1.,.51 + .49*fract(geology.x*.71),.93) : vec3(1.);
  vec3 body = p * shape;
  #ifdef SETTLING
    // A cold splinter has two sloping faces. Cut them at the vertices
    // so the narrow end stays visible when the splinter tumbles.
    if (geology.z == -5.) {
      body.y = clamp(p.y, -.54+.27*p.x-.15*p.z, .54-.32*p.x+.13*p.z) * beam.x;
      body.z *= .65 + .27 * fract(geology.x * .61);
    }
  #endif
  vec4 world = instanceMatrix * vec4(body,1.);
  localFrame = toLocal;
  worldPoint = world.xyz;
  eye = toLocal * (cameraPosition - world.xyz);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

export const projectStone = /* glsl */ `
// Both scans store tangent normals in RG and diffuse response in B.
// The three local projections move with the tumbling asteroid.
vec4 projectStone(sampler2D scan, vec3 p, vec3 w, vec2 bias) {
  vec3 a = texture(scan,p.zy).rgb;
  vec3 b = texture(scan,p.xz).rgb;
  vec3 c = texture(scan,p.xy).rgb;
  vec3 grad = vec3(
    dot(vec2(b.x,c.x)-bias.xx, w.yz),
    dot(vec2(a.y,c.y)-bias.yy, w.xz),
    dot(vec2(a.x-bias.x,b.y-bias.y), w.xy));
  return vec4(grad * 2., dot(vec3(a.b,b.b,c.b), w));
}
`

export const rockFragment = terrain + projectStone + stoneLight + planetLight + localLight + /* glsl */ `
uniform sampler2D slate;
uniform sampler2D regolith;
uniform float planetCos;

vec3 toBlocker(vec3 d) {
  return d + 2. * cross(shadowFrame.xyz, cross(shadowFrame.xyz,d) + shadowFrame.w*d);
}

// Project the moving silhouette of the asteroid between this point and
// the star. The width of the penumbra grows with distance to the blocker.
float transmission(vec3 p, vec3 l) {
  if (lit.w < 0.) return 1.;
  vec3 ray = p - shadowBody.xyz;
  float depth = -dot(l,ray);
  vec3 lateral = ray + depth*l;
  float d = length(lateral);
  float r = shadowBody.w;
  float penumbra = max(.004, .00465*depth);
  if (d < .70*r - penumbra) return 0.;
  if (d > 1.15*r + penumbra) return 1.;
  if (d > .0001) {
    vec3 dir = toBlocker(lateral/d);
    vec3 rim = .31 * toBlocker(l);
    float h = altitude(dir,lit.w);
    h = max(h,.955 * max(altitude(dir-rim,lit.w),altitude(dir+rim,lit.w)));
    r *= h;
  }
  return smoothstep(r-penumbra,r+penumbra,d);
}

float visibility(vec3 p, vec3 l, float incidence, float daylight, float spread) {
  float litFraction = smoothstep(-.48,-.10,incidence);
  if (rock.z == -1.) return litFraction;
  litFraction *= transmission(p,l);
  if (litFraction <= 0.) return 0.;
  // The grazing ray can hit the far wall of a crater. Steeper rays clear
  // the ground sooner, so spend the same probes on the foot of the ledge.
  #ifdef CLOSE
    float reach = mix(.018,.010,daylight);
    const int steps = 9;
  #else
    float reach = mix(.059,.030,daylight);
    const int steps = 5;
  #endif
  vec2 bias = mix(vec2(.0022,.003),vec2(.00032,.00075),daylight);
  for (int i = 0; i < steps; i++) {
    vec3 q = p + reach * l;
    float clearance = length(q) - altitude(q, rock.x) + bias.x + bias.y*reach;
    float penumbra = spread + .00465 * reach;
    float shadow = smoothstep(-penumbra,penumbra,clearance);
    #ifdef CLOSE
      // The middle five probes overlap the coarse march.
      if (i < 2 || i > 6) shadow = mix(1.,shadow,rock.w);
    #endif
    litFraction = min(litFraction,shadow);
    reach *= 1.74;
  }
  return litFraction;
}

// Screen the extended planet with the highest slope along a ray to its
// bright crescent. Close ledges screen more of that disc than distant rims.
float horizon(vec3 q, vec3 direction) {
  float limit = 1.;
  float s = .049;
  for (int i = 0; i < 3; i++) {
    vec3 probe = q + direction * s;
    limit = min(limit,(length(probe) - altitude(probe, rock.x)) / s);
    s *= 3.;
  }
  return smoothstep(-.72,.44,limit);
}

void main() {
  vec3 smoothN = normalize(normalLocal);
  vec3 radial = normalize(point);
  vec3 v = normalize(eye);
  vec3 l = sunLocal;
  float incidence = dot(radial,l);
  #ifdef SETTLING
    float daylight = smoothstep(0.,.28,incidence);
  #else
    float daylight = step(0.,rock.z) * smoothstep(0.,.28,incidence);
  #endif
  float pixel = max(length(dFdx(radial)),length(dFdy(radial)));
  float resolved = 1. - smoothstep(.007,.031,pixel);
  vec4 profile = surface(radial,rock.x);
  vec3 q = radial * (.7 + .5 * profile.r);
  vec3 w = pow(abs(smoothN),vec3(4.));
  w /= dot(w,vec3(1.));
  float tilt = fract(rock.x * .7863);
  vec3 p = q + vec3(.47,.13,.61) * rock.x;
  vec4 bed = projectStone(slate,p*(.91 + .48 * tilt),w,vec2(.512,.499));
  vec4 dust = projectStone(regolith,p*(2.45 + 1.72 * tilt),w,vec2(.556,.582));

  // Broken faces of bedrock interrupt the smaller grit. Use a much longer
  // wavelength for strata, keeping all three projections fixed in the rock.
  vec3 weight = radial * radial;
  vec4 strata = projectStone(slate,p*.157,weight,vec2(.512,.499));
  float bands = clamp(4.1*(strata.w-.497),-.65,.65);
  float rubble = smoothstep(.20, .84, profile.b + (dust.w-.41)*.53 - .19*bands);
  // On gentle banks the thickest deposits bury the gravel. Retain the
  // fine grain on top. Bare outcrops and steep cuts still show the full scan.
  float silt = smoothstep(.56,.90,profile.b) * smoothstep(.70,.93,profile.g)
    * smoothstep(.73,.97,dot(smoothN,radial));
  vec3 gradient = mix(bed.xyz * 2.19, dust.xyz * 1.43, rubble * .91);
  gradient *= 1. - .82*silt;
  gradient += strata.xyz * (.54 - .35*rubble);
  #ifdef CLOSE
    vec4 grain = projectStone(regolith,p*14.23,w,vec2(.556,.582));
    gradient += grain.xyz * (.74 * rock.w);
    dust.w *= mix(1.,.73 + .67 * grain.w,rock.w);
    bed.w *= mix(1.,.83 + .42 * grain.w,rock.w);
  #endif
  vec3 variation = fwidth(normalize(smoothN + gradient));
  vec3 face = normalize(cross(dFdx(point),dFdy(point)));
  vec3 n = normalize(mix(smoothN,face,.31));
  #ifdef CLOSE
    vec3 cliff = cross(dFdx(q),dFdy(q));
    cliff *= inversesqrt(max(dot(cliff,cliff),1.e-19));
    n = normalize(mix(n,cliff,.61 * resolved * rock.w));
  #endif
  vec3 ground = n;
  n = normalize(n + gradient - n * dot(gradient,n));

  float spread = .00105 + min(.0035,.088*pixel);
  float litSun = visibility(q,l,incidence,daylight,spread);
  float relief = mix(2.*bed.w,2.32*dust.w,rubble);
  relief = mix(relief,.89 + .42*(bed.w-.49) + .21*(dust.w-.41),silt);
  float grains = clamp(dust.w-.403,-.22,.25) * (.58+.40*rubble) * (1.-.85*silt);
  float stratum = clamp(.97 + .57*bands,.53,1.42);
  float reflectance = min(2.42,relief * (.14 + relief * .86) * (1. + grains));
  vec3 mineral = mix(vec3(.045,.048,.052),vec3(.070,.063,.056),tilt);
  vec3 albedo = mineral * stratum * reflectance;

  // A signed distance map fixes the deep faults to the sculpt. Color only
  // exposed deposits. An angular lobe catches light along fractured flakes.
  float rare = step(1.5,rock.z);
  float bonus = max(0.,rock.z - 2.*rare);
  float offset = profile.a-.5 + .043*(bed.w-.49) + .054*(dust.w-.4) + .029*bands;
  float d = abs(offset);
  float aa = clamp(fwidth(offset)*.44,.002,.077);
  float seam = (.012 + .011 * bonus) * (1. - .62*bands);
  float pockets = smoothstep(.14,.66,.97 - .72*profile.b - .39*profile.g
    + 1.35*(dust.w-.403) + .95*(.497-bed.w) - .81*bands);
  float fracture = 1. - smoothstep(seam-aa,seam+aa,d);
  float deposit = fracture * pockets * step(0.,rock.z);
  float chip = smoothstep(.12,.43,dust.w*bed.w);
  float exposed = deposit * (.31 + .69*chip);
  // A new fragment shows pale unweathered planes under the crust. Its
  // hot inner edges fade while the pieces move away from one another.
  #ifdef SETTLING
    float fresh = rock.z == -5. ? lit.z : 0.;
    if (rock.z == -5.) {
      vec3 facet = cross(dFdx(worldPoint),dFdy(worldPoint));
      facet *= inversesqrt(max(dot(facet,facet),1.e-19));
      n = normalize(mix(n, localFrame * facet, .78));
      litSun = transmission(point,l);
    }
  #else
    float fresh = smoothstep(.08,.63,dot(radial,splitFace.xyz) +
      (.38*bands + .23*(.5-profile.b))*dot(splitFace.xyz,splitFace.xyz));
  #endif
  albedo = mix(albedo,vec3(.114,.112,.105)*reflectance,fresh*.82);

  // Cobalt inclusions follow the sculpted faults. A secondary seam
  // branches into glassy grains and dies out in the loose overburden.
  float crystal = 0.;
  float scatter = 0.;
  float farOre = 0.;
  if (rare > 0.) {
    farOre = smoothstep(3.,10.,length(eye)/radius);
    float width = .016 + .015*chip + .009*(1. - resolved) + .009*fresh + .008*farOre;
    float spine = 1. - smoothstep(width-aa,width+aa,d);
    float branch = abs(offset + .16*bands - .065 + .15*(bed.w-dust.w));
    float leaf = 1. - smoothstep(.011-aa,.011+aa,branch);
    float flecks = smoothstep(.22,.74,.36 - .52*bands + .37*chip + .36*pockets);
    crystal = max(spine*(.32 + .68*flecks),leaf*(.22+.61*chip)*pockets);
    scatter = exp2((-17.+6.*farOre)*d)*(.36 + .64*flecks);
    // Preserve some separate gold-bearing pockets in a hot zone.
    float gold = bonus * smoothstep(.21,.52,bands + .46*(dust.w-.41));
    crystal *= 1. - gold;
    exposed *= gold;
    albedo = mix(albedo,vec3(.028,.074,.21)*(.51 + relief),crystal);
  }
  float ore = min(1.,exposed * (.57 + .86*bonus));
  albedo = mix(albedo,vec3(.175,.103,.043)*(.38 + .93*relief),ore);

  float roughness = mix(.87,.53,smoothstep(.35,1.68,reflectance));
  roughness = mix(roughness,.305,max(ore,crystal));
  float a2 = roughness * roughness;
  roughness = sqrt(sqrt(min(1.,a2*a2 + .082 * dot(variation,variation))));
  float nl = max(0.,dot(n,l));
  float cavity = profile.g * profile.g;
  #ifdef SETTLING
    // An exposed flake catches more planetary light than sheltered
    // regolith. The intact chip still blocks sunlight from below it.
    cavity = mix(cavity,1.,.61*fresh);
  #endif
  float cavity3 = cavity * profile.g;
  float occlusion = .045 + .955 * mix(cavity3,cavity,daylight);
  vec3 color = stoneLight(n,l,v,albedo,roughness,ore) * litSun * occlusion;
  vec3 vein = dFdx(q)*dFdy(offset) - dFdy(q)*dFdx(offset);
  vein *= inversesqrt(max(1.e-18,dot(vein,vein)));
  vec3 h = (l+v) * inversesqrt(max(.00001,dot(l+v,l+v)));
  float ht = dot(h,vein);
  float sparkle = exp2(14.*(clamp(dot(h,n),0.,1.)-1.) - 58.*ht*ht);
  color += vec3(1.,.61,.26) * (1.7 * sparkle * ore * litSun * nl * cavity);

  // The planet supplies the broad cool source. Its bright crescent casts
  // a soft directional shadow under ledges. Black space gives no edge light.
  vec3 crescent = normalize(planetLocal+.56*l);
  float disk = planetLight(dot(n,planetLocal),planetCos);
  float day = planetLight(dot(n,crescent),.805);
  float sky = rock.z == -1. ? 1. : horizon(q,normalize(crescent+.32*ground));
  float access = mix(.50,1.,sky) * mix(cavity,cavity3,daylight);
  vec3 fill = vec3(.226,.270,.322) * mix(cavity,cavity3,daylight);
  fill += (vec3(.64,.89,1.14)*disk + vec3(.53,.61,.66)*day) * access;
  color += albedo * fill;
  float reflection = planetLight(dot(reflect(-v,n),planetLocal),planetCos);
  vec3 alloy = mix(vec3(.022,.032,.047),vec3(.265,.157,.058),ore);
  color += alloy * (reflection * access * (1.25 - roughness));

  #ifdef SETTLING
    // The settling pass uses beam.xyz for phase, opacity and coverage.
    // On cold flakes (-5) these are thickness, opacity and fresh stone.
    // It uses cleavage for a clear sight line to the target behind it.
    // Nearby emitters can touch the motes, but a shot that passes through
    // must not look like a bright impact on a non-solid body.
    color += min(vec3(.14), illuminate(q,n,v,albedo,0.,cavity));
    float phase = lit.x;
    float alpha;
    if (rock.z == -3.) {
      // Break broad areas of stone into islands. Large hollows stay
      // between the leading plates, even on a delayed return.
      vec3 joint = sin(q*vec3(7.7,9.3,6.1) + .57*q.yzx + .41*bands + rock.x);
      float ridges = dot(joint, joint.zxy)*.129;
      float island = .23*profile.g - .10*profile.b + .21*profile.r + .25*d
        + ridges - .106*bands;
      float finish = lit.z;
      float edge = min(island-(.92-.55*phase-.194*finish),d-(.22-.12*phase-.061*finish));
      float softness = clamp(.62*fwidth(edge),.005,.047-.018*finish);
      alpha = smoothstep(-softness,softness,edge)*smoothstep(.12,.48,phase);
      // As the loose blocks settle, the lips meet and occlude less of
      // the returning face. Match the live albedo before the final frame.
      color *= mix(.53 + .47*smoothstep(-.02,.105,edge),1.,smoothstep(.70,1.,finish));
    } else {
      alpha = .94;
    }
    if (splitFace.w>0.) {
      vec3 ray = normalize(worldPoint-cameraPosition);
      float range = distance(ray,splitFace.xyz)/splitFace.w;
      alpha *= smoothstep(.75,1.3,range);
    }
    gl_FragColor = vec4(color,alpha*lit.y);
  #else
  if (rock.z >= 0.) {
    color += illuminate(q,n,v,albedo,max(ore,crystal),cavity);
    // At range the filtered signal covers only a few pixels. Preserve a
    // warm trace in the active pockets without outlining the whole body.
    float amber = bonus * exposed * (.34 + .22*(1. - resolved));
    color += vec3(1.,.439,.099) * amber * (.53 + .85*cavity);
    if (rare > 0.) {
      float glow = crystal * (.27 + .44*chip + .20*(1. - resolved));
      float facets = .63*sparkle*litSun*nl + .24*reflection*access;
      float glint = crystal * (facets + .41*smoothstep(.55,.95,chip));
      color += vec3(.026,.12,1.) * (glow + .075*scatter*relief) * (.44 + .86*cavity);
      color += vec3(.145,.405,1.9) * (glint * cavity);
      // When single grains fall below pixel size their radiance survives
      // in clumps on the same fault and leaks onto immediately adjacent grit.
      float glints = smoothstep(.14,.49,.18 + .27*pockets - .44*bands +
        .85*(dust.w-.42) + .54*(bed.w-.49));
      vec3 silver = mix(vec3(.086,.27,1.12),vec3(.48,.82,1.72),glints*glints);
      color += farOre * (silver * crystal * (.30 + .54*glints + .43*facets)
        + vec3(.013,.051,.23) * scatter * relief) * (.35 + .82*cavity);
    }
    if (splitFace.w > 0.) {
      vec3 cooling = mix(vec3(1.,.215,.041),vec3(.145,.405,1.9),rare);
      color += cooling * (splitFace.w * fresh * (.086*reflectance + .68*fracture) * cavity);
    }

    // Heat conducts through the immediate fracture. Use metres from the
    // actual triangle hit so a large asteroid does not light up all at once.
    vec3 contact = (point-lit.xyz) * radius;
    float r2 = dot(contact,contact);
    if (rock.y > 0. && r2 < 100.) {
      float power = rock.y;
      float core = power / (1. + 2.4*r2);
      float heat = power * (1. - r2*.01) / (1. + .60*r2);
      vec3 molten = mix(vec3(1.,.131,.015),vec3(1.,.72,.39),min(1.,core));
      if (rare > 0.) molten = mix(vec3(.145,.405,1.9),vec3(.45,.69,1.85),min(1.,core));
      float crust = (.11 + .89*reflectance) * (.23 + .77*cavity);
      color += molten * ((3.1*core*core + .56*heat)*crust + 1.29*heat*fracture);
    }
  } else if (rock.z == -1.) {
    color = mix(color,vec3(.008,.015,.029),.13) * .79;
  }
  gl_FragColor = vec4(color,1.);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`
