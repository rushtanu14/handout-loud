// A real place, traced in a shader: the edge of a station platform at night, with the yellow domes that mark it.

const SHADER = `#version 300 es
precision highp float;
uniform vec2 size;
uniform vec3 eye, at;
uniform float zoom, blur, focus, train, lamp, seed;
out vec4 color;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return s; }

const float EDGE = 2.35;

float map(vec3 p) {
  float slab = max(p.y, p.z - EDGE);
  float d = min(slab, p.y + 5.);
  if (abs(p.z) < 1.9) {
    d = min(d, max(p.y - .035, abs(p.z) - 1.5));
    vec3 q = vec3(fract(p.x) - .5, p.y - .035, p.z - clamp(floor(p.z + .5), -1., 1.));
    float dome = (length(vec3(q.x, q.y * 1.5, q.z)) - .315) / 1.5;
    float top = q.y - .15;
    float k = .05, h = clamp(.5 + .5 * (dome - top) / k, 0., 1.);
    d = min(d, mix(top, dome, h) + k * h * (1. - h));
  }
  // Two rails, catching the light down on the track.
  d = min(d, length(vec2(p.y + 4.4, p.z - 5.2)) - .22);
  return min(d, length(vec2(p.y + 4.4, p.z - 9.2)) - .22);
}
vec3 normal(vec3 p) {
  vec2 e = vec2(.0015, 0);
  return normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
}
float shadow(vec3 p, vec3 dir, float far, float hard) {
  float lit = 1., t = .02;
  for (int i = 0; i < 36 && t < far; i++) {
    float d = map(p + dir * t);
    lit = min(lit, hard * d / t);
    if (lit < .005) return 0.;
    t += clamp(d, .015, .6);
  }
  return clamp(lit, 0., 1.);
}

const vec3 YELLOW = vec3(.95, .45, .012);

vec3 shade(vec3 p, vec3 dir) {
  vec3 n = normal(p);
  float strip = step(abs(p.z), 1.5) * step(-.01, p.y);
  float grain = fbm(p.xz * 9.), wide = fbm(p.xz * .7 + 4.);
  vec3 base = mix(vec3(.17, .17, .16) * (.7 + .5 * grain) * (.75 + .5 * wide), YELLOW * (.86 + .2 * grain), strip);
  // Seams between the slabs, and the dirt that collects in them.
  float seam = strip * smoothstep(.035, .0, abs(mod(p.x + 1.5, 3.) - 1.5) );
  base *= 1. - .75 * seam;
  if (p.y < -.5) base = vec3(.03);
  float open = clamp(.35 + .65 * map(p + n * .22) / .22, 0., 1.);

  // A row of cold lamps overhead, up the platform.
  vec3 key = normalize(vec3(-.25, .62, -.75));
  float k = max(dot(n, key), 0.) * shadow(p + n * .004, key, 5., 14.);
  vec3 half1 = normalize(key - dir);
  vec3 sum = base * vec3(.82, .92, 1.08) * k * lamp * 1.35;
  sum += vec3(.8, .92, 1.1) * pow(max(dot(n, half1), 0.), 42.) * k * lamp * .22 * (.4 + grain);
  sum += base * vec3(.5, .6, .8) * open * lamp * .2;

  // The train's headlight, warm, low and moving.
  vec3 to = vec3(train, 1.5, 6.4) - p;
  float away = length(to);
  to /= away;
  float beam = 420. / (away * away + 26.);
  float t = max(dot(n, to), 0.) * shadow(p + n * .004, to, min(away, 6.), 11.);
  vec3 half2 = normalize(to - dir);
  sum += base * vec3(1.25, .98, .66) * t * beam;
  sum += vec3(1.2, .95, .7) * pow(max(dot(n, half2), 0.), 60.) * t * beam * .5 * (.35 + grain);
  if (p.y < -.5) sum += vec3(1., .85, .6) * pow(max(dot(n, half2), 0.), 24.) * beam * .8;
  return sum;
}

vec3 look(vec2 where, vec2 lens) {
  vec3 f = normalize(at - eye), r = normalize(cross(f, vec3(0., 1., 0.))), u = cross(r, f);
  vec3 dir = normalize(f * zoom + r * where.x + u * where.y);
  vec3 target = eye + dir * (focus / dot(dir, f));
  vec3 from = eye + (r * lens.x + u * lens.y) * blur;
  dir = normalize(target - from);
  // Nothing is higher than this, so the ray can begin there.
  float t = max(0., (from.y - .4) / max(-dir.y, .0001));
  if (dir.y > -.0005) t = 0.;
  float far = 90.;
  for (int i = 0; i < 110; i++) {
    float d = map(from + dir * t);
    if (d < .0006 * t * .5 + .0002) break;
    t += d * .92;
    if (t > far) break;
  }
  vec3 c = vec3(0.);
  if (t < far) c = shade(from + dir * t, dir);
  // Damp night air: the far end sinks into the dark, warm where the train is.
  vec3 air = mix(vec3(.004, .005, .008), vec3(.16, .11, .06), exp(-abs(train - (from + dir * min(t, 60.)).x) * .05) * smoothstep(75., 5., train) * .8);
  return mix(c, air, 1. - exp(-t * t * .0011));
}

void main() {
  vec3 sum = vec3(0.);
  const int RAYS = 14;
  for (int i = 0; i < RAYS; i++) {
    float a = float(i) * 2.399963, r = sqrt((float(i) + .5) / float(RAYS));
    float turn = hash(gl_FragCoord.xy + seed) * 6.283;
    vec2 lens = r * vec2(cos(a + turn), sin(a + turn));
    vec2 jitter = vec2(fract(float(i) * .7549 + .5), fract(float(i) * .5698 + .5)) - .5;
    sum += min(look((gl_FragCoord.xy + jitter - .5 * size) / size.y, lens), vec3(6.));
  }
  vec3 c = sum / float(RAYS);
  // Film-like curve, then to screen values.
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  vec2 v = gl_FragCoord.xy / size - .5;
  c *= 1. - dot(v, v) * .55;
  color = vec4(pow(clamp(c, 0., 1.), vec3(1. / 2.2)), 1.);
}`;

type Three = [x: number, y: number, z: number];
export interface Shot {
  eye: Three;
  at: Three;
  zoom: number;
  /** How wide the lens is open: 0 keeps everything sharp. */
  blur: number;
  focus: number;
  lamp: number;
  /** Where the train is along the platform. */
  train: number;
}

export function stage3d(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false })!;
  const program = gl.createProgram();
  for (const [type, source] of [
    [
      gl.VERTEX_SHADER,
      "#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }",
    ],
    [gl.FRAGMENT_SHADER, SHADER],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader)!);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.enable(gl.SCISSOR_TEST);
  const place = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform2f(place("size"), canvas.width, canvas.height);
  return (shot: Shot, seed = 0) => {
    for (const [name, value] of Object.entries({ eye: shot.eye, at: shot.at })) gl.uniform3f(place(name), ...value);
    for (const [name, value] of Object.entries({
      train: shot.train,
      seed,
      zoom: shot.zoom,
      blur: shot.blur,
      focus: shot.focus,
      lamp: shot.lamp,
    }))
      gl.uniform1f(place(name), value);
    // In strips, because the system stops anything that keeps the graphics chip busy for too long.
    const strips = 12;
    for (let i = 0; i < strips; i++) {
      gl.scissor(0, (i * canvas.height) / strips, canvas.width, canvas.height / strips);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.finish();
    }
    if (gl.isContextLost()) throw new Error("The graphics chip gave up. Film fewer scenes at once.");
  };
}
