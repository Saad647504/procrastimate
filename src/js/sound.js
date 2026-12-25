// All sound goes through here: short effects, background loops, and the beats.
let ctx = null,
  out,
  an,
  buf = {},
  on = true,
  bg = null,
  talk = null,
  lv = 0;
const data = new Uint8Array(512);
const FX = ['tap', 'dial', 'lock', 'pause', 'resume', 'beat', 'done', 'goal', 'save', 'send', 'reply', 'no'],
  VOL = {
    tap: 0.3,
    dial: 0.34,
    lock: 0.75,
    pause: 0.5,
    resume: 0.5,
    beat: 0.62,
    done: 0.8,
    goal: 0.6,
    save: 0.45,
    send: 0.35,
    reply: 0.42,
    no: 0.5,
  };
// Browsers only allow sound after a click, a tap or a key press. On a touch screen the start of a tap isn't enough,
// only the end of it is.
function wake(e) {
  if (e?.type === 'pointerdown' && e.pointerType !== 'mouse') return;
  if (!ctx) {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createDynamicsCompressor();
    out.threshold.value = -10;
    out.ratio.value = 4;
    out.connect(ctx.destination);
    an = ctx.createAnalyser();
    an.fftSize = 512;
    an.connect(out);
    FX.forEach((n) => load(`assets/sfx/${n}.mp3`).catch(() => {}));
  }
  resume();
  if (loud()) unmute(); // an older iPhone may have refused it, or stopped it for a call
}
for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, wake, true);
document.addEventListener('visibilitychange', () => !document.hidden && ctx && resume());
// iPhones also have the state "interrupted", after a call or the lock screen
function resume() {
  if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {}); // the next tap tries again
}
// Waking up takes a moment, so a sound waits for it. Not for long: nobody wants old sounds all at once.
const awake = () =>
  ctx.state === 'running' ||
  new Promise((done) => {
    const end = () => {
      clearTimeout(late);
      ctx.removeEventListener('statechange', look);
      done(ctx.state === 'running');
    };
    const look = () => ctx.state === 'running' && end();
    const late = setTimeout(end, 3000);
    ctx.addEventListener('statechange', look);
  });

/* ---------- the silent switch of an iPhone */
// It mutes web pages, also when you ask for rain, focus music or a performance. Those three play like a music app,
// so they are heard. The small effects stay silent then, and never stop your own music.
const IPHONE =
  /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let silence = null,
  ending = 0;
const loud = () => on && !!(bg || talk?.loud);
function unmute() {
  const session = navigator.audioSession;
  if (session) {
    if (session.type !== 'playback') session.type = 'playback';
  } else if (IPHONE) {
    // before iOS 16.4 the page has to play an audio element for this, so it plays one without any sound
    silence ||= Object.assign(new Audio(quietFile()), { loop: true });
    if (silence.paused) silence.play().catch(() => {});
  }
}
// call this whenever one of the three starts or stops, inside the tap
function silentSwitch() {
  clearTimeout(ending);
  if (loud()) return unmute();
  // a moment later, so a sound that fades out isn't cut off
  ending = setTimeout(() => {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    silence?.pause();
  }, 1000);
}
// one second of silence, as a WAV file
function quietFile() {
  const rate = 8000,
    four = (n) => String.fromCharCode(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >> 24),
    format = '\x01\0\x01\0' + four(rate) + four(rate) + '\x01\0\x08\0';
  return `data:audio/wav;base64,${btoa(
    `RIFF${four(36 + rate)}WAVEfmt ${four(16)}${format}data${four(rate)}${'\x80'.repeat(rate)}`,
  )}`;
}
const load = (u) =>
  (buf[u] ||= fetch(u)
    .then((r) => {
      if (!r.ok) throw Error(u);
      return r.arrayBuffer();
    })
    .then((b) => ctx.decodeAudioData(b))
    .catch((e) => {
      delete buf[u];
      throw e;
    }));
const node = (b, g, to) => {
  const s = ctx.createBufferSource(),
    v = ctx.createGain();
  s.buffer = b;
  v.gain.value = g;
  s.connect(v).connect(to);
  s.vol = v.gain;
  return s;
};
export const sound = {
  get on() {
    return on;
  },
  set on(v) {
    on = v;
    if (!v) {
      this.hush();
    }
    if (bg) bg.vol(v ? 1 : 0);
    silentSwitch();
  },
  async play(n) {
    if (!on || !ctx) return;
    try {
      const [b, ok] = await Promise.all([load(`assets/sfx/${n}.mp3`), awake()]);
      if (ok && on) node(b, VOL[n], out).start();
    } catch {}
  },
  // plays an edit, then rolls its music round and round until someone presses Start
  async edit(e) {
    this.hush();
    const me = (talk = { t0: Infinity, own: false }),
      quiet = () => {
        me.loud = false;
        me.t0 = performance.now() / 1000 + 0.1;
        silentSwitch();
      };
    if (!on || !ctx || this.mute) return quiet();
    me.loud = true;
    silentSwitch();
    try {
      const [a, b, ok] = await Promise.all([
        load(`assets/edit/${e.id}.mp3`),
        load(`assets/edit/${e.song}-loop.mp3`),
        awake(),
      ]);
      if (me.dead || me.lost || talk !== me) return;
      if (!ok) return quiet();
      const g = ctx.createGain(),
        r = node(b, 0, g),
        t0 = ctx.currentTime + 0.06,
        x = 0.12;
      g.connect(an);
      bg?.vol(0);
      node(a, 1, g).start(t0);
      r.loop = true;
      r.loopStart = 0.1;
      r.loopEnd = 0.1 + e.loop;
      r.vol.setValueAtTime(0, t0 + e.stop - x);
      r.vol.linearRampToValueAtTime(1, t0 + e.stop);
      r.start(t0 + e.stop - x, 0.1 + e.loop - x);
      me.t0 = t0;
      me.own = true;
      me.stop = (s = 0.08) => {
        me.dead = true;
        g.gain.setTargetAtTime(0, ctx.currentTime, s / 3);
        setTimeout(() => g.disconnect(), s * 1000 + 400);
      };
    } catch {
      if (talk === me) quiet(); // no sound? the words still play
    }
  },
  // Seconds since the edit began. If the files hang or the browser freezes the sound, the edit goes on
  // silently from where it was, so it always reaches its end.
  clock() {
    if (!talk) return -1;
    const me = talk,
      now = performance.now() / 1000,
      t = Math.max(-1, (me.own ? ctx.currentTime : now) - me.t0);
    // small steps only, so time in a hidden tab doesn't count as stuck
    me.stuck = t === me.last ? me.stuck + Math.min(0.1, now - me.seen) : 0;
    me.last = t;
    me.seen = now;
    if (me.stuck > (me.own ? 1.5 : 5)) {
      me.stop?.();
      me.stop = null;
      me.own = false;
      me.lost = true;
      me.loud = false;
      silentSwitch();
      me.t0 = now - Math.max(0, t);
    }
    return t;
  },
  // lands the moment it is called: no waiting for the next beat
  async drop(e) {
    this.hush();
    if (!on || !ctx || this.mute) return;
    const me = (talk = { loud: true });
    silentSwitch();
    try {
      const [b, ok] = await Promise.all([load(`assets/edit/${e.own ? e.id : e.song}-drop.mp3`), awake()]);
      if (talk !== me) return;
      if (!ok) throw Error('no sound');
      const g = ctx.createGain(),
        s = node(b, 1, g);
      g.connect(an);
      me.stop = (f = 0.35) => {
        g.gain.setTargetAtTime(0, ctx.currentTime, f / 3);
        setTimeout(() => g.disconnect(), f * 1000 + 400);
      };
      s.onended = () => {
        if (talk === me) {
          talk = null;
          bg?.vol(1);
          silentSwitch();
        }
      };
      bg?.vol(0);
      s.start();
    } catch {
      if (talk === me) talk = null;
      silentSwitch();
    }
  },
  // fetched as soon as a person is picked, so Play and Start answer at once
  warm(e) {
    if (ctx)
      for (const n of [e.id, `${e.song}-loop`, `${e.own ? e.id : e.song}-drop`])
        load(`assets/edit/${n}.mp3`).catch(() => {});
  },
  mute: false,
  hush(s) {
    talk?.stop?.(s);
    talk = null;
    bg?.vol(1);
    silentSwitch();
  },
  level() {
    let v = 0;
    if (talk?.stop && an) {
      an.getByteTimeDomainData(data);
      for (const x of data) v += (x - 128) ** 2;
      v = Math.min(1, Math.sqrt(v / data.length) / 46);
    }
    lv += (v - lv) * (v > lv ? 0.5 : 0.12);
    return lv;
  },
  // rain is a short clip, so each copy fades into the next and you never hear the join
  async loop(n) {
    bg?.stop();
    bg = null;
    if (!n) return silentSwitch();
    wake();
    const me = {
      stop() {
        this.dead = 1;
      },
      vol() {},
    };
    bg = me;
    silentSwitch();
    try {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(out);
      me.vol = (v) => g.gain.setTargetAtTime(v * 0.24, ctx.currentTime, 0.25);
      me.stop = () => {
        me.dead = 1;
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
        setTimeout(() => g.disconnect(), 1800);
      };
      const b = await load(`assets/${n}.mp3`);
      if (me.dead) return;
      me.vol(on ? 1 : 0);
      const X = 2,
        next = (t) => {
          if (me.dead) return;
          const s = node(b, 0, g);
          s.vol.setValueAtTime(0, t);
          s.vol.linearRampToValueAtTime(1, t + X);
          s.vol.setValueAtTime(1, t + b.duration - X);
          s.vol.linearRampToValueAtTime(0, t + b.duration);
          s.start(t);
          s.stop(t + b.duration);
          setTimeout(
            () => next(Math.max(ctx.currentTime, t + b.duration - X)),
            (t + b.duration - X - 0.5 - ctx.currentTime) * 1000,
          );
        };
      next(ctx.currentTime + 0.05);
    } catch {
      if (bg === me) bg = null;
      silentSwitch();
    }
  },
};
