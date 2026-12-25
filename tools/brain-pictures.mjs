// Makes the files in src/assets/brain2d from the real shader in brain.js, for browsers without WebGL2.
// Run it again after changing the shader or brain.webp:  node tools/brain-pictures.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const { chromium } = createRequire(new URL('../tests/package.json', import.meta.url))('playwright-core');
const SRC = new URL('../src/', import.meta.url);
const OUT = new URL('assets/brain2d/', SRC);
const TYPES = { '.js': 'text/javascript', '.webp': 'image/webp' };

// The light stays where it is when the brain turns, so every angle the brain rests at has its own picture.
// `skin` is the size the brain has on screen, because the shader adds fine skin up close.
const PICTURES = [
  { name: 'tilted', angle: -0.16, height: 1808, skin: 1000, quality: 0.92 },
  { name: 'upright', angle: 0, height: 2712, skin: 2300, quality: 0.9 },
  { name: 'turned', angle: -1.15, height: 2712, skin: 3200, quality: 0.86 },
  { name: 'sideways', angle: Math.PI / 2, height: 3616, skin: 2300, quality: 0.9 },
];
const LIGHT = { width: 744, height: 904 };

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage();
await page.route('**/*', (route) => {
  const path = new URL(route.request().url()).pathname.slice(1);
  if (!path) return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
  return route.fulfill({ contentType: TYPES[extname(path)], body: readFileSync(new URL(path, SRC)) });
});
await page.goto('http://brain.test/');
await page.evaluate(async () => {
  // brain.js draws on this canvas, and its shader is caught on the way
  let shader = '';
  const caught = document.createElement('canvas');
  const real = caught.getContext('webgl2');
  const listen = real.shaderSource.bind(real);
  real.shaderSource = (s, code) => {
    if (code.includes('uniform')) shader = code;
    listen(s, code);
  };
  const { brain } = await import('/js/brain.js');
  if (!(await brain(caught, () => ({ x: 0, y: 0, s: 1, r: 0, p: 0 }), { matches: true }).ready)) throw Error('no WebGL2');
  const image = new Image();
  image.src = '/assets/brain.webp';
  await image.decode();

  const swap = (code, from, to) => {
    if (code.split(from).length !== 2) throw Error(`The shader changed, look for: ${from}`);
    return code.replace(from, to);
  };
  // the brain stays upright in the picture, only the light turns
  const upright = swap(shader, 'vec2 v=vec2(c*b.x+s*b.y,-s*b.x+c*b.y);', 'vec2 v=b;');
  const noGrain = swap(upright, 'col+=(fract(sin(dot(px,vec2(12.9898,78.233)))*43758.5)-.5)/255.;', '');
  // red's order in 16 bits, how open the fold is, which way it faces, and how steep it is
  const data = swap(
    swap(
      swap(noGrain, 'void main(){', 'vec4 D1=vec4(0),D2=vec4(0);uniform float Y;void main(){'),
      ' col=(mix(dk,rd,on)',
      ' float o16=floor(F*65535.+.5);D1=vec4(floor(o16/256.)/255.,mod(o16,256.)/255.,a,1);' +
        'D2=vec4(fract(atan(n2.y,n2.x)/6.2831853+1.),pow(1.-nz,2.1)*(.18+.82*a),0,1);col=(mix(dk,rd,on)',
    ),
    'o=vec4(col,1);',
    'o=Y<.5?D1:D2;',
  );
  window.draw = (code, width, height, values) => {
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width, height });
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1);gl_Position=vec4(p,0,1);}'],
      [gl.FRAGMENT_SHADER, code],
    ]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const all = { S: height, A: 0, P: 0, t: 0, D: 0, W: -9, B: 1, K: 0, G: 1.5, V: 0, E: 0, X: 0, Z: -9, ...values };
    for (const [name, value] of Object.entries(all)) gl.uniform1f(gl.getUniformLocation(program, name), value);
    gl.uniform2f(gl.getUniformLocation(program, 'R'), width, height);
    gl.uniform2f(gl.getUniformLocation(program, 'C'), width / 2, height / 2);
    gl.uniform2f(gl.getUniformLocation(program, 'L'), -0.5, -0.6);
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return { canvas, gl };
  };
  const text = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  };
  window.picture = async ({ angle, height, skin, quality }, P) => {
    // the skin depends on the size on screen, not on the size of the file
    const code = swap(noGrain, 'smoothstep(1500.,3200.,S)', `smoothstep(1500.,3200.,${skin}.)`);
    const { canvas } = draw(code, Math.round((height * 1488) / 1808), height, { A: angle, P });
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/webp', quality));
    return text(new Uint8Array(await blob.arrayBuffer()));
  };
  window.light = ({ width, height }) =>
    [0, 1].map((Y) => {
      const { gl } = draw(data, width, height, { Y });
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return text(pixels);
    });
});

const size = (name, bytes) => console.log(name.padEnd(20), `${Math.round(bytes.length / 1024)} KB`);
for (const p of PICTURES)
  for (const [color, P] of [['grey', 0], ['red', 1.04]]) {
    const bytes = Buffer.from(await page.evaluate(([p, P]) => picture(p, P), [p, P]), 'base64');
    writeFileSync(new URL(`${p.name}-${color}.webp`, OUT), bytes);
    size(`${p.name}-${color}.webp`, bytes);
  }

// light.bin: five layers, one after the other: order (high, low), openness, direction, steepness.
// Fine differences nobody can see are left out, and each value is saved as the difference from the one
// before it. Both make the file much smaller.
const { width, height } = LIGHT;
const [one, two] = (await page.evaluate((l) => light(l), LIGHT)).map((s) => Buffer.from(s, 'base64'));
const n = width * height;
const layers = Buffer.alloc(n * 5);
const FINE = [1, 16, 4, 4, 4];
for (let y = 0; y < height; y++)
  for (let x = 0; x < width; x++) {
    const from = ((height - 1 - y) * width + x) * 4; // readPixels starts at the bottom
    const to = y * width + x;
    [one[from], one[from + 1], one[from + 2], two[from], two[from + 1]].forEach((v, i) => (layers[i * n + to] = Math.floor(v / FINE[i])));
  }
const packed = Buffer.alloc(layers.length);
for (let i = 0; i < layers.length; i++) packed[i] = layers[i] - (i ? layers[i - 1] : 0);
const bin = deflateRawSync(packed, { level: 9 });
writeFileSync(new URL('light.bin', OUT), bin);
size('light.bin', bin);
for (let i = 0; i < 5; i++) size(`  layer ${i}`, deflateRawSync(packed.subarray(i * n, (i + 1) * n), { level: 9 }));
await browser.close();
