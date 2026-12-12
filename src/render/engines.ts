import {
  BoxGeometry, Color, DynamicDrawUsage, InstancedMesh,
  MathUtils, Matrix4, Quaternion, ShaderMaterial, Vector3, type Scene,
} from 'three'
import { seededRandom } from '../sim/field'
import { grainVolume } from './fx/batch'
import { effectiveStats, FLEET, TEAM_SIZE } from '../fleet'
import type { Pilot, Team } from '../types'

export interface Nozzle {
  center: Vector3
  radius: number
}

// Mirrored steering ports on the Blender hulls, in glTF meters.
// Store the starboard point. The port point has the opposite x coordinate.
const outlets = [
  [4.417, -.060, 3.998], // Kestrel trailing edge
  [3.095, .069, 2.142], // Swift nacelle
  [3.197, .59, 3.425], // Mantis booster cheek
  [4.706, -.153, .983], // Bastion stabilizer
  [6.205, -.135, 2.411], // Wraith outer rail
  [5.952, -.207, 1.07], // Talon wing
  [4.028, -.385, 2.455], // Reaver side grille
  [5.756, -.963, 2.797], // Onyx shoulder vent
]
const port = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2)
const starboard = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
const brakePort = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -.73 * Math.PI)
const brakeStarboard = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .73 * Math.PI)

/** Infer thrust from the velocity in each snapshot. Use the current
 * flight axes for both velocity samples so bank cannot fire a jet. */
export class Thrust {
  power = 0
  side = 0
  brake = 0
  private readonly velocity = new Vector3()
  private readonly axis = new Vector3()
  private time = -Infinity
  private seed = -1
  private ship = -1
  private deaths = 0
  private bot = false
  private speed = 1

  reset() {
    this.time = -Infinity
    this.power = this.side = this.brake = 0
  }

  update(pilot: Pilot, seed: number, time: number) {
    const { vel, rot, ship, boost, deaths, bot } = pilot
    const dt = time - this.time
    const fresh = seed !== this.seed || deaths !== this.deaths || this.ship !== ship ||
      bot !== this.bot || dt < 0 || dt > .25
    if (fresh) {
      this.speed = effectiveStats(pilot).speed
      this.seed = seed
      this.ship = ship
      this.deaths = deaths
      this.bot = bot
    } else if (dt < .001) return

    const aft = this.axis.set(0, 0, 1).applyQuaternion(rot)
    const forward = -aft.dot(vel) / this.speed
    if (fresh) {
      this.power = MathUtils.clamp(forward, 0, 1)
      this.side = this.brake = 0
    } else {
      // The exhaust points against the change in velocity. Match the
      // approximate response times for acceleration and coasting in flight.
      const change = this.velocity.sub(vel).multiplyScalar(1 / (this.speed * dt))
      const acceleration = change.dot(aft)
      const burn = forward + acceleration * (acceleration > 0 ? .19 : .25)
      this.power = MathUtils.damp(this.power, MathUtils.clamp(burn, 0, 1), 22, dt)
      // Brake while coasting down in the forward direction. A pilot who
      // keeps the throttle open after boost still has positive drive demand.
      const braking = burn < .2 && this.power < .65 ? MathUtils.smoothstep(-acceleration, .6, 6) : 0
      this.brake = boost || forward <= 0 ? 0 : MathUtils.damp(this.brake, braking, 27, dt)
      const lateral = change.dot(this.axis.set(1, 0, 0).applyQuaternion(rot))
      this.side = MathUtils.damp(this.side, MathUtils.clamp(lateral / 3, -1, 1), 22, dt)
    }
    if (boost) this.power = 1.8
    this.velocity.copy(vel)
    this.time = time
  }
}

// One unit in the box is the radius of the outlet. Compress the box at
// low power and take fewer samples when the outlet is far from the eye.
const jetVertex = /* glsl */ `
varying vec3 entry;
flat varying vec3 eye;
flat varying vec3 params;
flat varying vec3 extent;
flat varying int count;
void main() {
  entry = position;
  params = instanceColor;
  float throttle = min(params.y, 1.);
  float boost = max(0., params.y - 1.);
  float width = .81 + .19 * throttle;
  extent = vec3(width, width, .115 + .64 * throttle + .364 * boost);
  eye = (inverse(instanceMatrix) * vec4(cameraPosition, 1.)).xyz / extent;
  count = int(mix(20., 9., smoothstep(60., 133., length(eye * extent))));
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position * extent, 1.);
}`

// A sight line cuts the bright stream, the cooler edge of the aperture
// and a thin expanding veil. Integrate their emission and absorption from
// the viewer to the back of the volume. Restore the actual distance for
// each step after the box changes size. The three noise scales travel
// together along the flow so the fine strands follow the larger eddies.
const jetFragment = /* glsl */ `
uniform float clock;
uniform highp sampler3D grain;
varying vec3 entry;
flat varying vec3 eye;
flat varying vec3 params;
flat varying vec3 extent;
flat varying int count;
void main() {
  vec3 ray = normalize(entry - eye);
  vec3 local = entry - vec3(0.,0.,8.);
  vec3 along = (vec3(2.,2.,8.) - sign(ray) * local) / max(abs(ray), vec3(.00001));
  float exitDistance = min(along.x, min(along.y, along.z));
  float power = params.y;
  float throttle = min(power,1.);
  float boost = max(power - 1., 0.);
  vec3 seed = vec3(params.z * vec2(.37,.95), params.z * .77);
  float flow = clock * 7.8;
  vec3 energy = vec3(0.);
  float transmittance = 1.;
  float drive = .092 + .571 * throttle + .42 * boost;
  // Concentrate the extra power along the axis. The diffuse flow
  // around each filament fades more rapidly than the hot core.
  float coreDecay = 1. - .15 * boost;
  float edgeDecay = 1. + .71 * boost;
  float stride = exitDistance / float(count);
  float segment = stride * length(ray * extent) * drive;
  vec3 p = entry + ray * (.5 * stride);
  for (int i = 0; i < count; ++i) {
    float z = p.z;
    vec2 drift = sin((z - flow) * vec2(.76,.55) + seed.xy * 17.);
    vec2 q = p.xy + .016 * z * drift;
    vec3 stream = vec3(q, z - flow);
    float eddy = textureLod(grain, seed + stream * vec3(1.13,1.13,.53) / 32., 0.).r - .5;
    q += (.017 + .028 * z) * vec2(eddy, -eddy);
    float width = .81 + .049 * z;
    vec2 polar = q / width;
    float fine = textureLod(grain, seed + vec3(4.5 * polar, .38 * stream.z) / 32., 0.).r - .5;
    float r = length(q);
    float threads = textureLod(grain, seed + vec3(8.7 * polar, .56 * stream.z) / 32., 0.).r - .5;
    float strands = smoothstep(-.065, .18, fine + .66 * eddy + .5 * threads);
    float hot = exp(-10.5 * r * r - .77 * z * coreDecay);
    float arc = exp(-8.5 * r * r - .405 * z * coreDecay);
    float shell = (r - .56 / (1. + .085 * z)) / (.101 + .021 * z);
    float rim = exp(-shell * shell - .382 * z * edgeDecay);
    float veil = exp(-1.71 * dot(polar, polar) - .262 * z * edgeDecay);
    vec3 density = vec3(1.47 * hot + 2.4 * arc * strands, rim * (.43 + 1.34 * strands),
                        veil * (.21 + 2.2 * strands * strands));
    density *= (1. - smoothstep(9., 16., z)) * (1. - smoothstep(1.4, 1.91, length(p.xy)));
    float total = dot(density, vec3(1.,.72,.24));
    float attenuation = exp(-segment * total);
    energy += transmittance * (1. - attenuation) * density / max(.0001,total);
    transmittance *= attenuation;
    p += ray * stride;
  }
  vec3 core = mix(vec3(1.4,1.85,2.49),vec3(2.35,1.63,1.15),params.x);
  vec3 rim = mix(vec3(.193,.62,1.1),vec3(1.12,.311,.097),params.x);
  vec3 veil = mix(vec3(.14,.37,.79),vec3(.79,.217,.078),params.x);
  vec3 emitted = core * energy.x + rim * (.91 * energy.y) + veil * (.247 * energy.z);
  gl_FragColor = vec4(emitted, 1. - transmittance);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // The framebuffer already contains the exposed hull and nozzle cavity.
  // Limit their contribution under the bright emissive core without
  // darkening the scene through the optically thin edge.
  gl_FragColor.a = max(gl_FragColor.a, .85 * max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b)));
}`

export class Engines {
  private readonly time = { value: 0 }
  private readonly grain = grainVolume(seededRandom(572))
  private readonly volume = new InstancedMesh(
    new BoxGeometry(4, 4, 16).translate(0, 0, 8),
    new ShaderMaterial({
      vertexShader: jetVertex, fragmentShader: jetFragment,
      uniforms: { clock: this.time, grain: { value: this.grain } },
      premultipliedAlpha: true, transparent: true, depthWrite: false,
    }), TEAM_SIZE * 2 * 4 + 3)
  private readonly p = new Vector3()
  private readonly matrix = new Matrix4()
  private readonly scale = new Vector3()
  private readonly params = new Color()
  private readonly heading = new Quaternion()

  constructor(private readonly scene: Scene) {
    this.volume.name = 'Ion exhaust'
    this.volume.frustumCulled = false
    this.volume.renderOrder = 50
    this.volume.instanceMatrix.setUsage(DynamicDrawUsage)
    this.volume.count = 0
    this.volume.setColorAt(0, this.params)
    this.volume.instanceColor!.setUsage(DynamicDrawUsage)
    scene.add(this.volume)
  }

  begin(dt: number) {
    this.volume.count = 0
    this.time.value += dt
  }

  add(nozzles: Nozzle[], position: Vector3, rotation: Quaternion, ship: number, power: number, pilot: number) {
    const { id, team } = FLEET[ship]
    // Give the stacked outlets enough separation in a bank. Keep their
    // opening fixed so the plume grows with power through boost.
    const aperture = id === 'bastion' ? .82 : 1
    for (let i = 0; i < nozzles.length; ++i) {
      const { center, radius } = nozzles[i]
      this.p.copy(center).applyQuaternion(rotation).add(position)
      this.write(radius * aperture, rotation, team, power, pilot * 7.59 + i * .21)
    }
  }

  steer(pilot: Pilot, position: Vector3, rotation: Quaternion, { side, brake }: Thrust) {
    const [x, y, z] = outlets[pilot.ship]
    if (Math.abs(side) >= .12) {
      this.p.set(side < 0 ? -x : x, y, z).applyQuaternion(rotation).add(position)
      this.heading.copy(rotation).multiply(side < 0 ? port : starboard)
      this.write(.124, this.heading, pilot.team, Math.abs(side), .7)
    }
    if (brake > .08) {
      for (let sign = -1; sign <= 1; sign += 2) {
        this.p.set(sign * x, y, z).applyQuaternion(rotation).add(position)
        this.heading.copy(rotation).multiply(sign < 0 ? brakePort : brakeStarboard)
        this.write(.16, this.heading, pilot.team, 1.3 * brake, sign * .21)
      }
    }
  }

  private write(radius: number, rotation: Quaternion, team: Team, power: number, phase: number) {
    this.matrix.compose(this.p, rotation, this.scale.setScalar(radius))
    this.params.setRGB(team, power, phase)
    this.volume.setMatrixAt(this.volume.count, this.matrix)
    this.volume.setColorAt(this.volume.count++, this.params)
  }

  finish() {
    if (this.volume.count) {
      this.volume.instanceMatrix.needsUpdate = true
      this.volume.instanceColor!.needsUpdate = true
    }
  }

  dispose() {
    this.grain.dispose()
    this.scene.remove(this.volume)
    this.volume.geometry.dispose()
    this.volume.material.dispose()
    this.volume.dispose()
  }
}
