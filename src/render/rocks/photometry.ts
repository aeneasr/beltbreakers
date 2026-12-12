// The terrain and exposed fragments share the same direct light. All
// directions point away from the surface, in the same coordinate system.
export const stoneLight = /* glsl */ `
vec3 stoneLight(vec3 n, vec3 l, vec3 v, vec3 albedo, float roughness, float ore) {
  float nl = dot(n,l);
  if (nl <= 0.) return vec3(0.);
  float nv = max(.035,dot(n,v));
  float cosine = clamp(dot(l,v),-.99999,1.);

  // Two-lobe Henyey-Greenstein phase function. The coefficients come
  // from the visible-light fit to Bennu in Golish et al. (2021), table 6.
  const float b = .302;
  const float c = .453;
  vec2 d = 1. + b*b + vec2(-1.,1.) * (2.*b*cosine);
  vec2 lobes = (1. - b*b) * inversesqrt(d) / d;
  float phase = mix(lobes.y,lobes.x,.5 + .5*c);
  float halfTangent = sqrt((1. - cosine) / (1. + cosine));
  float opposition = 1. + 2.06 * .11 / (.11 + halfTangent);

  // Hapke's approximation of the Chandrasekhar H-function. A neutral
  // multiple-scattering factor suffices for low-albedo grains.
  vec2 mu = vec2(nl,nv);
  float w = clamp(dot(albedo,vec3(.2126,.7152,.0722)),.001,.5);
  float gamma = sqrt(1. - w);
  float r0 = (1. - gamma) / (1. + gamma);
  vec2 h = 1. / (1. - w * mu * (r0 + (.5 - r0*mu) * log(1. + 1./max(mu,vec2(.0001)))));
  float disk = nl / (nl + nv);
  vec3 diffuse = .25 * albedo * disk * (opposition * phase + h.x*h.y - 1.);

  // Exposed minerals have a second, narrow GGX lobe. The correlated
  // Smith visibility term suppresses unbounded glints at grazing angles.
  vec3 halfway = (l + v) * inversesqrt(2. + 2. * cosine);
  float nh = clamp(dot(n,halfway),0.,1.);
  float alpha = max(.075,roughness * roughness);
  float a2 = alpha * alpha;
  float denom = 1. + (a2 - 1.) * nh * nh;
  float distribution = a2 / (denom * denom);
  vec2 masking = sqrt(a2 + (1.-a2)*mu*mu);
  float visibility = .5 / dot(mu,masking.yx);
  vec3 f0 = mix(vec3(.035),vec3(.64,.39,.15),ore);
  vec3 fresnel = mix(f0,vec3(1.),pow(1. - sqrt(.5 + .5*cosine),5.));
  float exposed = .026 + .14 * (1.-roughness) * (1.-roughness) + .13 * ore;
  vec3 specular = fresnel * (exposed * nl * distribution * visibility);

  // The lunar-Lambert incidence term restores slope contrast near
  // opposition. At high phase angles use the full grazing response.
  float lunar = 1. - smoothstep(-.42,.97,cosine);
  float incidence = mix(.5 * (nl+nv),1.,.22 + .78*lunar);
  float exposure = incidence / (1. + 1.08*pow(max(0.,cosine),4.));
  return vec3(7.3,6.52,5.74) * exposure * (diffuse + specular);
}
`

export const planetLight = /* glsl */ `
// Convolve a uniform spherical cap with a clamped cosine. Use the first
// three spherical harmonic bands. c is the cosine of its angular radius.
float planetLight(float mu, float c) {
  float area = 1. - c*c;
  return max(0., .5*(1.-c) + .5*area*mu + .15625*c*area*(3.*mu*mu-1.));
}
`
