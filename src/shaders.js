/* ---------- Shaders ---------- */
export const bustVert = /* glsl */`
uniform float uTime, uAssemble, uSize, uGlint, uShine, uRingRadius;
uniform vec2 uHead;
uniform vec3 uLight, uRingCenter, uNeck, uBodyPivot;
attribute float aRand;
attribute vec2 aShade;
attribute float aTone;
attribute float aHeadW;
attribute float aPart;
varying float vB, vA, vShine, vGlint, vLens;

mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }

void main(){
  // 1. Head turn
  // His body turns a little toward the light, his head turns further.
  float head = aHeadW;
  mat3 Rb = rotY(uHead.x * 0.4);
  vec3 p1 = Rb * (position - uBodyPivot) + uBodyPivot;
  vec3 neck1 = Rb * (uNeck - uBodyPivot) + uBodyPivot;
  mat3 Rh = rotY(uHead.x * 0.6 * head) * rotX(uHead.y * head);
  vec3 home = Rh * (p1 - neck1) + neck1;
  vec3 nrm = normalize(Rh * Rb * normal);

  // 2. Breathing
  vec3 homeB = home + nrm * sin(uTime * 1.4 + aRand * 60.) * 0.006;

  // 3. Entrance
  float r2 = fract(sin(aRand * 91.7) * 43758.5453);
  float t = clamp((uAssemble - aRand * 0.45) / 0.55, 0., 1.);
  float e = t < 0.5 ? 4. * t * t * t : 1. - pow(-2. * t + 2., 3.) / 2.;
  float ang = aRand * 6.28318530718;
  float rad = uRingRadius * (1. + (r2 - 0.5) * 0.06);
  vec3 start = uRingCenter + vec3(sin(ang), cos(ang), 0.) * rad;
  vec3 pos = mix(start, homeB, e);
  pos += vec3(sin(aRand * 40. + uTime * 0.3), cos(aRand * 31.), 0.9 + r2 * 1.4) * sin(e * 3.14159265) * 0.45;

  // 4. Light terms
  vec3 toL = uLight - pos;
  float lit = max(dot(nrm, normalize(toL)), 0.) / (1. + dot(toL, toL) * 0.32);
  float key = max(dot(nrm, normalize(vec3(-0.5, 0.6, 0.7))), 0.);
  float facing = normalize(normalMatrix * nrm).z;
  float rim = pow(1. - abs(facing), 3.);

  // 5. Brightness
  float b = 0.3 + key * 0.22 + lit * 1.5 + rim * 0.14;
  b *= mix(0.55, 1., smoothstep(-0.3, 0.25, facing));

  // 6. Depth
  float ridge = aShade.x;
  b *= ridge > 0. ? 1. + ridge * 0.7 : 1. + ridge * 0.5;
  b += aShade.y * (0.26 + key * 0.3);

  // 7. Photo tone (dark tail, eyes, nose) and per-dot variation
  b *= 0.2 + 0.8 * pow(aTone, 1.5);
  b *= 0.7 + r2 * 0.5;
  float isLens = 0.;

  // 8. Glint (head only, on home x)
  float glint = (1. - smoothstep(0., 0.09, abs(position.x - uGlint))) * step(1.5, aPart) * (1. - step(2.5, aPart));
  b += glint * 1.2;

  // 9. Shine (on turned home position)
  float band = home.y - home.x * 0.5 - uShine;
  float shine = exp(-band * band * 4.);
  b += shine * 1.3;

  vB = b; vA = mix(0.75, 1., e); vShine = shine; vGlint = glint; vLens = isLens;

  vec4 mv = modelViewMatrix * vec4(pos, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.45 + r2 * r2 * 1.3) * (1. + shine * 0.6) / -mv.z;
}`;

export const bustFrag = /* glsl */`
uniform vec3 uInk, uBlue, uCream;
varying float vB, vA, vShine, vGlint, vLens;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  float a = exp(-16. * r * r) * vA;
  vec3 ink = mix(uInk, uCream, vShine * 0.6);
  ink = mix(ink, uBlue, 0.6 * vLens);
  ink = mix(ink, uBlue, vGlint * 0.7);
  gl_FragColor = vec4(ink * vB * a, 1.);
}`;

export const lightVert = /* glsl */`
uniform float uOn, uDpr;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 240. * uDpr * uOn / -mv.z;
}`;
export const lightFrag = /* glsl */`
uniform float uOn;
void main(){
  float r = length(gl_PointCoord - 0.5) * 2.;
  if (r > 1.) discard;
  float core = 1. - smoothstep(0.08, 0.14, r);
  float glow = exp(-4. * r) * 0.45 + exp(-12. * r) * 0.7;
  gl_FragColor = vec4(vec3(core + glow) * uOn, 1.);
}`;

export const dustVert = /* glsl */`
uniform float uTime, uDpr, uOn;
attribute float aRand;
varying float vB;
void main(){
  vec3 p = position;
  p.y = mod(p.y + 6. + uTime * (0.03 + aRand * 0.05), 12.) - 6.;
  p.x += sin(uTime * 0.2 + aRand * 40.) * 0.15;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 22. * uDpr * (0.5 + aRand) / -mv.z;
  vB = (0.1 + aRand * 0.18) * uOn;
}`;
export const dustFrag = /* glsl */`
uniform vec3 uInk;
varying float vB;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  float a = exp(-16. * r * r);
  gl_FragColor = vec4(uInk * vB * a, 1.);
}`;

export const proxyVert = /* glsl */`
uniform vec2 uHead;
uniform vec3 uNeck, uBodyPivot;
uniform float uOn;
attribute float aHeadW;
mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
void main(){
  mat3 Rb = rotY(uHead.x * 0.4);
  vec3 p1 = Rb * (position - uBodyPivot) + uBodyPivot;
  vec3 neck1 = Rb * (uNeck - uBodyPivot) + uBodyPivot;
  mat3 Rh = rotY(uHead.x * 0.6 * aHeadW) * rotX(uHead.y * aHeadW);
  vec3 home = Rh * (p1 - neck1) + neck1;
  vec3 p = mix(uBodyPivot, home, uOn);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;

export const proxyFrag = /* glsl */`
void main(){ gl_FragColor = vec4(0.); }`;
