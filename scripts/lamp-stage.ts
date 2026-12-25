// A worksheet on a kitchen table, by day and under one lamp: for the still pictures of the start page, and for the film.
// The domes are station paving, as everywhere in the app: a thin mat, low domes with pale flat tops, and every second row half a
// step along.

const MATS = 16;

const SHADER = `#version 300 es
precision highp float;
uniform vec2 size, shift, sheet;  // the paper's corner is at the origin
uniform vec3 eye, at, lamp, tint, fill, pool;
uniform float zoom, blur, focus, seed, hard, table;
uniform sampler2D print;
uniform vec4 mats[${MATS}];       // x, z of the corner, width and depth
uniform vec2 rows[${MATS}];       // rows of domes, and how many in a row
uniform float ups[${MATS}];       // how much of it has come up through the paper, from its left end on
uniform int count;
out vec4 color;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return s; }

/** The nearer of two, without a crease where they meet. */
float melt(float a, float b, float k) {
  float h = clamp(.5 + .5 * (b - a) / k, 0., 1.);
  return mix(b, a, h) - k * h * (1. - h);
}
/** One mat: how far away it is, and how high up on a dome this is, from 0 to 1. Its corner is at the origin. */
vec2 matAt(vec3 p, vec2 wide, vec2 many, float up) {
  // Every row begins or ends half a step further in, and no dome is cut.
  vec2 cell = vec2(wide.x / (many.y + .4), wide.y / many.x);
  float r = .29 * min(cell.x, cell.y * 1.16), high = r * .7, thick = min(.24, r * .3), top = thick + high * .74;
  // It comes up like a wave that runs along it.
  float soft = max(4., wide.x * .35);
  p.y += (1. - smoothstep(0., 1., clamp((up * (wide.x + soft) - p.x) / soft, 0., 1.))) * (thick + high + .06);
  vec2 q = abs(p.xz - wide * .5) - wide * .5 + .12;
  float edge = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .12;
  float d = max(p.y - thick, (edge + p.y) * .7071);
  float ball = (r * r + high * high) / (2. * high), dome = 1e3;
  for (int odd = 0; odd < 2; odd++) {
    float j = clamp(floor((p.z / cell.y - float(odd)) * .5), 0., ceil((many.x - float(odd)) * .5) - 1.);
    float i = clamp(floor(p.x / cell.x + .05 - .5 * float(odd)), 0., many.y - 1.);
    vec3 middle = vec3((i + .45 + .5 * float(odd)) * cell.x, thick + high - ball, (j * 2. + float(odd) + .5) * cell.y);
    if (many.x > float(odd)) dome = min(dome, length(p - middle) - ball);
  }
  dome = -melt(-dome, top - p.y, high * .5); // pressed flat, with a round edge
  return vec2(melt(dome, d, r * .12), clamp((p.y - thick) / (top - thick), 0., 1.));
}
vec2 matsAt(vec3 p) {
  vec2 near = vec2(1e3, 0.);
  for (int i = 0; i < count; i++) {
    vec4 m = mats[i];
    // Far from a mat its outline is enough, and much quicker.
    float away = length(max(vec3(abs(p.xz - m.xy - m.zw * .5) - m.zw * .5, p.y).xzy, 0.));
    vec2 mat = away > 3. ? vec2(away - 1.5, 0.) : matAt(p - vec3(m.x, 0., m.y), m.zw, rows[i], ups[i]);
    if (mat.x < near.x) near = mat;
  }
  return near;
}
/** How far beside the paper a place is. On it this is negative. */
float beside(vec2 p) {
  vec2 q = abs(p - sheet * .5) - sheet * .5;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.);
}
/** A second sheet lies under the first, a little askew, so the paper has an edge that shows. */
vec2 under(vec2 p) { return mat2(1., .002, -.002, 1.) * (p - vec2(0., sheet.y)) + vec2(.7, sheet.y + .7); }
float map(vec3 p) {
  float sheets = min(max(abs(p.y + .02) - .02, beside(p.xz)), max(abs(p.y + .07) - .02, beside(under(p.xz))));
  return min(min(p.y + .1, sheets), matsAt(p).x);
}
vec3 normal(vec3 p) {
  vec2 e = vec2(.002, 0);
  return normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
}
float shadow(vec3 p, vec3 dir) {
  float lit = 1., t = .02;
  for (int i = 0; i < 60 && t < 9.; i++) {
    float d = map(p + dir * t);
    lit = min(lit, .5 + .5 * hard * d / t);
    if (lit < .0) return 0.;
    t += clamp(d, .012, .5);
  }
  lit = clamp(lit, 0., 1.);
  return lit * lit * (3. - 2. * lit);
}

vec3 shade(vec3 p, vec3 dir, float t) {
  vec3 n = normal(p);
  vec2 on = p.xz / sheet;
  bool paper = on.x > 0. && on.x < 1. && on.y > 0. && on.y < 1.;
  vec2 near = matsAt(p);
  bool mat = near.x < abs(p.y);
  float shine = .03 * table, dull = 18.;
  // The table: dark oiled wood, quiet enough to write on. Its boards run across, a little askew to the paper.
  vec2 w = mat2(.985, -.174, .174, .985) * p.xz;
  float board = floor(w.y / 34.), along = w.x * .05 + board * 7.3;
  float grain = fbm(vec2(along, w.y * .9 + 2.5 * fbm(vec2(along * 1.7, w.y * .12))));
  float pores = noise(vec2(w.x * .7, w.y * 9.));
  float gap = smoothstep(.0, .22, min(fract(w.y / 34.), 1. - fract(w.y / 34.)) * 34.);
  vec3 base = table * vec3(.030, .022, .0165) * (.68 + .64 * grain) * (.92 + .08 * pores) * mix(.5, 1., gap);
  // Less light gets to where one thing lies on another.
  float d = beside(under(p.xz));
  base *= 1. - .75 * exp(-.7 * d);
  if (d < 0.) base = vec3(.93, .92, .89) * (1. - .75 * exp(-2.2 * beside(p.xz)));
  if (mat) {
    // The three yellows that the app draws its domes with: the mat, the side of a dome, and its top.
    base = mix(vec3(.98, .59, .004), mix(vec3(.77, .42, .0), vec3(1., .72, .075), smoothstep(.4, .95, near.y)), smoothstep(.02, .12, near.y));
    base *= .95 + .1 * fbm(p.xz * 5.);
    shine = .2, dull = 30.; // rubber: a wide, soft highlight
  } else if (paper) {
    float lod = log2(max(1., t / size.y / zoom / max(.25, -dir.y) * float(textureSize(print, 0).x) / sheet.x));
    base = textureLod(print, on, lod - .4).rgb;
    base = pow(base, vec3(2.2)) * (.975 + .04 * fbm(p.xz * 3.));
    shine = .0;
  }
  float open = 0.;
  for (int i = 1; i <= 4; i++) open += clamp(map(p + n * .16 * float(i)) / (.16 * float(i)), 0., 1.) * .25;
  open = .25 + .75 * open;

  vec3 sum = base * fill * open * (mat ? 1.8 : 1.); // white paper all around throws light back at the mats
  vec3 to = lamp - p;
  vec3 light = tint * dot(lamp, lamp) / dot(to, to); // tint is the light in the corner of the paper
  to = normalize(to);
  if (mat) sum += base * light * .1 * (1. - n.y); // the yellow all around lights up the dark side of a dome
  float wrap = mat ? .05 : 0.;
  light *= max((dot(n, to) + wrap) / (1. + wrap), 0.) * shadow(p + n * .006, to);
  sum += base * light;
  // On a dome the highlight sits where the lamp is, as in the app's own drawing, and not where the camera is.
  sum += light * pow(max(dot(n, normalize(to + (mat ? vec3(0., 1., 0.) : -dir))), 0.), dull) * shine;
  // The edge of the lamp's light, if it has one.
  return pool.z > 0. ? sum * mix(.045, 1., exp(-pow(length(p.xz - pool.xy) / pool.z, 2.6))) : sum;
}

vec3 look(vec2 where, vec2 lens) {
  vec3 f = normalize(at - eye), r = normalize(cross(f, vec3(0., 1., 0.))), u = cross(r, f);
  vec3 dir = normalize(f * zoom + r * where.x + u * where.y);
  vec3 target = eye + dir * (focus / dot(dir, f));
  vec3 from = eye + (r * lens.x + u * lens.y) * blur;
  dir = normalize(target - from);
  if (dir.y > -.0005) return vec3(0.);
  float t = max(0., (from.y - 2.5) / -dir.y); // nothing is higher than this, so the ray can begin there
  for (int i = 0; i < 260; i++) {
    float d = map(from + dir * t);
    if (d < .00003 * t + .0004) break;
    t += d * .6; // the next dome can be closer than the one of this cell
    if (t > 700.) return vec3(0.);
  }
  return shade(from + dir * t, dir, t);
}

void main() {
  vec3 sum = vec3(0.);
  const int RAYS = 14;
  for (int i = 0; i < RAYS; i++) {
    float a = float(i) * 2.399963, r = sqrt((float(i) + .5) / float(RAYS));
    float turn = hash(gl_FragCoord.xy + seed) * 6.283;
    vec2 lens = r * vec2(cos(a + turn), sin(a + turn));
    vec2 jitter = fract(vec2(float(i) * .7549, float(i) * .5698) + .5 + seed * vec2(.618, .414)) - .5;
    sum += min(look((gl_FragCoord.xy + jitter - .5 * size) / size.y - shift, lens), vec3(6.));
  }
  color = vec4(sum / float(RAYS), 1.);
}`;

type Three = [x: number, y: number, z: number];

/** Everything is measured in paper: 126 of these are its width. */
export interface Camera {
  /** Where on the paper it looks, from how far, how steep, and from how far to the right. */
  x: number;
  z: number;
  far: number;
  pitch: number;
  yaw: number;
  zoom: number;
  /** Moves the picture inside its frame without turning the camera, in heights of the picture. */
  shift: [x: number, y: number];
  /** How wide the lens is open, and how far away it is sharp. 0 keeps everything sharp. */
  blur: number;
  focus: number;
}
/** Colors are linear light, and 1 makes white paper white. */
export interface Light {
  /** The one lamp, or a window: where it is, and its light in the corner of the paper. */
  lamp: Three;
  tint: Three;
  /** How sharp its shadows are. */
  hard: number;
  /** What comes from everywhere else. */
  fill: Three;
  /** How much of it the table gives back: 1 by day, less when nothing but the sheet should be bright. */
  table: number;
  /** Where on the paper the lamp points, and how far its light goes. Without it everything is lit. */
  pool?: Three;
}
export interface Mat {
  x: number;
  z: number;
  wide: number;
  deep: number;
  rows: number;
  many: number;
  /** How much of it has come up through the paper, from 0 to 1. */
  up?: number;
}

export const eyeOf = ({ x, z, far, pitch, yaw }: Camera): Three => {
  const [p, y] = [pitch, yaw].map((degrees) => (degrees * Math.PI) / 180);
  return [x + far * Math.sin(y) * Math.cos(p), far * Math.sin(p), z + far * Math.cos(y) * Math.cos(p)];
};

/** Draws the desk on a canvas and gives back the light in every pixel, before it is made into a picture. */
export function deskStage(canvas: HTMLCanvasElement, sheet: { picture: TexImageSource; wide: number; deep: number }) {
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false })!;
  if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("This graphics chip cannot count light finely enough.");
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
  const { width, height } = canvas;
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet.picture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const anisotropy = gl.getExtension("EXT_texture_filter_anisotropic");
  if (anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  // The light goes into a picture of its own with real numbers in it, so many passes can be added up.
  const print = gl.getParameter(gl.TEXTURE_BINDING_2D);
  const target = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, target);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  gl.bindTexture(gl.TEXTURE_2D, print);
  gl.viewport(0, 0, width, height);
  const place = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform2f(place("size"), width, height);
  gl.uniform2f(place("sheet"), sheet.wide, sheet.deep);

  return (camera: Camera, { lamp, tint, fill, hard, table, pool = [0, 0, 0] }: Light, mats: Mat[], passes: number, seed = 0) => {
    if (mats.length > MATS) throw new Error(`Room for ${MATS} mats, and there are ${mats.length}.`);
    for (const [name, value] of Object.entries({
      eye: eyeOf(camera),
      at: [camera.x, 0, camera.z] as Three,
      lamp,
      tint,
      fill,
      pool,
    }))
      gl.uniform3f(place(name), ...value);
    for (const [name, value] of Object.entries({ zoom: camera.zoom, blur: camera.blur, focus: camera.focus, hard, table }))
      gl.uniform1f(place(name), value);
    gl.uniform2f(place("shift"), ...camera.shift);
    gl.uniform1i(place("count"), mats.length);
    if (mats.length) {
      gl.uniform4fv(
        place("mats"),
        mats.flatMap(({ x, z, wide, deep }) => [x, z, wide, deep]),
      );
      gl.uniform2fv(
        place("rows"),
        mats.flatMap(({ rows, many }) => [rows, many]),
      );
      gl.uniform1fv(
        place("ups"),
        mats.map(({ up = 1 }) => up),
      );
    }
    const sum = new Float32Array(width * height * 4);
    const once = new Float32Array(sum.length);
    // In strips, because the system stops anything that keeps the graphics chip busy for too long.
    const strips = Math.ceil((width * height) / 60_000);
    for (let pass = 0; pass < passes; pass++) {
      gl.uniform1f(place("seed"), (seed + pass) * 1.37);
      for (let i = 0; i < strips; i++) {
        const from = Math.floor((i * height) / strips);
        gl.scissor(0, from, width, Math.floor(((i + 1) * height) / strips) - from);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.finish();
      }
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, once);
      for (let i = 0; i < sum.length; i++) sum[i] += once[i] / passes;
    }
    if (gl.isContextLost()) throw new Error("The graphics chip gave up. Try a smaller picture.");
    return sum;
  };
}

/**
 * Light to a picture. The brightest of the three colors is bent below white and takes the others along, so yellow stays the same
 * yellow.
 */
export function develop(light: Float32Array, width: number, height: number, exposure = 1): ImageData {
  const picture = new ImageData(width, height);
  const bend = (c: number) => (c < 0.6 ? c : 1 - 0.4 * Math.exp((0.6 - c) / 0.4));
  for (let i = 0; i < width * height; i++) {
    const [x, y] = [i % width, height - 1 - Math.floor(i / width)]; // the canvas counts from the bottom, a picture from the top
    const most = Math.max(light[4 * i], light[4 * i + 1], light[4 * i + 2], 1e-6) * exposure;
    const scale = (bend(most) / most) * exposure;
    for (let k = 0; k < 3; k++)
      picture.data[4 * (y * width + x) + k] = 255 * Math.min(1, light[4 * i + k] * scale) ** (1 / 2.2) + Math.random() - 0.5;
    picture.data[4 * (y * width + x) + 3] = 255;
  }
  return picture;
}
