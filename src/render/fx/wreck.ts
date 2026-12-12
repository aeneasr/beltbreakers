import { incident, reflected } from './incident'
import { planetLight } from '../rocks/photometry'
import { BufferGeometry, Float32BufferAttribute, Vector4 } from 'three'
import { worldRotation } from './fracture'
import { attributes, output } from './light'

/** Rejoin vertices split by Blender at paint and hard-normal boundaries.
 * The connected islands are actual hull parts such as wings and nacelles.
 * Share the silhouette buffers. Only the centers and masses are new. */
export function wreckGeometry(source: BufferGeometry) {
  const index = source.index!
  const position = source.getAttribute('position')
  const parent = new Int32Array(position.count)
  const locations = new Map<number, number>()
  // Millimeters in a 32 m box. Three 15-bit coordinates fit in one JS number.
  const mm = (x: number) => Math.round(x * 1000) + 16384
  for (let i = 0; i < position.count; i++) {
    const key = (mm(position.getX(i)) * 32768 + mm(position.getY(i))) * 32768 + mm(position.getZ(i))
    const sibling = locations.get(key)
    if (sibling === undefined) locations.set(key, i)
    parent[i] = sibling ?? i
  }
  function part(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = part(index.getX(i))
    parent[part(index.getX(i + 1))] = a
    parent[part(index.getX(i + 2))] = a
  }
  const centers = new Map<number, Vector4>()
  for (let i = 0; i < position.count; i++) {
    const id = part(i)
    let c = centers.get(id)
    if (!c) centers.set(id, c = new Vector4(0, 0, 0, 0))
    c.x += position.getX(i)
    c.y += position.getY(i)
    c.z += position.getZ(i)
    c.w++
  }
  const sector = new Float32BufferAttribute(new Float32Array(position.count * 4), 4)
  for (let i = 0; i < position.count; i++) {
    const c = centers.get(part(i))!
    sector.setXYZW(i, c.x / c.w, c.y / c.w, c.z / c.w, Math.min(1, Math.sqrt(c.w / 480)))
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('pigment', source.getAttribute('color'))
  geometry.setAttribute('sector', sector)
  geometry.setIndex(index)
  return geometry
}

export const wreckShader = {
  vertexShader: attributes + worldRotation + incident + /* glsl */ `
    attribute vec4 sector, pigment;
    varying vec3 world, local, inward, paint;
    flat varying vec2 lighting;
    void main() {
      float t = max(0.,seconds - iCenter.w);
      float age = min(1.,t / iVector.w);
      float mass = sector.w;
      float seed = fract(dot(sector.xyz,vec3(19.752,7.29,3.54)) + iTint.w);
      vec3 axis = normalize(vec3(sin(seed*37.),cos(seed*17.),sin(seed*71.)));
      vec3 direction = normalize(sector.xyz * vec3(1.,2.,.66) + axis * 1.7);
      float speed = (17. + seed * 16.) * (1.-.56 * mass);
      vec4 q = orientation();
      float theta = (1.1 + 4.7 * seed) * (1.-.64 * mass) * t;
      vec4 spin = vec4(axis.zxy * sin(theta),cos(theta));
      vec3 center = iCenter.xyz + iTint.xyz * t + rotateBy(q,sector.xyz + t * speed * direction);
      float scale = (1.-.49*smoothstep(.04,.44,age)) * (1.-smoothstep(.42,.99,age));
      scale *= smoothstep(4.,15.,length(cameraPosition-center));
      world = center + rotateBy(q,rotateBy(spin,position-sector.xyz)) * scale;
      inward = -rotateBy(q,direction);
      toSource = source.xyz-world;
      local = position;
      paint = pigment.rgb;
      lighting = vec2(iSun,age);
      gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
    }
  `,
  fragmentShader: reflected + planetLight + /* glsl */ `
    uniform vec3 sunlight, planet;
    uniform float planetCos;
    uniform highp sampler3D grain;
    varying vec3 world, local, inward, paint;
    flat varying vec2 lighting;
    void main() {
      vec3 n = normalize(cross(dFdx(world), dFdy(world)));
      vec3 v = normalize(cameraPosition-world);
      float facing = max(dot(n,inward),0.);
      float fire = pow(max(0.,1.-lighting.y * 2.8),3.);
      // Filter the fine scratches before they shrink to isolated pixels.
      float footprint = max(length(dFdx(local)),length(dFdy(local)));
      float wear = texture(grain, local * vec3(.32,.23,.093)).r;
      float grit = texture(grain, local * 1.9).r;
      wear = mix(wear,.5,smoothstep(.033,.15,footprint));
      grit = mix(grit,.5,smoothstep(.006,.026,footprint));
      float stain = texture(grain, local * vec3(.079,.113,.057)).r;
      float soot = .62 * stain + .24 * wear + .14 * grit;
      float scar = smoothstep(.45,.86,soot + .18 * facing);
      // A broken heat shield still shows the scored joints of its plating.
      vec3 face = abs(normalize(cross(dFdx(local),dFdy(local))));
      vec2 panel = face.y > max(face.x,face.z) ? local.xz : (face.z > face.x ? local.xy : local.zy);
      vec2 grid = abs(fract(panel * vec2(.93,1.66))-.5);
      float joint = max(grid.x,grid.y);
      float aa = fwidth(joint);
      float resolved = 1. - smoothstep(.015,.09,aa);
      float line = resolved * smoothstep(.471,.495,joint);
      // Light catches the narrow lip beside a broken panel seal. Exposed
      // corners stay warm longer than paint on the flat surface.
      float chip = smoothstep(.29,.76,.79*stain+.21*wear);
      float bevel = resolved * (1.-smoothstep(.003,.026+.28*aa,abs(joint-.456)));
      float edge = smoothstep(.45,.95,1.-abs(dot(n,v)));
      float lip = .54*bevel*(.08+.92*chip) + .45*edge*(.23+.77*chip);
      float glint = pow(max(dot(n,normalize(sunlight+v)),0.),54.);
      float rim = planetLight(dot(reflect(-v,n),planet),planetCos);
      vec3 metal = mix(paint, vec3(.034,.031,.028), .76 * scar);
      metal *= (.57 + .45 * wear + .31 * grit) * (1. - .67 * line);
      vec3 ambient = vec3(.025,.034,.044) + vec3(.12,.15,.19)*planetLight(dot(n,planet),planetCos);
      vec3 light = vec3(1.43,1.3,1.19) * lighting.x;
      vec3 color = metal * (ambient + light * max(0.,dot(n,sunlight)));
      color += light * glint * (.22+.38*chip) + vec3(.026,.053,.085) * rim;
      color += vec3(.21,.30,.41) * lip * (.19 + .56*rim + .16*lighting.x);
      float ember = max(0.,1.-1.52*lighting.y);
      color += vec3(1.42,.19,.024)*lip * ember*ember * (.095 + .91*scar*scar);
      color += incidentLight(n,v,metal,.056+.103*chip);
      color += vec3(2.4,.62,.18) * fire * (.45 * scar * scar + (.08 + .48 * facing) * metal);
      gl_FragColor = vec4(color,1.);
      ${output}
    }
  `,
}
