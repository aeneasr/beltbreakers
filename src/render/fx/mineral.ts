import { planetLight, stoneLight } from '../rocks/photometry'
import { projectStone } from '../rocks/shaders'
import { reflected } from './incident'

// Released veins cool on a common clock, even on stones which
// tumble for several seconds. The surface lighting remains independent.
export const cooldown = /* glsl */ `
  vec3 coolFault(vec3 color, float elapsed, float seed) {
    float ember = smoothstep(.308, .49+.036*seed, elapsed);
    float fade = smoothstep(.4, .628+.079*seed, elapsed);
    vec3 fading = color.b > color.r ? vec3(.013,.044,.34) : vec3(.68*color.r,.053,.006);
    return mix(color, fading, ember) * (1.-.56*fade);
  }
`

/** Surface shared by the cracked shell and the smaller pieces. Fresh
 * cleavage reflects more of the cool planetary light than the old rind. */
export const mineral = projectStone + stoneLight + planetLight + reflected + /* glsl */ `
  uniform sampler2D slate, regolith;
  uniform float planetCos;
  vec3 mineralLight(vec3 p, vec3 face, vec3 v, vec3 l, vec3 bounce, float transmission,
                    float tilt, float fresh, float cover, float cavity, out vec3 scans) {
    vec3 w = pow(abs(face),vec3(4.));
    w /= dot(w,vec3(1.));
    vec4 bed = projectStone(slate,p*(.91+.48*tilt),w,vec2(.512,.499));
    vec4 dust = projectStone(regolith,p*(2.45+1.72*tilt),w,vec2(.556,.582));
    fresh = smoothstep(.08,.88,fresh + .46*(dust.w-.41));
    float rubble = smoothstep(.12,.87,cover + (dust.w-.41)*.53) * (1.-.78*fresh);
    vec3 gradient = mix(bed.xyz * 2.31,dust.xyz * 1.34,rubble*.83);
    vec3 n = normalize(face + gradient - face * dot(gradient,face));
    float relief = mix(2.*bed.w,2.27*dust.w,rubble);
    float grit = min(2.35,relief * (.19 + relief * .81));
    scans = vec3(bed.w,dust.w,grit);
    vec3 crust = mix(vec3(.045,.048,.052),vec3(.070,.063,.056),tilt);
    vec3 albedo = mix(crust,vec3(.116,.119,.122),fresh) * grit;
    float inclusions = fresh * smoothstep(.22,.62,dust.w*bed.w);
    float roughness = mix(.84,.55,smoothstep(.44,1.63,grit)) - .14*inclusions;
    float occlusion = smoothstep(-.24,.25,dot(face,l))*mix(.18,1.,cavity);
    vec3 direct = stoneLight(n,l,v,albedo,roughness,inclusions*.13);
    float disk = planetLight(dot(n,bounce),planetCos);
    float day = planetLight(dot(n,normalize(bounce+.56*l)),.805);
    float access = mix(cavity,cavity*sqrt(cavity),smoothstep(.0,.28,dot(n,l)));
    vec3 fill = (vec3(.226,.270,.322) + vec3(.64,.89,1.14)*disk + vec3(.53,.61,.66)*day) * access;
    vec3 color = albedo * fill + direct * transmission * occlusion;
    float reflection = planetLight(dot(reflect(-v,n),bounce),planetCos);
    color += vec3(.013,.018,.024) * (reflection * access * (1.25 - roughness));
    color += incidentLight(n,v,albedo,.009+.04*inclusions) * (.25+.75*cavity);
    return color;
  }
`
