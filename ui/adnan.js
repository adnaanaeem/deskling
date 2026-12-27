// Adnan: the user's own character art, cut from the sheets in art/ by art/cut.py (sizes are in adnan/pics.js).
// Moods, springs, gaze and blink timing come from Moth. This picks the picture and keeps it alive.
'use strict';

const TALL = 190;    // height of a standing outfit, in rig units
const UNIT = 0.388;  // rig units per picture pixel for the hoodie poses, so his head stays the same size
const FADE = 0.22;
const FITS = ['shirt', 'casual', 'office', 'formal', 'tech', 'winter', 'traditional', 'workout', 'travel', 'home', 'gaming', 'headphones', 'watch'];

const bounce = (u, times, height) => ({ y: -Math.abs(Math.sin(u * Math.PI * times)) * height * hold(u, 0.1, 0.85) });
/** Which picture shows each action, for how long, and the movement added on top. `own`: other outfits keep their own picture. */
const DOES = {
  yawn: { pic: 'yawning', secs: 3.2, pose: u => ({ squash: -0.05 * hold(u, 0.35, 0.7) }) },
  stretch: { pic: 'cheer', secs: 3.6, pose: u => ({ squash: -0.07 * hold(u, 0.3, 0.7), tilt: Math.sin(u * 9) * 0.03 * hold(u) }) },
  giggle: { pic: 'cheer', secs: 1.8, own: true, pose: u => ({ ...bounce(u, 5, 4), tilt: Math.sin(u * 28) * 0.03 * hold(u) }) },
  hop: { pic: 'cheer', secs: 1.5, own: true, pose: u => bounce(u, 2, 20) },
  flutter: { pic: 'cheer', secs: 2.4, own: true, pose: u => bounce(u, 4, 16) },
  poke: { pic: 'surprised', secs: 1.5, own: true, pose: u => ({ squash: 0.1 * bell(u / 0.25), y: -6 * bell((u - 0.1) / 0.3) }) },
  pat: { pic: 'love', secs: 2.4, own: true, pose: u => ({ squash: 0.04 * hold(u), tilt: Math.sin(u * 13) * 0.04 * hold(u) }) },
  wave: { pic: 'thumbs', secs: 2.4, own: true, pose: u => bounce(u, 1, 5) },
  whip: { pic: 'cheer', secs: 2.4, pose: u => ({ y: -7 * bell((u - 0.5) / 0.16), squash: -0.04 * hold(u) }) },
  nod: { pic: 'doze', secs: 3.6, pose: u => ({ squash: 0.03 * hold(u) }) },
  shake: { pic: 'puzzled', secs: 1.6, own: true, pose: u => ({ tilt: Math.sin(u * 30) * 0.03 * hold(u, 0.1, 0.5) }) },
};
/** Where the closed lips are in each picture: [x, y, slope]. Pictures without an entry already have an open mouth, or none. */
const LIPS = {
  hoodie: [122, 183, 0], arms: [134, 178, -0.06], thinking: [156, 179, -0.2], thumbs: [139, 177, -0.13], laptop1: [125, 178, 0],
  laptop2: [148, 190, 0], laptop3: [133, 189, -0.04], coffee: [135, 170, -0.16], phone: [133, 170, -0.12], music: [148, 158, -0.2],
  chin: [138, 170, -0.17], puzzled: [127, 161, -0.13], shirt: [104, 185, 0], casual: [96, 121, -0.08], office: [99, 117, -0.08],
  formal: [96, 120, -0.1], tech: [101, 123, -0.08], winter: [100, 121, -0.08], traditional: [99, 118, -0.12], workout: [100, 118, -0.12],
  home: [100, 117, -0.12], gaming: [97, 116, -0.04], headphones: [155, 238, 0], watch: [155, 228, 0],
};
const LAUGH = { cheer: [138, 161, 62, 25] }; // an open mouth that closes while he talks: [x of its middle, top, width, height]
const GESTURES = ['thumbs', 'cheer', 'thinking', 'arms'];
const PASTIMES = ['coffee', 'reading', 'phone', 'music', 'snack', 'gaming1', 'thinking'];

class Adnan extends Moth {
  constructor() {
    super();
    this.talking = false; this.voice = 0; // voice: how far his mouth is open, 0..1, from the sound
    this.scaled = {}; this.now = null; this.was = null; this.fade = 1;
    this.wear('hoodie');
  }

  wear(id) { this.outfit = id; this.stand = FITS.includes(id) ? id : 'hoodie'; }

  play(name) {
    this.action = name === 'preen'
      ? { pic: PASTIMES[Math.floor(Math.random() * PASTIMES.length)], secs: 12, pose: () => ({}), name, u: 0 }
      : { ...DOES[name], name, u: 0 };
  }

  /** A pastime is a held picture, not a movement, so it does not need the fast frame rate. */
  get busy() { return this.talking || this.fade < 1 || this.blink.u < 1 || (this.action?.name !== 'preen' && super.busy) || this.held > 0.02 || this.hover > 0.05; }
  mote() { return null; }

  /** The picture for this moment. */
  pic() {
    const { level: L, mode, focus } = this.mood, a = this.action;
    if (this.held > 0.1) return this.stand === 'hoodie' ? 'surprised' : this.stand;
    if (a) return a.own && this.stand !== 'hoodie' ? this.stand : a.pic;
    if (this.talking && this.stand === 'hoodie' && L < 0.45) return GESTURES[Math.floor(this.time / 1.4) % GESTURES.length];
    if (mode === 'sleep') return 'nap';
    if (mode === 'paused') return this.stand;
    const turn = n => Math.floor(this.time / 45) % n; // changes now and then
    if (mode === 'break') return ['music', 'coffee', 'snack'][turn(3)];
    if (L >= 0.95) return 'doze';
    if (L >= 0.75) return 'rub';
    if (L >= 0.45) return 'chin';
    if (this.boss && mode === 'work' && this.stand === 'hoodie') return 'arms'; // somebody has to supervise
    if (mode === 'work' && focus > 0.5) return ['laptop1', 'laptop2', 'laptop3'][turn(3)];
    return L >= 0.13 && this.stand === 'hoodie' ? 'arms' : this.stand;
  }

  image(name) { return Adnan.images[name] ??= Object.assign(new Image(), { src: `${Adnan.path}${name}.webp` }); }
  /** Loaded, together with its eyes-closed patch. */
  ready(name) { return [name, ...(PICS[name].shut ? [name + '-shut'] : [])].map(n => this.image(n)).every(i => i.complete && i.naturalWidth); }

  update(dt) {
    super.update(dt);
    this.fade = Math.min(1, this.fade + dt / FADE);
    const want = this.pic();
    if (want !== this.now && this.fade >= 1 && this.ready(want)) {
      this.was = this.now; this.now = want; this.fade = this.was ? 0 : 1;
    }
  }

  unit(name) { return FITS.includes(name) ? TALL / PICS[name].h : UNIT; }
  get tall() { return this.now ? PICS[this.now].h * this.unit(this.now) : TALL; }
  get wide() { return this.now ? PICS[this.now].w * this.unit(this.now) : 100; }
  fist(side) { return [side * 34, -112]; }
  /** Height of the eyes, for telling a poke in the eye from a pat on the head. */
  get headAt() {
    const p = PICS[this.now];
    return p?.shut ? (p.shut[1] + p.shut[3] / 2 - p.h) * this.unit(this.now) : -this.tall * 0.62;
  }

  /** Scaled once per size, in high quality, then only moved around. */
  still(file, w, h, scale) {
    if (this.scaledAt !== scale) { this.scaled = {}; this.scaledAt = scale; }
    return this.scaled[file] ??= (() => {
      let src = this.image(file), sw = src.naturalWidth, sh = src.naturalHeight;
      const W = Math.max(1, Math.round(w * scale)), H = Math.max(1, Math.round(h * scale));
      // Halve step by step: one big reduction would leave jagged edges.
      do {
        const last = sw <= W * 2, nw = last ? W : Math.ceil(sw / 2), nh = last ? H : Math.ceil(sh / 2);
        const cv = Object.assign(document.createElement('canvas'), { width: nw, height: nh }), c = cv.getContext('2d');
        c.imageSmoothingQuality = 'high'; c.drawImage(src, 0, 0, sw, sh, 0, 0, nw, nh);
        src = cv; sw = nw; sh = nh;
      } while (sw > W);
      return src;
    })();
  }

  draw(c, scale) {
    if (!this.now) return;
    const o = this.out, up = clamp(-o.y / 60), wide = this.wide;
    c.fillStyle = `rgba(16,12,30,${0.26 * (1 - up)})`;
    c.beginPath(); c.ellipse(0, 0, wide * 0.44 * (1 - up * 0.4), 4.5, 0, 0, 7); c.fill();

    c.save();
    c.translate(0, o.y);
    if (o.lean) { c.translate(0, -TALL); c.rotate(o.lean); c.translate(0, TALL); }
    // Breathing, swaying and leaning towards what he looks at, all from the feet.
    const breathe = Math.sin(this.breath) * mix(0.009, 0.016, this.mood.level), pop = this.fade < 1 ? 0.05 * bell(this.fade) : 0;
    c.transform(1, 0, -this.gaze.x * 0.028 - Math.sin(this.time * 0.8) * 0.008, 1, 0, 0);
    // Only what the action adds: Moth's own tired posture is already in the pictures.
    c.rotate(o.tilt * 0.5 + (this.talking ? Math.sin(this.time * 5) * 0.012 : 0));
    const sq = clamp(o.squash - this.voice * 0.018 - this.p.squash - breathe + pop, -0.2, 0.2);
    c.scale(1 + sq * 0.5, 1 - sq);

    if (this.was && this.fade < 1) {
      // The new picture comes in over the old one, which leaves late: no see-through moment.
      c.globalAlpha = 1 - smooth(0.5, 1, this.fade); this.one(c, this.was, scale);
      c.globalAlpha = smooth(0, 0.6, this.fade);
    }
    this.one(c, this.now, scale);
    c.restore();
    c.save(); c.translate(0, -Math.max(0, this.tall - 135)); this.sparks(c); c.restore();
  }

  /** Bends the picture around the lips, column by column: the jaw goes down and an open mouth shows, or a laugh closes. */
  speak(c, name, still, k, w, h) {
    const lips = LIPS[name], laugh = LAUGH[name];
    if (!lips && !laugh) return;
    const size = lips ? PICS[name].h / (FITS.includes(name) ? TALL / UNIT : PICS[name].h) : 1; // bigger pictures have bigger mouths
    const [mx, my, slope] = lips ?? [laugh[0], laugh[1], -0.2], half = laugh ? laugh[2] / 2 + 6 : 17 * size, tall = laugh ? laugh[3] : 0;
    const jaw = laugh ? 16 : 34 * size, drop = laugh ? -tall * 0.65 * (1 - this.voice) : 13 * size * this.voice;
    const px = still.width / PICS[name].w, step = 1 / px;
    c.save(); c.translate(-w / 2, -h); c.scale(k, k);
    const gap = x => drop * Math.sqrt(Math.max(0, 1 - ((x - mx) / half) ** 2)), top = x => my + (x - mx) * slope;
    for (let x = mx - half; x < mx + half; x += step) {
      const y = top(x), g = gap(x), below = y + tall, end = below + jaw, wide = step * 1.5; // overlap hides the seams
      if (tall) c.drawImage(still, x * px, y * px, 1, tall * px, x, y, wide, tall + g);
      c.drawImage(still, x * px, below * px, 1, jaw * px, x, below + g, wide, end - below - g);
    }
    if (lips && drop > 0.4) {
      const edge = (from, to, y) => { for (let i = 0; i <= 12; i++) { const x = from + (to - from) * i / 12; c.lineTo(x, y(x)); } };
      c.beginPath(); edge(mx - half, mx + half, top); edge(mx + half, mx - half, x => top(x) + gap(x)); c.closePath();
      c.fillStyle = '#3a0d12'; c.fill(); c.clip();
      c.fillStyle = '#c8433c'; c.beginPath(); c.ellipse(mx, my + drop * 1.05, half * 0.6, drop * 0.42, 0, 0, 7); c.fill();
      c.fillStyle = '#fff6ee'; c.beginPath(); c.ellipse(mx, my, half * 0.72, drop * 0.24, Math.atan(slope), 0, 7); c.fill();
    }
    c.restore();
  }

  one(c, name, scale) {
    const p = PICS[name], k = this.unit(name), w = p.w * k, h = p.h * k;
    const still = this.still(name, w, h, scale);
    c.drawImage(still, -w / 2, -h, w, h);
    if (this.talking) this.speak(c, name, still, k, w, h);
    if (!p.shut) return;
    const shut = this.mood.mode === 'paused' ? 1 : this.blink.u < 1 ? smooth(0.1, 0.7, bell(this.blink.u)) : 0;
    if (shut < 0.02) return;
    // The lids come down: uncover the eyes-closed patch from the top.
    const [x, y, sw, sh] = p.shut.map(v => v * k);
    c.save();
    c.beginPath(); c.rect(x - w / 2, y - h, sw, sh * shut); c.clip();
    c.drawImage(this.still(name + '-shut', sw, sh, scale), x - w / 2, y - h, sw, sh);
    c.restore();
  }
}
Adnan.path = 'adnan/';
Adnan.images = {};

// To add a character: a class with Moth's methods, one line here, one line in CHARACTERS in core.rs.
const CHARACTERS = { adnan: Adnan, moth: Moth };
/** The character for these settings: the old one if it only changes clothes, else a new one in the same mood. */
function castMuse(id, outfit, old) {
  let muse = old;
  if (old?.cast !== id) {
    muse = new (CHARACTERS[id] ?? Moth)();
    muse.cast = id;
    if (old) { muse.mood = old.mood; muse.cursor = old.cursor; }
  }
  if (muse.outfit !== outfit) { muse.outfit = outfit; muse.wear?.(outfit); }
  return muse;
}
