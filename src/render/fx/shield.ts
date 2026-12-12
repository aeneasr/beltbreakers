import {
  Quaternion, Ray, SphereGeometry, Vector3, type BufferGeometry, type IUniform, type Object3D,
} from 'three'
import { FLEET } from '../../fleet'
import type { Pilot, Vec3 } from '../../types'
import { Batch } from './batch'
import { worldRotation } from './fracture'
import { attributes, output } from './light'

const ROLL = new Vector3(0, 0, 1)
const UP = new Vector3(0, 1, 0)

// A rounded shoulder follows the broad wings and aft engine corners
// with less empty space over the pilot than an enclosing sphere.
const SQUARE = .72
function radius(p: Vector3) {
  const x = p.x*p.x, y = p.y*p.y, z = p.z*p.z
  return Math.sqrt((1-SQUARE)*(x+y+z)+SQUARE*Math.sqrt(x*x+y*y+z*z))
}

/** Hit points stay in the ship frame between pulses. The contact follows
 * the bank and travel of the target instead of slipping across the sky. */
export class Shields extends Batch {
  private readonly axes: Vector3[]
  private readonly hull: BufferGeometry[] = []
  private readonly orientation = new Quaternion()
  private readonly bank = new Quaternion()
  private readonly ray = new Ray()
  private readonly a = new Vector3()
  private readonly b = new Vector3()
  private readonly c = new Vector3()
  private readonly point = new Vector3()

  constructor(root: Object3D, uniforms: Record<string, IUniform>) {
    const axes = FLEET.map(s => new Vector3(.54,.27,.64).multiplyScalar(s.length))
    super(root, { ...uniforms, axes: { value: axes } }, {
      name: 'Shield discharge', order: 61, capacity: 192, shader: shieldShader,
      blend: 'dust', geometry: new SphereGeometry(1, 24, 16),
    })
    this.axes = axes
  }

  prepareHull(id: number, hull: BufferGeometry) {
    this.hull[id] = hull
    const points = hull.getAttribute('position')
    const r = this.axes[id]
    r.set(.1,.1,.1)
    for (let i = 0; i < points.count; ++i) {
      r.x = Math.max(r.x, Math.abs(points.getX(i)) + .18)
      r.y = Math.max(r.y, Math.abs(points.getY(i)) + .44)
      r.z = Math.max(r.z, Math.abs(points.getZ(i)) + .28)
    }
    let extent = 1
    for (let i = 0; i < points.count; ++i) {
      extent = Math.max(extent, 1.04 * radius(this.point.fromBufferAttribute(points, i).divide(r)))
    }
    r.multiplyScalar(extent)
  }

  private rotate(victim: Pilot) {
    return this.orientation.copy(victim.rot).multiply(this.bank.setFromAxisAngle(ROLL, victim.bank))
  }

  /** Match the agreed hit to the near skin. Aim assistance can hit the
   * collision sphere outside the visible hull. Keep those hits on an edge. */
  strike(out: Vector3, pilot: Pilot, victim: Pilot, end: Vec3, shielded: boolean, close: boolean) {
    const { ray, a, b, c, point } = this
    const inv = this.rotate(victim).conjugate()
    ray.origin.subVectors(pilot.pos, victim.pos).applyQuaternion(inv)
    ray.direction.subVectors(end, pilot.pos).applyQuaternion(inv).normalize()
    if (!ray.direction.lengthSq()) ray.direction.set(0,0,-1)
    const source = this.hull[victim.ship]
    if (!shielded && source?.index) {
      const vertices = source.getAttribute('position')
      const indices = source.index
      let nearest = Infinity
      if (close) for (let j = 0; j < indices.count; j += 3) {
        a.fromBufferAttribute(vertices, indices.getX(j))
        b.fromBufferAttribute(vertices, indices.getX(j + 1))
        c.fromBufferAttribute(vertices, indices.getX(j + 2))
        if (ray.intersectTriangle(a,b,c,false,point)) {
          const dist = point.distanceToSquared(ray.origin)
          if (dist < nearest) {
            nearest = dist
            out.copy(point)
          }
        }
      }
      if (!Number.isFinite(nearest)) {
        // The entire remote hull spans only a few dozen pixels. Sample a
        // small set of real vertices instead of testing every triangle.
        const stride = close ? 1 : Math.max(1, Math.floor(vertices.count / 240))
        for (let j = 0; j < vertices.count; j += stride) {
          a.fromBufferAttribute(vertices, j)
          const dist = ray.distanceSqToPoint(a) + .002 * a.distanceToSquared(ray.origin)
          if (dist < nearest) {
            nearest = dist
            out.copy(a)
          }
        }
      }
      out.addScaledVector(ray.direction, -.12)
      return 0
    }

    const r = this.axes[victim.ship]
    const dir = ray.direction.divide(r).normalize()
    const from = ray.origin.divide(r)
    out.copy(from).addScaledVector(dir, -from.dot(dir))
    const offset = radius(out)
    if (offset > .972) out.multiplyScalar(.972 / offset)
    let near = 0, far = 1.27
    for (let i = 0; i < 8; ++i) {
      const t = (near + far) * .5
      if (radius(point.copy(out).addScaledVector(dir, -t)) > 1) far = t
      else near = t
    }
    out.addScaledVector(dir, -.5 * (near + far)).normalize()
    // The projected incident direction biases the discharge toward the
    // side that deflects the pulse. A direct hit follows the long axis.
    if (Math.abs(out.dot(dir)) > .998) dir.set(.81, .21, -.78)
    const across = a.crossVectors(Math.abs(out.y) > .94 ? ROLL : UP, out).normalize()
    const vertical = b.crossVectors(out, across)
    const angle = Math.atan2(dir.dot(vertical), dir.dot(across))
    out.multiplyScalar(1/radius(out)).multiply(r)
    return angle
  }

  contact(out: Vector3, victim: Pilot, local: Vector3) {
    return out.copy(local).applyQuaternion(this.rotate(victim)).add(victim.pos)
  }

  // Move the panel reflection with the glancing crest. The beam itself
  // stays at the original strike, even as the pilot banks.
  reflection(out: Vector3, victim: Pilot, local: Vector3, angle: number, age: number, broken: boolean) {
    const r = this.axes[victim.ship]
    const normal = this.point.copy(local).divide(r).normalize()
    const u = this.a.crossVectors(Math.abs(normal.y) > .94 ? ROLL : UP, normal).normalize()
    const v = this.b.crossVectors(normal, u)
    const tangent = u.multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle))
    const turn = Math.min(1.86, age * (broken ? 3.24 : 1.79))
    out.copy(normal).multiplyScalar(Math.cos(turn)).addScaledVector(tangent, Math.sin(turn))
    out.multiplyScalar(1/radius(out)).multiply(r).applyQuaternion(this.rotate(victim)).add(victim.pos)
  }

  discharge(victim: Pilot, local: Vector3, angle: number, age: number, broken: boolean) {
    const q = this.rotate(victim)
    const t = (1 + age) * (broken ? -1 : 1)
    const p = this.point.copy(local).divide(this.axes[victim.ship]).normalize()
    const hit: [number, number, number] = [p.x, p.y, p.z]
    // Draw the far half first. Its reversed proxy fails the depth test
    // behind opaque hull panels. Neither half writes depth.
    this.add(victim.pos, t, q, q.w, hit, -victim.ship - 1, angle)
    this.add(victim.pos, t, q, q.w, hit,  victim.ship + 1, angle)
  }
}

const field = /* glsl */ `
  varying vec3 local;
  flat varying vec3 eye, contact, tangent;
  flat varying float age, broken, side, extent;
`

const shieldShader = {
  vertexShader: attributes + worldRotation + field + /* glsl */ `
    uniform vec3 axes[${FLEET.length}];
    void main() {
      if (iCenter.w == 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
      vec3 r = axes[int(abs(iTint.w))-1];
      contact = iTint.xyz;
      vec3 ref = abs(contact.y) > .94 ? vec3(0.,0.,1.) : vec3(0.,1.,0.);
      vec3 u = normalize(cross(ref,contact));
      tangent = cos(iSun) * u + sin(iSun) * cross(contact,u);
      age = abs(iCenter.w)-1.;
      broken = step(iCenter.w,0.);
      side = sign(iTint.w);
      extent = 1.36 + .56*age*broken;
      local = position * (extent+.024) * side;
      vec3 p = iCenter.xyz + rotateBy(iVector,local*r);
      eye = rotateBy(vec4(-iVector.xyz,iVector.w),cameraPosition-iCenter.xyz) / r;
      gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
    }
  `,
  fragmentShader: field + /* glsl */ `
    uniform highp sampler3D grain;
    uniform float fieldGain;
    float noise3(vec3 p) { return texture(grain,p/32.).r-.5; }
    void main() {
      vec3 ray = normalize(local-eye);
      vec3 middle = eye - ray*dot(eye,ray);
      float rr = dot(middle,middle);
      if (rr >= extent*extent) discard;
      // The unlit interior is empty. Integrate only the interval between
      // the outer edge and the inner skin, in ellipsoid coordinates.
      float outer = sqrt(max(0.,extent*extent-rr));
      float inner = sqrt(max(0.,.77*.77-rr));
      float stepLen = (outer-inner)/8.;
      vec3 axis = cross(contact,tangent);
      float travel = age*(1.79+1.45*broken);
      float torn = smoothstep(.0,.076,age)*broken;
      float resolution = 1.-smoothstep(.012,.065,length(fwidth(ray))*length(eye));
      float density = 0., heat = 0., post = 0.;
      for (int j=0; j<8; ++j) {
        vec3 p = middle - ray*side*(inner+stepLen*(float(j)+.5));
        float r = length(p);
        vec3 n = p/r;
        float along = dot(n,tangent);
        float across = dot(n,axis);
        vec3 flow = vec3(along,across,dot(n,contact));
        float fold = noise3(flow*vec3(3.2,5.1,3.8) - vec3(age*.86,.0,.0));
        float shear = noise3(flow*vec3(8.7,21.,9.) + fold*1.6 - age*vec3(1.7,.3,.2));
        float dist = length(n-contact) + .16*fold + .072*shear;
        float lead = travel + .23*along + .084;
        float behind = lead-dist;
        // The pressure front is thinner than its cooling wake. The
        // distance field bends as the pulse glances across the surface.
        float arc = exp(-(139.-49.*torn)*behind*behind);
        float wake = smoothstep(-.11,.046,behind)*exp(-4.2*max(behind,0.));
        float spark = exp(-17.*dist*dist - age*(7.1+11.*broken));
        // Pressure first dents the surface. The leading crest lifts out,
        // shears into fine glowing folds and opens into vacuum on failure.
        float dent = smoothstep(.0,.085,age);
        float lift = .031*arc - .122*spark*dent - .021*wake + fold*(.041+.25*age*broken);
        // The wing shoulders are flatter than the nose. Integrate along
        // the actual normal to avoid a blur at shallow entry angles.
        float box = length(n*n);
        float radial = sqrt(mix(1.,box,${SQUARE}));
        vec3 normal = mix(n,n*n*n/box,${SQUARE})/radial;
        float gap = r*radial - 1. - lift - broken*age*(.074+.29*shear);
        float width = .021 + .014*wake;
        float sigma = max(width, .56*stepLen*abs(dot(normal,ray)));
        float sheet = exp(-gap*gap/(sigma*sigma)) * width/sigma;
        float gas = exp(-220.*gap*gap);
        float lace = smoothstep(-.24,.23,.7*fold+shear + .08*along - age*broken*.24);
        float glancing = smoothstep(-.31,.24,along + .23*fold - .11*shear);
        float envelope = smoothstep(-.21,.23,fold+.63*shear+.23*along);
        float strength = (.23+.94*lace) * (.22+.63*glancing+.17*broken) * (.54+.64*envelope);
        float slip = across + .145*along*along + .105*shear;
        float streak = exp(-88.*slip*slip)*smoothstep(-.03,.22,along)*wake;
        float front = 2.94*arc + .58*wake + 2.72*streak;
        float depth = stepLen * (sheet + .187*gas);
        float stream = 0.;
        if (broken > .5) {
          // Shear the collapsing layer in the direction of deflection.
          // Adjacent fibers rise together. Leave gaps between the folds,
          // then let the outermost wisps escape the original contour.
          vec2 bend = flow.xy + vec2(.29*across*dist+.058*fold,.63*along*along-.25*along+.036*shear);
          vec3 q = vec3(bend*vec2(3.21,12.41),flow.z*2.7);
          float drift = noise3(q - vec3(1.38*age,0.,0.) + .42*fold);
          float fine = noise3(q*vec3(2.1,3.34,1.56) + fold + .47*shear - age*1.6);
          float ribbon = drift + .43*resolution*fine + .32*fold;
          float split = smoothstep(-.25,.18,ribbon);
          float thread = smoothstep(.074,.36,ribbon+.41*resolution*fine);
          float trail = behind - .17 - .16*drift - shear*.24;
          float tendril = exp(-91.*trail*trail);
          float hole = smoothstep(-.08,.32,behind);
          float sector = .16+.84*smoothstep(-.52,.38,along+.36*fold+.16*shear);
          strength *= mix(1.,(.13 + 1.29*split)*sector,torn);
          front *= 1.-.84*hole;
          float wind = gap - .052 - age*(.32+.20*drift+.11*along);
          float filament = exp(-wind*wind/(sigma*sigma)) * width/sigma;
          float line = 2.94*arc + 2.63*tendril + .5*wake;
          float peel = stepLen * (filament + .19*sheet);
          float breaks = .27+.73*smoothstep(-.21,.26,shear*1.7+.47*fold+.28*drift);
          stream = thread*line*torn * (.28+.72*sector) * peel * breaks;
          post += stream;
        }
        float falloff = 1. - .97*smoothstep(.52+.28*broken,1.26+.26*broken,dist);
        float light = front*strength + 1.53*spark;
        density += (light * depth + stream) * falloff;
        heat += (.94*spark + streak*strength + .63*arc*lace) * sheet * stepLen * falloff;
      }
      float release = (1.-smoothstep(.16,.91,age)) * (1.-.42*age);
      release *= 1.-.77*broken*smoothstep(.16,.45,age);
      float path = density*release*fieldGain * smoothstep(1.25,1.8,length(eye));
      float opacity = 1.-exp(-(6.4+1.25*broken)*path);
      float melt = min(1.,post*10.);
      vec3 blue = mix(vec3(.012,.086,.26),vec3(.068,.37,.79),min(1.,heat*9.));
      vec3 aqua = mix(vec3(.024,.20,.27),vec3(.18,1.13,.91),melt);
      vec3 glow = mix(blue,aqua,broken*(1.-smoothstep(.25,.62,age)));
      vec3 color = glow + vec3(.91,.97,1.)*min(1.8,heat*heat*(32.-21.*torn)+melt*melt*.38);
      gl_FragColor = vec4(color, opacity);
      ${output}
    }
  `,
}
