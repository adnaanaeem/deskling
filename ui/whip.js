'use strict';
// The boss's whip. It cracks in the air beside the clones and never touches them.
const LASH = 60, CRACK = 0.63; // length in rig units; when it cracks, 0..1 of the action
/** Angle of the hand: 0 points at the clones, up is positive. */
const swing = u => curve(u, [[0, -1.2], [0.15, -1.2], [0.4, 1.75], [0.5, 1.85], [0.58, 0.3], [0.74, 0.3], [0.88, -1.3], [1, -1.3]]);

/** `side` is -1 when the clones are on the left. The hand is in rig units. */
function whip(c, u, [hx, hy], side) {
  const N = 20, at = [[hx, hy]], alpha = hold(u, 0.06, 0.93);
  for (let i = 1; i <= N; i++) {
    // Each piece follows the hand a little later, which makes the wave.
    const s = i / N, a = swing(u - 0.055 * s) + Math.sin(u * 30 - s * 5) * 0.12 * s, [x, y] = at[i - 1];
    at.push([x + side * Math.cos(a) * LASH / N, y - Math.sin(a) * LASH / N]);
  }
  c.save();
  c.globalAlpha = alpha; c.lineCap = 'round'; c.lineJoin = 'round';
  for (const [color, extra] of [[INK, 1.8], ['#8a4b2a', 0]]) {
    c.strokeStyle = color;
    for (let i = 1; i <= N; i++) {
      c.lineWidth = (i <= 5 ? 6 : mix(3.8, 1.5, i / N)) + extra; // the first pieces are the handle
      c.beginPath(); c.moveTo(...at[i - 1]); c.lineTo(...at[i]); c.stroke();
    }
  }
  const boom = clamp((u - CRACK) / 0.13);
  if (boom > 0 && boom < 1) {
    const [x, y] = at[N], r = 9 + 9 * boom;
    c.globalAlpha = 1 - boom ** 3; c.fillStyle = '#ffdf7e'; c.strokeStyle = INK; c.lineWidth = 1.5;
    c.beginPath();
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, q = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    c.closePath(); c.fill(); c.stroke();
  }
  c.restore();
}
