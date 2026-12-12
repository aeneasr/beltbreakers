/** Reuse the primary light already reflected in the ship paint. The shader
 * transforms the incident ray into the rotating block before evaluating
 * the split rock normal. A finite emitter limits the peak near the core. */
export const incident = /* glsl */ `
  uniform vec4 source;
  uniform vec3 flux;
  varying vec3 toSource;
`
export const reflected = incident + /* glsl */ `
  vec3 incidentLight(vec3 n, vec3 v, vec3 albedo, float gloss) {
    float d2 = dot(toSource,toSource);
    float r2 = source.w * source.w;
    if (d2 >= r2) return vec3(0.);
    float soft = max(.25,.055*source.w);
    float cosine = clamp((dot(n,toSource)+.31*soft)*inversesqrt(d2+soft*soft),0.,1.);
    float falloff = 1. - d2/r2;
    vec3 power = flux * (falloff*falloff / (d2+soft*soft));
    vec3 h = toSource*inversesqrt(max(d2,.0001)) + v;
    float nh = clamp(dot(n,h)*inversesqrt(max(.00001,dot(h,h))),0.,1.);
    float sparkle = exp2(28.*(nh-1.)) * gloss;
    return (albedo*.3183 + sparkle) * cosine * power / (1. + power*.091);
  }
`
