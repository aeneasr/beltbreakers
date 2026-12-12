import {
  FramebufferTexture, MathUtils, ShaderMaterial, Uniform, Vector4, WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import type { Settings } from '../types'

// Keep the direct image at native resolution. Only the scattered light goes
// through the smaller buffers. The weights at each resolution sum to one.
const narrow = new Vector4(.50, .31, .14, .05)
const wide = new Vector4(.20, .25, .28, .27)

function pass(fragmentShader: string, uniforms: Record<string, Uniform>) {
  return new ShaderMaterial({
    uniforms, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
  })
}

// The canvas already contains the ACES result. Work in display-linear light.
// The soft knee admits white-hot reflections but keeps instrument text clear.
const highlights = /* glsl */ `
uniform sampler2D frame;
vec3 source(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  return c * smoothstep(.74, 1., mix(luminance(c), peak, .28));
}`

const extract = /* glsl */ `
${highlights}
vec3 sampleLight(ivec2 p) {
  vec4 raw = texelFetch(frame, p, 0);
  if (all(lessThan(raw.rgb, vec3(.87)))) return vec3(0.);
  return source(sRGBTransferEOTF(raw).rgb);
}
void main() {
  // Select before averaging so a one-pixel glint survives a camera turn.
  // Reflect the border so a glint on the last pixel cannot fill the padding.
  ivec2 p = 2 * ivec2(gl_FragCoord.xy);
  ivec2 reflected = 2 * textureSize(frame, 0) - 1 - p;
  ivec2 a = max(ivec2(0), min(p, reflected));
  ivec2 b = max(ivec2(0), min(p + 1, reflected - 1));
  vec3 sum = sampleLight(a) + sampleLight(b);
  sum += sampleLight(ivec2(a.x, b.y)) + sampleLight(ivec2(b.x, a.y));
  gl_FragColor = vec4(.25 * sum, 1.);
}`

const reduce = /* glsl */ `
uniform sampler2D previous;
varying vec2 coord;
void main() {
  // Four bilinear taps implement [1, 3, 3, 1] / 8 along both axes.
  vec2 stepUV = .75 / vec2(textureSize(previous, 0));
  vec2 other = vec2(stepUV.x, -stepUV.y);
  vec3 sum = texture2D(previous, coord + stepUV).rgb + texture2D(previous, coord - stepUV).rgb;
  sum += texture2D(previous, coord + other).rgb + texture2D(previous, coord - other).rgb;
  gl_FragColor = vec4(.25 * sum, 1.);
}`

const combine = /* glsl */ `
${highlights}
uniform sampler2D core, innerWing, outerWing, tail;
uniform vec4 weights;
void main() {
  vec4 sharp = texelFetch(frame, ivec2(gl_FragCoord.xy), 0);
  // Sample only the unpadded part of the pyramid.
  vec2 p = gl_FragCoord.xy / (4. * vec2(textureSize(core, 0)));
  vec3 glare = weights.x * texture2D(core, p).rgb + weights.y * texture2D(innerWing, p).rgb
             + weights.z * texture2D(outerWing, p).rgb + weights.w * texture2D(tail, p).rgb;
  if (all(equal(glare, vec3(0.)))) {
    gl_FragColor = sharp;
    return;
  }
  vec3 light = sRGBTransferEOTF(sharp).rgb;
  // Redistribute the same share removed from the direct ray. Leave room
  // for color detail where a channel is already close to saturation.
  vec3 change = min(glare - source(light), 1. - light);
  gl_FragColor = sRGBTransferOETF(vec4(light + .118 * change, sharp.a));
}`

/** Apply lens scatter to the resolved canvas before the flight UI is drawn. */
export class Optics {
  private readonly levels = Array.from({ length: 5 }, () => new WebGLRenderTarget(1, 1, { depthBuffer: false }))
  private readonly frame = new Uniform<FramebufferTexture | null>(null)
  private readonly previous = new Uniform(this.levels[0].texture)
  private readonly weights = new Uniform(new Vector4())
  private readonly extract = pass(extract, { frame: this.frame })
  private readonly reduce = pass(reduce, { previous: this.previous })
  private readonly combine = pass(combine, {
    frame: this.frame, weights: this.weights,
    core: new Uniform(this.levels[1].texture), innerWing: new Uniform(this.levels[2].texture),
    outerWing: new Uniform(this.levels[3].texture), tail: new Uniform(this.levels[4].texture),
  })
  private readonly quad = new FullScreenQuad(this.extract)
  private canvas?: HTMLCanvasElement

  render(renderer: WebGLRenderer, quality: Settings['quality']) {
    if (quality === 'low') {
      if (this.frame.value) this.releaseBuffers()
      return
    }
    const gl = renderer.getContext()
    const { drawingBufferWidth: w, drawingBufferHeight: h } = gl
    if (!w || !h || Math.max(w, h) > renderer.capabilities.maxTextureSize) return
    // Drop the old WebGL handles before Three restores the context. The
    // next frame recreates them even if the buffer size did not change.
    if (!this.canvas) {
      this.canvas = renderer.domElement
      this.canvas.addEventListener('webglcontextlost', this.dispose)
    }
    const { frame, levels, quad } = this
    if (frame.value?.image.width !== w || frame.value.image.height !== h) {
      frame.value?.dispose()
      frame.value = new FramebufferTexture(w, h)
      // Allow half a coarse texel of border and halve each size exactly.
      // Fractional steps make highlights pulse as they cross the grid.
      const block = 2 ** levels.length
      const width = Math.ceil(w / block + .5), height = Math.ceil(h / block + .5)
      for (let i = 0; i < levels.length; ++i) {
        const scale = block >> (i + 1)
        levels[i].setSize(width * scale, height * scale)
      }
      // Move the spread to wider filters as the number of pixels increases.
      this.weights.value.lerpVectors(narrow, wide, MathUtils.clamp(Math.log2(h / 540) * .5, 0, 1))
    }
    // Three can reuse a cached binding on unit zero while a different unit
    // is active. The framebuffer copy writes to the active unit.
    renderer.state.activeTexture(gl.TEXTURE0)
    renderer.copyFramebufferToTexture(frame.value)
    renderer.setRenderTarget(levels[0])
    quad.material = this.extract
    quad.render(renderer)
    quad.material = this.reduce
    for (let i = 1; i < levels.length; ++i) {
      this.previous.value = levels[i - 1].texture
      renderer.setRenderTarget(levels[i])
      quad.render(renderer)
    }
    renderer.setRenderTarget(null)
    quad.material = this.combine
    quad.render(renderer)
  }

  private releaseBuffers() {
    this.frame.value?.dispose()
    this.frame.value = null
    for (const target of this.levels) target.dispose()
  }

  readonly dispose = () => {
    this.canvas?.removeEventListener('webglcontextlost', this.dispose)
    this.canvas = undefined
    this.releaseBuffers()
    this.quad.dispose()
    this.extract.dispose()
    this.reduce.dispose()
    this.combine.dispose()
  }
}
