// Adnan in 3D, built and rendered in Blender. Bodies without a head, heads turned seven ways, and patches for eyes and mouth,
// put together here. Moods, actions, gaze and blinking come from Moth. Places and sizes are in adnan/3d/parts.js.
'use strict';

/** What the arms do in each action; in the others they hang down. */
const ARMS = { wave: 'wave', whip: 'cheer', stretch: 'cheer', hop: 'cheer', flutter: 'cheer', giggle: 'both', poke: 'both', shake: 'both' };
const LAST = { wave: 8, talk: 7, both: 6, cheer: 8 }; // last picture of each arm movement
const NECK = -123; // the head turns around this point

class Adnan3D extends Adnan {
  constructor() {
    super();
    this.arms = { does: 'talk', up: 0 }; this.turn = 3; this.shown = {};
    for (const name in PARTS) this.image(`3d/${name}`);
  }

  wear() {}
  play(name) {
    Moth.prototype.play.call(this, name);
    if (name === 'wave') this.action.secs = 2.6;
  }
  get busy() { return this.talking || this.blink.u < 1 || this.arms.up > 0 || !!this.action || this.held > 0.02 || this.hover > 0.05; }
  get tall() { return 190; }
  get wide() { return 106; }
  get headAt() { return -148; }
  fist(side) { return [side * 55, -148]; }

  update(dt) {
    Moth.prototype.update.call(this, dt);
    const want = this.held > 0.1 ? 'cheer' : this.action ? ARMS[this.action.name] : this.talking ? ['talk', 'both', 'talk', null][Math.floor(this.time / 1.7) % 4] : null;
    const { arms } = this, ending = this.action && this.action.u * this.action.secs > this.action.secs - 0.3;
    if (want && want !== arms.does && !arms.up) arms.does = want;
    arms.up = clamp(arms.up + (want === arms.does && !ending ? dt / 0.35 : -dt / 0.45));
    // Half a step of play, so the head does not flicker between two pictures.
    const look = this.mood.mode === 'sleep' || this.mood.mode === 'paused' ? 3 : 3 + this.gaze.x * 3;
    if (Math.abs(look - this.turn) > 0.7) this.turn = clamp(Math.round(look), 0, 6);
  }

  body() {
    const { does, up } = this.arms, i = Math.round(smooth(0, 1, up) * (LAST[does] + 1)) - 1;
    if (i < 0) return 'rest';
    if (does === 'wave' && up === 1) return `sway${Math.round(4 + 4 * Math.sin(this.time * 10))}`;
    return does + i;
  }

  /** Until a picture has loaded, the one before it stays. */
  part(c, slot, name, scale) {
    const file = this.image(`3d/${name}`);
    if (file.complete && file.naturalWidth) this.shown[slot] = name; else name = this.shown[slot];
    if (!name) return;
    const [x, y, w, h] = PARTS[name];
    c.drawImage(this.still(`3d/${name}`, w, h, scale), x, y, w, h);
  }

  draw(c, scale) {
    const o = this.out, up = clamp(-o.y / 60), asleep = this.mood.mode === 'sleep', talk = this.talking ? 1 : 0;
    c.fillStyle = `rgba(16,12,30,${0.26 * (1 - up)})`;
    c.beginPath(); c.ellipse(0, 0, 44 * (1 - up * 0.4), 4.5, 0, 0, 7); c.fill();

    c.save();
    c.translate(0, o.y);
    if (o.lean) { c.translate(0, -this.tall); c.rotate(o.lean); c.translate(0, this.tall); }
    c.transform(1, 0, -this.gaze.x * 0.02 - Math.sin(this.time * 0.8) * 0.008, 1, 0, 0);
    const sq = clamp(o.squash - Math.sin(this.breath) * 0.006, -0.2, 0.2);
    c.scale(1 + sq * 0.5, 1 - sq);
    this.part(c, 'body', this.body(), scale);

    // The chin may sink only a little before the beard would leave the hood.
    c.translate(clamp(o.headX, -3, 3), NECK + clamp(o.headY * 0.4 + this.gaze.y * 0.8 - Math.sin(this.breath - 0.6) * 0.5 + (asleep ? 3 : 0), -2, 6));
    c.rotate(clamp(o.tilt * 0.8 + this.gaze.x * 0.02 + (asleep ? 0.09 : 0) + talk * Math.sin(this.time * 4.3) * 0.022, -0.14, 0.14));
    c.translate(0, -NECK);
    const head = `head${this.turn}`, lid = Math.max(o.lid, asleep ? 1 : 0, this.blink.u < 1 ? smooth(0.1, 0.7, bell(this.blink.u)) : 0);
    this.part(c, 'head', head, scale);
    const eyes = lid > 0.75 ? 2 : lid > 0.33 ? 1 : 0, lips = Math.round(clamp(Math.max(this.voice, asleep ? 0 : o.open)) * 4);
    if (eyes) this.part(c, `${head} eyes`, `${head}-eyes${eyes}`, scale);
    if (lips) this.part(c, `${head} lips`, `${head}-lips${lips}`, scale);
    c.restore();
    c.save(); c.translate(0, 135 - this.tall); this.sparks(c); c.restore();
  }
}
CHARACTERS.adnan3d = Adnan3D;
