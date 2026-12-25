// The brain without WebGL2, on a normal 2D canvas. brain.js moves the camera, this file only draws.
// Everything comes from the real shader (see tools/brain-pictures.mjs): pictures of the grey and the red
// brain, and light.bin, which knows when the red reaches each spot and which way each fold faces.
const FILES = 'assets/brain2d/';
const WIDTH = 744; // of light.bin
const HEIGHT = 904;
const SHAPE = 1488 / 1808;
const BACK = '#0b0b0c';
const { PI, max, min, exp, abs, sin, cos, hypot } = Math;

const clamp = (v) => min(1, max(0, v));
const step = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const screen = (light) => light ** (1 / 2.2); // from amounts of light to what a screen shows
const canvas = (w = 1, h = 1) => Object.assign(document.createElement('canvas'), { width: w, height: h });
// A picture with nothing around the brain, or its edges would show as a very faint box.
async function picture(name, outline) {
  const image = new Image();
  image.src = `${FILES}${name}.webp`;
  await image.decode();
  const it = canvas(image.width, image.height);
  const c = it.getContext('2d');
  c.drawImage(image, 0, 0);
  c.globalCompositeOperation = 'destination-in';
  c.imageSmoothingQuality = 'high';
  c.drawImage(await outline, 0, 0, it.width, it.height);
  return it;
}
// The shape of the brain and a little more, in few pixels, so its edge is soft when it is drawn big.
function outlineOf(fold) {
  const it = canvas(62, 75);
  const c = it.getContext('2d');
  const data = c.createImageData(62, 75);
  for (let y = 0; y < 75; y++)
    for (let x = 0; x < 62; x++) {
      let most = 0;
      for (let v = max(0, y * 12 - 18); v < min(HEIGHT, y * 12 + 30); v += 3)
        for (let u = max(0, x * 12 - 18); u < min(WIDTH, x * 12 + 30); u += 3) most = max(most, fold[v * WIDTH + u] & 15);
      data.data[(y * 62 + x) * 4 + 3] = most > 0 ? 255 : 0;
    }
  c.putImageData(data, 0, 0);
  return it;
}

async function loadLight() {
  const answer = await fetch(`${FILES}light.bin`);
  if (!answer.ok) throw Error('light.bin is missing');
  const open = answer.body.pipeThrough(new DecompressionStream('deflate-raw'));
  const all = new Uint8Array(await new Response(open).arrayBuffer());
  for (let i = 1; i < all.length; i++) all[i] += all[i - 1];
  const n = WIDTH * HEIGHT;
  const order = new Uint16Array(n); // when the red gets here, 0 to 4095
  const fold = new Uint16Array(n); // the same in 1024 steps, with how open the fold is in 16
  const slope = new Uint16Array(n); // which way it faces and how steep it is, 64 steps each
  for (let i = 0; i < n; i++) {
    order[i] = all[i] * 16 + all[n + i];
    fold[i] = (order[i] >> 2) * 16 + (all[2 * n + i] >> 2);
    slope[i] = all[3 * n + i] * 64 + all[4 * n + i];
  }
  return { order, fold, slope };
}

// The numbers below are the shader's own.
const redAt = (order, p) => (p < 0.0005 ? 0 : step(p + 0.004, p - 0.026, order));
const GREY = 0.03; // about how bright the two surfaces are
const RED = 0.56;
const SCREEN = Uint8ClampedArray.from({ length: 4097 }, (_, i) => Math.round(255 * screen(i / 4096)));

export async function flatBrain(cv) {
  const g = cv.getContext('2d', { alpha: false });
  if (!g) throw Error('no canvas');
  const lights = loadLight();
  const outline = lights.then((l) => outlineOf(l.fold));
  outline.catch(() => {}); // the same problem is reported by `lights`
  const [light, grey, red] = await Promise.all([
    lights,
    picture('tilted-grey', outline),
    picture('tilted-red', outline),
  ]);
  const ANGLES = { tilted: -0.16, upright: 0, sideways: PI / 2, turned: -1.15 }; // as in tools/brain-pictures.mjs
  const pictures = { tilted: { grey, red, angle: ANGLES.tilted } };
  const loading = {};
  let loaded = 1;
  const loadedSoon = (name) =>
    (loading[name] ??= Promise.all([picture(`${name}-grey`, outline), picture(`${name}-red`, outline)])
      .then(([grey, red]) => {
        pictures[name] = { grey, red, angle: ANGLES[name] };
        loaded++;
      })
      .catch(() => {})); // the picture from another angle stays
  const get = (name) => {
    loadedSoon(name);
    return pictures[name];
  };

  const base = canvas(); // the brain without anything that moves on its own
  const layer = canvas(); // the red part, or the whole picture during the burst
  const mask = canvas(WIDTH, HEIGHT); // where it is red
  const glow = canvas(WIDTH, HEIGHT); // light that is added on top
  const dim = canvas(WIDTH, HEIGHT); // what the light has left
  const shade = canvas(48, 96); // darker behind the clock
  const b = base.getContext('2d', { alpha: false });
  const l = layer.getContext('2d');
  const m = mask.getContext('2d');
  const lit = glow.getContext('2d');
  const dark = shade.getContext('2d');
  const shadows = dim.getContext('2d');
  const maskData = m.createImageData(WIDTH, HEIGHT);
  const maskPixels = new Uint32Array(maskData.data.buffer);
  const alphas = new Uint32Array(4096);
  let was = null; // what `base` shows
  let filled = -1;
  let glowed = null;
  let shaded = -1;
  let wasAlive = false;
  let grown = -1;

  // The light comes from the same side when the brain turns, so the picture depends on the angle.
  function choose(r, s, slow) {
    const side = step(0.62, 0.94, r);
    const other = step(-0.62, -0.78, r);
    const up = s > 1500 ? 1 : step(-0.12, -0.04, r); // the upright one is also sharper
    const parts = [
      ['tilted', 1],
      ['upright', up],
      ['sideways', side],
      ['turned', other],
    ];
    const list = [];
    for (const [name, amount] of parts) {
      if (!amount) continue;
      const p = name === 'tilted' ? pictures.tilted : get(name);
      if (!p) continue;
      if (amount === 1) list.length = 0;
      list.push([p, amount]);
    }
    // a slow computer draws only the one that fits best
    if (slow) return [[list.reduce((a, c) => (c[1] >= 0.5 ? c : a))[0], 1]];
    return list;
  }

  const stand = (c, o) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.translate(o.x, o.y);
    c.rotate(o.r);
  };
  const put = (c, image, s) => c.drawImage(image, (-s * SHAPE) / 2, -s / 2, s * SHAPE, s);
  const plain = (c, alpha = 1, mode = 'source-over') => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = alpha;
    c.globalCompositeOperation = mode;
  };

  function fill(p) {
    if (abs(p - filled) < 0.00025) return;
    filled = p;
    const from = screen(GREY);
    const to = screen(RED);
    for (let i = 0; i < 4096; i++) {
      const on = redAt(i / 4095, p);
      const mixed = (screen(GREY + (RED - GREY) * on) - from) / (to - from);
      alphas[i] = Math.round(255 * mixed) << 24;
    }
    for (let i = 0; i < maskPixels.length; i++) maskPixels[i] = alphas[light.order[i]];
    m.putImageData(maskData, 0, 0);
  }

  function drawBase(o, list) {
    fill(o.p);
    plain(b);
    b.fillStyle = BACK;
    b.fillRect(0, 0, base.width, base.height);
    stand(b, o);
    for (const [p, amount] of list) {
      b.globalAlpha = amount * screen(o.b);
      put(b, p.grey, o.s);
    }
    if (o.p < 0.0005 && !o.burst) return;
    plain(l);
    l.clearRect(0, 0, layer.width, layer.height);
    stand(l, o);
    for (const [p, amount] of list) {
      l.globalAlpha = amount;
      put(l, p.red, o.s);
    }
    l.globalAlpha = 1;
    if (!o.burst) {
      l.globalCompositeOperation = 'destination-in';
      put(l, mask, o.s);
      l.globalCompositeOperation = 'source-over';
    }
    plain(b, screen(o.b) * (o.burst ? screen(max(o.burst, o.p)) : 1));
    b.drawImage(layer, 0, 0);
  }

  /* ---------- light: the edge of the red, the flash, the pulses, the current in the grooves, the red from behind */
  const N = 1024 * 16; // order and openness together, like `fold`
  const table = () => new Float32Array(N);
  const reds = table(); // how much red and grey surface there is
  const greys = table();
  const adds = [table(), table(), table()]; // light that is added
  const faces = () => new Float32Array(64 * 64); // direction and steepness together, like `slope`
  const behind = faces(); // the red light from behind
  // how bright a grey or red surface is that faces this way: with the light where it is now, and in the pictures
  // grey, then red's own red, green and blue
  const shine = [faces(), faces(), faces(), faces()];
  const shown = [faces(), faces(), faces(), faces()];
  let skin = null;
  let glowData = lit.createImageData(WIDTH, HEIGHT);
  let dimData = null;
  let finest = 3;
  let cost = 0;

  const steepness = (j) => (j ? min(0.995, (j + 0.5) / 64) : 0);
  const spot = (x, y, cx, cy, w, h, soft) => step(w + soft, w - soft, abs(x - cx)) * step(h + soft, h - soft, abs(y - cy));
  function addLight(to, amount, r, lx, ly) {
    const [kx, ky, kz] = [lx, ly, 0.72].map((v) => v / hypot(lx, ly, 0.72));
    const half = hypot(kx, ky, kz + 1);
    for (let i = 0; i < 64; i++) {
      const angle = ((i + 0.5) / 64) * 2 * PI + r;
      for (let j = 0; j < 64; j++) {
        const flat = steepness(j);
        const up = Math.sqrt(1 - flat * flat);
        const nx = cos(angle) * flat;
        const ny = sin(angle) * flat;
        const df = max(0, nx * kx + ny * ky + up * kz);
        // what the wet surface reflects: a softbox and a strip light
        const far = 1 + max(2 * up * up - 1, -0.6);
        const ex = (2 * up * nx) / far;
        const ey = (2 * up * ny) / far;
        const box = spot(0.86 * ex + 0.5 * ey, 0.86 * ey - 0.5 * ex, (lx * 0.86 + ly * 0.5) * 0.62, (ly * 0.86 - lx * 0.5) * 0.62, 0.34, 0.13, 0.1);
        const strip = spot(ex, ey, 0.6, 0.32, 0.06, 0.4, 0.07);
        const shiny = max(0, (nx * kx + ny * ky + up * (kz + 1)) / half) ** 16;
        const wet = 0.45 + 0.55 * (1 - up) ** 2;
        const onRed = (box * 0.27 + shiny * 0.13 + strip * 0.09) * wet * 1.35;
        const red = step(0.05, 0.92, df);
        const at = i * 64 + j;
        to[0][at] += amount * (0.036 * (df * df * 1.75 + 0.05) + (box * 0.115 + shiny * 0.035 + strip * 0.05) * wet * 1.43);
        to[1][at] += amount * ((0.2 + 0.78 * red) * (0.16 + df) + onRed);
        to[2][at] += amount * (0.036 * red * (0.16 + df) + onRed * 0.6);
        to[3][at] += amount * ((0.008 + 0.012 * red) * (0.16 + df) + onRed * 0.52);
      }
    }
  }
  // True when the light is not where it was when the pictures were made.
  let lightWas = '';
  let away = false;
  function turnLight(o, list) {
    const now = [o.r, o.lx, o.ly, ...list.flatMap(([p, amount]) => [p.angle, amount])].map((v) => v.toFixed(3)).join();
    if (now === lightWas) return away;
    lightWas = now;
    for (const t of [...shine, ...shown]) t.fill(0);
    addLight(shine, 1, o.r, o.lx, o.ly);
    let rest = 1;
    for (const [p, amount] of [...list].reverse()) {
      addLight(shown, rest * amount, p.angle, -0.5, -0.6);
      rest *= 1 - amount;
    }
    const [[p]] = list.slice(-1);
    away = abs(o.lx + 0.5) + abs(o.ly + 0.6) + abs(o.r - p.angle) > 0.03;
    return away;
  }
  // fine skin, only up close: the same noise as in the shader
  function makeSkin() {
    const h = (x, y) => {
      let a = (x * 123.34) % 1;
      let c = (y * 345.45) % 1;
      const d = a * (a + 34.345) + c * (c + 34.345);
      return ((a + d) * (c + d)) % 1;
    };
    const smooth = (x, y) => {
      const [i, k] = [Math.floor(x), Math.floor(y)];
      const [f, e] = [x - i, y - k].map((t) => t * t * (3 - 2 * t));
      return (
        (h(i, k) * (1 - f) + h(i + 1, k) * f) * (1 - e) + (h(i, k + 1) * (1 - f) + h(i + 1, k + 1) * f) * e
      );
    };
    skin = new Float32Array(WIDTH * HEIGHT);
    for (let y = 0; y < HEIGHT; y++)
      for (let x = 0; x < WIDTH; x++) {
        const u = (x / WIDTH) * SHAPE;
        const v = y / HEIGHT;
        const big = smooth(u * 95, v * 95) - smooth(u * 95 + 0.35, v * 95 + 0.35);
        const small = smooth(u * 260, v * 260) - smooth(u * 260 + 0.35, v * 260 + 0.35);
        skin[y * WIDTH + x] = big * 0.95 + small * 0.5;
      }
  }

  function drawGlow(o, box, list) {
    const started = performance.now();
    const edgeLight = 0.38 * max(o.d, 0.35);
    const pulseLight = 0.18 + o.k * 0.35;
    const pulses = max(o.d, o.k);
    for (let i = 0; i < 1024; i++) {
      const f = i / 1023;
      const on = max(redAt(f, o.p), o.burst);
      const edge = o.p < 0.002 || o.p > 0.985 ? 0 : exp(-(((f - o.p + 0.012) / 0.014) ** 2)) * edgeLight;
      const pulse = pulses && on ? (0.5 + 0.5 * sin(f * 46 - o.t * (1.5 + o.k * 5))) ** 14 * on * pulses * pulseLight : 0;
      const flash = o.wave > -1 ? exp(-(((f - o.wave) / 0.07) ** 2)) * 0.8 * on : 0;
      const near = o.z > 0 && f > 0.02 ? (f - o.z) ** 2 : 9;
      const wide = exp(-near / 0.0011);
      const thin = exp(-near / 0.00009);
      for (let j = 0; j < 16; j++) {
        const a = j ? (j + 0.5) / 16 : 0; // 0 is also everything around the brain
        const open = a ** 1.25 * o.b * 4096;
        const groove = 1 - step(0.12, 0.75, a);
        const own = (edge + pulse) * a;
        const soft = wide * (1.7 * groove + 0.2) * 4096;
        const hot = thin * groove * 1.3 * 4096;
        const at = i * 16 + j;
        const loud = o.v * 0.55 * (0.35 + 0.65 * a) * 0.6;
        reds[at] = on * open;
        greys[at] = (1 - on) * open;
        adds[0][at] = on * open * (loud + own + flash) + soft + hot;
        adds[1][at] = on * open * (loud * 0.04 + own * 0.2 + flash * 0.38) + soft * 0.07 + hot * 0.55;
        adds[2][at] = on * open * (loud * 0.02 + own * 0.12 + flash * 0.28) + soft * 0.03 + hot * 0.38;
      }
    }
    const moved = turnLight(o, list);
    const from = Math.atan2(0.78, 0.62);
    for (let i = 0; i < 64; i++) {
      const facing = 0.16 + 1.5 * max(0, cos(((i + 0.5) / 64) * 2 * PI + o.r - from));
      for (let j = 0; j < 64; j++) behind[i * 64 + j] = o.e * facing * 4096 * (1 - Math.sqrt(1 - steepness(j) ** 2)) ** 2.1;
    }
    const close = step(1500, 3200, o.s);
    if (close && o.e && !skin) makeSkin();
    const rough = close && o.e ? skin : null;

    const { x, y, w, h, by, fine } = box;
    const [W, H] = [w * fine, h * fine];
    for (const c of [glow, dim])
      if (c.width < W || c.height < H) Object.assign(c, { width: max(W, c.width), height: max(H, c.height) });
    if (glowData.width !== W || glowData.height !== H) glowData = lit.createImageData(W, H);
    const out = glowData.data;
    if (moved && (dimData?.width !== W || dimData.height !== H)) dimData = shadows.createImageData(W, H);
    const less = moved && dimData.data;
    const { order, fold, slope } = light;
    const [ar, ag, ab] = adds;
    const [grey, red, pale, blue] = shine;
    const [grey0, red0, pale0, blue0] = shown;
    let to = 0;
    for (let row = 0; row < H; row++) {
      const v = (row + 0.5) / fine - 0.5;
      const top = max(0, Math.floor(v));
      const fy = fine === 1 ? 0 : max(0, v - top);
      const line = (y + top * by) * WIDTH + x;
      for (let col = 0; col < W; col++, to += 4) {
        let spot, at, open, back, lightGrey, lightRed, lightPale, lightBlue, wasGrey, wasRed, wasPale, wasBlue;
        if (fine === 1) {
          spot = line + col * by;
          at = fold[spot];
          open = at & 15;
          const face = slope[spot];
          back = behind[face];
          lightGrey = grey[face];
          lightRed = red[face];
          lightPale = pale[face];
          lightBlue = blue[face];
          if (less) {
            wasGrey = grey0[face];
            wasRed = red0[face];
            wasPale = pale0[face];
            wasBlue = blue0[face];
          }
          if (rough) back *= 1 + close * rough[spot];
        } else {
          // between four spots, the way WebGL reads a picture
          const u = (col + 0.5) / fine - 0.5;
          const left = max(0, Math.floor(u));
          const fx = max(0, u - left);
          spot = line + left;
          const below = spot + WIDTH;
          const a = (1 - fx) * (1 - fy);
          const b = fx * (1 - fy);
          const c = (1 - fx) * fy;
          const d = fx * fy;
          const when = order[spot] * a + order[spot + 1] * b + order[below] * c + order[below + 1] * d;
          open = (fold[spot] & 15) * a + (fold[spot + 1] & 15) * b + (fold[below] & 15) * c + (fold[below + 1] & 15) * d;
          at = (when >> 2) * 16 + ((open + 0.5) | 0);
          const fa = slope[spot];
          const fb = slope[spot + 1];
          const fc = slope[below];
          const fd = slope[below + 1];
          back = behind[fa] * a + behind[fb] * b + behind[fc] * c + behind[fd] * d;
          lightGrey = grey[fa] * a + grey[fb] * b + grey[fc] * c + grey[fd] * d;
          lightRed = red[fa] * a + red[fb] * b + red[fc] * c + red[fd] * d;
          lightPale = pale[fa] * a + pale[fb] * b + pale[fc] * c + pale[fd] * d;
          lightBlue = blue[fa] * a + blue[fb] * b + blue[fc] * c + blue[fd] * d;
          if (less) {
            wasGrey = grey0[fa] * a + grey0[fb] * b + grey0[fc] * c + grey0[fd] * d;
            wasRed = red0[fa] * a + red0[fb] * b + red0[fc] * c + red0[fd] * d;
            wasPale = pale0[fa] * a + pale0[fb] * b + pale0[fc] * c + pale0[fd] * d;
            wasBlue = blue0[fa] * a + blue0[fb] * b + blue0[fc] * c + blue0[fd] * d;
          }
          if (rough) back *= 1 + close * (rough[spot] * a + rough[spot + 1] * b + rough[below] * c + rough[below + 1] * d);
        }
        back *= 0.18 + 0.0513 * open; // deep in a groove there is still a little
        const r = reds[at] * lightRed + greys[at] * lightGrey;
        const g = reds[at] * lightPale + greys[at] * lightGrey;
        const u = reds[at] * lightBlue + greys[at] * lightGrey;
        const brightR = SCREEN[min(4096, r + ar[at] + back) | 0];
        const brightG = SCREEN[min(4096, g + ag[at] + back * 0.055) | 0];
        const brightB = SCREEN[min(4096, u + ab[at] + back * 0.028) | 0];
        if (less) {
          // first darker where the light has gone, then lighter where it is now
          const wasR = SCREEN[min(4096, reds[at] * wasRed + greys[at] * wasGrey) | 0];
          const wasG = SCREEN[min(4096, reds[at] * wasPale + greys[at] * wasGrey) | 0];
          const wasB = SCREEN[min(4096, reds[at] * wasBlue + greys[at] * wasGrey) | 0];
          const deep = min(1, (at & 15) / 5); // the edges of the brain are dark already
          const keepR = brightR < wasR ? 1 - (1 - brightR / wasR) * deep : 1;
          const keepG = brightG < wasG ? 1 - (1 - brightG / wasG) * deep : 1;
          const keepB = brightB < wasB ? 1 - (1 - brightB / wasB) * deep : 1;
          less[to] = 255 * keepR;
          less[to + 1] = 255 * keepG;
          less[to + 2] = 255 * keepB;
          less[to + 3] = 255;
          out[to] = brightR - wasR * keepR;
          out[to + 1] = brightG - wasG * keepG;
          out[to + 2] = brightB - wasB * keepB;
        } else {
          out[to] = brightR - SCREEN[min(4096, r) | 0];
          out[to + 1] = brightG - SCREEN[min(4096, g) | 0];
          out[to + 2] = brightB - SCREEN[min(4096, u) | 0];
        }
        out[to + 3] = 255;
      }
    }
    lit.putImageData(glowData, 0, 0);
    if (moved) shadows.putImageData(dimData, 0, 0);
    cost += (performance.now() - started - cost) * 0.2;
    if (cost > 14 && finest > 1) {
      finest--; // a slow computer gets softer light, never a slow page
      cost = 0;
    }
    return moved;
  }

  // The part of the brain that is on screen, in pixels of light.bin. Close up that is only a small piece.
  function visible(o) {
    const c = cos(o.r);
    const s = sin(o.r);
    const xs = [];
    const ys = [];
    for (const px of [0, cv.width])
      for (const py of [0, cv.height]) {
        const dx = (px - o.x) / o.s;
        const dy = (py - o.y) / o.s;
        xs.push(((c * dx + s * dy) / SHAPE + 0.5) * WIDTH);
        ys.push((c * dy - s * dx + 0.5) * HEIGHT);
      }
    const by = o.s < 1000 ? 2 : 1;
    const x = max(0, Math.floor(min(...xs)) - 2);
    const y = max(0, Math.floor(min(...ys)) - 2);
    const w = Math.floor((min(WIDTH - 1, max(...xs) + 3) - x) / by);
    const h = Math.floor((min(HEIGHT - 1, max(...ys) + 3) - y) / by);
    const fine = o.slow ? 1 : min(finest, o.s > 5000 ? 3 : o.s > 2400 ? 2 : 1);
    return w > 1 && h > 1 ? { x, y, w, h, by, fine } : null;
  }

  function drawShade(d) {
    shaded = d;
    const data = dark.createImageData(48, 96);
    for (let y = 0; y < 96; y++)
      for (let x = 0; x < 48; x++) {
        const v = (y + 0.5) / 96;
        const middle = (((x + 0.5) / 48 - 0.5) / 0.52) ** 2 + ((v - 0.49) / 0.4) ** 2;
        const bright = (1 - 0.5 * d * exp(-middle * 1.1)) * (1 - d * (0.8 * step(0.8, 0.97, v) + 0.72 * step(0.15, 0, v)));
        data.data[(y * 48 + x) * 4 + 3] = 255 * (1 - screen(bright));
      }
    dark.putImageData(data, 0, 0);
  }

  // The first light on opening: a circle that grows from the middle.
  function drawFirstLight(o) {
    const end = ((o.grow + 0.02) / 1.5) * o.s;
    stand(g, o);
    const circle = g.createRadialGradient(0, 0, 0, 0, 0, max(1, end));
    for (let i = 0; i <= 12; i++) {
      const at = (i / 12) * (o.grow + 0.02);
      const hidden = 1 - screen(step(o.grow + 0.02, o.grow - 0.18, at));
      circle.addColorStop(i / 12, `rgba(11,11,12,${hidden})`);
    }
    g.fillStyle = circle;
    const far = hypot(cv.width, cv.height) * 2;
    g.fillRect(-far, -far, far * 2, far * 2);
  }

  // The drop: speed lines from the middle of the screen.
  const noise = (x, y) => {
    const h = (x, y) => {
      let a = (x * 123.34) % 1;
      let c = (y * 345.45) % 1;
      const d = a * (a + 34.345) + c * (c + 34.345);
      a += d;
      c += d;
      return (a * c) % 1;
    };
    const i = Math.floor(x);
    const f = x - i;
    const t = f * f * (3 - 2 * f);
    return h(i + 200, y) * (1 - t) + h(i + 201, y) * t;
  };
  const RAYS = 720;
  const LEVELS = 10;
  const reach = Array.from({ length: RAYS }, (_, i) => {
    const angle = ((i + 0.5) / RAYS) * 2 * PI - PI;
    return 0.3 * noise(angle * 22, 3) + 0.22 * noise(angle * 85, 9);
  });
  // Lines that reach equally far are drawn together, through a mask. One by one would be far too slow.
  const longest = max(...reach);
  const still = canvas();
  const streak = canvas();
  const sum = canvas();
  const k = streak.getContext('2d');
  let masks = null;
  function makeMasks() {
    masks ??= Array.from({ length: LEVELS }, (_, level) => {
      const it = canvas(900, 900);
      const c = it.getContext('2d');
      c.translate(450, 450);
      reach.forEach((r, i) => {
        if (min(LEVELS - 1, Math.floor((r / longest) * LEVELS)) !== level) return;
        const from = (i / RAYS) * 2 * PI - PI;
        const to = from + (2 * PI) / RAYS + 0.003;
        c.moveTo(0, 0);
        c.lineTo(cos(from) * 700, sin(from) * 700);
        c.lineTo(cos(to) * 700, sin(to) * 700);
      });
      c.fill();
      return it;
    });
  }
  function drawBurst(x, slow) {
    makeMasks();
    const part = slow ? 0.4 : 0.6; // it is over in less than a second
    const W = Math.round(cv.width * part);
    const H = Math.round(cv.height * part);
    for (const c of [streak, still, sum]) if (c.width !== W || c.height !== H) Object.assign(c, { width: W, height: H });
    still.getContext('2d').drawImage(cv, 0, 0, W, H);
    const all = sum.getContext('2d');
    const far = hypot(W, H);
    masks.forEach((mask, i) => {
      const big = 1 / (1 - (x * longest * (i + 0.5)) / LEVELS);
      k.globalCompositeOperation = 'copy';
      k.drawImage(still, (W - W * big) / 2, (H - H * big) / 2, W * big, H * big);
      k.globalCompositeOperation = 'destination-in';
      k.drawImage(mask, (W - far) / 2, (H - far) / 2, far, far);
      all.drawImage(streak, 0, 0);
    });
    g.imageSmoothingQuality = 'low';
    g.drawImage(sum, 0, 0, cv.width, cv.height);
  }

  // Soon after the first picture: the one for a session, so it is there when someone presses Start. Then every
  // file is fetched once more through sw.js, which keeps it. On a first visit sw.js starts later than the brain,
  // and without this there would be no brain when the app is opened without internet.
  setTimeout(async () => {
    const next = innerWidth > innerHeight ? 'sideways' : 'upright';
    await loadedSoon(next);
    makeMasks();
    const worker = navigator.serviceWorker;
    if (worker && !worker.controller)
      await new Promise((go) => {
        worker.addEventListener('controllerchange', go, { once: true });
        setTimeout(go, 20_000);
      });
    const files = Object.keys(ANGLES).flatMap((name) => [`${name}-grey.webp`, `${name}-red.webp`]);
    for (const file of ['light.bin', ...files]) await fetch(FILES + file).catch(() => {});
  }, 1200);

  // o: x, y and s in pixels of the canvas, lx and ly = where the light is, r, p, b, d, k and e as in `pose`, v = how loud, z = where the
  // current is, wave = where the flash is, burst, grow = how far the first light has come, t in seconds
  return function draw(o) {
    if (o.cleared) {
      Object.assign(base, { width: cv.width, height: cv.height });
      Object.assign(layer, { width: cv.width, height: cv.height });
      was = null;
    }
    const list = choose(o.r, o.s, o.slow);
    const moved =
      !was ||
      abs(o.x - was.x) + abs(o.y - was.y) + abs(o.s - was.s) + abs(o.r - was.r) * o.s > 0.2 ||
      abs(o.p - was.p) > 0.00025 ||
      abs(o.b - was.b) > 0.002 ||
      o.burst !== was.burst ||
      loaded !== was.loaded;
    if (moved) {
      drawBase(o, list);
      was = { ...o, loaded };
    }
    const alive = o.v > 0.004 || o.e > 0 || o.wave > -1 || o.d > 0.01 || o.k > 0.01 || o.z > 0 || o.burst > 0;
    if (!moved && !alive && !wasAlive && grown === o.grow) return;
    wasAlive = alive;
    grown = o.grow;

    const box = visible(o);
    const late = !glowed || o.t - glowed.t > 0.03 || o.t < glowed.t;
    if (box && (moved || late)) {
      glowed = { t: o.t, box, dimmed: drawGlow(o, box, list) };
    }

    const swell = 1 + o.v * 0.012;
    g.imageSmoothingQuality = 'high';
    plain(g);
    // It swells from the middle of the brain. If that is off screen, the picture moves away from an edge, and
    // without something under it the light of every frame would add up there.
    if (swell > 1 && (o.x < 0 || o.y < 0 || o.x > cv.width || o.y > cv.height)) g.drawImage(base, 0, 0);
    g.setTransform(swell, 0, 0, swell, o.x * (1 - swell), o.y * (1 - swell));
    g.drawImage(base, 0, 0);
    if (box && glowed) {
      const { x, y, w, h, by, fine } = glowed.box;
      const s = o.s * swell;
      stand(g, o);
      const unit = s / HEIGHT;
      const place = [(x - WIDTH / 2) * unit, (y - HEIGHT / 2) * unit, w * by * unit, h * by * unit];
      if (glowed.dimmed) {
        g.globalCompositeOperation = 'multiply';
        g.drawImage(dim, 0, 0, w * fine, h * fine, ...place);
      }
      g.globalCompositeOperation = 'lighter';
      g.drawImage(glow, 0, 0, w * fine, h * fine, ...place);
    }
    plain(g);
    if (o.grow < 1.5) drawFirstLight(o);
    plain(g);
    if (o.burst > 0.001) drawBurst(o.burst, o.slow);
    if (o.d > 0.002) {
      if (abs(shaded - o.d) > 0.002) drawShade(o.d);
      plain(g);
      g.drawImage(shade, 0, 0, cv.width, cv.height);
    }
  };
}
