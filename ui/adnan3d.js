// Adnan in 3D, built and rendered in Blender. Bodies without a head, heads turned several ways, patches for eyes and mouth,
// and hands that pass in front of his face, put together here. Moods, gaze and blinking come from Moth.
// Places and sizes are in adnan/3d/parts.js: PARTS, and NECKS (how far each body moves the neck, and its lean).
'use strict';

const NECK = -124;           // the head turns around this point
const REST_AT = 0.5;         // every movement of the arms starts from this stance
const STAND = { tall: 190, wide: 106 }, SIT = { tall: 140, wide: 150 };
/**
 * What he can do. n: pictures to get there. loop: [pictures, how many, how: round | swing | burst, per second].
 * from: what he must be doing first. face: brow, mouth, lid. at: head turned this way, when a hand touches the face.
 */
const ACTS = {
  idle: { ...STAND, n: 0 },
  pockets: { ...STAND, n: 5 },
  crossed: { ...STAND, n: 7, loop: ['crossedtap', 3, 'swing', 9], face: { brow: 'one' } },
  chin: { ...STAND, n: 6, loop: ['chinrub', 4, 'round', 6], face: { brow: 'one' }, at: 2, tilt: 0.07 },
  glasses: { ...STAND, n: 6, loop: ['glassespush', 2, 'swing', 5], face: { brow: 'up' }, at: 3 },
  rub: { ...STAND, n: 6, loop: ['rubrub', 4, 'round', 9], face: { brow: 'sad', lid: 2 }, at: 3, tilt: 0.07 },
  yawn: { ...STAND, n: 6, face: { brow: 'sad', lid: 2, mouth: 4 }, at: 3, tilt: -0.07 },
  thumbs: { ...STAND, n: 6, face: { brow: 'up', mouth: 5 }, tilt: 0.08 },
  pump: { ...STAND, n: 5, face: { mouth: 6 }, tilt: -0.06 },
  cheer: { ...STAND, n: 6, face: { brow: 'up', mouth: 6, lid: 2 } },
  heart: { ...STAND, n: 6, face: { brow: 'up', mouth: 5 } },
  startle: { ...STAND, n: 4, face: { brow: 'up', mouth: 4 } },
  shrug: { ...STAND, n: 5, face: { brow: 'up' }, tilt: 0.09 },
  explain: { ...STAND, n: 6, loop: ['explaintalk', 6, 'round', 7] },
  point: { ...STAND, n: 6, loop: ['pointwag', 5, 'swing', 11], face: { brow: 'up' } },
  wave: { ...STAND, n: 6, loop: ['wavesway', 7, 'swing', 20], face: { brow: 'up', mouth: 6 }, tilt: 0.08 },
  mug: { ...STAND, n: 6, face: { mouth: 5 } },
  sip: { ...STAND, n: 6, from: 'mug', face: { lid: 2 }, at: 3 },
  phone: { ...STAND, n: 6, look: true, face: { mouth: 5 } },
  crouch: { ...STAND, n: 4, face: { mouth: 5 } },
  dance: { ...STAND, n: 0, loop: ['dance', 12, 'round', 14], face: { mouth: 6 }, phones: true },
  hang: { ...STAND, n: 0, face: { brow: 'up', mouth: 4 } },
  type: { ...SIT, n: 0, loop: ['type', 6, 'burst', 16], look: true, face: { brow: 'frown' } },
  fix: { ...SIT, n: 6, from: 'type', face: { brow: 'up' }, at: 3 },
  snack: { ...SIT, n: 6, face: { mouth: 5 }, at: 3 },
  read: { ...SIT, n: 1, look: true },
  turn: { ...SIT, n: 4, from: 'read', look: true },
  game: { ...SIT, n: 0, loop: ['game', 5, 'swing', 6], look: true, face: { brow: 'frown', mouth: 5 } },
  sway: { ...SIT, n: 0, loop: ['sway', 5, 'swing', 6], face: { mouth: 5, lid: 2 }, phones: true },
  doze: { tall: 88, wide: 104, n: 1, face: { brow: 'sad', lid: 2 }, at: 3, tilt: 0.28 },
  nap: { tall: 78, wide: 150, n: 1, face: { lid: 2 }, at: 3, tilt: -1.08 },
};
/** Actions the app asks for: what he does, how long, and the movement added on top. */
const PLAYS = {
  wave: { act: 'wave', secs: 3 }, pat: { act: 'heart', secs: 3 }, poke: { act: 'startle', secs: 1.6, pose: u => ({ y: -7 * bell((u - 0.05) / 0.25) }) },
  shake: { act: 'shrug', secs: 2 }, giggle: { act: 'pump', secs: 2, pose: u => ({ y: -Math.abs(Math.sin(u * 16)) * 3 * hold(u) }) },
  hop: { act: u => u < 0.22 || (u > 0.62 && u < 0.8) ? 'crouch' : 'cheer', secs: 1.9, pose: u => ({ y: -24 * bell((u - 0.28) / 0.34), squash: 0.05 * bell((u - 0.62) / 0.16) }) },
  flutter: { act: 'dance', secs: 5 }, whip: { act: 'cheer', secs: 2.4, pose: u => ({ y: -7 * bell((u - 0.5) / 0.16), squash: -0.04 * hold(u) }) },
  stretch: { act: 'cheer', secs: 3.4, pose: u => ({ squash: -0.05 * hold(u, 0.3, 0.7) }) }, yawn: { act: 'yawn', secs: 3.4, pose: u => ({ squash: -0.03 * hold(u, 0.35, 0.7) }) },
  nod: { act: 'rub', secs: 3.4 }, glasses: { act: 'glasses', secs: 2 }, chin: { act: 'chin', secs: 5 }, thumbs: { act: 'thumbs', secs: 2.6 }, pump: { act: 'pump', secs: 1.7 },
  crossed: { act: 'crossed', secs: 8 }, pockets: { act: 'pockets', secs: 5 }, phone: { act: 'phone', secs: 6 }, coffee: { act: 'mug', secs: 13 }, dance: { act: 'dance', secs: 7 },
  read: { act: 'read', secs: 16 }, game: { act: 'game', secs: 14 }, snack: { act: 'snack', secs: 13 }, music: { act: 'sway', secs: 13 },
};
/** His habits. The tired ones take over as the day gets long. */
const HABITS = {
  calm: ['pockets', 'glasses', 'crossed', 'chin', 'phone', 'coffee', 'pump', 'thumbs', 'stretch'],
  idle: ['read', 'game', 'snack', 'music', 'phone', 'dance', 'coffee', 'pockets', 'hop'],
  tired: ['yawn', 'glasses', 'coffee', 'stretch', 'chin', 'nod'], spent: ['yawn', 'nod', 'yawn', 'coffee'],
};
/** Headphones for the seven heads, and for the three that look down. */
const PHONES = Array.from({ length: 10 }, (_, i) => `phones${i}`);
const SEATED = new Set(Object.keys(ACTS).filter(k => ACTS[k].tall === SIT.tall));
const place = name => SEATED.has(name) ? 'sit' : ACTS[name].tall < SIT.tall ? name : 'stand';

class Adnan3D extends Adnan {
  constructor() {
    super();
    this.act = 'idle'; this.up = 0; this.beat = 0; this.swap = 1; this.next = null;
    this.weight = REST_AT; this.lean = -0.6; this.leanAt = 3; this.turn = 3; this.shown = {}; this.nextIdle = 4;
    this.ready('idle');
  }

  wear() {}
  play(name) {
    if (name === 'preen') name = this.habit('idle');
    this.action = { pose: () => ({}), ...PLAYS[name], name, u: 0 };
  }
  habit(kind) { // never the same one twice in a row
    const list = HABITS[kind].filter(h => h !== this.last);
    return this.last = list[Math.floor(Math.random() * list.length)];
  }
  idle(dt) {
    this.nextIdle -= dt;
    const { level: L, mode, focus } = this.mood;
    if (this.nextIdle > 0 || this.action || this.talking || this.held > 0.1) return;
    if (mode === 'sleep' || mode === 'paused' || mode === 'break' || L >= 0.95) { this.nextIdle = 10; return; }
    const busy = mode === 'work' && focus > 0.5;
    if (!busy || L >= 0.45) this.play(this.habit(mode === 'idle' ? 'idle' : L < 0.45 ? 'calm' : L < 0.75 ? 'tired' : 'spent'));
    this.nextIdle = (this.action?.secs ?? 0) + (mode === 'idle' ? rand(3, 7) : rand(6, 16));
  }

  /** What he wants to be doing now. */
  wish() {
    const { level: L, mode, focus } = this.mood, a = this.action, t = this.time, turn = (n, secs) => Math.floor(t / secs) % n;
    if (this.held > 0.1) return 'hang';
    if (mode === 'sleep') return 'nap';
    if (a) {
      const act = typeof a.act === 'function' ? a.act(a.u) : a.act, left = (1 - a.u) * a.secs;
      if (left < 0.35 && place(act) === 'stand') return 'idle';
      if (act === 'mug') return (t % 5) > 2.6 ? 'sip' : 'mug';
      if (act === 'read') return (t % 6) > 5.5 ? 'turn' : 'read';
      return act;
    }
    if (mode === 'paused') return 'pockets';
    if (this.talking && place(this.act) !== 'sit') return ['explain', 'point', 'explain', 'shrug', 'idle'][turn(5, 2.4)];
    if (mode === 'break') return ['sway', (t % 5) > 2.6 ? 'sip' : 'mug', 'dance', 'snack'][turn(4, 25)];
    if (L >= 0.95) return 'doze';
    if (this.boss && mode === 'work') return 'crossed'; // somebody has to supervise
    if (mode === 'work' && focus > 0.5) return (t % 23) > 21 ? 'fix' : 'type';
    return 'idle';
  }

  /** Still thinking what to write: he stops typing and looks up. */
  get pausing() { return Math.sin(this.time * 0.9) + Math.sin(this.time * 0.37) > 0.9; }
  get busy() {
    const a = ACTS[this.act];
    return this.talking || this.blink.u < 1 || (this.up > 0 && this.up < 1) || this.swap < 1 || !!this.action || this.held > 0.02 || this.hover > 0.05 || this.act === 'dance' || (this.on > 0 && this.on < 1);
  }
  get tall() { return ACTS[this.act].tall; }
  get wide() { return ACTS[this.act].wide; }
  get headAt() { return 42 - this.tall; }
  fist(side) { return [side * 35 + 1, -134]; }

  names(act) {
    const { n, loop } = ACTS[act], list = Array.from({ length: n }, (_, i) => act + i);
    if (loop) for (let i = 0; i < loop[1]; i++) list.push(loop[0] + i);
    if (act === 'idle') for (let i = 0; i < 9; i++) list.push(`idle${i}`);
    if (act === 'hang') for (let i = 0; i < 5; i++) list.push(`hang${i}`);
    if (ACTS[act].phones) list.push(...PHONES);
    if (ACTS[act].look) for (let i = 0; i < 3; i++) list.push(`look${i}`);
    return list.flatMap(f => PARTS[f + 'front'] ? [f, f + 'front'] : [f]);
  }
  /** Pictures load when he first needs them; until they are here he goes on with what he was doing. */
  ready(act) { return this.names(act).map(n => this.image(`3d/${n}`)).every(i => i.complete && i.naturalWidth); }

  update(dt) {
    Moth.prototype.update.call(this, dt);
    let want = this.wish();
    if (!this.ready(want)) want = this.act;
    const now = ACTS[this.act], away = want !== this.act, hurry = this.held > 0.1 ? 3 : 1;
    if (this.swap < 1) { // sitting down or getting up: a little jump, and he lands in the new place
      const before = this.swap; this.swap = Math.min(1, this.swap + dt / 0.36 * hurry);
      if (before < 0.5 && this.swap >= 0.5) { this.act = this.next; this.up = ACTS[this.act].n && place(this.act) === 'stand' ? 0 : 1; this.beat = 0; }
    } else if (!away || (ACTS[want].from === this.act && this.up < 1 && this.held < 0.1)) this.up = Math.min(1, this.up + dt / (0.07 * Math.max(1, now.n)) * hurry);
    else if (ACTS[want].from === this.act && this.up === 1) { this.act = want; this.up = 0; this.beat = 0; }
    else if (place(want) !== place(this.act) || this.held > 0.1) { this.next = ACTS[want].from ?? want; this.swap = 0; }
    else if (this.up > 0 && now.n) this.up = Math.max(0, this.up - dt / (0.06 * now.n));
    else if (now.from) { this.act = now.from; this.up = 1; }
    else if (place(want) === 'sit' || Math.abs(this.weight - REST_AT) < 0.13) { this.act = ACTS[want].from ?? want; this.up = 0; this.beat = 0; }

    // Standing easy: his weight goes from one leg to the other.
    if ((this.leanAt -= dt) < 0) { this.lean = -Math.sign(this.lean) * rand(0.4, 1); this.leanAt = rand(2.5, 6); }
    const target = away || this.act !== 'idle' ? REST_AT : this.lean;
    this.weight += clamp(target - this.weight, -1, 1) * (1 - Math.exp(-dt / (away ? 0.09 : 0.45)));
    if (this.up === 1 && !(now.loop?.[2] === 'burst' && this.pausing)) this.beat += dt;

    // He slides his headphones on and off. Lying down they would be in the way.
    const phones = now.phones || (this.phones && this.act !== 'nap' && PHONES.map(n => this.image(`3d/${n}`)).every(i => i.complete && i.naturalWidth));
    this.on = clamp((this.on ?? 0) + (phones ? dt : -dt) / 0.45);

    // Half a step of play, so the head does not flicker between two pictures.
    const look = now.at ?? 3 + this.gaze.x * 3;
    if (Math.abs(look - this.turn) > 0.7) this.turn = clamp(Math.round(look), 0, 6);
  }

  body() {
    const { n, loop } = ACTS[this.act];
    if (this.act === 'idle') return `idle${Math.round(clamp(this.weight, -1, 1) * 4 + 4)}`;
    if (this.act === 'hang') return `hang${Math.round(clamp(this.sway * 4 + Math.sin(this.time * 5) * 0.5, -1, 1) * 2 + 2)}`;
    if (loop && (this.up === 1 || !n) && !(this.act === 'crossed' && this.beat % 5 < 3)) {
      const [name, many, how, speed] = loop, k = Math.floor(this.beat * speed), back = many * 2 - 2;
      return name + (how === 'swing' && back ? Math.abs((k + many - 1) % back - (many - 1)) : k % many);
    }
    if (this.act === 'snack') return `snack${Math.round((0.5 - 0.5 * Math.cos(this.beat * 1.9)) * 5)}`;
    const i = Math.round(smooth(0, 1, this.up) * n) - 1;
    return i >= 0 ? this.act + i : ACTS[this.act].from ? this.settled(ACTS[this.act].from) : 'idle6';
  }
  settled(act) { const { n, loop } = ACTS[act]; return n ? act + (n - 1) : loop[0] + 0; }

  /** Brow, lid and mouth: what he does decides, else his mood. */
  face() {
    const { level: L, mode, focus } = this.mood, f = this.up > 0.4 || !ACTS[this.act].n ? ACTS[this.act].face ?? {} : {};
    const shut = this.blink.u < 1 ? smooth(0.1, 0.7, bell(this.blink.u)) : 0;
    let lid = Math.max(shut > 0.75 ? 2 : shut > 0.33 ? 1 : 0, f.lid ?? (L > 0.6 || (this.act === 'snack' && this.beat % 9 > 7) ? 1 : 0));
    if (mode === 'paused') lid = 2;
    if (this.talking && f.lid) lid = shut > 0.33 ? 2 : 0;
    let brow = f.brow, mouth = f.mouth ?? 0;
    if (this.pausing && this.act === 'type') brow = 'one';
    if (!brow && this.hover > 0.3) brow = 'up';
    if (!mouth && (this.hover > 0.3 || (this.act === 'idle' && L < 0.4 && Math.sin(this.time * 0.31) > 0.5))) mouth = 5;
    if (this.talking) { mouth = Math.round(clamp(this.voice) * 4); brow ??= Math.sin(this.time * 1.7) > 0.4 ? 'up' : null; }
    return { lid, brow, mouth };
  }

  /** Until a picture has loaded, the one before it stays. */
  part(c, slot, name, scale) {
    const file = this.image(`3d/${name}`);
    if (file.complete && file.naturalWidth) this.shown[slot] = name; else name = this.shown[slot];
    if (!name) return;
    const [x, y, w, h] = PARTS[name];
    c.drawImage(this.still(`3d/${name}`, w, h, scale), x, y, w, h);
  }
  /** He has hundreds of pictures: only the last ones used stay ready at their final size. */
  still(file, w, h, scale) {
    const cv = super.still(file, w, h, scale); delete this.scaled[file]; this.scaled[file] = cv;
    const keys = Object.keys(this.scaled); if (keys.length > 120) delete this.scaled[keys[0]];
    return cv;
  }

  draw(c, scale) {
    const act = ACTS[this.act], hop = this.swap < 1 ? bell(this.swap) : 0, o = this.out, lift = o.y - hop * 16, up = clamp(-lift / 60), stand = place(this.act) === 'stand';
    c.fillStyle = `rgba(16,12,30,${0.26 * (1 - up)})`;
    c.beginPath(); c.ellipse(0, 0, act.wide * 0.42 * (1 - up * 0.4), 4.5, 0, 0, 7); c.fill();

    const name = this.body(), front = PARTS[name + 'front'] ? name + 'front' : null, [nx, ny, roll] = NECKS[name], asleep = this.act === 'nap' || this.act === 'doze';
    c.save();
    c.translate(0, lift);
    if (o.lean) { c.translate(0, -act.tall); c.rotate(o.lean); c.translate(0, act.tall); }
    if (stand) c.transform(1, 0, -this.gaze.x * 0.02, 1, 0, 0);
    const sq = clamp(o.squash - this.p.squash - Math.sin(this.breath) * (asleep ? 0.016 : 0.008) - hop * 0.05, -0.2, 0.2);
    c.scale(1 + sq * 0.5, 1 - sq);
    this.part(c, 'body', name, scale);

    // A hand on the face: the head keeps still, or the hand would slide off.
    const free = front || asleep ? 0.15 : 1, nod = this.act === 'dance' || this.act === 'sway' ? Math.sin(this.beat * 7.3) : this.grooving && !asleep && !this.talking ? Math.sin(this.time * 7.3) * 0.7 * free : 0;
    c.save();
    c.translate(nx + clamp(o.headX, -3, 3) * free, NECK + ny + clamp(this.gaze.y * 0.8 * free - Math.sin(this.breath - 0.6) * 0.5 + nod * 1.2, -2, 4));
    c.rotate(roll + (act.tilt ?? 0) * (act.n ? smooth(0, 1, this.up) : 1) + clamp(o.tilt * 0.5 + this.gaze.x * 0.03 + nod * 0.05 + (this.talking ? Math.sin(this.time * 4.3) * 0.022 : 0), -0.14, 0.14) * free);
    c.translate(0, -NECK);
    const down = act.look && !this.talking && this.hover < 0.3 && !(this.act === 'type' && this.pausing);
    const head = down ? `look${Math.round(clamp(this.gaze.x, -1, 1) * 0.8) + 1}` : `head${this.turn}`, { lid, brow, mouth } = this.face();
    this.part(c, 'head', head, scale);
    const eyes = brow && PARTS[`${head}-brow${brow}${lid}`] ? `${head}-brow${brow}${lid}` : lid ? `${head}-eyes${lid}` : null;
    if (eyes) this.part(c, `${head} eyes`, eyes, scale);
    if (mouth && PARTS[`${head}-lips${mouth}`]) this.part(c, `${head} lips`, `${head}-lips${mouth}`, scale);
    if (this.on > 0) {
      c.save(); c.globalAlpha = clamp(this.on * 3); c.translate(0, -30 * (1 - smooth(0, 1, this.on)));
      this.part(c, 'phones', `phones${down ? 7 + +head.slice(4) : this.turn}`, scale); c.restore();
    }
    c.restore();
    if (front) this.part(c, front, front, scale);
    c.restore();
    c.save(); c.translate(0, 135 - this.tall); this.sparks(c); c.restore();
  }
}
CHARACTERS.adnan3d = Adnan3D;
