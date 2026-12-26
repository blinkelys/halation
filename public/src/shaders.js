'use strict';
// Pass 1 (scene) paints the gradient in linear light.
// Pass 2 (finish) adds focus, glow, print effects and grain.
const VERT = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2. - 1., 0., 1.);
}`;

const SCENE = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec3 pal[6];
uniform int count, style;
uniform float aspect, time, seed, scale, warp, angle, soft, ribs, ribCount;

vec3 toLinear(vec3 c) { // OKLab to linear sRGB
  float l = c.x + .3963377774 * c.y + .2158037573 * c.z;
  float m = c.x - .1055613458 * c.y - .0638541728 * c.z;
  float s = c.x - .0894841775 * c.y - 1.2914855480 * c.z;
  l = l*l*l; m = m*m*m; s = s*s*s;
  return vec3(4.0767416621*l - 3.3077115913*m + .2309699292*s,
             -1.2684380046*l + 2.6097574011*m - .3413193965*s,
             -.0041960863*l - .7034186147*m + 1.7076147010*s);
}
vec3 ramp(float t) {
  t = (1. - abs(mod(t, 2.) - 1.)) * float(count - 1);
  int i = min(int(t), count - 2);
  float f = t - float(i);
  return mix(pal[i], pal[i + 1], mix(smoothstep(.5 - .5*soft - .01, .5 + .5*soft + .01, f), f, soft * .5));
}
void main() {
  vec2 p = (uv - .5) * vec2(aspect, 1.);
  float shade = 1.;
  if (ribs > 0.) { // fluted glass
    float f = fract(p.x * ribCount) * 2. - 1.;
    p.x += f * abs(f) * ribs * .22;
    shade = 1. - .22 * ribs * pow(abs(f), 5.);
  }
  float a = radians(angle), t = time * .35;
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p * scale;
  for (float i = 1.; i < 4.5; i++)
    q += warp * .42 / i * sin(q.yx * i * 1.45 + vec2(t, t * .83) + seed * vec2(1., 1.7) + i * 1.3);

  vec3 c;
  if (style == 0) { // folds
    float v = q.x * .95 + .28 * sin(q.y * 1.6 + t * .6 + seed) + t * .12;
    float f = fract(v);
    c = ramp(f * smoothstep(1., .965, f));
  } else if (style == 1) { // mesh
    vec3 sum = vec3(0.); float w = 0.;
    for (int i = 0; i < count; i++) {
      float k = float(i) * 2.399 + seed;
      vec2 at = vec2(.72, .46) * vec2(sin(k * 1.7 + t * .5), cos(k * 2.3 - t * .4));
      float d = 1. / pow(dot(q - at, q - at) + .03, 1.2 + (1. - soft) * 3.);
      sum += pal[i] * d; w += d;
    }
    c = sum / w;
  } else if (style == 2) { // silk
    float v = sin(q.x * 1.7 + sin(q.y * 2.1 + t) * .9) + sin(q.y * 1.3 - q.x * .8 + seed + t * .5);
    c = ramp(.5 + v * .3);
    c.x += .05 * sin(v * 9.);
  } else if (style == 3) { // linear
    c = ramp(.5 + q.x * .55 + .06 * sin(t));
  } else if (style == 4) { // orb
    c = ramp(length(q + .08 * vec2(sin(t * .7), cos(t * .6))) * 1.35);
  } else { // sweep
    vec2 s = q + .12 * vec2(sin(t * .5), cos(t * .4));
    c = ramp((atan(s.y, s.x) + t * .3) / 3.14159265);
  }
  o = vec4(max(toLinear(c), 0.) * shade, 1.);
}`;

const FINISH = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv; out vec4 o;
uniform sampler2D scene;
uniform vec2 res, focus;
uniform float px, frame, blur, sharp, glow, fringe, vignette, grain, grainSize, grit,
  halftone, dotSize, bands, light, contrast, saturation, level;

float hash(ivec2 p, int s) {
  uvec3 v = uvec3(p, s) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return float(v.x >> 8u) / 16777216.;
}
float noise(vec2 p, int s) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(hash(i, s), hash(i + ivec2(1,0), s), f.x),
             mix(hash(i + ivec2(0,1), s), hash(i + ivec2(1,1), s), f.x), f.y);
}
vec3 disc(vec2 at, float r) { // r: blur radius as a share of the height
  float texels = r * float(textureSize(scene, 0).y);
  if (texels < .5) return textureLod(scene, at, 0.).rgb;
  float lod = max(0., log2(texels * .3));
  vec3 sum = vec3(0.);
  for (float i = .5; i < 40.; i++) {
    float a = i * 2.399963;
    sum += textureLod(scene, at + sqrt(i / 40.) * r * vec2(cos(a) * res.y / res.x, sin(a)), lod).rgb;
  }
  return sum / 40.;
}
float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }

void main() {
  vec2 asp = vec2(res.x / res.y, 1.), frag = uv * res / px, mid = uv - .5;
  float r = blur * .09 * smoothstep(sharp * .8, sharp * .8 + .55, distance(uv * asp, focus * asp) + .001);
  vec3 c = disc(uv, r);
  if (fringe > 0.) {
    vec2 d = mid * fringe * .07;
    c.r = disc(uv - d, r).r; c.b = disc(uv + d, r).b;
  }
  if (glow > 0.) c = 1. - (1. - min(c, 1.)) * (1. - min(disc(uv, .16), 1.) * glow * .8);
  c = min(c, 1.);
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));

  c = (c - .5) * contrast + .5 + light;
  c = max(mix(vec3(luma(c)), c, saturation), 0.);
  c *= 1. - vignette * smoothstep(.25, 1.05, length(mid) * 1.45);
  if (bands > 1.) c = floor(c * bands + .5) / bands;
  float l = clamp(luma(c), 0., 1.);

  if (halftone > 0.) {
    vec2 g = mat2(.866, -.5, .5, .866) * frag / dotSize;
    float d = length(fract(g) - .5), radius = .72 * sqrt(1. - l), aa = 1. / (dotSize * px);
    vec3 print = mix(mix(c, vec3(1.), .35), c * .55, smoothstep(radius + aa, radius - aa, d));
    c = mix(c, print, halftone);
  }
  if (grit > 0.) { // static dust and worn patches
    float n = noise(frag / 1.6, 7) * .5 + noise(frag / 4.5, 8) * .3 + noise(frag / 38., 9) * .2;
    c *= 1. - .75 * smoothstep(.70 - .16 * grit, .76 - .10 * grit, n) * min(1., grit * 1.5);
    float m = noise(frag / 1.3 + 90., 17) * .55 + noise(frag / 6., 18) * .45;
    c += .45 * smoothstep(.80 - .12 * grit, .86 - .08 * grit, m) * min(1., grit * 1.5);
  }
  if (grain > 0.) {
    ivec2 g = ivec2(frag * px / max(1., grainSize * px));
    float n = hash(g, int(frame)) + hash(g, int(frame) + 4099) - 1.;
    c += n * grain * .5 * (.35 + .65 * (1. - abs(2. * l - 1.)));
  }
  // Dither hides banding, but true black has to stay at zero.
  o = vec4(clamp(c, 0., 1.) * level + (hash(ivec2(gl_FragCoord.xy), 3) - .5) / 255. * min(1., level * 20.), 1.);
}`;
