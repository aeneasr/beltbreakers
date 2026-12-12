import { incident } from './incident'
import { BufferGeometry, Float32BufferAttribute, IcosahedronGeometry, Vector3 } from 'three'
import { surfaceSampling } from '../rocks/shaders'
import { cooldown, mineral } from './mineral'
import { attributes, output } from './light'

/** Split a sphere along the dual of an icosahedron. Adjacent sectors share
 * the same edge samples, from the surface down to the core. One instance
 * holds all twelve blocks. Only the original rock transform changes. */
export function fractureGeometry() {
  const positions: number[] = [], sectors: number[] = [], indices: number[] = []
  const cells = new Map<Vector3, Vector3[]>()
  const vertices = new IcosahedronGeometry(1, 0).getAttribute('position')
  for (let i = 0; i < vertices.count; i += 3) {
    const corners = [0, 1, 2].map(j => new Vector3().fromBufferAttribute(vertices, i + j))
    const center = new Vector3().add(corners[0]).add(corners[1]).add(corners[2]).normalize()
    for (const v of corners) {
      const axis = [...cells.keys()].find(a => a.equals(v))
      if (axis) cells.get(axis)!.push(center)
      else cells.set(v, [center])
    }
  }
  const p = new Vector3()
  const n = 7, depth = 4
  for (const [axis, ring] of cells) {
    const tangent = new Vector3(axis.z, 0, -axis.x).normalize()
    const bitangent = new Vector3().crossVectors(axis, tangent)
    const angle = (v: Vector3) => Math.atan2(v.dot(bitangent), v.dot(tangent))
    ring.sort((a, b) => angle(a) - angle(b))
    const write = (r: number) => {
      p.normalize()
      positions.push(p.x, p.y, p.z)
      sectors.push(axis.x, axis.y, axis.z, r)
    }
    for (let edge = 0; edge < ring.length; edge++) {
      const a = ring[edge], b = ring[(edge + 1) % ring.length]
      // Exterior. Rows get one vertex shorter as we approach corner b.
      for (let y = 0; y <= n; y++) {
        const row = n + 1 - y
        for (let x = 0; x < row; x++) {
          const i = positions.length / 3
          p.copy(axis).multiplyScalar(n - x - y).addScaledVector(a, x).addScaledVector(b, y)
          write(1)
          if (x + 1 < row) indices.push(i, i + 1, i + row)
          if (x + 2 < row) indices.push(i + 1, i + 1 + row, i + row)
        }
      }
      // The internal face shares every position with the neighboring block,
      // but has the opposite winding.
      for (let y = 0; y <= depth; y++) {
        for (let x = 0; x <= n; x++) {
          const i = positions.length / 3
          p.copy(a).multiplyScalar(n - x).addScaledVector(b, x)
          write(1 - .63 * y / depth)
          if (y === depth || x === n) continue
          indices.push(i, i + n + 1, i + 1, i + 1, i + n + 1, i + n + 2)
        }
      }
      // The core becomes fine ejecta. Cap the shell at the last wall row.
      const hub = positions.length / 3
      p.copy(axis)
      write(.29)
      for (let i = hub - n - 1; i < hub - 1; i++) indices.push(hub, i + 1, i)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('sector', new Float32BufferAttribute(sectors, 4))
  geometry.setIndex(indices)
  return geometry
}

const surface = surfaceSampling + /* glsl */ `
  varying vec3 point, eye;
  varying float wall;
  flat varying vec3 sunLocal, planetLocal;
  flat varying float transmission;
  flat varying vec4 rock;
`

export const worldRotation = /* glsl */ `
  vec3 rotateBy(vec4 q, vec3 v) {
    return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }
  vec4 orientation() {
    return vec4(iVector.xyz, sqrt(max(0., 1.-dot(iVector.xyz, iVector.xyz))));
  }
`

export const fractureShader = {
  vertexShader: attributes + worldRotation + surface + incident + /* glsl */ `
    attribute vec4 sector;
    uniform vec3 sunlight, planet;
    vec3 unrotate(vec4 q, vec3 v) { return rotateBy(vec4(-q.xyz, q.w), v); }
    void main() {
      float t = max(0., seconds - iCenter.w);
      float age = min(1., t / iVector.w);
      float layer = iTint.x;
      float radius = iTint.w;
      float seed = fract(dot(sector.xyz,vec3(19.752,7.29,3.54)) + iTint.z);
      rock = vec4(layer, iTint.y, t, seed);
      // Warp the cuts in rock coordinates. Neighboring faces see the same
      // irregular cut. The exterior still samples the intact height map.
      vec3 offset = .127 * sin(position.yzx * 4.7 + layer)
                  + .043 * sin(position.zxy * 11.6 - layer);
      vec3 dir = normalize(position + offset);
      wall = 1. - sector.w;
      point = dir * altitude(dir, layer) * sector.w
        + sector.w * wall * .106 * sin(dir.yzx * 16. + sector.w * 12.);
      vec4 q = orientation();
      vec3 axis = normalize(sector.zxy + vec3(.42,-.57,.14) * seed);
      float theta = t * (.61 + 1.28 * seed) * mix(1.,.63,smoothstep(7.,28.,radius));
      vec4 spin = vec4(axis * sin(theta), cos(theta));
      vec3 pivot = sector.xyz * .61;
      float distanceOut = t * (11. + .93 * radius) * (.75 + seed * .8);
      vec3 center = iCenter.xyz + rotateBy(q, pivot * radius + sector.xyz * distanceOut);
      // When the core separates into mineable bodies, leave only small
      // rind fragments around them after the first 150 ms.
      float ablation = iVector.w < 1.
        ? (.8 + seed * .12) * smoothstep(.006,.153,t)
        : (.38 + seed * .34) * smoothstep(.01,.24,t);
      float size = radius * (1.-ablation) * (1.-smoothstep(.41,1.,age));
      size *= smoothstep(.7,1.75,length(cameraPosition-center) / radius);
      vec3 world = center + rotateBy(q,rotateBy(spin,point-pivot)) * size;
      sunLocal = unrotate(spin,unrotate(q,sunlight));
      planetLocal = unrotate(spin,unrotate(q,planet));
      transmission = iSun;
      eye = unrotate(spin,unrotate(q,cameraPosition-world));
      toSource = unrotate(spin,unrotate(q,source.xyz-world));
      gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
    }
  `,
  fragmentShader: surface + mineral + cooldown + /* glsl */ `
    uniform highp sampler3D grain;
    void main() {
      vec3 n = normalize(cross(dFdx(point), dFdy(point)));
      vec4 profile = surface(point + vec3(1e-6), rock.x);
      float tilt = fract(rock.x * .7863);
      float inside = smoothstep(.0,.08,wall);
      // The exterior still carries the ledges between the shell vertices.
      vec3 radial = normalize(point);
      vec3 ridge = radial * (.7 + .5 * profile.r);
      vec3 slope = cross(dFdx(ridge),dFdy(ridge));
      slope *= inversesqrt(max(dot(slope,slope),1.e-19));
      float resolved = 1.-smoothstep(.007,.032,length(fwidth(radial)));
      n = normalize(mix(n,slope,.61*resolved*(1.-inside)));
      vec3 p = mix(ridge,point,inside) + vec3(.47,.13,.61) * rock.x;
      float cavity = mix(profile.g * profile.g,.69,inside);
      vec3 scans;
      vec3 color = mineralLight(p,n,normalize(eye),sunLocal,planetLocal,transmission,
                                tilt,inside*.86,profile.b,cavity,scans);
      float d = abs(profile.a-.5 + .043*(scans.x-.49) + .054*(scans.y-.4));
      float faults = (1.-smoothstep(.004,.024,d))*smoothstep(.23,.66,scans.y);
      float heat = max(0., 1. - rock.z * (1.14 + .48 * rock.w));
      float grainMass = texture(grain,p * .18).r;
      float cut = grainMass - .46 + .15 * (scans.y - scans.x);
      float seam = (1.-smoothstep(.002,.026,abs(cut))) * smoothstep(.22,.62,scans.x);
      float specks = smoothstep(.53,.87,grainMass + .36 * (scans.y - .56));
      // The core lights the inward-facing facets. Shallow and sheltered
      // facets stay dark, breaking the hot walls into separate pockets.
      float inward = max(0., dot(n,-normalize(point)));
      float exposure = .08 + .61 * inward + .36 * smoothstep(.39,.75,grainMass);
      float split = inside * exposure * (.018 + .17 * scans.z + .87 * specks) * pow(heat,5.);
      float veins = mix(faults,seam,inside) * heat * heat;
      float fissure = mix(d,abs(cut),inside);
      color *= .48 + .52 * smoothstep(.008,.045,fissure);
      vec3 deposit = rock.y < 0. ? vec3(.145,-rock.y,1.9) : vec3(1.73,rock.y+.046,.011);
      vec3 emission = coolFault(deposit,rock.z,rock.w);
      color += emission * (1.38 * veins + 1.85 * split);
      gl_FragColor = vec4(color,1.);
      ${output}
    }
  `,
}
