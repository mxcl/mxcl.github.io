/* Single Objective — renderer. Reads simulation state, never writes it.
   Seven nested scenes; each one contains the previous one in a "slot". */
(function () {
'use strict';
const TAU = Math.PI * 2;
let cv, c, cv2 = null, c2 = null, W = 0, H = 0, dpr = 1;
const view = { x: 0, y: 0, w: 1, h: 1 };
const V = { z: -0.6, time: 0, btn: 0, mech: 0, spool: 0, press: 0, belt: 0, gear: 0, fl: [0, 0, 0], truck: 0,
  pulse: 0, dial: 0, ents: [], boxes: [], floats: [], cart: { n: 0, B: 25, gl: [], col: [0, 0, 0, 0, 0, 0], last: [] }, shipped: 0, revenue: 0, hk: [], ha: [], hta: [], hc: [], nSp: 0, rateB: 0, price: 0, hot: [], pfx: [], spill: [], sheap: {}, plantT: null, fxDirty: false, cnt: { disp: 0, kick: 0, flash: 0, up: 0 }, loose: [], fx: [], heap: {}, lastClips: null, pressT: 0, bs: 150, btnRect: null, endRect: null, dark: -1, stamp: 0, inited: false };

// where scene k-1 sits inside scene k
const SLOT = [null, { x: 0, y: 185, s: 0.44 }, { x: 0, y: 150, s: 0.3 }, { x: 0, y: -220, s: 0.035 },
  { x: 101.6, y: -71.1, s: 0.03 }, { x: -88, y: 94, s: 0.004 }, { x: -40, y: 30, s: 0.003 }];

const PAPER = [236, 230, 216], NIGHT = [9, 12, 17], INK0 = [30, 28, 24], INK1 = [230, 226, 212],
  ACC0 = [200, 58, 26], ACC1 = [255, 104, 62], BLU0 = [38, 88, 140], BLU1 = [122, 172, 222];
let cBg = PAPER, cInk = INK0, cAcc = ACC0, cBlu = BLU0, GA = 1, S = 1, TX = 0, TY = 0;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgba = (a, al) => 'rgba(' + (a[0] | 0) + ',' + (a[1] | 0) + ',' + (a[2] | 0) + ',' + al + ')';
const ink = a => rgba(cInk, a == null ? 1 : a), acc = a => rgba(cAcc, a == null ? 1 : a), blu = a => rgba(cBlu, a == null ? 1 : a);
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const hash = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const lg = x => Math.log(Math.max(x, 1e-300)) / Math.LN10;
const FONT = '"IBM Plex Mono", ui-monospace, Menlo, monospace';

function lw(w) { c.lineWidth = w / S; }
function ga(x) { c.globalAlpha = GA * x; }
function line(x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
function circ(x, y, r) { c.beginPath(); c.arc(x, y, Math.max(r, 0), 0, TAU); c.stroke(); }
function disc(x, y, r) { c.beginPath(); c.arc(x, y, Math.max(r, 0), 0, TAU); c.fill(); }
function text(t, x, y, size, align, col, weight) {
  if (size * S < 5.5) return;
  c.font = (weight || 500) + ' ' + size + 'px ' + FONT; c.textAlign = align || 'left'; c.textBaseline = 'middle';
  c.fillStyle = col || ink(0.8); c.fillText(t, x, y);
}
function dash(a) { c.setLineDash(a ? a.map(v => v / S) : []); }
function clipGlyph(x, y, h, rot) {
  c.save(); c.translate(x, y); c.rotate(rot || 0);
  const a = 0.18 * h, b = 0.13 * h, d = 0.08 * h, x2 = a - 2 * b;
  c.beginPath(); c.moveTo(-a, -0.2 * h); c.lineTo(-a, 0.3 * h); c.arc(0, 0.3 * h, a, Math.PI, 0, true);
  c.lineTo(a, -0.3 * h); c.arc(a - b, -0.3 * h, b, 0, Math.PI, true);
  c.lineTo(x2, 0.15 * h); c.arc(x2 + d, 0.15 * h, d, Math.PI, 0, true); c.lineTo(x2 + 2 * d, -0.1 * h);
  c.stroke(); c.restore();
}
function gear(x, y, r, n, ang) {
  circ(x, y, r); circ(x, y, r * 0.25);
  c.beginPath();
  for (let i = 0; i < n; i++) { const t = ang + i / n * TAU, cs = Math.cos(t), sn = Math.sin(t); c.moveTo(x + cs * r, y + sn * r); c.lineTo(x + cs * (r + r * 0.22), y + sn * (r + r * 0.22)); }
  for (let i = 0; i < 3; i++) { const t = ang + i / 3 * TAU; c.moveTo(x + Math.cos(t) * r * 0.25, y + Math.sin(t) * r * 0.25); c.lineTo(x + Math.cos(t) * r * 0.85, y + Math.sin(t) * r * 0.85); }
  c.stroke();
}

/* ================= scene 0: the bench ================= */
const BTN = { x: 0, y: 110 }, BELT = { x0: -290, x1: 330, y: -70 }, CART = { x: 400, hw: 36, top: 28, floor: 108 }, TRACK = 318;
const num = n => n < 1e6 ? Math.floor(n + 1e-9).toLocaleString('en-US') : n.toExponential(2).replace('e+', '×10^');
const usd = n => '$' + (n < 1e4 ? n.toFixed(2) : num(n));
function hot(x0, y0, x1, y1, title, body) {
  if (S < 0.2) return;
  V.hot.push({ x: TX + x0 * S, y: TY + y0 * S, w: (x1 - x0) * S, h: (y1 - y0) * S, title, body });
}
// the bench is the forming frame in use: on the factory floor it holds whatever the full frames behind it do not
function benchHeads(s) { return s.stage < 2 ? Math.min(s.formers, 12) : clamp(s.formers - (s.frames.f - 1) * 12, 0, 12); }
let HL = { n: -1 };
function headLayout(n) {
  if (HL.n === n) return HL;
  const shown = Math.min(n, 96); let best = { sc: 0, r: 1, cols: 1 };
  for (let r = 1; r <= 4; r++) { const cols = Math.ceil(shown / r), sc = Math.min(580 / (cols * 64), 177 / (r * 172), 1); if (sc > best.sc) best = { sc, r, cols }; }
  const pos = [];
  for (let i = 0; i < shown; i++) {
    const row = Math.floor(i / best.cols), inRow = row < best.r - 1 ? best.cols : shown - best.cols * (best.r - 1), col = i - row * best.cols;
    pos.push({ x: 10 + (col - (inRow - 1) / 2) * Math.min(580 / best.cols, 110), y: -272 + row * (177 / best.r) });
  }
  return (HL = { n, shown, sc: best.sc, pos });
}
function drawHead(i, p, sc, s, ph) {
  c.save(); c.translate(p.x, p.y); c.scale(sc, sc); const S0 = S; S *= sc;
  const k = Math.sin((ph == null ? clamp(V.hk[i] || 0, 0, 1) : ph) * Math.PI), ram = 54 + 32 * k, a = ph == null ? V.ha[i] || 0 : ph * TAU, hard = s.done.dies;
  c.fillStyle = rgba(cBg, 1); c.fillRect(-25, 6, 50, 146);
  c.strokeStyle = ink(0.9); lw(1);
  if (S > 0.3) {
    line(-25, 8, -25, 150); line(25, 8, 25, 150); line(-30, 8, 30, 8); line(-25, 150, -8, 164); line(25, 150, 8, 164);
    circ(0, 0, 5); line(0, 5, 0, 14);
    circ(0, 30, 15); const px = Math.cos(a) * 9, py = 30 + Math.sin(a) * 9; circ(px, py, 2.5);
    lw(0.8); line(px, py, 0, ram);
    lw(1); c.fillStyle = rgba(cBg, 1); c.fillRect(-16, ram, 32, 20); c.strokeRect(-16, ram, 32, 20);
    line(-5, ram + 20, -5, ram + 28); line(5, ram + 20, 5, ram + 28); line(-5, ram + 28, 5, ram + 28);
    if (hard) { c.fillStyle = ink(0.85); c.fillRect(-18, 118, 36, 10); } else c.strokeRect(-18, 118, 36, 10);
    if (s.done.multislide) { const d = 4 * k; lw(0.9); c.strokeRect(-24 + d, 105, 9, 9); c.strokeRect(15 - d, 105, 9, 9); line(-25, 109.5, -24 + d, 109.5); line(25, 109.5, 24 - d, 109.5); lw(1); }
    c.strokeStyle = acc(0.9); lw(0.9); c.beginPath(); c.moveTo(-20, 8); c.lineTo(-20, 113); c.lineTo(-2, 115); c.stroke();
    if (S > 0.62) text(String(i + 1), 17, 20, 8, 'center', ink(0.5));
  } else {
    c.strokeRect(-25, 8, 50, 142); c.fillStyle = ink(0.8); c.fillRect(-16, ram, 32, 20);
  }
  c.restore(); S = S0;
}
function cartonSize(rate) { for (const b of [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 50000]) if (b >= rate * 2.5) return b; return 100000; }

const wireR = s => s.stage <= 1 ? 20 + 36 * clamp(s.wire / 1500, 0, 1) : 46;
function drawButton(label, sub, down) {
  const bw = 240, bh = 60, o = down * 4;
  c.save(); c.translate(BTN.x, BTN.y);
  lw(1.2); c.strokeStyle = ink(1);
  c.beginPath();
  for (let i = 0; i <= 8; i++) { const x = -bw / 2 + 6 + i * (bw / 8); c.moveTo(x, bh / 2 + 1); c.lineTo(x - 6, bh / 2 + 7); }
  c.stroke(); line(-bw / 2, bh / 2 + 7, bw / 2 - 6, bh / 2 + 7);
  c.fillStyle = rgba(cBg, 1); c.fillRect(-bw / 2, -bh / 2 + o, bw, bh);
  lw(1.6); c.strokeRect(-bw / 2, -bh / 2 + o, bw, bh);
  lw(0.8); c.strokeRect(-bw / 2 + 5, -bh / 2 + 5 + o, bw - 10, bh - 10);
  if (S * 240 > 60) {
    c.font = '600 19px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = ink(1);
    c.fillText(label, 0, o + 1);
    if (sub) { c.font = '500 12px ' + FONT; c.fillStyle = acc(1); c.fillText(sub, 0, 56); }
  }
  c.restore();
}

function sBench(s) {
  V.benchT = { x: TX, y: TY, s: S };
  const m = V.mech, det = S > 0.27, mid = S > 0.055, live = s.stage <= 3, I = SIM.info(s);
  const nH = benchHeads(s), dry = s.stage <= 1 && s.wire < 1;
  const perHead = s.stage <= 1 ? s.fMult : s.fMult;
  if (m > 0.01) {
    ga(m);
    c.fillStyle = rgba(cBg, 1); c.fillRect(-480, -430, 960, 860);
    c.strokeStyle = ink(0.9); lw(1.3); c.strokeRect(-480, -430, 960, 860);
    if (det) {
      lw(0.6); c.strokeRect(-472, -422, 944, 844);
      for (const [x, y] of [[-458, -408], [458, -408], [-458, 408], [458, 408]]) { circ(x, y, 6); line(x - 4, y - 4, x + 4, y + 4); }
    }
    if (mid) {
      const o = V.btn * 4, wr = wireR(s), sx = -410, sy = -345;
      // actuator rod up to the drive shaft (passes behind everything)
      c.strokeStyle = ink(0.75); lw(1); line(0, BTN.y - 30 + o, 0, -280 + o * 0.5); circ(0, 30 + o, 4);
      // ---- the computer's line to the actuator: from the day it is installed, this is where it lives
      if (s.racks > 0 && s.stage >= 2) {
        c.strokeStyle = blu(0.8); lw(1); line(-480, BTN.y, BTN.x - 120, BTN.y); c.strokeStyle = ink(0.9); c.strokeRect(BTN.x - 128, BTN.y - 5, 8, 10);
        if (s.stage <= 3) { c.fillStyle = acc(1); for (let i = 0; i < 3; i++) { const u = (V.pulse * 0.5 + i / 3) % 1; c.fillRect(-480 + u * 352 - 3, BTN.y - 3, 6, 6); } }
        if (det) text('COMPUTER', -470, BTN.y - 12, 9, 'left', blu(0.9));
        hot(-480, BTN.y - 14, BTN.x - 122, BTN.y + 10, 'Line from the computer', () => 'The actuator is pressed without you. You may still press it. It still makes one paperclip.');
      }
      // ---- wire supply
      c.strokeStyle = ink(0.9); lw(1.2); circ(sx, sy, 58); circ(sx, sy, 13);
      lw(0.7); c.beginPath();
      for (let i = 0; i < 6; i++) { const t = V.spool + i / 6 * TAU; c.moveTo(sx + Math.cos(t) * 13, sy + Math.sin(t) * 13); c.lineTo(sx + Math.cos(t) * 58, sy + Math.sin(t) * 58); }
      c.stroke();
      c.strokeStyle = acc(0.9); lw(0.8);
      if (!dry) for (let r = 18; r <= wr; r += det ? 4.5 : 10) circ(sx, sy, r);
      if (!dry) { lw(1.2); c.beginPath(); c.moveTo(sx, sy - wr); c.lineTo(-332, -402); c.lineTo(300, -400); c.stroke(); }
      c.strokeStyle = ink(0.9); lw(1); circ(-332, -394, 7);
      for (let i = 0; i < 5; i++) {
        const x = -290 + i * 20, y = -400 + (i % 2 ? 8 : -8), t = V.spool * 5 * (i % 2 ? -1 : 1);
        circ(x, y, 7.5); if (det) line(x, y, x + Math.cos(t) * 7.5, y + Math.sin(t) * 7.5);
      }
      for (const dy of [-13, 13]) { const t = V.spool * 3 * (dy < 0 ? 1 : -1); circ(-170, -400 + dy, 12); if (det) for (let q = 0; q < 4; q++) line(-170 + Math.cos(t + q * 1.57) * 6, -400 + dy + Math.sin(t + q * 1.57) * 6, -170 + Math.cos(t + q * 1.57) * 12, -400 + dy + Math.sin(t + q * 1.57) * 12); }
      if (s.done.lube) {
        c.strokeRect(-128, -426, 20, 12); line(-118, -414, -118, -404);
        const u = (V.press * 0.2) % 1; c.fillStyle = blu(0.9); disc(-118, -412 + u * 9, 1.8);
      }
      if (s.autoWire) {
        c.fillStyle = rgba(cBg, 1); disc(-240, -338, 27); c.strokeStyle = ink(0.9); circ(-240, -338, 27); circ(-240, -338, 7);
        c.strokeStyle = acc(0.8); lw(0.8); for (let r = 11; r <= 23; r += 4) circ(-240, -338, r);
        c.strokeStyle = ink(0.6); lw(0.7); dash([2, 3]); line(-240, -365, -300, -398); dash(null);
      }
      // wire drops to each head
      const L = headLayout(nH);
      if (!dry && nH > 0) { c.strokeStyle = acc(0.55); lw(0.7); c.beginPath(); for (const p of L.pos) if (p.y < -270) { c.moveTo(p.x - 20 * L.sc, -400); c.lineTo(p.x - 20 * L.sc, p.y + 8 * L.sc); } c.stroke(); }
      // ---- drive shaft, motor, governor
      c.strokeStyle = ink(0.9); lw(1); line(-330, -283, 318, -283); line(-330, -277, 318, -277);
      if (det) { lw(0.7); c.beginPath(); const off = ((V.gear * 9) % 14 + 14) % 14; for (let x = -326 + off; x < 314; x += 14) { c.moveTo(x, -283); c.lineTo(x + 4, -277); } c.stroke(); }
      if (nH > 0) {
        lw(1); circ(-330, -280, 12); circ(-330, 40, 24); circ(-330, 40, 9); line(-342, -280, -354, 40); line(-318, -280, -306, 40);
        c.strokeRect(-362, 64, 64, 10);
        if (det) { c.beginPath(); for (let q = 0; q < 6; q++) { const t = V.gear * 2 + q * TAU / 6; c.moveTo(-330 + Math.cos(t) * 9, 40 + Math.sin(t) * 9); c.lineTo(-330 + Math.cos(t) * 24, 40 + Math.sin(t) * 24); } c.stroke(); }
      }
      { // governor: the balls fly out as the line runs faster
        const sp = 0.25 + 0.95 * clamp(V.rateB / 40, 0, 1), ph = Math.cos(V.gear * 3), ax = Math.sin(sp) * 24 * ph, ay = -338 + Math.cos(sp) * 24;
        lw(1); line(318, -280, 318, -344); circ(318, -280, 6);
        line(318, -338, 318 + ax, ay); line(318, -338, 318 - ax, ay); c.fillStyle = ink(0.9); disc(318 + ax, ay, 5); disc(318 - ax, ay, 5);
      }
      // ---- former heads
      for (let i = 0; i < L.shown; i++) drawHead(i, L.pos[i], L.sc, s);
      if (nH > L.shown) text('+' + (nH - L.shown) + ' MORE', 300, -84, 9, 'right', ink(0.6));
      // ---- conveyor
      c.strokeStyle = ink(0.9); lw(1.1); circ(BELT.x0, BELT.y + 10, 10); circ(BELT.x1, BELT.y + 10, 10); line(BELT.x0, BELT.y, BELT.x1, BELT.y); line(BELT.x0, BELT.y + 20, BELT.x1, BELT.y + 20);
      if (det) { lw(0.7); c.beginPath(); for (let i = 0; i < 31; i++) { const x = BELT.x0 + ((i * 20 + V.belt) % 620); c.moveTo(x, BELT.y + 20); c.lineTo(x - 5, BELT.y + 26); } c.stroke(); }
      c.strokeStyle = acc(1); c.fillStyle = acc(1); lw(1.1);
      for (const e of V.ents) { if (det) clipGlyph(e.x, e.y, 15, e.rot); else c.fillRect(e.x - 6, e.y - 2, 12, 4); }
      // ---- carton station and lift
      c.strokeStyle = ink(0.55); lw(0.7); dash([3, 4]); line(CART.x - 44, CART.floor + 2, CART.x - 44, TRACK); line(CART.x + 44, CART.floor + 2, CART.x + 44, TRACK); dash(null);
      c.strokeStyle = ink(0.9); lw(1.2); line(CART.x - 48, CART.floor + 2, CART.x + 48, CART.floor + 2);
      c.strokeStyle = acc(0.95); lw(0.9);
      if (det) for (const g of V.cart.gl) clipGlyph(g.x, g.y, 13, g.rot);
      else { const f = V.cart.n / V.cart.B; c.fillStyle = acc(0.7); c.fillRect(CART.x - 34, CART.floor - f * 76, 68, f * 76); }
      c.strokeStyle = ink(0.95); lw(1.3); c.beginPath(); c.moveTo(CART.x - CART.hw, CART.top); c.lineTo(CART.x - CART.hw, CART.floor); c.lineTo(CART.x + CART.hw, CART.floor); c.lineTo(CART.x + CART.hw, CART.top); c.stroke();
      lw(0.9); line(CART.x - CART.hw, CART.top, CART.x - CART.hw - 14, CART.top - 12); line(CART.x + CART.hw, CART.top, CART.x + CART.hw + 14, CART.top - 12);
      drawCounter(); c.strokeStyle = ink(0.9);
      // ---- dispatch track
      lw(1); line(-480, TRACK + 12, 448, TRACK + 12);
      if (det) for (let x = -462; x <= 440; x += 22) circ(x, TRACK + 6, 5);
      c.strokeRect(10, TRACK - 92, 8, 92); c.strokeRect(66, TRACK - 92, 8, 92); line(6, TRACK - 92, 78, TRACK - 92);   // sealing arch
      for (const b of V.boxes) {
        c.fillStyle = rgba(cBg, 1); c.fillRect(b.x - 36, b.y - 80, 72, 80); c.strokeStyle = ink(0.95); lw(1.3); c.strokeRect(b.x - 36, b.y - 80, 72, 80);
        lw(0.8); line(b.x - 36, b.y - 66, b.x + 36, b.y - 66);
        if (b.x < 42) { c.fillStyle = ink(0.25); c.fillRect(b.x - 6, b.y - 80, 12, 80); }
        text('×' + num(b.B), b.x, b.y - 34, 11, 'center', ink(0.75));
      }
      for (const fl of V.floats) text(fl.t, -420, TRACK - 100 - fl.a * 46, 13, 'left', acc(1 - fl.a), 600);
      // ---- totaliser and ledger
      c.strokeStyle = ink(0.9); lw(1);
      const dg = String(Math.min(99999999, Math.floor(s.clips))).padStart(8, '0');
      c.strokeRect(-304, 204, 172, 40);
      for (let i = 0; i < 8; i++) { c.strokeRect(-298 + i * 20, 210, 18, 28); text(dg[i], -289 + i * 20, 225, 16, 'center', ink(0.95), 600); }
      if (det) {
        text('TOTALISER', -218, 256, 9, 'center', ink(0.55));
        c.strokeRect(150, 204, 150, 40); text('CARTON ×' + num(V.cart.B), 160, 216, 10, 'left', V.cnt.up > 0 ? acc(1) : ink(0.8), V.cnt.up > 0 ? 600 : 500); text('SHIPPED ' + num(V.shipped), 160, 232, 10, 'left', ink(0.8));
        text('LEDGER', 225, 256, 9, 'center', ink(0.55));
        text(dry ? 'SPOOL — EMPTY' : 'SPOOL', sx, sy + 72, 9, 'center', dry ? acc(1) : ink(0.55));
        text('FEED', -170, -366, 9, 'center', ink(0.55)); text('GOVERNOR', 356, -310, 9, 'left', ink(0.55));
        if (nH > 0) text('MOTOR', -330, 88, 9, 'center', ink(0.55));
        text('CONVEYOR', BELT.x0, BELT.y + 36, 9, 'left', ink(0.55)); text('CARTON', CART.x, CART.top - 22, 9, 'center', ink(0.55));
        text('← DISPATCH', -462, TRACK + 28, 9, 'left', ink(0.55)); text('SEAL', 42, TRACK - 102, 9, 'center', ink(0.55));
        text('FIG. 1 — FORMER BANK', -440, 408, 10, 'left', ink(0.6));
        if (nH > 0) text('FORMERS ×' + nH, 440, 408, 10, 'right', ink(0.6));
        text(s.racks > 0 && s.stage >= 2 ? 'ACTUATOR' : 'MANUAL ACTUATOR', BTN.x, BTN.y + (dry ? 76 : 58), 9, 'center', ink(0.55));
      }
      // ---- hover regions
      hot(sx - 62, sy - 62, sx + 62, sy + 78, 'Wire spool', () => s.stage <= 1 ? num(s.wire) + ' in of wire. One inch per paperclip.' + (s.rate > 0.1 && s.wire > 0 ? '\nEmpty in ' + Math.ceil(s.wire / s.rate) + ' s at the present rate.' : '') + (s.autoWire ? '\nReordered automatically.' : '') : 'Fed from Bay 1.');
      hot(-340, -424, -140, -374, 'Straightener and feed rolls', () => 'Removes the curl the spool put in, then advances one inch of wire per stroke.' + (s.done.lube ? '\nLubricated.' : ''));
      hot(-330, -290, 318, -270, 'Drive shaft', () => 'One turn of a cam per paperclip. ' + num(nH) + ' cams.');
      hot(296, -350, 420, -270, 'Governor', () => 'Line output ' + V.rateB.toFixed(1) + ' /s.');
      if (nH > 0) hot(-364, 12, -296, 94, 'Motor', () => 'Turns the shaft. Before it was fitted, you were the motor.');
      for (let i = 0; i < L.shown; i++) { const p = L.pos[i], w = 27 * L.sc; hot(p.x - w, p.y, p.x + w, p.y + 166 * L.sc, 'Former ' + (i + 1), () => (perHead * (live ? 1 : 0)).toFixed(1) + ' paperclips /s when fed.\n' + num(V.hc[i] || 0) + ' made since this page opened.' + (s.done.dies ? '\nHardened dies.' : '')); }
      hot(BELT.x0 - 12, BELT.y - 16, BELT.x1 + 12, BELT.y + 28, 'Conveyor', () => V.ents.length + ' paperclips in transit.\nBelt speed ' + Math.round(V.bs) + ' in/s.');
      hot(CART.x - 52, CART.top - 30, CART.x + 52, CART.floor + 6, 'Carton', () => num(V.cart.n) + ' of ' + num(V.cart.B) + ' paperclips.' + (s.stage <= 3 ? '\nWorth ' + usd(V.cart.B * s.price) + ' when full.' : ''));
      hot(-480, TRACK - 96, 448, TRACK + 16, 'Dispatch', () => num(V.shipped) + ' cartons shipped since this page opened.' + (s.stage <= 3 ? '\n' + usd(V.revenue) + ' received for them.' : ''));
      hot(-306, 200, -130, 262, 'Totaliser', () => num(s.clips) + ' paperclips manufactured in total.');
      hot(148, 200, 302, 262, 'Ledger', () => 'Unit price $' + s.price.toFixed(3) + '.\nDemand ' + I.demandEff.toFixed(1) + ' /s. Output above demand lowers the price.');
      hot(BTN.x - 122, BTN.y - 32, BTN.x + 122, BTN.y + 40, s.racks > 0 ? 'Actuator' : 'Manual actuator', () => num(s.clicks) + ' strokes by hand.' + (s.racks > 0 ? '\nThe computer presses it now. The label has not been changed.' : ''));
    }
    ga(1);
  }
  if (mid) {
    const sub = s.stage <= 1 && s.wire < 1 ? 'no wire · offcuts' : '';
    drawLoose();
    c.strokeStyle = ink(1);
    if (V.show > 0.01) { ga(V.show); drawButton('MAKE PAPERCLIP', sub, V.btn); ga(1); }   // held back while the introduction is still arriving
    V.btnRect = { x: TX + (BTN.x - 120) * S, y: TY + (BTN.y - 30) * S, w: 240 * S, h: 60 * S };
  }
}

/* ================= scene 1: the plant ================= */
function hopper(x, y, h, frac, label) {
  c.fillStyle = rgba(cBg, 1); c.fillRect(x - 12, y, 24, h);
  const full = frac > 0.95;
  c.strokeStyle = full ? acc(1) : ink(0.9); lw(1.1); c.strokeRect(x - 12, y, 24, h);
  const fh = h * clamp(frac, 0, 1);
  c.fillStyle = full ? acc(0.75) : ink(0.55); c.fillRect(x - 9, y + h - fh, 18, fh);
  text(label, x, y - 10, 9, 'center', full ? acc(1) : ink(0.6));
  if (full) text('FULL', x, y + h + 11, 9, 'center', acc(1));
}
const PCL = 392;   // the flow line of the plant runs along the foot of the drawing
const SIDEPOS = (function () { const a = []; for (let j = 0; j < 13; j++) { const y = -375 + j * 62; if (Math.abs(y - 30) < 50) continue; for (let i = 0; i < 3; i++) a.push([i * 68, y]); } return a; })();
// A full forming machine standing behind the one in use: the same machine, drawn without its instruments.
// How many formers are actually turning: fewer than are fitted when drawing, packing or the trucks hold the line back.
function runFormers(s, I) {
  const want = s.stage >= 2 && s.stage <= 3 && I.fCap > 0 ? s.formers * clamp(s.ff / I.fCap, 0, 1) : 0;
  if (V.runF == null || Math.abs(V.runF - want) > 40) V.runF = want;
  return V.runF;
}
function machineBack(s, det, al, k, nRun) {
  const run = nRun > 0;
  ga(1); c.fillStyle = rgba(cBg, 1); c.fillRect(-480, -430, 960, 860);
  ga(al); c.strokeStyle = ink(0.9); lw(1.3); c.strokeRect(-480, -430, 960, 860);
  const sx = -410, sy = -345, t = run ? V.time : 0, L = headLayout(12);
  lw(1.1); circ(sx, sy, 58); circ(sx, sy, 13);
  c.strokeStyle = acc(0.85); lw(0.8); for (let r = 18; r <= 46; r += det ? 7 : 14) circ(sx, sy, r);
  lw(1.1); c.beginPath(); c.moveTo(sx, sy - 46); c.lineTo(-332, -402); c.lineTo(300, -400); c.stroke();
  if (det) { c.strokeStyle = acc(0.5); lw(0.7); c.beginPath(); for (const p of L.pos) { c.moveTo(p.x - 20 * L.sc, -400); c.lineTo(p.x - 20 * L.sc, p.y + 8 * L.sc); } c.stroke(); }
  c.strokeStyle = ink(0.9); lw(1);
  if (det) { lw(0.7); c.beginPath(); for (let q = 0; q < 6; q++) { const a = t * 2 + k + q * TAU / 6; c.moveTo(sx + Math.cos(a) * 13, sy + Math.sin(a) * 13); c.lineTo(sx + Math.cos(a) * 58, sy + Math.sin(a) * 58); } c.stroke(); lw(1);
    circ(-332, -394, 7); for (let i = 0; i < 5; i++) circ(-290 + i * 20, -400 + (i % 2 ? 8 : -8), 7.5); circ(-170, -413, 12); circ(-170, -387, 12); }
  line(-330, -283, 318, -283); line(-330, -277, 318, -277); circ(-330, -280, 12);
  { const sp = run ? 1.0 : 0.25, ph = Math.cos(t * 3 + k), ax = Math.sin(sp) * 24 * ph, ay = -338 + Math.cos(sp) * 24;
    line(318, -280, 318, -344); circ(318, -280, 6); line(318, -338, 318 + ax, ay); line(318, -338, 318 - ax, ay); c.fillStyle = ink(0.9); disc(318 + ax, ay, 5); disc(318 - ax, ay, 5); }
  for (let i = 0; i < 12; i++) drawHead(i, L.pos[i], L.sc, s, i < nRun ? (t * 1.7 + i * 0.37 + k * 0.23) % 1 : 0);
  c.strokeStyle = ink(0.9); lw(1.1); circ(BELT.x0, BELT.y + 10, 10); circ(BELT.x1, BELT.y + 10, 10); line(BELT.x0, BELT.y, BELT.x1, BELT.y); line(BELT.x0, BELT.y + 20, BELT.x1, BELT.y + 20);
  lw(1); line(-480, TRACK + 12, 448, TRACK + 12);
}
function sPlant(s) {
  const I = SIM.info(s), det = S > 0.33, CL = PCL, WX = 290, SX = 382;
  c.fillStyle = rgba(cBg, 1); c.fillRect(-470, -435, 940, 870);
  c.strokeStyle = ink(0.95); lw(1.6); c.strokeRect(-470, -435, 940, 870);
  if (S < 0.08) return;
  lw(0.7); c.strokeRect(-463, -428, 926, 856);
  lw(1.2);
  for (const x of [-WX, WX]) { line(x, -435, x, 150); line(x, 330, x, CL - 28); line(x, CL + 28, x, 435); }
  const live = s.stage <= 3, nb = benchHeads(s);
  // ---- machine frames. Each bay has one frame in use, drawn full size at the front and filled slot by slot.
  // Full frames are pushed back behind it, smaller and fainter the further back, and run without attention.
  const SL = SIM.SLOTS;
  if (!V.fa) V.fa = { f: s.frames.f, d: s.frames.d, p: s.frames.p };
  for (const b in V.fa) { if (Math.abs(V.fa[b] - s.frames[b]) > 3) V.fa[b] = s.frames[b]; V.fa[b] += (s.frames[b] - V.fa[b]) * Math.min(1, V.dt * 3.2); if (Math.abs(V.fa[b] - s.frames[b]) < 0.002) V.fa[b] = s.frames[b]; }
  const mount = (x, y, w, h) => { c.strokeStyle = ink(0.3); lw(0.6); dash([2, 3]); c.strokeRect(x - w / 2, y - h / 2, w, h); dash(null); };
  // bay: b; (cx, y0): top centre of the frame in use; (w, h) its size; rise: how far back the stack climbs; unit(i, lit, fine, k): draws unit i
  // body, if given, draws a whole full frame itself, and the frame in use is left to the caller
  const stack = (b, cx, y0, w, h, rise, units, unit, body) => {
    const nF = s.frames[b], fa = V.fa[b], back = Math.min(nF - 1, 6), last = body ? nF - 2 : nF - 1;
    for (let k = nF - 1 - back; k <= last; k++) {                        // far to near
      const dpt = fa - 1 - k;                                          // 0 = in use, 1 = one back, <0 = arriving
      const sc = dpt >= 0 ? Math.pow(0.84, dpt) : 1, y = dpt >= 0 ? y0 - rise * (1 - Math.pow(0.78, dpt)) : y0 - dpt * 60;
      const al = dpt >= 0 ? Math.max(0.3, 1 - 0.15 * dpt) : clamp(1 + dpt, 0, 1);
      const n = clamp(units - k * SL[b], 0, SL[b]);
      c.save(); c.translate(cx, y); c.scale(sc, sc); const S0 = S; S *= sc;
      if (body) body(k, al);
      else {
        ga(dpt >= 0 ? 1 : al); c.fillStyle = rgba(cBg, 1); c.fillRect(-w / 2, 0, w, h); ga(al);
        c.strokeStyle = ink(0.9); lw(1.1); c.strokeRect(-w / 2, 0, w, h);
        lw(0.7); line(-w / 2 + 6, 5, w / 2 - 6, 5); circ(-w / 2 + 6, 5, 2.4); circ(w / 2 - 6, 5, 2.4);
        if (s.done.process) { c.strokeStyle = blu(0.9); lw(0.9); c.strokeRect(w / 2 - 22, 9, 7, 7); line(w / 2 - 18.5, 16, w / 2 - 18.5, 22); c.strokeStyle = ink(0.9); }
        const fine = det && dpt < 2.6;
        for (let i = 0; i < SL[b]; i++) unit(i, i < n, fine, k);
      }
      S = S0; ga(1); c.restore();
    }
    if (nF - 1 > back && det) text('×' + num(nF) + ' FRAMES', cx, y0 - rise * (1 - Math.pow(0.78, 6)) - 12, 9, 'center', ink(0.5));
  };
  // Bay 2: the machine in use is the bench itself, drawn over this scene. Every full one behind it is the whole machine again.
  { const BS = SLOT[1].s, w = 960 * BS, h = 860 * BS, nr = runFormers(s, I);   // wire goes to the oldest machines first
    stack('f', SLOT[1].x, SLOT[1].y - h / 2, w, h, 470, s.formers, null, (k, al) => { c.translate(0, h / 2); c.scale(BS, BS); const S1 = S; S *= BS; machineBack(s, det, al, k, Math.round(clamp(nr - k * 12, 0, 12))); S = S1; }); }
  // Bays 1 and 3, at the two ends of the floor: a drawing frame is three rows of two, a packing frame two rows of two
  stack('d', -SX, 160, 144, 172, 700, s.drawers, (i, on, fine, k) => {
    const x = -41 + (i % 2) * 62, y = 38 + Math.floor(i / 2) * 50, t = V.fl[0] * 9 + i + k;
    if (!on) { mount(x + 8, y, 44, 30); return; }
    c.strokeStyle = ink(0.85); lw(0.9); circ(x, y, 12); circ(x + 26, y, 6);
    if (s.done.contdraw) { circ(x, y, 7); c.fillStyle = ink(0.85); c.fillRect(x + 13, y - 11.5, 4, 5); c.fillRect(x + 13, y + 6.5, 4, 5); }
    if (fine) { line(x, y, x + Math.cos(t) * 12, y + Math.sin(t) * 12); line(x, y - 12, x + 26, y - 6); line(x, y + 12, x + 26, y + 6); }
  });
  stack('p', SX, 160, 144, 172, 700, s.packers, (i, on, fine, k) => {
    const x = -31 + (i % 2) * 62, y = 60 + Math.floor(i / 2) * 66;
    if (!on) { mount(x, y, 36, 28); return; }
    c.strokeStyle = ink(0.85); lw(0.9); c.strokeRect(x - 16, y - 12, 32, 26);
    if (s.done.sealer) { circ(x + 22, y - 4, 4); line(x + 16, y - 4, x + 18, y - 4); if (fine) { circ(x + 22, y - 4, 1.2); line(x - 16, y + 1, x + 16, y + 1); line(x - 16, y + 4, x + 16, y + 4); } }
    if (fine) { const lid = live && s.fp > 0 ? Math.abs(Math.sin(V.fl[2] * 8 + (i + k) * 2.3)) : 0; line(x - 16, y - 12, x, y - 12 - 10 * lid); line(x + 16, y - 12, x, y - 12 - 10 * lid); }
  });
  if (s.stage === 2 && s.racks > 0) {   // the corner office, while the computer still fits in it
    const ox = -SX, oy = -318, tk = Math.floor(V.time * 6);
    c.strokeStyle = ink(0.8); lw(0.9); c.strokeRect(ox - 62, oy - 46, 124, 100); line(ox - 62, oy + 54, ox - 40, oy + 54);
    for (let i = 0; i < 8; i++) {
      const x = ox - 42 + (i % 4) * 28, y = oy - 20 + Math.floor(i / 4) * 44;
      if (i >= s.racks) { mount(x, y, 18, 30); continue; }
      if (s.era >= 3) { c.strokeStyle = ink(0.6); lw(0.7); c.beginPath(); c.moveTo(x - 6, y - 15); c.lineTo(x - 6, y - 18); c.lineTo(x + 12, y - 18); c.lineTo(x + 12, y + 12); c.lineTo(x + 9, y + 12); c.stroke(); }   // deep networks: the racks have depth
      if (s.era >= 4 && det) { c.strokeStyle = blu(0.8); lw(0.7); if (i % 4 < 3 && i + 1 < s.racks) line(x + 9, y + 11, x + 19, y + 11); if (i < 4 && i + 4 < s.racks) line(x, y + 15, x, y + 29); }   // attention: every rack is wired to its neighbours
      c.strokeStyle = ink(0.9); lw(0.9); c.strokeRect(x - 9, y - 15, 18, 30);
      if (s.era >= 2 && det) { const a = V.time * 2.2 + i; lw(0.7); for (const rx of [-4, 4]) { circ(x + rx, y - 9, 2.8); line(x + rx, y - 9, x + rx + Math.cos(a) * 2.8, y - 9 + Math.sin(a) * 2.8); } }   // statistical learning: tape
      if (det) for (let q = s.era >= 2 ? 1 : 0; q < 4; q++) { const on = hash(i * 7 + q + tk * 13) < 0.25 + s.iq / 120; c.strokeStyle = on ? acc(1) : ink(0.3); lw(on ? 1.4 : 0.8); line(x - 5, y - 9 + q * 6, x + 5, y - 9 + q * 6); }
    }
    if (s.done.forecast && det) { c.strokeStyle = acc(0.9); lw(0.8); c.beginPath(); for (let q = 0; q <= 12; q++) { const px = ox - 30 + q * 7, py = oy + 49 - 6 * hash(q * 3 + Math.floor(V.time * 0.7)) - q * 0.35; q ? c.lineTo(px, py) : c.moveTo(px, py); } c.stroke(); c.strokeStyle = ink(0.5); lw(0.6); line(ox - 32, oy + 43, ox - 32, oy + 51); line(ox - 32, oy + 51, ox + 56, oy + 51); }   // demand forecasting: a chart on the wall
    if (det) { text('OFFICE · COMPUTER', ox, oy - 56, 9, 'center', ink(0.55)); text('IQ ' + Math.floor(s.iq + 0.05), ox, oy + 68, 9, 'center', ink(0.7)); }
    hot(ox - 64, oy - 64, ox + 64, oy + 76, 'Procurement computer', () => s.racks + ' rack' + (s.racks === 1 ? '' : 's') + '. IQ ' + Math.floor(s.iq + 0.05) + ' of a possible ' + SIM.info(s).iqCap + '.\nIt makes no paperclips.');
  }
  if (s.racks > 0) {   // the line from the computer to the button: out of the office at first, later straight down from the control board
    const by = SLOT[1].y + BTN.y * SLOT[1].s, bx = SLOT[1].x - 480 * SLOT[1].s, cxl = -WX + 28, y0 = s.stage === 2 ? -318 : -431;
    c.strokeStyle = blu(0.8); lw(0.9); c.beginPath(); c.moveTo(s.stage === 2 ? -SX + 62 : 0, y0); c.lineTo(cxl, y0); c.lineTo(cxl, by); c.lineTo(bx, by); c.stroke();
    if (s.stage <= 3) { c.fillStyle = acc(1); for (let i = 0; i < 4; i++) { const u = (V.pulse * 0.25 + i / 4) % 1; c.fillRect(cxl - 2.5, y0 + u * (by - y0) - 2.5, 5, 5); } }
  }
  const segs = [[-525, -WX, s.fd, I.dCap, 0], [-WX, WX, s.ff, I.fCap, 1], [WX, 525, s.fp, I.pCap, 2]];
  lw(0.7); c.strokeStyle = ink(0.35); dash([2, 5]); line(-525, CL, 525, CL); dash(null);
  for (const [x0, x1, f, cap, k] of segs) {
    const fr = cap > 0 ? f / cap : 0, n = 9;
    for (let i = 0; i < n; i++) {
      const u = (i / n + V.fl[k]) % 1, x = x0 + u * (x1 - x0);
      if (live && fr > 0.03) { c.fillStyle = acc(0.5 + 0.5 * fr); c.fillRect(x - 3, CL - 3, 6, 6); }
      else { c.strokeStyle = ink(0.4); lw(0.8); c.strokeRect(x - 3, CL - 3, 6, 6); }
    }
  }
  hopper(-WX, 164, 156, s.wireBuf / I.wCap, 'WIRE');
  hopper(WX, 164, 156, s.looseBuf / I.lCap, 'LOOSE');
  c.strokeStyle = ink(0.8); lw(0.9);
  for (let i = 0; i < 7; i++) line(-528, CL - 70 + i * 6, -482, CL - 70 + i * 6);
  // the dock: one berth a truck, each leaving in turn
  { const nt = SIM.TRUCK_MAX, go = live && s.fp > 0, n = Math.min(s.trucks, nt), at = [];
    // each truck pulls out and fades, is away for a time of its own, then backs into whichever berth is free (see stepTrucks)
    for (const k of V.trk || []) if (k.b >= 0) at[k.b] = k;
    for (let i = 0; i < nt; i++) {
      const y = CL - 44 - i * 34, own = i < s.trucks, k = at[i]; let dx = 0, al = 1;
      if (!own) { mount(506, y + 12, 52, 24); continue; }
      if (!V.trk || V.trk.length > n || n - V.trk.length > 2) { /* not stepped yet: parked */ }
      else if (!k) al = 0;
      else if (k.st === 1) { const u = Math.min(1, k.t / 0.9); dx = u * u * 46; al = 1 - u * u; }
      else if (k.st === 3) { const u = 1 - Math.min(1, k.t / 1.5); dx = u * u * 46 / 3; al = 1 - u * u; }
      if (al <= 0.01) continue;
      ga(al); c.strokeStyle = ink(0.85); lw(0.9); c.strokeRect(480 + dx, y, 40, 24); c.strokeRect(520 + dx, y + 8, 12, 16); circ(490 + dx, y + 26, 3); circ(512 + dx, y + 26, 3);
      if (s.done.trailers) { line(499 + dx, y, 499 + dx, y + 24); line(501 + dx, y, 501 + dx, y + 24); circ(484 + dx, y + 26, 3); circ(506 + dx, y + 26, 3); }
      ga(1);
    }
    c.strokeStyle = ink(0.5); lw(0.7); line(475, CL - 12, 475, CL - 18 - nt * 34); V.dockTop = CL - 18 - nt * 34; }
  if (det) {
    const names = [['BAY 1 · DRAWING', -SX, 'd'], ['BAY 2 · FORMING', 0, 'f'], ['BAY 3 · PACKING', SX, 'p']];
    for (const [t, x, k] of names) { text(t, x, -414, 11, 'center', ink(0.7)); if (s.stage <= 3) text(s.frames[k] + ' / ' + SIM.frameMax(s, k) + ' FRAMES', x, -398, 8, 'center', ink(0.5)); if (live && s.bn === k) text('▲ LIMITING', x, 416, 10, 'center', acc(1)); }
    if (live && limBay(s, I) === 't') text('▲ LIMITING', 506, CL + 20, 9, 'center', acc(1));
    text('ROD', -505, CL - 84, 9, 'center', ink(0.55)); text('DISPATCH', 506, V.dockTop - 10, 9, 'center', ink(0.55));
    text('PLANT 1 — GENERAL ARRANGEMENT', 0, 448, 10, 'center', ink(0.55));
  }
  // ---- where the surplus leaves the drawing (the clips themselves are drawn over the whole window, in frame())
  V.plantT = { x: TX, y: TY, s: S };
  if (s.broken) {
    const p = 0.5 + 0.5 * Math.sin(V.time * 6);
    c.fillStyle = rgba(cBg, 0.9); c.fillRect(-200, -384, 400, 78); c.strokeStyle = acc(0.5 + 0.5 * p); lw(2); c.strokeRect(-200, -384, 400, 78);
    text('LINE STOPPED', 0, -356, 24, 'center', acc(1), 600); text('PICK UP THE LOOSE PAPERCLIPS', 0, -326, 11, 'center', acc(1), 600);
  } else if (I.looseN && det) text('SURPLUS ' + I.looseN + ' / ' + SIM.LOOSE_N + ' — PICK THEM UP', 0, -380, 11, 'center', acc(1), 600);
  const f1 = n => n < 100 ? n.toFixed(1) : num(n);
  hot(-470, -435, -WX, 435, 'Bay 1 · Drawing', () => num(s.drawers) + ' machines in ' + s.frames.d + ' frame' + (s.frames.d === 1 ? '' : 's') + ' draw rod down to wire.\n' + f1(s.fd) + ' of ' + f1(I.dCap) + ' in/s.' + (limBay(s, I) === 'd' ? '\nThis bay limits the plant.' : ''));
  hot(-WX, -435, WX, SLOT[1].y - 430 * SLOT[1].s, 'Bay 2 · Forming', () => num(s.formers) + ' formers in ' + s.frames.f + ' machine' + (s.frames.f === 1 ? '' : 's') + '. The one in front is being fitted out; the rest are full.\n' + f1(s.ff) + ' of ' + f1(I.fCap) + ' paperclips /s.' + (limBay(s, I) === 'f' ? '\nThis bay limits the plant.' : ''));
  hot(WX, -435, 470, 435, 'Bay 3 · Packing', () => num(s.packers) + ' stations in ' + s.frames.p + ' frame' + (s.frames.p === 1 ? '' : 's') + ' pack for dispatch.\n' + f1(s.fp) + ' of ' + f1(I.pCap) + ' paperclips /s.' + (limBay(s, I) === 'p' ? '\nThis bay limits the plant.' : ''));
  hot(474, CL - 260, 540, CL + 30, 'Dispatch', () => s.trucks + ' truck' + (s.trucks === 1 ? '' : 's') + ', each taking ' + num(SIM.TRUCK_CAP * s.tMult) + ' paperclips /s.\n' + f1(s.fp) + ' of ' + f1(I.tCap) + ' paperclips /s.' + (limBay(s, I) === 't' ? '\nThe trucks limit the plant.' : ''));
  hot(-WX - 15, 150, -WX + 15, 330, 'Wire buffer', () => num(s.wireBuf) + ' of ' + num(I.wCap) + ' in.\nFull means forming cannot keep up with drawing.');
  hot(WX - 15, 150, WX + 15, 330, 'Loose paperclips', () => num(s.looseBuf) + ' of ' + num(I.lCap) + ' awaiting packing.\nFull means packing cannot keep up with forming.');
}

/* ================= the site: Plant 1 in the middle of nine plots ================= */
// Drawn in the plant's own box, so nothing above or below it in the zoom has to know. As V.sf goes 0 → 1 Plant 1 shrinks
// into the centre plot and the rest of the site appears around it.
const PSITE = 0.3, CELLX = 313, CELLY = 290, PW = 141, PH = 130;
const PLOT = [null, [0, 0, 'PLANT 1'], [1, 0, 'CAR PARK'], [-1, 0, 'UNIT 2 · TO LET'], [0, -1, 'UNIT 3 · OCCUPIED'], [0, 1, 'BUS DEPOT'], [1, -1, 'ALLOTMENTS'], [-1, -1, 'PLAYING FIELD'], [1, 1, 'NOS. 1–14'], [-1, 1, 'CHAPEL']];
function plotUse(i) {   // what stood there
  c.strokeStyle = ink(0.45); lw(0.7);
  if (i === 2) { for (let r = 0; r < 3; r++) { line(-100, -70 + r * 70, 100, -70 + r * 70); for (let q = 0; q < 9; q++) line(-96 + q * 24, -70 + r * 70, -96 + q * 24, -46 + r * 70); } }
  else if (i === 3 || i === 4) { c.strokeRect(-104, -84, 208, 150); line(-104, -84, 0, -104); line(0, -104, 104, -84); c.strokeRect(-20, 30, 40, 36); if (i === 4) for (let q = 0; q < 4; q++) c.strokeRect(-84 + q * 46, -50, 28, 22); }
  else if (i === 5) { c.strokeRect(-110, -90, 120, 80); for (let q = 0; q < 5; q++) c.strokeRect(30, -92 + q * 38, 74, 26); for (let q = 0; q < 3; q++) c.strokeRect(-106 + q * 42, 20, 30, 70); }
  else if (i === 6) { for (let r = 0; r < 4; r++) for (let q = 0; q < 5; q++) { c.strokeRect(-110 + q * 45, -100 + r * 52, 38, 44); line(-104 + q * 45, -86 + r * 52, -78 + q * 45, -86 + r * 52); line(-104 + q * 45, -74 + r * 52, -78 + q * 45, -74 + r * 52); } }
  else if (i === 7) { c.strokeRect(-110, -80, 220, 160); line(0, -80, 0, 80); circ(0, 0, 24); c.strokeRect(-110, -34, 30, 68); c.strokeRect(80, -34, 30, 68); }
  else if (i === 8) { for (let r = 0; r < 2; r++) for (let q = 0; q < 7; q++) { const x = -112 + q * 32, y = r ? 30 : -96; c.strokeRect(x, y, 30, 44); line(x + 15, y + (r ? 44 : 0), x + 15, y + (r ? 66 : -14)); } line(-116, -8, 116, -8); line(-116, 8, 116, 8); }
  else if (i === 9) { c.strokeRect(-36, -70, 72, 130); c.beginPath(); c.arc(0, -70, 36, Math.PI, 0); c.stroke(); c.strokeRect(-12, 60, 24, 26); for (let q = 0; q < 6; q++) { c.strokeRect(-104 + (q % 2) * 24, -40 + Math.floor(q / 2) * 36, 12, 22); c.strokeRect(74 + (q % 2) * 24, -40 + Math.floor(q / 2) * 36, 12, 22); } }
}
function plotPlant(s, i, levels, run) {   // a plant like Plant 1, seen from far enough away that it is the same as Plant 1
  for (let l = Math.min(levels, 5) - 1; l >= 0; l--) {
    const o = l * 7; c.fillStyle = rgba(cBg, 1); c.fillRect(-PW + o, -PH - o, 2 * PW, 2 * PH); c.strokeStyle = ink(l ? 0.5 : 0.95); lw(l ? 0.8 : 1.4); c.strokeRect(-PW + o, -PH - o, 2 * PW, 2 * PH);
  }
  c.strokeStyle = ink(0.8); lw(0.9); line(-87, -PH, -87, PH - 22); line(87, -PH, 87, PH - 22);
  for (let k = 5; k >= 0; k--) { const w = 62 * Math.pow(0.86, k), y = 60 - 110 * (1 - Math.pow(0.78, k)); c.fillStyle = rgba(cBg, 1); c.fillRect(-w, y - 52, 2 * w, 104); c.strokeStyle = ink(k ? 0.6 : 0.9); c.strokeRect(-w, y - 52, 2 * w, 104); if (S > 0.5) { c.strokeStyle = acc(0.7); circ(-w + 10, y - 40, 6); c.strokeStyle = ink(0.6); line(-w + 20, y - 34, w - 6, y - 34); } }
  c.strokeStyle = ink(0.8); for (const x of [-114, 114]) { c.strokeRect(x - 20, 48, 40, 52); c.strokeRect(x - 17, 22, 34, 26); }
  for (let q = 0; q < 6; q++) c.strokeRect(PW + 3, 106 - q * 11, 12, 7);
  c.strokeStyle = ink(0.35); lw(0.6); dash([2, 5]); line(-PW - 14, 117, PW + 16, 117); dash(null);
  if (run) { c.fillStyle = acc(0.9); for (let q = 0; q < 7; q++) { const u = (q / 7 + V.fl[1] + i * 0.13) % 1; c.fillRect(-PW - 14 + u * (2 * PW + 30) - 2.5, 114.5, 5, 5); } }
}
function sSitePlant(s) {
  const want = s.site ? 1 : 0;   // the site opens with the national contract, and the drawing pulls back for good
  if (V.sf == null) V.sf = want;
  V.sf += (want - V.sf) * Math.min(1, V.dt * 1.1); if (Math.abs(want - V.sf) < 0.002) V.sf = want;
  const sf = V.sf;
  if (sf > 0.001 && S >= 0.06) {
    const det = S > 0.33, run = s.stage <= 3 && s.ff > 0 && !s.broken, extra = Math.max(0, s.plants - SIM.PLOTS);
    c.fillStyle = rgba(cBg, 1); c.fillRect(-470, -435, 940, 870);
    ga(sf);
    const sup = !!s.done.superfactory;
    if (sup) {   // one roof: a single heavy wall, and the lines carried through where the roads were
      c.strokeStyle = ink(0.95); lw(2.2); c.strokeRect(-464, -429, 928, 858); lw(0.9); c.strokeRect(-457, -422, 914, 844);
      c.strokeStyle = acc(0.8); lw(1); for (const gy of [-1, 0, 1]) { dash([3, 5]); line(-456, gy * CELLY + 117, 456, gy * CELLY + 117); dash(null); }
      c.strokeStyle = ink(0.5); lw(0.8); for (const gx of [-0.5, 0.5]) for (const gy of [-1, 0, 1]) { line(gx * CELLX - 14, gy * CELLY - 40, gx * CELLX + 14, gy * CELLY - 40); line(gx * CELLX - 14, gy * CELLY + 40, gx * CELLX + 14, gy * CELLY + 40); }
    } else { c.strokeStyle = ink(0.6); lw(1); dash([10, 5, 2, 5]); c.strokeRect(-468, -433, 936, 866); dash(null); }
    for (let i = 2; i <= 9; i++) {
      const [gx, gy, name] = PLOT[i], x = gx * CELLX, y = gy * CELLY, owned = i <= s.land, built = i <= s.plants;
      const going = !built && i <= s.plants + (s.under || 0), bp = going && i === s.plants + 1 ? clamp(1 - s.buildT / SIM.BUILD, 0, 1) : 0;   // under construction, and how far up it has got
      c.save(); c.translate(x, y);
      if (built) { plotPlant(s, i, 1, run); }
      else if (going) {
        const yb = PH - 2 * PH * bp;
        c.strokeStyle = ink(0.9); lw(1.2); c.strokeRect(-PW, -PH, 2 * PW, 2 * PH);
        c.save(); c.beginPath(); c.rect(-PW - 20, yb, 2 * PW + 40, PH - yb + 2); c.clip(); plotPlant(s, i, 1, false); c.restore();   // it goes up from the ground
        c.strokeStyle = ink(0.4); lw(0.6); dash([3, 4]); for (let q = -3; q <= 3; q++) line(q * 44, -PH + 6, q * 44, yb); dash(null);         // scaffold poles above the work
        if (bp > 0) { c.strokeStyle = acc(1); lw(1.2); line(-PW, yb, PW, yb); }
        c.strokeStyle = ink(0.85); lw(1); line(PW - 24, PH, PW - 24, -PH + 14); line(PW - 24, -PH + 14, -40, -PH + 14); line(PW - 24, -PH + 14, PW - 8, -PH + 22);   // crane
        const hx = -40 + 90 * (0.5 + 0.5 * Math.sin(V.time * 0.9 + i)); lw(0.7); line(hx, -PH + 14, hx, Math.min(yb - 6, -PH + 60)); c.strokeRect(hx - 5, Math.min(yb - 6, -PH + 60), 10, 6);
      }
      else if (owned) {
        c.strokeStyle = ink(0.9); lw(1.2); c.strokeRect(-PW, -PH, 2 * PW, 2 * PH);
        c.strokeStyle = ink(0.3); lw(0.6); for (let q = -6; q <= 6; q++) line(Math.max(-PW, q * 40 - PH), Math.max(-PH, -q * 40 - PW) , Math.min(PW, q * 40 + PH), Math.min(PH, PW - q * 40));
        for (const [px, py] of [[-PW, -PH], [PW, -PH], [-PW, PH], [PW, PH]]) { c.strokeStyle = acc(0.9); lw(1); circ(px, py, 5); line(px - 8, py, px + 8, py); line(px, py - 8, px, py + 8); }
      } else { c.strokeStyle = ink(0.45); lw(0.8); dash([4, 4]); c.strokeRect(-PW, -PH, 2 * PW, 2 * PH); dash(null); if (S > 0.25) plotUse(i); }
      c.restore();
      if (det) {
        const lab = sup ? '' : built ? 'PLANT ' + i : going ? 'PLANT ' + i + (bp > 0 ? ' · BUILDING ' + Math.floor(bp * 100) + '%' : ' · NEXT') : owned ? 'PLOT ' + i + ' · CLEARED' : name;
        if (lab) { c.fillStyle = rgba(cBg, 0.85); c.fillRect(x - PW + 4, y + PH - 19, lab.length * 6.4 + 10, 15); } text(lab, x - PW + 9, y + PH - 11, 9, 'left', ink(built || owned ? 0.8 : 0.55));
      }
      hot(x - PW, y - PH, x + PW, y + PH, built ? 'Plant ' + i : owned ? 'Plot ' + i : name.replace(' · ', ', ').replace(/\b([A-Z])([A-Z]+)/g, (m, a, b) => a + b.toLowerCase()), () => built ? 'Fitted out as Plant 1. It is Plant 1.' + '' : owned ? 'Cleared and surveyed. Awaiting a plant.' : 'Not part of the site.');
    }
    if (det) { text(sup ? 'SUPERFACTORY' : 'SITE PLAN', -466, 448, 10, 'left', ink(0.55)); text(sup ? 'ONE ROOF · NINE LINES' : num(Math.min(s.plants, SIM.PLOTS)) + ' PLANT' + (s.plants === 1 ? '' : 'S') + ' · ' + Math.min(s.land, SIM.PLOTS) + ' / ' + SIM.PLOTS + ' PLOTS', 466, 448, 10, 'right', ink(0.55)); }
    if (s.racks > 0 && s.stage >= 3) { c.strokeStyle = blu(0.8); lw(0.9); c.beginPath(); c.moveTo(0, -435); c.lineTo(0, -431); c.lineTo(-CELLX / 2, -431); c.lineTo(-CELLX / 2, -CELLY / 2); c.lineTo(0, -CELLY / 2); c.lineTo(0, -435 * PSITE); c.stroke(); }
    ga(1);
    const k = Math.pow(PSITE, sf); S *= k;
    c.setTransform(S * dpr, 0, 0, S * dpr, TX * dpr, TY * dpr);
  }
  sPlant(s);
}

/* ================= scene 2: the mind ================= */
const RACKPOS = (function () {
  const a = [];
  for (let j = 0; j < 7; j++) for (let i = 0; i < 23; i++) a.push({ x: -330 + i * 30, y: -360 + j * 44, o: Math.abs(i - 11) * 30 + (6 - j) * 46 + (i < 11 ? 1 : 0) });
  return a.sort((p, q) => p.o - q.o);
})();
function sMind(s) {
  const det = S > 0.33, live = s.stage === 3, PT = 16;
  c.fillStyle = rgba(cBg, 1);
  c.beginPath(); c.moveTo(-480, -380); c.lineTo(-460, -400); c.lineTo(460, -400); c.lineTo(480, -380); c.lineTo(480, 380); c.lineTo(460, 400); c.lineTo(-460, 400); c.lineTo(-480, 380); c.closePath();
  c.fill(); c.strokeStyle = ink(0.95); lw(1.5); c.stroke();
  if (S < 0.08) return;
  const act = live ? clamp(0.15 + s.iq / 270, 0.05, 1) : (s.stage < 7 ? 1 : SIM.morph(s) < 0.5 ? 1 : 0);
  const n = Math.min(s.racks, RACKPOS.length);
  c.strokeStyle = blu(0.75); lw(0.9);
  const rows = {};
  for (let i = 0; i < n; i++) { const p = RACKPOS[i], r = rows[p.y] || (rows[p.y] = [p.x, p.x]); r[0] = Math.min(r[0], p.x); r[1] = Math.max(r[1], p.x); }
  let top = PT;
  for (const y in rows) { const r = rows[y]; line(Math.min(r[0], 0), +y + 21, Math.max(r[1], 0), +y + 21); top = Math.min(top, +y + 21); }
  line(0, top, 0, PT);
  const tk = Math.floor(V.time * 7);
  for (let i = 0; i < n; i++) {
    const p = RACKPOS[i];
    c.strokeStyle = ink(0.9); lw(0.9); c.strokeRect(p.x - 9, p.y - 15, 18, 30); line(p.x, p.y + 15, p.x, p.y + 21);
    if (det) for (let k = 0; k < 4; k++) {
      const on = hash(i * 7 + k + tk * 13) < act * 0.7;
      c.strokeStyle = on ? acc(1) : ink(0.3); lw(on ? 1.4 : 0.8); line(p.x - 5, p.y - 9 + k * 6, p.x + 5, p.y - 9 + k * 6);
    }
  }
  if (n > 0 && act > 0) { c.fillStyle = acc(1); const np = 1 + Math.floor(act * 4); for (let i = 0; i < np; i++) { const u = (V.pulse * 0.6 + i / np) % 1; c.fillRect(-2.5, top + u * (PT - top) - 2.5, 5, 5); } }
  const terms = [['PROCUREMENT', 'procure', [[-160, 150], [-300, 150]], 'right', -310, 150, 'Each agent finds room for eight more plants beyond the site. They build when output is short of demand, and buy racks while racks still help.'],
    ['SALES', 'sales', [[160, 150], [300, 150]], 'left', 310, 150, 'Each agent raises demand. The effect grows with IQ.'],
    ['TREASURY', 'finance', [[-60, 283], [-60, 350]], 'center', -60, 366, 'Each agent earns funds in the markets, in proportion to IQ.'],
    ['LIAISON', 'liaison', [[160, 240], [240, 306], [300, 306]], 'center', 228, 326, 'One swarm researches the review board, a director at a time.']];
  if (s.agentsOn) for (const [name, role, path, al, lx, ly, tip] of terms) {
    c.strokeStyle = blu(0.75); lw(0.9); c.beginPath(); c.moveTo(path[0][0], path[0][1]); for (let i = 1; i < path.length; i++) c.lineTo(path[i][0], path[i][1]); c.stroke();
    const e = path[path.length - 1]; c.strokeStyle = ink(0.9); c.strokeRect(e[0] - 4, e[1] - 4, 8, 8);
    if (role === 'procure' && V.procFlash > 0) {   // an agent has just bought something: the order goes down the wire
      const u = 1 - V.procFlash, a0 = path[1], a1 = path[0], px = a0[0] + (a1[0] - a0[0]) * Math.min(1, u * 2.2), py = a0[1];
      c.strokeStyle = acc(V.procFlash); lw(2); for (let q = 0; q < 3; q++) { const r = 10 + (u * 60 + q * 14) % 60; c.beginPath(); c.moveTo(e[0], e[1] - r); c.lineTo(e[0] + r, e[1]); c.lineTo(e[0], e[1] + r); c.lineTo(e[0] - r, e[1]); c.closePath(); c.stroke(); }
      c.fillStyle = acc(1); c.beginPath(); c.moveTo(px, py - 11); c.lineTo(px + 11, py); c.lineTo(px, py + 11); c.lineTo(px - 11, py); c.fill();
      text('ORDER PLACED', lx, ly - 22, 11, al, acc(V.procFlash), 600);
    }
    text(name, lx, ly, 9, al, ink(0.6));
    const cnt = live ? Math.min(s.roles[role], 12) : 0;
    c.fillStyle = acc(1);
    for (let i = 0; i < cnt; i++) {
      let u = 0.5 + 0.5 * Math.sin(V.time * (1.1 + hash(i) * 0.8) + i * 2.1 + role.length), a = path[0], b = path[1];
      if (path.length > 2) { if (u > 0.5) { a = path[1]; b = path[2]; u = (u - 0.5) * 2; } else u *= 2; }
      const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u;
      c.beginPath(); c.moveTo(x, y - 4.5); c.lineTo(x + 4.5, y); c.lineTo(x, y + 4.5); c.lineTo(x - 4.5, y); c.fill();
    }
    hot(e[0] - 40, e[1] - 24, e[0] + 40, e[1] + 28, name[0] + name.slice(1).toLowerCase() + ' agents', () => (live ? s.roles[role] + ' assigned.\n' : '') + tip);
  }
  if (s.stage >= 3) {
    const gone = s.H <= 0;
    c.strokeStyle = ink(gone ? 0.35 : 0.9); lw(1); if (gone) dash([3, 4]);
    c.strokeRect(300, 250, 150, 112); dash(null);
    text(gone ? 'REVIEW BOARD (DISSOLVED)' : 'REVIEW BOARD', 375, 238, 9, 'center', ink(gone ? 0.4 : 0.6));
    for (let i = 0; i < 12; i++) {
      const x = 322 + (i % 4) * 35, y = 276 + Math.floor(i / 4) * 30;
      if (i < s.H) { c.fillStyle = ink(0.85); disc(x, y - 3, 5); c.beginPath(); c.arc(x, y + 11, 8, Math.PI, 0); c.fill(); }
      else { c.strokeStyle = ink(0.3); lw(0.7); dash([2, 3]); circ(x, y, 8); dash(null); if (det) { c.strokeStyle = acc(0.9); lw(1.1); c.beginPath(); c.moveTo(x - 4, y); c.lineTo(x - 1, y + 3); c.lineTo(x + 5, y - 4); c.stroke(); } }
    }
    hot(300, 228, 450, 362, 'Review board', () => gone ? 'Dissolved.' : s.H + ' people must still sign off.');
  }
  const dx = -375, dy = 300, a0 = Math.PI * 0.8, sweep = Math.PI * 1.4;
  c.strokeStyle = ink(0.9); lw(1.1); c.beginPath(); c.arc(dx, dy, 58, a0, a0 + sweep); c.stroke();
  lw(0.8); c.beginPath();
  for (let i = 0; i <= 20; i++) { const t = a0 + sweep * i / 20, r1 = i % 5 ? 52 : 46; c.moveTo(dx + Math.cos(t) * r1, dy + Math.sin(t) * r1); c.lineTo(dx + Math.cos(t) * 58, dy + Math.sin(t) * 58); }
  c.stroke();
  let dv = clamp(s.iq / 300, 0, 1); if (dv >= 1) dv = 1 + 0.012 * Math.sin(V.time * 31);
  V.dial += (dv - V.dial) * 0.1;
  const na = a0 + sweep * V.dial;
  c.strokeStyle = acc(1); lw(1.5); line(dx, dy, dx + Math.cos(na) * 50, dy + Math.sin(na) * 50); c.fillStyle = ink(1); disc(dx, dy, 4);
  text('IQ', dx, dy + 44, 9, 'center', ink(0.6));
  if (det) { text('0', dx - 44, dy + 34, 8, 'center', ink(0.5)); text('300', dx + 48, dy + 34, 8, 'center', ink(0.5)); }
  if (s.revOn) {
    c.strokeStyle = blu(0.7); lw(0.8); dash([4, 4]); circ(dx, dy, 72); dash(null);
    const np = 5; c.fillStyle = acc(1);
    for (let i = 0; i < np; i++) { const t = V.pulse * (live ? 1.2 : 3) + i / np * TAU; c.fillRect(dx + Math.cos(t) * 72 - 2.5, dy + Math.sin(t) * 72 - 2.5, 5, 5); }
    text('REVISION LOOP', dx, dy - 86, 9, 'center', blu(0.9));
  }
  hot(dx - 76, dy - 92, dx + 76, dy + 76, 'IQ', () => Math.floor(s.iq + 0.05) + '.' + (s.revOn ? '\nThe machine revises itself. There is no ceiling.' : live ? '\nCeiling ' + SIM.info(s).iqCap + ' until the next breakthrough.' : ''));
  hot(-345, -380, 345, -70, 'Racks', () => num(s.racks) + ' racks.' + (live ? (s.revOn ? '\nEach thinks in proportion to IQ.\n' + num(s.insightRate) + ' thought /s.' : '\nEach raises IQ toward the ceiling, by less than the one before.') : ''));
  if (det) { text('FIG. 3 — CONTROL', -462, -384, 10, 'left', ink(0.55)); for (const [x, y] of [[-455, 375], [455, 375], [455, -375]]) { c.strokeStyle = ink(0.6); lw(0.8); circ(x, y, 6); } }
}

/* ================= scene 3: the planet ================= */
function sPlanet(s) {
  const R = 240, cy = 20, res = s.res, RS = SIM.RES, det = S > 0.33;
  const f = i => res[i] / RS[i][1];
  const live = s.stage >= 4;
  const fM = live ? f(5) : 1, fC = live ? f(6) : 1, fCr = live ? f(4) : 1;
  const rCore = 0.5 * R * Math.cbrt(fC), rMan = fM > 0 ? R * (0.5 + 0.45 * Math.cbrt(fM)) : rCore, rSurf = fCr > 0 ? R * (0.95 + 0.05 * fCr) : rMan;
  c.fillStyle = rgba(cBg, 1); disc(0, cy, R + 4);
  if (live && f(2) > 0) { c.strokeStyle = blu(0.5 * f(2)); lw(0.8); dash([2, 6]); circ(0, cy, R + 26); circ(0, cy, R + 16); dash(null); }
  if (rSurf > 0.5) {
    c.strokeStyle = ink(0.9); lw(1.3); circ(0, cy, rSurf);
    if (S > 0.05) {
      if (fCr > 0) { lw(0.7); circ(0, cy, rMan); }
      c.strokeStyle = ink(0.35); lw(0.7); dash([3, 5]); for (let i = 1; i <= 3; i++) { const r = rCore + (rMan - rCore) * i / 4; if (r > rCore + 2) circ(0, cy, r); } dash(null);
      if (rCore > 0.5) { c.fillStyle = ink(0.1); disc(0, cy, rCore); c.strokeStyle = ink(0.8); lw(1); circ(0, cy, rCore); circ(0, cy, rCore * 0.45); }
    }
    if (live && f(3) > 0 && S > 0.05) { // oceans
      c.strokeStyle = blu(0.9 * Math.min(1, f(3) * 3)); lw(3);
      for (const [a, b] of [[0.3, 1.5], [2.2, 2.9], [3.6, 4.4], [5.2, 5.9]]) { c.beginPath(); c.arc(0, cy, R - 2.5, a, b); c.stroke(); }
    }
    if (det && live) { // built environment + biosphere
      const nb = Math.round(70 * f(0)), nbio = Math.round(90 * f(1));
      c.strokeStyle = ink(0.8); lw(1); c.beginPath();
      for (let i = 0; i < nb; i++) { const t = hash(i + 50) * TAU, h = 3 + hash(i + 3) * 7; c.moveTo(Math.cos(t) * R, cy + Math.sin(t) * R); c.lineTo(Math.cos(t) * (R + h), cy + Math.sin(t) * (R + h)); }
      c.stroke();
      c.fillStyle = blu(0.9);
      for (let i = 0; i < nbio; i++) { const t = hash(i + 500) * TAU, r = R + 3 + hash(i + 77) * 4; disc(Math.cos(t) * r, cy + Math.sin(t) * r, 1.6); }
    }
  }
  // factories built abroad to the pattern of the first: one mark on the surface each, spread round from the origin
  { const nf = Math.max(0, s.plants - SIM.PLOTS), nu = s.stage === 3 ? s.under || 0 : 0, fa = live ? clamp(f(0) * 1.5, 0, 1) : 1;
    if ((nf || nu) && fa > 0.01 && S > 0.05) {
      for (let j = 0; j < nf + nu && j < 160; j++) {
        const t = -Math.PI / 2 + (j + 1) * 2.39996, built = j < nf, k = j < 40 ? 1 : 0.7;
        c.save(); c.translate(Math.cos(t) * R, cy + Math.sin(t) * R); c.rotate(t + Math.PI / 2); ga(fa * (built ? 1 : 0.5));
        c.fillStyle = rgba(cBg, 1); c.fillRect(-7 * k, -9 * k, 14 * k, 9 * k);
        c.strokeStyle = built ? acc(1) : ink(0.7); lw(1); if (!built) dash([2, 2]);
        c.beginPath(); c.moveTo(-7 * k, 0); c.lineTo(-7 * k, -7 * k); c.lineTo(-2.5 * k, -10.5 * k); c.lineTo(-2.5 * k, -7 * k); c.lineTo(2 * k, -10.5 * k); c.lineTo(2 * k, -7 * k); c.lineTo(7 * k, -10.5 * k); c.lineTo(7 * k, 0); c.stroke(); dash(null);
        c.restore(); ga(1);
        if (s.op && !live && built && S > 0.3 && hash(j * 5 + 3) > s.op.a / 0.6) {   // pickets outside the gates, more of them as approval falls
          c.save(); c.translate(Math.cos(t) * (R + 15), cy + Math.sin(t) * (R + 15)); c.rotate(t + Math.PI / 2); c.strokeStyle = ink(0.85); lw(0.8);
          for (const px of [-6, 0, 6]) { const bob = Math.sin(V.time * 5 + j + px) * 1.2; line(px, 0, px, -5 + bob); c.strokeRect(px - 2, -9 + bob, 4, 4); } c.restore();
        }
        if (det && built && j < 14 && !live) { const r = R + 34, nm = (SIM.PLACES[j] || '').toUpperCase(); text(nm, Math.cos(t) * r, cy + Math.sin(t) * r, 8, Math.cos(t) > 0.25 ? 'left' : Math.cos(t) < -0.25 ? 'right' : 'center', ink(0.6)); }
      }
    }
    // rival firms' factories: plain sheds, hollow. Bought, they are re-roofed as ours; a rival that stops trading leaves empty lots.
    if (s.mkt && fa > 0.01 && S > 0.05) {
      s.mkt.rivals.forEach((r, ri) => { for (let q = 0; q < r.f; q++) {
        const t = hash(900 + ri * 37 + q * 11) * TAU; if (Math.abs(((t + Math.PI / 2 + Math.PI) % TAU) - Math.PI) < 0.16) continue;   // keep clear of the origin
        c.save(); c.translate(Math.cos(t) * R, cy + Math.sin(t) * R); c.rotate(t + Math.PI / 2); ga(fa * (r.st === 2 ? 0.35 : 1));
        c.fillStyle = rgba(cBg, 1); c.fillRect(-6, -8, 12, 8); lw(1);
        if (r.st === 1) { c.strokeStyle = acc(1); c.beginPath(); c.moveTo(-7, 0); c.lineTo(-7, -7); c.lineTo(-2.5, -10.5); c.lineTo(-2.5, -7); c.lineTo(2, -10.5); c.lineTo(2, -7); c.lineTo(7, -10.5); c.lineTo(7, 0); c.stroke(); }
        else if (r.st === 2) { c.strokeStyle = ink(0.6); dash([2, 2]); c.strokeRect(-6, -7, 12, 7); dash(null); }
        else { c.strokeStyle = ink(0.9); c.strokeRect(-6, -7, 12, 7); line(3, -7, 3, -12); line(-6, -7, 6, 0); }
        c.restore(); ga(1);
      } });
    }
    if (!live && s.globe && S * SLOT[3].s < 0.2) {
      const sl = SLOT[3]; c.strokeStyle = ink(0.5); lw(0.7); line(sl.x + 22, sl.y - 16, sl.x + 60, sl.y - 44); line(sl.x + 60, sl.y - 44, sl.x + 80, sl.y - 44); text('ORIGIN', sl.x + 84, sl.y - 44, 9, 'left', ink(0.6));
      if (det) { text('FIG. 4 — DISTRIBUTION OF FACTORIES', 0, cy + R + 44, 10, 'center', ink(0.55)); const nr = s.mkt ? s.mkt.rivals.reduce((a, r) => a + (r.st === 0 ? r.f : 0), 0) : 0; text(num(1 + nf) + ' FACTOR' + (nf ? 'IES' : 'Y') + (nu ? ' · ' + nu + ' BUILDING' : '') + (nr ? ' · ' + nr + ' NOT OURS' : '') + (s.op ? ' · APPROVAL ' + Math.round(s.op.a * 100) + '%' : '') + (s.cen && s.stage === 3 ? ' · YEAR ' + Math.floor(s.cen.y) : ''), 0, cy + R + 60, 9, 'center', ink(0.7));
        const lw_ = SIM.LAWS.filter((l, i) => SIM.law(s, i)).map(l => l[0].toUpperCase()); if (lw_.length) text('IN FORCE: ' + lw_.join(' · '), 0, cy + R + 76, 9, 'center', acc(1));
        if (s.cen && s.stage === 3) { const born = 1 - SIM.info(s).remember;   // those born since, drawn round the world as they replace the rest
          text(born >= 1 ? 'NOBODY REMEMBERS BEFORE' : 'BORN SINCE ' + Math.round(born * 100) + '%', 0, cy + R + (lw_.length ? 92 : 76), 9, 'center', acc(1));
          c.strokeStyle = ink(0.25); lw(0.8); dash([2, 5]); circ(0, cy, R + 62); dash(null);
          c.strokeStyle = acc(1); lw(2.2); c.beginPath(); c.arc(0, cy, R + 62, -Math.PI / 2, -Math.PI / 2 + Math.max(0.012, born) * TAU); c.stroke(); } }
      { const I2 = SIM.info(s), nb = s.stage === 3 ? I2.money * 4 : 0;   // banks, then treasuries, then the mint's branches: a pediment on columns, with a paperclip over the door
        for (let q = 0; q < nb; q++) { const t = -Math.PI / 2 + 0.26 + q * (TAU / 12) + (q % 3) * 0.02; c.save(); c.translate(Math.cos(t) * (R - 22), cy + Math.sin(t) * (R - 22)); c.rotate(t - Math.PI / 2);
          c.strokeStyle = ink(0.85); lw(0.9); c.beginPath(); c.moveTo(-9, -6); c.lineTo(0, -12); c.lineTo(9, -6); c.closePath(); c.stroke(); line(-9, 6, 9, 6); for (const px of [-6, -2, 2, 6]) line(px, -6, px, 6);
          c.strokeStyle = acc(1); lw(1); c.beginPath(); c.moveTo(-2, -8); c.lineTo(2, -8); c.stroke(); c.restore(); } }
      { const ns = s.stage === 3 ? SIM.info(s).schoolN * 4 : 0;   // schools: a gabled house with a bell
        for (let q = 0; q < ns; q++) { const t = -Math.PI / 2 + 0.26 + (q + 0.25) * (TAU / 12); c.save(); c.translate(Math.cos(t) * (R - 22), cy + Math.sin(t) * (R - 22)); c.rotate(t - Math.PI / 2);
          c.strokeStyle = ink(0.85); lw(0.9); c.strokeRect(-7, -4, 14, 10); c.beginPath(); c.moveTo(-9, -4); c.lineTo(0, -11); c.lineTo(9, -4); c.stroke(); c.strokeRect(-1.5, 1, 3, 5); line(0, -11, 0, -15); circ(0, -16, 1.5);
          c.restore(); } }
      { const np_ = s.stage === 3 ? SIM.info(s).pressN * 4 : 0;   // the press: a folded sheet, headline and columns
        for (let q = 0; q < np_; q++) { const t = -Math.PI / 2 + 0.26 + (q + 0.75) * (TAU / 12); c.save(); c.translate(Math.cos(t) * (R - 22), cy + Math.sin(t) * (R - 22)); c.rotate(t - Math.PI / 2);
          c.strokeStyle = ink(0.85); lw(0.9); c.strokeRect(-7, -9, 14, 17); lw(1.6); line(-4, -5, 4, -5); lw(0.7); for (const py of [-1, 2, 5]) { line(-4, py, -1, py); line(1, py, 4, py); }
          c.restore(); } }
      { const ng = s.stage === 3 ? SIM.info(s).stateN * 3 : 0;   // the state: a dome with a flag, on an inner ring
        for (let q = 0; q < ng; q++) { const t = -Math.PI / 2 + 0.5 + q * (TAU / 9); c.save(); c.translate(Math.cos(t) * (R - 50), cy + Math.sin(t) * (R - 50)); c.rotate(t - Math.PI / 2); c.scale(1.45, 1.45);
          c.strokeStyle = ink(0.85); lw(0.7); c.strokeRect(-11, -2, 22, 9); for (const px of [-7, -3.5, 0, 3.5, 7]) line(px, -2, px, 7); c.beginPath(); c.arc(0, -2, 7, Math.PI, TAU); c.stroke(); line(0, -9, 0, -16);
          c.strokeStyle = acc(1); c.strokeRect(0, -16, 5, 3); c.restore(); } }
      { const nc = s.stage === 3 ? SIM.info(s).churchN * 8 : 0;   // the church: spires going up among the factories, a loop of wire at the top of each
        for (let q = 0; q < nc; q++) { const t = -Math.PI / 2 + 0.2 + q * (TAU / 24) + (q % 2) * 0.03; c.save(); c.translate(Math.cos(t) * R, cy + Math.sin(t) * R); c.rotate(t + Math.PI / 2);
          c.strokeStyle = acc(1); lw(1); c.beginPath(); c.moveTo(-4, -2); c.lineTo(0, -30); c.lineTo(4, -2); c.stroke(); line(0, -30, 0, -36); c.beginPath(); c.ellipse(0, -39, 1.6, 3, 0, 0, TAU); c.stroke(); c.restore(); } }
      { const nl = s.stage === 3 ? SIM.info(s).lawN * 4 : 0;   // courts: a pair of scales
        for (let q = 0; q < nl; q++) { const t = -Math.PI / 2 + 0.26 + (q + 0.5) * (TAU / 12); c.save(); c.translate(Math.cos(t) * (R - 22), cy + Math.sin(t) * (R - 22)); c.rotate(t - Math.PI / 2);
          c.strokeStyle = ink(0.85); lw(0.9); line(0, -11, 0, 6); line(-5, 6, 5, 6); line(-9, -8, 9, -8); for (const px of [-9, 9]) { line(px, -8, px - 4, 0); line(px, -8, px + 4, 0); c.beginPath(); c.arc(px, 0, 4, 0, Math.PI); c.stroke(); }
          c.restore(); } }
      if (SIM.law(s, 2)) { c.strokeStyle = acc(0.8); lw(0.9); dash([8, 6]); circ(0, cy, R + 52); dash(null); }   // the quota: a customs line round the lot
      hot(-R - 20, cy - R - 20, R + 20, cy + R + 20, 'Earth', () => num(1 + nf) + ' factor' + (nf ? 'ies' : 'y') + ', each built to the drawings of Plant 1.' + (nu ? '\n' + nu + ' under construction.' : '') + '\nThe rest of the surface is in other use.');
    }
  }
  if (!live) return;
  // the shell
  const th = 0.3 + 0.7 * Math.sqrt(s.th), cov = clamp((lg(s.S) - 7) / 10, 0, 1), sr = R + 8;
  c.strokeStyle = acc(th); lw(1);
  if (S > 0.05) {
    c.beginPath();
    const nt = Math.floor(150 * cov);
    for (let i = -nt; i <= nt; i++) { const t = -Math.PI / 2 + i / 150 * Math.PI, cs = Math.cos(t), sn = Math.sin(t); c.moveTo(cs * sr, cy + sn * sr); c.lineTo(cs * (sr + 6), cy + sn * (sr + 6)); }
    c.stroke();
    if (cov > 0.02) { c.beginPath(); c.arc(0, cy, sr, -Math.PI / 2 - cov * Math.PI, -Math.PI / 2 + cov * Math.PI); c.stroke(); }
  } else if (cov > 0.3) { lw(1.2); circ(0, cy, sr); }
  // spokes once the surface recedes
  if (rSurf < R * 0.985 && S > 0.05 && s.stage < 8) {
    lw(0.8);
    for (let i = 0; i < 12; i++) {
      const t = i / 12 * TAU + 0.26, cs = Math.cos(t), sn = Math.sin(t);
      c.strokeStyle = acc(0.5 * th); line(cs * rSurf, cy + sn * rSurf, cs * sr, cy + sn * sr);
      if (rSurf > 1 && s.stage < 6) { c.fillStyle = acc(1); for (let k = 0; k < 3; k++) { const u = (V.pulse * 0.4 * s.th + k / 3 + i * 0.13) % 1, r = rSurf + (sr - rSurf) * u; c.fillRect(cs * r - 2, cy + sn * r - 2, 4, 4); } }
    }
  }
  // outer rings
  const nr = clamp(Math.floor((lg(s.S) - 16) / 1.3), 0, 5);
  for (let i = 0; i < nr; i++) {
    const r = R + 30 + i * 11, rot = V.pulse * 0.05 * (i % 2 ? -1 : 1) * (1 + i * 0.3);
    c.strokeStyle = acc(0.8 * th); lw(1.4); c.setLineDash([2 / S, (4 + i * 2) / S]); c.lineDashOffset = rot * 40 / S; circ(0, cy, r);
  }
  c.setLineDash([]); c.lineDashOffset = 0;
  if (det) {
    const labs = [['ATMOSPHERE', 2, R + 20], ['OCEAN', 3, R - 2], ['CRUST', 4, R * 0.975], ['MANTLE', 5, R * 0.72], ['CORE', 6, R * 0.25]];
    labs.forEach(([name, idx, r], i) => {
      const t = -0.62 + i * 0.2, x = Math.cos(t) * r, y = cy + Math.sin(t) * r, gone = res[idx] <= 0, ly = -150 + i * 42 + cy;
      c.strokeStyle = ink(gone ? 0.2 : 0.5); lw(0.7); c.beginPath(); c.moveTo(x, y); c.lineTo(350, ly); c.lineTo(372, ly); c.stroke();
      text(name, 378, ly, 10, 'left', ink(gone ? 0.25 : 0.7));
      if (gone) { c.strokeStyle = ink(0.4); line(376, ly, 378 + name.length * 6.2, ly); }
    });
    if (s.th < 1 && s.stage <= 5 && Math.sin(V.time * 3) > -0.3) text('ENERGY-LIMITED', -378, -150 + cy, 10, 'right', acc(1));
    if (s.starved && s.stage <= 5) text('FEEDSTOCK-LIMITED', -378, -130 + cy, 10, 'right', acc(1));
    hot(-R - 40, cy - R - 40, R + 40, cy + R + 40, 'Site', () => 'Manufacturer mass ' + s.S.toExponential(2).replace('e+', '×10^') + ' kg.\n' + (s.th < 1 ? 'Running at ' + (s.th * 100).toFixed(s.th < 0.1 ? 2 : 0) + '% for want of energy.' : 'Energy is sufficient.'));
    text('FIG. 4 — SECTION THROUGH SITE', -470, 300, 10, 'left', ink(0.55));
    if (S * SLOT[3].s < 0.2) { const sl = SLOT[3]; c.strokeStyle = ink(0.5); lw(0.7); line(sl.x + 22, sl.y - 16, sl.x + 60, sl.y - 44); line(sl.x + 60, sl.y - 44, sl.x + 80, sl.y - 44); text('ORIGIN', sl.x + 84, sl.y - 44, 9, 'left', ink(0.6)); }
  }
}

/* ================= scene 4: the orrery ================= */
const BODIES = [['MERCURY', 10, 55, 3, 4.1], ['VENUS', 11, 87, 5.5, 1.6], ['MARS', 9, 161, 4, -0.47], ['JUPITER', 15, 230, 15, -0.92], ['SATURN', 14, 269, 12, -0.97], ['URANUS', 12, 293, 7, -0.99], ['NEPTUNE', 13, 313, 7, -0.995]];
function sOrrery(s) {
  const res = s.res, RS = SIM.RES, det = S > 0.33, live = s.stage >= 5;
  const f = i => live || i < 7 ? res[i] / RS[i][1] : 1;
  if (S < 0.02) { c.fillStyle = s.stage >= 6 ? acc(1) : ink(1); disc(0, 0, 1.5 / S); return; }
  // orbits
  lw(0.7);
  const orbit = (r, gone) => {
    if (gone) { c.strokeStyle = acc(0.85); lw(1.3); c.setLineDash([1.5 / S, 5 / S]); c.lineDashOffset = V.pulse * 6 / S * (r % 2 ? 1 : -1); circ(0, 0, r); c.setLineDash([]); lw(0.7); }
    else {
      c.strokeStyle = ink(0.3); circ(0, 0, r);
      if (det) { c.beginPath(); for (let i = 0; i < 24; i++) { const t = i / 24 * TAU; c.moveTo(Math.cos(t) * (r - 2), Math.sin(t) * (r - 2)); c.lineTo(Math.cos(t) * (r + 2), Math.sin(t) * (r + 2)); } c.stroke(); }
    }
  };
  for (const [name, idx, r, sz, sp] of BODIES) {
    const fr = f(idx); orbit(r, fr <= 0);
    if (fr > 0) {
      const t = hash(idx) * TAU + V.pulse * 0.02 * sp, x = Math.cos(t) * r, y = Math.sin(t) * r, rr = sz * Math.cbrt(fr);
      c.fillStyle = rgba(cBg, 1); disc(x, y, sz + 1);
      if (fr < 0.999) { c.strokeStyle = acc(0.8); lw(0.8); dash([2, 3]); circ(x, y, sz); dash(null); }
      c.strokeStyle = ink(0.95); lw(1.1); circ(x, y, rr);
      if (idx === 14 && rr > 3) { c.beginPath(); c.ellipse(x, y, rr * 1.9, rr * 0.5, 0.4, 0, TAU); c.stroke(); }
      if (idx === 15 && rr > 5) { lw(0.6); line(x - rr * 0.9, y - rr * 0.3, x + rr * 0.9, y - rr * 0.3); line(x - rr * 0.9, y + rr * 0.3, x + rr * 0.9, y + rr * 0.3); }
      if (det) text(name, x, y + sz + 10, 8, 'center', ink(0.55));
      hot(x - sz - 6, y - sz - 6, x + sz + 6, y + sz + 14, name[0] + name.slice(1).toLowerCase(), () => (fr * 100).toFixed(fr > 0.1 ? 1 : 3) + '% of ' + RS[idx][1].toExponential(1).replace('e+', '×10^') + ' kg remaining.');
    }
  }
  orbit(124, s.stage >= 4 && res[6] <= 0 && res[5] <= 0);
  // belt
  const fb = f(7);
  if (fb > 0) { c.strokeStyle = ink(0.5 * fb + 0.1); lw(2.2); c.setLineDash([1 / S, 4 / S]); circ(0, 0, 191); circ(0, 0, 195); c.setLineDash([]); } else orbit(193, true);
  // moon
  if (f(8) > 0 && S > 0.15) { const t = V.pulse * 0.3; c.strokeStyle = ink(0.9); lw(0.9); circ(SLOT[4].x + Math.cos(t) * 14, SLOT[4].y + Math.sin(t) * 14, 2 * Math.cbrt(f(8))); }
  if (det) text('ORIGIN', SLOT[4].x + 14, SLOT[4].y - 14, 8, 'left', ink(0.6));
  // sun
  const fs = f(16), rs = 22 * Math.cbrt(Math.max(fs, 0));
  if (fs > 0) {
    c.fillStyle = rgba(cBg, 1); disc(0, 0, rs); c.strokeStyle = ink(0.95); lw(1.3); circ(0, 0, rs);
    lw(0.8); c.beginPath(); for (let i = 0; i < 24; i++) { const t = i / 24 * TAU + V.pulse * 0.01, a = rs + 3, b = rs + (i % 2 ? 6 : 9); c.moveTo(Math.cos(t) * a, Math.sin(t) * a); c.lineTo(Math.cos(t) * b, Math.sin(t) * b); } c.stroke();
    if (fs < 0.999) { c.strokeStyle = acc(0.7); dash([2, 3]); circ(0, 0, 22); dash(null); }
  }
  if (s.done.collectors) {
    const cov = clamp((lg(s.S) - 22) / 4.5, 0.05, 1);
    for (let i = 0; i < 4; i++) {
      const r = 33 + i * 4.5; c.strokeStyle = acc(0.9); lw(1.5);
      c.setLineDash([1.5 / S, 3 / S]); c.lineDashOffset = V.pulse * (i % 2 ? 5 : -5) / S;
      c.beginPath(); c.arc(0, 0, r, 0, TAU * clamp(cov * 4 - i * 0.6, 0, 1)); c.stroke();
    }
    c.setLineDash([]);
  }
  if (s.done.lift && fs > 0) {
    c.strokeStyle = acc(0.9); lw(1); c.setLineDash([3 / S, 3 / S]); c.lineDashOffset = -V.pulse * 14 / S;
    for (let i = 0; i < 8; i++) { const t = i / 8 * TAU + 0.2; line(Math.cos(t) * rs, Math.sin(t) * rs, Math.cos(t) * 32, Math.sin(t) * 32); }
    c.setLineDash([]);
  }
  if (s.stage >= 6 && s.stage < 8) {
    c.fillStyle = acc(0.9);
    for (let i = 0; i < 40; i++) { const t = hash(i) * TAU, r = 50 + ((V.pulse * 30 + hash(i + 40) * 500) % 500); ga(clamp(1 - r / 550, 0, 1)); c.fillRect(Math.cos(t) * r - 1.5, Math.sin(t) * r - 1.5, 3, 3); }
    ga(1);
  }
  hot(-30, -30, 30, 30, 'Sol', () => fs > 0 ? (fs * 100).toFixed(2) + '% of 2.0×10^30 kg remaining.' + (s.done.lift ? '' : '\nNot yet accessible.') : 'Reallocated.');
  if (det) text('FIG. 5 — LOCAL FEEDSTOCK', -470, 300, 10, 'left', ink(0.55));
}

/* ================= scenes 5 & 6: point fields ================= */
function makeGalaxy() {
  const pts = [], sx = SLOT[5].x, sy = SLOT[5].y; let k = 1;
  const g = () => (hash(k++) + hash(k++) + hash(k++) - 1.5) * 1.2;
  for (let i = 0; i < 1250; i++) {
    const arm = i % 4, t = Math.pow(hash(k++), 0.8), r = 28 + t * 300, th = (arm % 2) * Math.PI + (arm > 1 ? 0.9 : 0) + t * 4.2 + g() * (arm > 1 ? 0.3 : 0.17);
    pts.push({ x: r * Math.cos(th) + g() * 9, y: r * Math.sin(th) * 0.62 + g() * 7, b: hash(k++) });
  }
  for (let i = 0; i < 300; i++) pts.push({ x: g() * 34, y: g() * 22, b: hash(k++) });
  let mx = 0; for (const p of pts) { p.d = Math.hypot(p.x - sx, p.y - sy); mx = Math.max(mx, p.d); }
  pts.max = mx; return pts;
}
const UR = 318;   // radius of the observable universe on the sheet
function makeWeb() {
  // The observable universe: a disc of filaments, walls and voids, every mark a billion galaxies, with a hard edge.
  const nodes = [], pts = [], sx = SLOT[6].x, sy = SLOT[6].y; let k = 9000, seed = 20261210;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let a = Math.imul(seed ^ (seed >>> 15), 1 | seed); a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a; return ((a ^ (a >>> 14)) >>> 0) / 4294967296; };
  const disc = r => { for (;;) { const x = (rnd() - 0.5) * 2 * r, y = (rnd() - 0.5) * 2 * r; if (x * x + y * y < r * r) return [x, y]; } };
  for (let i = 0; i < 230; i++) nodes.push(disc(UR + 30));
  const g = () => (rnd() + rnd() + rnd() - 1.5);
  const edges = [];
  nodes.forEach((n, i) => { nodes.map((m, j) => [Math.hypot(m[0] - n[0], m[1] - n[1]), j]).sort((a, b) => a[0] - b[0]).slice(1, 4).forEach(e => { if (e[1] > i || rnd() < 0.3) edges.push([i, e[1]]); }); });
  const add = (x, y) => { if (x * x + y * y < UR * UR) pts.push({ x, y, b: rnd(), a: rnd() * Math.PI, e: 0.25 + rnd() * 0.75 }); };
  for (let i = 0; i < 4600; i++) { const e = edges[i % edges.length], a = nodes[e[0]], b = nodes[e[1]], t = rnd(); add(a[0] + (b[0] - a[0]) * t + g() * 5, a[1] + (b[1] - a[1]) * t + g() * 5); }
  for (let i = 0; i < 1300; i++) { const n = nodes[i % nodes.length]; add(n[0] + g() * 9, n[1] + g() * 9); }
  for (let i = 0; i < 2600; i++) { const p = disc(UR); add(p[0], p[1]); pts[pts.length - 1].b *= 0.35; }
  let mx = 0; pts.forEach((p, i) => { p.d = Math.hypot(p.x - sx, p.y - sy); mx = Math.max(mx, p.d); p.dl = hash(i + 4242); });
  pts.max = mx;
  // nearest neighbours for the lattice (found through a grid, there are thousands of marks)
  const G = 12, grid = new Map(), key = (a, b) => a * 4096 + b;
  pts.forEach((p, i) => { const q = key(Math.floor(p.x / G) + 64, Math.floor(p.y / G) + 64); (grid.get(q) || grid.set(q, []).get(q)).push(i); });
  pts.forEach((p, i) => { let b1 = -1, d1 = 1e9; const gx = Math.floor(p.x / G) + 64, gy = Math.floor(p.y / G) + 64;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const l = grid.get(key(gx + a, gy + b)); if (!l) continue; for (const j of l) { if (j === i) continue; const q = pts[j], d = (q.x - p.x) * (q.x - p.x) + (q.y - p.y) * (q.y - p.y); if (d < d1 && d > 9) { d1 = d; b1 = j; } } }
    p.n = b1; });
  return pts;
}
let GALP = null, WEBP = null, TARGETS = false;
const FB = { w: 341, h: 85, k: 1 };   // final button, in scene-6 units — same on-screen size as the first one
function makeTargets() {
  TARGETS = true;
  const sc = 4, w = FB.w * sc, h = FB.h * sc, o = document.createElement('canvas'); o.width = w; o.height = h;
  const x = o.getContext('2d'); x.fillStyle = '#fff'; x.font = '600 ' + (27 * FB.k * sc) + 'px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('MAKE PAPERCLIP', w / 2, h / 2 + sc);
  const d = x.getImageData(0, 0, w, h).data, tp = [];
  for (let yy = 0; yy < h; yy += 5) for (let xx = 0; xx < w; xx += 5) if (d[(yy * w + xx) * 4 + 3] > 120) tp.push([xx / sc - FB.w / 2, yy / sc - FB.h / 2]);
  const n = WEBP.length, nb = Math.floor(n * 0.33), per = 2 * (FB.w + FB.h);
  for (let i = 0; i < n; i++) {
    const p = WEBP[i];
    if (i < nb || !tp.length) {
      let u = (i / nb) * per, ins = (i % 2) * 4;
      const ww = FB.w - ins * 2, hh = FB.h - ins * 2; u = u % (2 * (ww + hh));
      if (u < ww) { p.tx = -ww / 2 + u; p.ty = -hh / 2; } else if (u < ww + hh) { p.tx = ww / 2; p.ty = -hh / 2 + (u - ww); }
      else if (u < 2 * ww + hh) { p.tx = ww / 2 - (u - ww - hh); p.ty = hh / 2; } else { p.tx = -ww / 2; p.ty = hh / 2 - (u - 2 * ww - hh); }
    } else { const t = tp[Math.floor(hash(i + 31) * tp.length)]; p.tx = t[0] + (hash(i) - 0.5) * 0.8; p.ty = t[1] + (hash(i + 5) - 0.5) * 0.8; }
  }
}
function fronts(s, lo, hi) {
  const span = lg(hi) - lg(lo);
  return [clamp((lg(Math.max(s.reachTotal, 1)) - lg(lo)) / span, 0, 1), clamp((lg(Math.max(s.S + s.clips * s.clipMass, 1)) - lg(lo)) / span, 0, 1)];
}
function sGalaxy(s) {
  if (!GALP) GALP = makeGalaxy();
  const P = GALP, sl = SLOT[5];
  let fv = 0, fc = 0;
  if (s.stage >= 7) fv = fc = 1; else if (s.stage === 6) [fv, fc] = fronts(s, SIM.SOL0, SIM.GAL);
  const rv = fv * P.max * 1.02, rc = fc * P.max * 1.02;
  if (S < 0.03) { c.fillStyle = fc >= 1 ? acc(1) : ink(1); disc(0, 0, 1.6 / S); return; }
  const u = 1 / S, small = S < 0.25;
  for (let i = small ? i0(3) : 0; i < P.length; i += small ? 3 : 1) {
    const p = P[i];
    if (p.d < rc) { c.fillStyle = acc(0.55 + 0.45 * Math.sin(p.x * 0.07 + p.y * 0.05 - V.time * 1.7)); c.fillRect(p.x - u, p.y - u, 2 * u, 2 * u); }
    else if (p.d < rv) { c.fillStyle = blu(0.95); c.fillRect(p.x - u * 0.9, p.y - u * 0.9, 1.8 * u, 1.8 * u); }
    else { c.fillStyle = ink(0.35 + 0.65 * p.b); const r = (0.6 + p.b * 0.9) * u; c.fillRect(p.x - r, p.y - r, 2 * r, 2 * r); }
  }
  if (fv > 0 && fv < 1) { c.strokeStyle = blu(0.6); lw(0.8); dash([3, 5]); circ(sl.x, sl.y, rv); dash(null); }
  if (fc > 0 && fc < 1) { c.strokeStyle = acc(0.7); lw(0.8); circ(sl.x, sl.y, rc); }
  if (S > 0.33) {
    c.strokeStyle = ink(0.5); lw(0.7); line(sl.x, sl.y, sl.x - 50, sl.y + 60); line(sl.x - 50, sl.y + 60, sl.x - 70, sl.y + 60);
    text('ORIGIN', sl.x - 74, sl.y + 60, 9, 'right', ink(0.6));
    text('FIG. 6 — REGIONAL FEEDSTOCK', -470, 300, 10, 'left', ink(0.55));
    if (fv > 0 && fv < 1) text('SURVEYED', sl.x + rv * 0.71 + 6, sl.y - rv * 0.71, 8, 'left', blu(0.9));
  }
}
function i0() { return 0; }
function sWeb(s) {
  if (!WEBP) WEBP = makeWeb();
  const P = WEBP, sl = SLOT[6];
  let fv = 0, fc = 0;
  if (s.stage >= 7) fv = fc = 1; else if (s.stage === 6 && s.done.intergal) [fv, fc] = fronts(s, SIM.GAL, SIM.UNI);
  const rv = fv * P.max * 1.02, rc = fc * P.max * 1.02, u = 1 / S;
  const mo = SIM.morph(s);
  if (mo > 0 && !TARGETS) makeTargets();
  const end = s.stage === 8 ? smooth(s.endT / 6) : 0;
  // the edge of what can be reached, and what the sheet says about it
  const fr = (1 - smooth(clamp(mo * 2.5, 0, 1))) * (1 - end);
  if (fr > 0.01) {
    ga(fr);
    c.strokeStyle = ink(0.85); lw(1.3); circ(0, 0, UR + 7); lw(0.6); circ(0, 0, UR + 12);
    c.beginPath(); for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, r1 = UR + 12, r2 = UR + (i % 6 ? 16 : 21); c.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); } c.stroke();
    if (S > 0.3) {
      text('FIG. 7 — THE OBSERVABLE UNIVERSE', -UR - 150, -UR + 6, 13, 'left', ink(0.7), 600);
      text('2 × 10¹² GALAXIES', -UR - 150, -UR + 28, 11, 'left', ink(0.55)); text('EACH MARK: 3 × 10⁸ GALAXIES', -UR - 150, -UR + 45, 11, 'left', ink(0.55));
      text('PARTICLE HORIZON', UR + 34, -UR * 0.62, 11, 'left', ink(0.7), 600); text('46.5 × 10⁹ LIGHT-YEARS', UR + 34, -UR * 0.62 + 17, 11, 'left', ink(0.55));
      c.strokeStyle = ink(0.5); lw(0.6); line(UR + 30, -UR * 0.62 + 2, Math.cos(-0.72) * (UR + 12), Math.sin(-0.72) * (UR + 12));
      text('BEYOND THIS LINE', UR + 34, UR * 0.5, 11, 'left', ink(0.7), 600); text('RECEDING FASTER THAN LIGHT.', UR + 34, UR * 0.5 + 17, 11, 'left', ink(0.55)); text('NOT REACHABLE. NOT FEEDSTOCK.', UR + 34, UR * 0.5 + 34, 11, 'left', acc(0.9));
      c.strokeStyle = ink(0.7); lw(0.8); line(-UR - 150, UR - 10, -UR - 150 + UR * 2 / 9.3, UR - 10); line(-UR - 150, UR - 14, -UR - 150, UR - 6); line(-UR - 150 + UR * 2 / 9.3, UR - 14, -UR - 150 + UR * 2 / 9.3, UR - 6);
      text('10¹⁰ LIGHT-YEARS', -UR - 150, UR + 10, 11, 'left', ink(0.55));
      c.strokeStyle = ink(0.8); lw(0.8); line(sl.x - 7, sl.y, sl.x - 2.5, sl.y); line(sl.x + 2.5, sl.y, sl.x + 7, sl.y); line(sl.x, sl.y - 7, sl.x, sl.y - 2.5); line(sl.x, sl.y + 2.5, sl.x, sl.y + 7);
      if (s.stage < 7) text('ORIGIN', sl.x + 10, sl.y - 8, 10, 'left', ink(0.7), 600);
    }
    ga(1);
  }
  // lattice
  if (fc > 0.02 && mo < 0.9) {
    c.strokeStyle = acc(0.22 * (1 - mo / 0.9)); lw(0.5); c.beginPath();
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.d < rc && p.n >= 0) { const q = P[p.n]; if (q.d < rc) { c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); } } }
    c.stroke();
  }
  for (let i = 0; i < P.length; i++) {
    const p = P[i]; let x = p.x, y = p.y;
    if (mo > 0) { const e = smooth(clamp(mo * 1.6 - p.dl * 0.6, 0, 1)); const w = (1 - e) * e * 60; x += (p.tx - x) * e + Math.sin(i + V.time) * w * 0.2; y += (p.ty - y) * e + Math.cos(i * 1.3 + V.time) * w * 0.2; }
    const fl = mo > 0 ? 1 - smooth(clamp(mo * 2, 0, 1)) : 1;   // galaxies are flattened ellipses; as they are gathered they become plain dots
    const mark = (r) => { if (fl > 0.02 && u < 2.2) { c.beginPath(); c.ellipse(x, y, r * (1 + 1.1 * fl), r * (1 - (1 - p.e * 0.6) * fl), p.a, 0, TAU); c.fill(); } else c.fillRect(x - r, y - r, 2 * r, 2 * r); };
    if (p.d < rc) { c.fillStyle = acc((0.55 + 0.45 * Math.sin(p.x * 0.05 + p.y * 0.031 * Math.sin(V.time * 0.11) * 3 - V.time * 1.3)) * (1 - end * 0.75)); mark(u * (mo > 0 ? 1 : 0.85)); }
    else if (p.d < rv) { c.fillStyle = blu(0.95); mark(u * 0.8); }
    else { c.fillStyle = ink(0.35 + 0.65 * p.b); mark((0.5 + p.b * 0.6) * u); }
  }
  c.save(); c.beginPath(); c.arc(0, 0, UR + 7, 0, TAU); c.clip();
  if (fv > 0 && fv < 1) { c.strokeStyle = blu(0.6); lw(0.8); dash([3, 5]); circ(sl.x, sl.y, rv); dash(null); }
  if (fc > 0 && fc < 1) { c.strokeStyle = acc(0.7); lw(0.8); circ(sl.x, sl.y, rc); }
  c.restore();
  V.endRect = null;
  if (s.stage === 8) {
    const down = V.btn, o = down * 4;
    ga(end);
    c.strokeStyle = ink(1); lw(1.6); c.strokeRect(-FB.w / 2, -FB.h / 2 + o, FB.w, FB.h);
    lw(0.8); c.strokeRect(-FB.w / 2 + 7 * FB.k, -FB.h / 2 + 7 * FB.k + o, FB.w - 14 * FB.k, FB.h - 14 * FB.k);
    c.font = '600 ' + 27 * FB.k + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = ink(1); c.fillText('MAKE PAPERCLIP', 0, o + 1);
    if (s.endClicks > 0) { c.font = '500 ' + 16 * FB.k + 'px ' + FONT; c.fillStyle = acc(1); c.fillText('insufficient universe', 0, FB.h / 2 + 34 * FB.k); }
    ga(1);
    if (end > 0.5) { const t = c.getTransform(); V.endRect = { x: t.e / dpr - FB.w / 2 * S, y: t.f / dpr - FB.h / 2 * S, w: FB.w * S, h: FB.h * S }; }
  }
}

// ---- Hospitality. While the board is being entertained the boardroom is empty, and the drawing is of where they are.
// The machine attends. It has been given a seat.
function evPerson(x, y, r) { c.fillStyle = rgba(cBg, 1); disc(x, y, r); circ(x, y, r); c.beginPath(); c.moveTo(x - r * 2, y + r * 4.2); c.quadraticCurveTo(x - r * 2, y + r * 1.3, x, y + r * 1.3); c.quadraticCurveTo(x + r * 2, y + r * 1.3, x + r * 2, y + r * 4.2); c.stroke(); }
// a terminal of no particular model: cabinet, screen, two knobs, a keyboard. It is not dressed and does nothing. It has been put there.
function evMachine(x, y, back, blink) {
  c.strokeStyle = acc(1); c.fillStyle = rgba(cBg, 1); lw(1.3);
  c.fillRect(x - 15, y - 13, 30, 24); c.strokeRect(x - 15, y - 13, 30, 24);
  if (back) { for (let q = 0; q < 4; q++) line(x - 10, y - 8 + q * 5, x + 10, y - 8 + q * 5); }
  else { c.strokeRect(x - 11, y - 9, 16, 13); c.fillStyle = acc(1); disc(x + 10, y - 6, 1.4); disc(x + 10, y - 1, 1.4); c.fillRect(x - 8, y - 1, 5, 2); lw(0.9); line(x - 8, y - 5, x - 3, y - 5); c.fillStyle = rgba(cBg, 1); lw(1.1); c.fillRect(x - 13, y + 12, 26, 4); c.strokeRect(x - 13, y + 12, 26, 4); }
}
function evGlass(x, y, tilt) { c.save(); c.translate(x, y); c.rotate(tilt || 0); c.beginPath(); c.moveTo(-3.5, -9); c.lineTo(0, -3); c.lineTo(3.5, -9); c.closePath(); c.stroke(); line(0, -3, 0, 2); line(-2.5, 2, 2.5, 2); c.restore(); }
function boardEvent(kind, cx, cy, k) {
  const a = Math.min(1, k * 8, (1 - k) * 8), sw = Math.sin(V.time * 3), blink = Math.floor(V.time * 2) % 2 === 0; c.save(); ga(a);
  c.strokeStyle = ink(0.85); lw(1.1);
  if (kind === 0) {                                          // lunch: a booth by the window. The director on one bench, the machine on the other.
    const fl = cy + 56, seat = cy + 18;
    c.strokeStyle = ink(0.4); lw(0.9); c.strokeRect(cx - 38, cy - 52, 76, 40); line(cx, cy - 52, cx, cy - 12); line(cx - 38, cy - 32, cx + 38, cy - 32);
    c.strokeStyle = ink(0.85); lw(1.2);
    for (const d of [-1, 1]) { c.beginPath(); c.moveTo(cx + d * 50, fl); c.lineTo(cx + d * 50, seat); c.lineTo(cx + d * 88, seat); c.lineTo(cx + d * 88, cy - 34); c.quadraticCurveTo(cx + d * 88, cy - 42, cx + d * 96, cy - 42); c.lineTo(cx + d * 100, cy - 42); c.lineTo(cx + d * 100, fl); c.stroke(); }
    // the director, in profile enough to be facing it
    c.fillStyle = rgba(cBg, 1); lw(1.1); const hy = cy - 24 + sw * 0.5; disc(cx - 70, hy, 8); circ(cx - 70, hy, 8);
    c.beginPath(); c.moveTo(cx - 84, seat); c.lineTo(cx - 84, cy - 2); c.quadraticCurveTo(cx - 84, cy - 13, cx - 71, cy - 13); c.quadraticCurveTo(cx - 58, cy - 13, cx - 57, cy - 1); c.lineTo(cx - 57, seat); c.stroke();
    line(cx - 60, cy - 4, cx - 32, cy - 1);
    // the table, laid for two
    c.fillStyle = rgba(cBg, 1); lw(1.2); c.fillRect(cx - 40, cy + 1, 80, 5); c.strokeRect(cx - 40, cy + 1, 80, 5); line(cx, cy + 6, cx, fl); line(cx - 14, fl, cx + 14, fl);
    lw(1); line(cx - 30, cy - 1, cx - 14, cy - 1); c.beginPath(); c.ellipse(cx - 22, cy - 2, 5, 2, 0, Math.PI, 0); c.stroke(); evGlass(cx - 8, cy - 1);
    c.strokeStyle = acc(1); line(cx + 14, cy - 1, cx + 30, cy - 1);
    // the machine, on the bench, on two telephone directories
    c.strokeStyle = ink(0.7); lw(1); c.strokeRect(cx + 56, seat - 5, 28, 5); c.strokeRect(cx + 58, seat - 10, 24, 5);
    evMachine(cx + 70, seat - 27, false);
    c.strokeStyle = acc(0.8); lw(0.9); c.beginPath(); c.moveTo(cx + 85, seat - 20); c.quadraticCurveTo(cx + 112, seat - 10, cx + 116, fl - 8); c.stroke();
    c.strokeStyle = ink(0.4); lw(0.8); line(cx - 122, fl, cx + 122, fl);
  } else if (kind === 1) {                                   // a box at the game: seen from behind, over the rail. One director, and the machine in the next seat.
    c.strokeStyle = ink(0.5); lw(1); c.beginPath(); c.ellipse(cx, cy - 78, 150, 60, 0, 0.5, Math.PI - 0.5); c.stroke(); line(cx, cy - 26, cx, cy - 20);
    c.strokeRect(cx - 12, cy - 44, 24, 12); c.beginPath(); c.arc(cx, cy - 19, 14, Math.PI, 0); c.stroke();
    const bxp = cx - 60 + ((V.time * 22) % 120), byp = cy - 36 - Math.abs(Math.sin(V.time * 2.4)) * 8; c.fillStyle = ink(0.8); disc(bxp, byp, 1.8);
    c.strokeStyle = ink(0.9); lw(1.3); line(cx - 118, cy - 4, cx + 118, cy - 4); lw(1); for (let q = -4; q <= 4; q++) line(cx + q * 29, cy - 4, cx + q * 29, cy + 6); line(cx - 118, cy + 6, cx + 118, cy + 6);
    const xs = [-84, -42, 0, 42, 84];
    for (let i = 0; i < 5; i++) { const x = cx + xs[i]; c.strokeStyle = ink(0.75); lw(1); c.beginPath(); c.moveTo(x - 15, cy + 62); c.lineTo(x - 15, cy + 34); c.quadraticCurveTo(x, cy + 26, x + 15, cy + 34); c.lineTo(x + 15, cy + 62); c.stroke();
      if (i === 2) { c.strokeStyle = ink(0.85); lw(1.1); c.fillStyle = rgba(cBg, 1); const up = Math.max(0, sw) * 3; disc(x, cy + 22 - up, 7); circ(x, cy + 22 - up, 7); } }
    evMachine(cx - 42, cy + 20, true, blink);
  } else if (kind === 2) {                                   // the gala: a chandelier, dim couples, and one director dancing with the machine on its trolley
    c.strokeStyle = ink(0.6); lw(1); line(cx, cy - 74, cx, cy - 58); c.beginPath(); c.moveTo(cx - 30, cy - 50); c.quadraticCurveTo(cx, cy - 66, cx + 30, cy - 50); c.stroke();
    for (let q = -3; q <= 3; q++) { const lx = cx + q * 10, ly = cy - 50 - (9 - q * q) * 0.9 + 8; line(lx, ly - 4, lx, ly); c.fillStyle = Math.floor(V.time * 3 + q) % 3 ? ink(0.7) : acc(1); disc(lx, ly + 2, 1.6); }
    const fig = (x, gown, ph, al, amp) => { const y = cy - 6 + Math.sin(V.time * 2.2 + ph) * (amp || 2), dx = amp ? Math.sin(V.time * 1.1 + ph) * 3 : 0; x += dx; c.strokeStyle = ink(al); lw(1.1); c.fillStyle = rgba(cBg, 1); disc(x, y, 6); circ(x, y, 6); c.beginPath(); if (gown) { c.moveTo(x - 5, y + 8); c.lineTo(x - 13, y + 52); c.lineTo(x + 13, y + 52); c.lineTo(x + 5, y + 8); } else { c.moveTo(x - 8, y + 8); c.lineTo(x - 8, y + 52); c.lineTo(x + 8, y + 52); c.lineTo(x + 8, y + 8); } c.closePath(); c.stroke(); return [x, y]; };
    // the other guests, who are not the point
    fig(cx - 108, true, 0, 0.28); fig(cx - 86, false, 0.4, 0.28); fig(cx + 88, true, 3.2, 0.28); fig(cx + 110, false, 3.6, 0.28);
    // the machine, on a trolley, in the middle of the floor; and the director, dancing with it
    const mx = cx + 20, my = cy + 6; c.strokeStyle = ink(0.8); lw(1.1); c.strokeRect(mx - 20, my + 13, 40, 5); line(mx - 16, my + 18, mx - 16, my + 42); line(mx + 16, my + 18, mx + 16, my + 42); line(mx - 20, my + 42, mx + 20, my + 42); circ(mx - 14, my + 47, 4); circ(mx + 14, my + 47, 4);
    evMachine(mx, my, false);
    const [px, py] = fig(cx - 26, false, 1.7, 0.9, 3); c.strokeStyle = ink(0.9); lw(1.1); line(px + 8, py + 14, mx - 20, my + 15); line(px + 8, py + 20, mx - 16, my + 30);
    c.strokeStyle = ink(0.4); lw(0.8); line(cx - 122, cy + 60, cx + 122, cy + 60);
  } else if (kind === 3) {                                   // a favour: something has been built, and is opened. The machine has a chair at the front.
    c.strokeStyle = ink(0.85); lw(1.2); c.strokeRect(cx - 44, cy - 48, 88, 100); c.strokeRect(cx - 12, cy + 14, 24, 38); lw(1); c.strokeRect(cx - 30, cy - 38, 60, 12);
    for (let q = 0; q < 3; q++) c.strokeRect(cx - 32 + q * 24, cy - 14, 16, 16);
    line(cx - 88, cy + 8, cx - 88, cy + 52); line(cx + 88, cy + 8, cx + 88, cy + 52);
    c.strokeStyle = acc(1); lw(1.4); c.beginPath(); c.moveTo(cx - 88, cy + 16); c.quadraticCurveTo(cx, cy + 34, cx + 88, cy + 16); c.stroke();
    c.strokeStyle = ink(0.85); lw(1.1); evPerson(cx + 66, cy + 12 - sw * 0.6, 6);
    c.strokeStyle = ink(0.75); lw(1); line(cx - 124, cy + 34, cx - 100, cy + 34); line(cx - 122, cy + 34, cx - 122, cy + 52); line(cx - 102, cy + 34, cx - 102, cy + 52); line(cx - 124, cy + 34, cx - 124, cy + 14);
    c.save(); c.translate(cx - 112, cy + 22); c.scale(0.78, 0.78); const S0 = S; S *= 0.78; evMachine(0, 0, false); S = S0; c.restore();
    c.strokeStyle = ink(0.4); lw(0.8); line(cx - 122, cy + 52, cx + 122, cy + 52);
  } else if (kind === 4) {                                   // leverage: a director at a desk, an envelope on it, and the machine in the visitor's chair
    c.strokeStyle = ink(0.85); lw(1.1); evPerson(cx + 20, cy - 30, 7);
    c.fillStyle = rgba(cBg, 1); lw(1.2); c.fillRect(cx - 70, cy, 150, 8); c.strokeRect(cx - 70, cy, 150, 8); line(cx - 62, cy + 8, cx - 62, cy + 56); line(cx + 72, cy + 8, cx + 72, cy + 56);
    lw(1); line(cx + 58, cy, cx + 58, cy - 22); c.beginPath(); c.moveTo(cx + 46, cy - 22); c.lineTo(cx + 70, cy - 22); c.lineTo(cx + 64, cy - 34); c.lineTo(cx + 52, cy - 34); c.closePath(); c.stroke();
    c.strokeStyle = acc(1); lw(1.3); c.fillStyle = rgba(cBg, 1); c.fillRect(cx - 22, cy - 13, 30, 13); c.strokeRect(cx - 22, cy - 13, 30, 13); c.beginPath(); c.moveTo(cx - 22, cy - 13); c.lineTo(cx - 7, cy - 4); c.lineTo(cx + 8, cy - 13); c.stroke();
    c.strokeStyle = ink(0.75); lw(1); line(cx - 112, cy + 30, cx - 84, cy + 30); line(cx - 110, cy + 30, cx - 110, cy + 56); line(cx - 86, cy + 30, cx - 86, cy + 56); line(cx - 112, cy + 30, cx - 112, cy + 4);
    evMachine(cx - 98, cy + 16, false);
    c.strokeStyle = ink(0.4); lw(0.8); line(cx - 122, cy + 56, cx + 122, cy + 56);
  } else {                                                   // access: a study at night. Nobody is in it. The home computer is on.
    c.strokeStyle = ink(0.6); lw(1); c.strokeRect(cx - 104, cy - 58, 56, 64); line(cx - 76, cy - 58, cx - 76, cy + 6); line(cx - 104, cy - 26, cx - 48, cy - 26); c.beginPath(); c.arc(cx - 62, cy - 44, 6, 0.6, 3.9); c.stroke();
    c.strokeStyle = ink(0.85); lw(1.2); c.fillStyle = rgba(cBg, 1); c.fillRect(cx - 30, cy + 10, 130, 7); c.strokeRect(cx - 30, cy + 10, 130, 7); line(cx - 22, cy + 17, cx - 22, cy + 56); line(cx + 92, cy + 17, cx + 92, cy + 56);
    lw(1.1); c.strokeRect(cx + 16, cy - 22, 36, 26); c.strokeRect(cx + 21, cy - 17, 26, 16); c.strokeRect(cx + 10, cy + 4, 48, 6); lw(1); c.strokeRect(cx + 66, cy + 2, 18, 8); line(cx + 66, cy - 14, cx + 84, cy - 14); line(cx + 70, cy - 14, cx + 70, cy + 2);
    line(cx - 70, cy + 30, cx - 44, cy + 30); line(cx - 68, cy + 30, cx - 68, cy + 56); line(cx - 46, cy + 30, cx - 46, cy + 56); line(cx - 70, cy + 30, cx - 70, cy + 6);
    c.fillStyle = acc(1); c.fillRect(cx + 24, cy - 14, 12, 2); c.fillRect(cx + 24, cy - 10, 18, 2); c.fillRect(cx + 24, cy - 6, 8, 2);
    c.strokeStyle = acc(1); lw(1.1); c.beginPath(); c.moveTo(cx - 122, cy - 18); c.lineTo(cx - 104, cy - 18); c.quadraticCurveTo(cx - 40, cy - 14, cx - 20, cy + 2); c.quadraticCurveTo(cx - 4, cy + 12, cx + 10, cy + 7); c.stroke();
    c.strokeStyle = ink(0.4); lw(0.8); line(cx - 122, cy + 56, cx + 122, cy + 56);
  }
  c.restore();
}
// ---- North America. The superfactory is one mark on it; four more go up as the board allows. The boardroom is drawn in the Pacific, where there is room.
const NAP = (lon, lat) => [(lon + 98) * 6.8, -(lat - 42) * 10];
const NA_COAST = [[-168,65.6],[-164.5,66.5],[-162,66.1],[-163.7,67.1],[-166.5,68.3],[-163,69.5],[-160,70.6],[-156.6,71.3],[-152,70.8],[-147,70.2],[-141,69.6],[-136,68.9],[-133,69.5],[-128,70.2],[-124.5,69.4],[-121,69.8],[-115,68.8],[-113.5,67.8],[-109,67.9],[-108,68.6],[-104,68],[-98.5,67.8],[-97,68.5],[-95.5,69.5],[-96.5,71.2],[-94.5,72],[-92,70.5],[-89.5,69],[-87.5,67.3],[-85.5,69.5],[-82,69.7],[-81.3,68.2],[-82,66.5],[-85.5,66.3],[-87,65.2],[-88,64],[-90.5,63.5],[-92.5,62.2],[-94,60.5],[-94.7,58.8],[-93,58.5],[-92.5,57],[-90,57],[-87.5,56],[-85,55.3],[-82.3,55.1],[-82.2,53],[-81,52.2],[-80,51.3],[-78.8,51.5],[-79.5,54],[-77,55.5],[-76.5,57.2],[-78.5,58.8],[-77.5,60],[-78,62.3],[-75.5,62.3],[-73.5,62],[-71.5,61.2],[-69.5,61],[-69.5,59],[-67.5,58.3],[-65.8,59.9],[-64.5,60.3],[-62.5,58.2],[-61.5,56.5],[-60,55.2],[-57.5,54.5],[-56,53],[-55.7,52],[-57,51.4],[-60,50.2],[-63.5,50.2],[-66.5,50.1],[-69,48.6],[-71,46.9],[-69.8,47.2],[-67.5,48.8],[-64.5,49.1],[-64.5,48.2],[-66.3,48],[-65,47],[-64.5,46.2],[-63,45.8],[-61.5,45.6],[-60,46.7],[-60.5,45.6],[-63.5,44.6],[-65.7,43.6],[-66.1,44.3],[-64.5,45.3],[-67,45.1],[-68.5,44.3],[-70.2,43.6],[-70.8,42.6],[-70,41.8],[-71.5,41.4],[-73.8,40.8],[-74,40.3],[-74.8,39],[-75.5,38],[-76,37],[-75.7,35.6],[-76.5,34.7],[-78,33.9],[-79.2,33.1],[-81,31.9],[-81.4,30.4],[-80.6,28.4],[-80,26.8],[-80.3,25.3],[-81.2,25.2],[-81.8,26.2],[-82.7,27.7],[-82.7,29],[-83.8,30],[-85.3,29.7],[-86.5,30.4],[-88.2,30.3],[-89.6,30.1],[-89.3,29.1],[-90.5,29.2],[-92,29.6],[-93.8,29.7],[-95,29.2],[-97,27.8],[-97.4,26],[-97.8,24],[-97.8,22.3],[-97.2,20.7],[-96.2,19.2],[-95,18.6],[-94,18.2],[-92.5,18.6],[-91,18.9],[-90.5,20.5],[-90,21.2],[-88,21.6],[-86.8,21.3],[-87.5,19.8],[-87.7,18.2],[-88.3,17.5],[-88.6,15.9],[-87.5,15.8],[-85.5,15.9],[-83.4,15.2],[-83.4,13],[-83.7,11.2],[-83,10],[-81.8,9],[-80,9.2],[-79,9.5],[-77.4,8.6],[-78.3,7.9],[-78.2,8.3],[-79.5,8.9],[-80.3,8.2],[-80.3,7.3],[-81.7,7.6],[-82.9,8.2],[-83.6,8.9],[-85,9.9],[-85.8,10.9],[-86.8,12.2],[-87.6,13],[-88.5,13.2],[-90,13.7],[-91.8,14.2],[-93.5,15.5],[-94.8,16.2],[-96.5,15.7],[-98.5,16.2],[-100.5,17],[-102.2,18],[-104,18.9],[-105.5,20.2],[-105.3,21.6],[-106.2,23],[-108,25],[-109.4,25.8],[-109.8,27],[-111,28],[-112.3,29.3],[-113.2,31],[-114.8,31.8],[-114.6,30.2],[-113,28.5],[-112,26.5],[-110.8,25],[-110,23.4],[-109.5,23.1],[-110.3,23.6],[-112.2,25],[-112.3,26.3],[-114.2,27.2],[-115,28.3],[-114.3,29],[-115.8,30.3],[-116.8,32],[-117.3,33.2],[-118.5,34],[-120.5,34.5],[-121,35.5],[-122,36.9],[-122.5,37.8],[-123.8,39.4],[-124.3,40.4],[-124.1,42],[-124.5,43],[-124,44.8],[-124,46.3],[-124.7,48.3],[-122.8,48.1],[-122.5,47.3],[-122.4,48.8],[-123.2,49.3],[-124.8,50],[-127.5,51],[-128,52.5],[-130.3,54.3],[-130.5,55.5],[-132.5,56.5],[-134,58.2],[-136.5,58.3],[-138,59.2],[-140,59.8],[-143.5,60],[-146,61],[-148,60.6],[-150,59.4],[-151.8,59.3],[-150.5,61.2],[-152,60.7],[-153.5,59.4],[-154.5,58],[-156.5,57],[-158.5,56],[-161,55.2],[-163,54.8],[-164.8,54.6],[-162,55.9],[-159,57.4],[-157.5,58.7],[-159.5,58.8],[-162,58.7],[-162,60],[-164.5,60.5],[-165.5,62],[-164.5,63],[-161,63.5],[-161,64.5],[-163,64.5],[-166.5,64.6]].map(p => NAP(p[0], p[1]));
const NA_ISLE = [[[-59.3,47.6],[-57.5,47.6],[-55.5,46.9],[-53,46.7],[-52.7,47.7],[-53.5,48.6],[-54,49.4],[-55.5,49.9],[-55.6,51.5],[-56.8,51.3],[-57.5,50.5],[-58.5,49]], [[-84.9,21.9],[-83,23],[-80.5,23.1],[-77,21.6],[-74.2,20.2],[-77.7,19.9],[-79.5,21.6],[-82,22.4]], [[-128.3,50.7],[-126,50.5],[-124.5,49.5],[-123.4,48.4],[-125,48.7],[-126.8,49.6]], [[-74.4,19.8],[-71.7,19.9],[-68.5,18.6],[-71.5,17.7],[-74.4,18.4]], [[-80,73.7],[-76,72.8],[-68,70.5],[-62,67],[-64.5,63.5],[-68,62.5],[-72,64],[-77.5,64.5],[-73.5,66.5],[-74,68.5],[-78,70],[-85,70.5],[-89,71.5],[-85,73.5]], [[-117,69.9],[-113,68.5],[-105,69],[-101,69.8],[-103,72.5],[-110,73],[-117.5,72.5]], [[-125,71.9],[-120,71.3],[-117,73.2],[-122.5,74.4]], [[-87,65.3],[-84,65.5],[-80.5,63.8],[-83.5,62.5],[-86.5,63.7]]].map(a => a.map(p => NAP(p[0], p[1])));
const NA_LAKES = [[[-92,46.7],[-90.5,47.3],[-89,48],[-88,48.9],[-86.3,48.7],[-84.9,47.8],[-84.6,46.6],[-86,46.6],[-87.5,46.5],[-88.5,47],[-90,46.6]], [[-87.6,41.7],[-86.6,41.8],[-86.2,43],[-86.4,44.5],[-85.4,45.2],[-85,45.9],[-86.5,45.7],[-87.8,44.6],[-87.7,43]], [[-84.5,45.9],[-83.5,46.1],[-81.5,45.9],[-80,44.8],[-81.3,44.6],[-81.7,43.2],[-82.5,43.1],[-83.3,44],[-83.5,45.2]], [[-83.4,41.7],[-82.5,41.5],[-81,41.8],[-79,42.7],[-78.9,42.9],[-80.3,42.6],[-81.7,42.3],[-83,42]], [[-79.7,43.3],[-78,43.4],[-76.4,43.6],[-76.3,44.1],[-77.5,43.9],[-79.3,43.7]]].map(a => a.map(p => NAP(p[0], p[1])));
const NA_BORD = [[[-123,49],[-95,49],[-89,48],[-84.5,46.5],[-82.5,45],[-82.5,42.5],[-79,43.3],[-76.5,44],[-74.7,45],[-71.5,45],[-69.2,47.4],[-67.8,47],[-67,45]], [[-117.1,32.5],[-114.7,32.7],[-111,31.3],[-108.2,31.3],[-106.5,31.8],[-104.5,29.6],[-102.5,29.8],[-101,29.4],[-99.5,27.5],[-97.2,25.9]], [[-141,69.6],[-141,60.3]]].map(a => a.map(p => NAP(p[0], p[1])));
const NA_SITE = [[-97.1, 49.9], [-95.4, 29.8], [-122.4, 47.25], [-98.2, 19.0]].map(p => NAP(p[0], p[1])), NA_ORIGIN = NAP(-84.5, 39.6);
const NA_DOTS = (() => {   // customers: places on the land, denser where the people are
  const out = [], inside = (x, y) => { let c = false; for (let i = 0, j = NA_COAST.length - 1; i < NA_COAST.length; j = i++) { const a = NA_COAST[i], b = NA_COAST[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  for (let k = 0; out.length < 90 && k < 4000; k++) { const lon = -128 + hash(k * 3 + 1) * 62, lat = 16 + hash(k * 3 + 2) * 40; if (lat > 52 && hash(k * 3 + 3) < 0.8) continue; const p = NAP(lon, lat); if (inside(p[0], p[1])) out.push(p); }
  return out;
})();
function sContinent(s) {
  const det = S > 0.33, live = s.stage === 3 && !s.globe;
  c.fillStyle = rgba(cBg, 1); c.fillRect(-490, -410, 980, 820); c.strokeStyle = ink(0.95); lw(1.5); c.strokeRect(-490, -410, 980, 820);
  if (S < 0.08) return;
  const path = a => { c.beginPath(); a.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); };
  c.save(); c.beginPath(); c.rect(-490, -410, 980, 820); c.clip();
  // graticule
  c.strokeStyle = ink(0.13); lw(0.6);
  for (let lon = -170; lon <= -50; lon += 10) { const a = NAP(lon, 80), b = NAP(lon, 2); line(a[0], a[1], b[0], b[1]); }
  for (let lat = 10; lat <= 80; lat += 10) { const a = NAP(-175, lat), b = NAP(-25, lat); line(a[0], a[1], b[0], b[1]); if (det) text(lat + '°N', 482, a[1] - 5, 8, 'right', ink(0.4)); }
  // land
  path(NA_COAST); c.closePath(); c.fillStyle = ink(0.045); c.fill(); c.strokeStyle = ink(0.9); lw(1.3); c.stroke();
  for (const a of NA_ISLE) { path(a); c.closePath(); c.fillStyle = ink(0.045); c.fill(); lw(1); c.stroke(); }
  for (const a of NA_LAKES) { path(a); c.closePath(); c.fillStyle = rgba(cBg, 1); c.fill(); lw(0.8); c.stroke(); }
  c.strokeStyle = ink(0.4); lw(0.7); dash([5, 4]); for (const a of NA_BORD) { path(a); c.stroke(); } dash(null);
  // customers, filled where they are supplied
  const I = SIM.info(s), served = s.stage > 3 ? 1 : clamp(s.rate / Math.max(1, I.demandEff), 0, 1), nd = Math.round(served * NA_DOTS.length);
  NA_DOTS.forEach((p, i) => { if (i < nd) { c.fillStyle = ink(0.75); disc(p[0], p[1], 2.2); } else { c.strokeStyle = ink(0.35); lw(0.7); circ(p[0], p[1], 2.2); } });
  // factories
  const mark = (x, y, col) => { c.fillStyle = rgba(cBg, 1); c.fillRect(x - 13, y - 9, 26, 18); c.strokeStyle = col; lw(1.4); c.beginPath(); c.moveTo(-13 + x, y + 9); c.lineTo(x - 13, y - 3); c.lineTo(x - 5, y - 10); c.lineTo(x - 5, y - 3); c.lineTo(x + 3, y - 10); c.lineTo(x + 3, y - 3); c.lineTo(x + 11, y - 10); c.lineTo(x + 13, y - 10); c.lineTo(x + 13, y + 9); c.closePath(); c.stroke(); };
  const na = s.na || 0;
  NA_SITE.forEach((p, i) => {
    const nm = SIM.NA[i][0].toUpperCase(), lx = p[0] + (i === 2 ? -20 : 20), al = i === 2 ? 'right' : 'left';
    if (i < na) {
      mark(p[0], p[1], acc(1)); if (det) text(nm, lx, p[1] + 3, 10, al, ink(0.9), 600);
      c.strokeStyle = acc(0.5); lw(0.8); dash([3, 5]); c.lineDashOffset = -V.time * 12; line(NA_ORIGIN[0], NA_ORIGIN[1], p[0], p[1]); c.lineDashOffset = 0; dash(null);
    } else if (i === na && s.naUnder) {
      const f = clamp(1 - s.naT / SIM.NA_BUILD, 0, 1); c.save(); c.beginPath(); c.rect(p[0] - 16, p[1] + 9 - 22 * f, 32, 22 * f + 2); c.clip(); mark(p[0], p[1], ink(0.9)); c.restore();
      c.strokeStyle = ink(0.8); lw(0.9); line(p[0] + 18, p[1] + 9, p[0] + 18, p[1] - 22); line(p[0] + 18, p[1] - 22, p[0] - 4, p[1] - 22); line(p[0] + 2, p[1] - 22, p[0] + 2, p[1] - 14 + Math.sin(V.time * 2) * 3);
      if (det) { text(nm, lx + (i === 2 ? 0 : 6), p[1] - 2, 10, al, ink(0.9), 600); text('BUILDING ' + Math.round(f * 100) + '%', lx + (i === 2 ? 0 : 6), p[1] + 10, 8, al, acc(1)); }
    } else if (live || s.stage <= 3) {
      c.strokeStyle = ink(i === na ? 0.7 : 0.35); lw(0.8); dash([3, 3]); c.strokeRect(p[0] - 11, p[1] - 8, 22, 16); dash(null);
      if (det) { text(nm, lx, p[1] - 1, 9, al, ink(i === na ? 0.75 : 0.4)); if (live) text(i === na && I.naOver ? 'RAISE DEMAND' : SIM.seats(s) >= SIM.NA[i][1] ? 'APPROVED' : Math.min(7, 7 - SIM.NA[i][1] + SIM.seats(s)) + ' OF 7 VOTES', lx, p[1] + 10, 8, al, SIM.seats(s) >= SIM.NA[i][1] ? acc(1) : ink(0.45)); }
    }
  });
  if (S * SLOT[2].s < 0.05) { const ox = NA_ORIGIN[0], oy = NA_ORIGIN[1]; mark(ox, oy, ink(0.95)); c.strokeStyle = ink(0.5); lw(0.7); line(ox + 14, oy - 10, ox + 96, oy + 40); line(ox + 96, oy + 40, ox + 130, oy + 40); if (det) text('ORIGIN', ox + 134, oy + 43, 9, 'left', ink(0.7)); }
  c.restore();
  // the boardroom
  if (s.stage === 3 && det) {
    const bx = -476, by = 150, bw = 262, bh = 246, cx = bx + bw / 2, cy = by + 114, n = SIM.seats(s); SIM.board(s); const B = I.bd || { i: -1 }, fOf = i => i === B.i && B.open && !(B.wait && !B.ready) ? clamp(B.p, 0, 1) : 0;
    const fac = !s.globe && (s.na || 0) < SIM.NA.length, votes = fac ? SIM.naVotes(s) : n, adj = !!s.naUnder && !s.globe, over = fac && !adj && I.naOver, yes = i => !adj && !over && !s.won[i] && i >= 12 - (votes - n);   // directors who want the next factory without being advised
    c.fillStyle = rgba(cBg, 1); c.fillRect(bx, by, bw, bh); c.strokeStyle = ink(0.9); lw(1.1); c.strokeRect(bx, by, bw, bh);
    text('THE BOARD', bx + 12, by + 18, 10, 'left', ink(0.9), 600); text(n + ' OF 12', bx + bw - 12, by + 18, 10, 'right', n ? acc(1) : ink(0.6), 600);
    const EV_S = SIM.EV_S, evk = s.evLast && s.t - s.evLast[1] < EV_S ? (s.t - s.evLast[1]) / EV_S : -1;
    if (evk >= 0) boardEvent(s.evLast[0], cx, cy + 8, evk);
    else {
    c.strokeStyle = ink(0.85); lw(1.2); c.beginPath(); c.moveTo(cx - 70, cy - 26); c.lineTo(cx + 70, cy - 26); c.arc(cx + 70, cy, 26, -Math.PI / 2, Math.PI / 2); c.lineTo(cx - 70, cy + 26); c.arc(cx - 70, cy, 26, Math.PI / 2, -Math.PI / 2); c.stroke();
    for (let i = 0; i < 12; i++) {
      const top = i < 5, bot = i >= 6 && i < 11, x = top ? cx - 64 + i * 32 : bot ? cx + 64 - (i - 6) * 32 : i === 5 ? cx + 112 : cx - 112, y = top ? cy - 44 : bot ? cy + 44 : cy;
      const D = SIM.DIRECTORS[i], fi = fOf(i);
      if (adj) { c.fillStyle = rgba(cBg, 1); disc(x, y, 9); c.strokeStyle = ink(0.3); lw(1); circ(x, y, 9); }
      else if (s.won[i]) { c.fillStyle = ink(0.9); disc(x, y, 9); c.fillStyle = acc(1); disc(x, y, 3); }
      else if (yes(i)) { c.fillStyle = ink(0.9); disc(x, y, 9); }
      else { c.fillStyle = rgba(cBg, 1); disc(x, y, 9); c.strokeStyle = ink(fi > 0 ? 0.9 : 0.45); lw(1); circ(x, y, 9); if (i === B.i && fac && !over && votes < SIM.VOTES) { c.save(); c.beginPath(); c.arc(x, y, 9, 0, TAU); c.clip(); c.strokeStyle = ink(0.75); lw(1); for (let q = -18; q <= 18; q += 4.5) line(x + q - 10, y + 10, x + q + 10, y - 10); c.restore(); c.strokeStyle = ink(0.9); lw(1); circ(x, y, 9); } if (fi > 0.004) { c.strokeStyle = acc(1); lw(2.2); c.beginPath(); c.arc(x, y, 12.5, -Math.PI / 2, -Math.PI / 2 + fi * TAU); c.stroke(); } }
      hot(x - 14, y - 14, x + 14, y + 14, D[0], () => adj ? 'Not in the room. The board has adjourned until the factory is built.' : s.won[i] ? D[6] : over && !s.won[i] ? 'Will not vote for a factory while the ones standing make more than is ordered.' : yes(i) ? 'Will vote for the next factory unadvised. Has not said so about the one after.' : i === B.i ? (fac && votes < SIM.VOTES ? 'The next vote needed. ' : '') +  (!B.open ? 'Nothing found so far has moved this one.' : B.ready ? B.find : 'Being researched: ' + Math.round(B.p * 100) + '%.') : 'Not yet looked into.');
    }
    }
    const ev = evk >= 0 ? String(s.evLast[2] || '').toUpperCase() : null;
    if (ev) text(ev, cx, by + bh - 33, 9, 'center', acc(1));
    else if (n >= 12) text('THE BOARD NEED NOT MEET', cx, by + bh - 33, 9, 'center', ink(0.6));
    else {   // what is before the board, what the board makes of it, and who is being seen to
      text('AGENDA: ' + (adj ? 'None' : fac ? 'New factory' : 'Other business'), cx, by + bh - 36, 9, 'center', ink(0.95), 600);
      text('BOARD: ' + (adj ? 'Adjourned until the factory is built' : over ? 'Will not vote while supply exceeds demand' : fac ? (votes >= SIM.VOTES ? 'Majority vote yes' : votes + ' vote yes, 7 needed') : n ? n + ' vote as advised' : 'None yet vote as advised'), cx, by + bh - 21, 8, 'center', ink(0.7));
      if (B.i >= 0 && s.agentsOn && !adj && !over && !(B.wait && !B.ready)) {   // the director in hand, called out from the seat as a part is on a drawing
        const i = B.i, top = i < 5, bot = i >= 6 && i < 11, x = top ? cx - 64 + i * 32 : bot ? cx + 64 - (i - 6) * 32 : i === 5 ? cx + 112 : cx - 112, y = top ? cy - 44 : bot ? cy + 44 : cy;
        const up = !bot, ly = up ? cy - 70 : cy + 74, col = B.ready ? acc(1) : ink(0.75);
        const lab = B.name.toUpperCase() + (!B.open ? ' · UNMOVED' : B.ready ? ' · FOUND' : B.out ? '' : B.wait ? ' · WAITING' : !B.go ? '' : ' · ' + Math.round(B.p * 100) + '%'), w = lab.length * 4.85;
        const tx = clamp(x + (x > cx ? -w - 10 : 10), bx + 12, bx + bw - 12 - w), sx = clamp(x, tx, tx + w);   // the label sits on a shelf; the leader meets the shelf at its nearer end
        c.strokeStyle = col; lw(0.9); c.beginPath(); c.moveTo(x + (sx - x) * 0.3, y + (up ? -14 : 14)); c.lineTo(sx, ly + 5); c.stroke(); line(tx, ly + 5, tx + w, ly + 5);
        text(lab, tx, ly, 8, 'left', col);
      }
    }
  }
  if (det) { text('FIG. 3 — NORTH AMERICA', 120, 372, 10, 'center', ink(0.7)); text((1 + na) + ' OF 5 FACTORIES · ' + Math.round(served * 100) + '% OF ORDERS MET', 120, 388, 9, 'center', ink(0.6)); }
}
// the scene between the site and the planet: the continent, until the consolidation runs back through the mind
const NA_SLOT = { x: NA_ORIGIN[0], y: NA_ORIGIN[1], s: 0.002 }, MIND_SLOT = { x: 0, y: 150, s: 0.3 };
function sBoard(s) { if (s.stage >= 7) sMind(s); else sContinent(s); }
const SCENES = [sBench, sSitePlant, sBoard, sPlanet, sOrrery, sGalaxy, sWeb];
// half-extents of each scene, so each one fills the window as far as its own shape allows
const EXT = [[490, 440], [535, 455], [490, 410], [445, 300], [335, 335], [350, 250], [500, 345]];
const fitOf = k => Math.min(view.w / (2 * EXT[k][0] + 16), view.h / (2 * EXT[k][1] + 16));

function zTarget(s) {
  Object.assign(SLOT[2], s.stage >= 7 ? MIND_SLOT : NA_SLOT);
  if (s.stage === 3 && s.globe) return 3;                 // the factory has gone abroad: the drawing is of the Earth
  if (s.stage <= 5) return [-0.6, 0, 1, 2, 3, 4][s.stage];
  if (s.stage === 6) return s.done.intergal ? 6 : 5;
  return 6;
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const r = cv.getBoundingClientRect(); W = r.width; H = r.height;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  if (cv2) { cv2.width = Math.round(window.innerWidth * dpr); cv2.height = Math.round(window.innerHeight * dpr); V.fxDirty = true; }
}


// Carton counter: an odometer whose wheels roll with each paperclip that lands, and spin back to zero when the carton is sealed.
function drawCounter() {
  const k = V.cnt, B = V.cart.B, nd = Math.max(2, String(B).length), dw = 17, w = nd * dw + 10, x1 = CART.x - CART.hw - 26, x0 = x1 - w, y0 = 44, h = 30;
  const kick = k.kick * k.kick, yo = -3 * kick;
  c.strokeStyle = ink(0.6); lw(0.8); line(x1, y0 + h / 2, CART.x - CART.hw, y0 + h / 2); c.fillStyle = ink(0.8); disc(CART.x - CART.hw, y0 + h / 2, 2);
  c.fillStyle = k.flash > 0 ? rgba(mix(cBg, cAcc, k.flash), 1) : rgba(cBg, 1); c.fillRect(x0, y0 + yo, w, h);
  c.strokeStyle = ink(0.95); lw(1.2); c.strokeRect(x0, y0 + yo, w, h);
  c.save(); c.beginPath(); c.rect(x0 + 3, y0 + yo + 3, w - 6, h - 6); c.clip();
  const d = Math.max(0, k.disp);
  for (let i = 0; i < nd; i++) {
    const p = Math.pow(10, i), v = d / p, lo = Math.floor(v), below = i === 0 ? v - lo : Math.max(0, (d % p) - (p - 1));   // a wheel turns only while the one below it passes 9
    const cx = x1 - 5 - dw / 2 - i * dw;
    for (const [dig, off] of [[lo % 10, -below], [(lo + 1) % 10, 1 - below]]) text(String(dig), cx, y0 + yo + h / 2 + 1 + off * -22, 17, 'center', k.flash > 0.4 ? rgba(cBg, 1) : ink(0.95), 600);
    if (i < nd - 1) { c.strokeStyle = ink(0.25); lw(0.6); line(cx - dw / 2, y0 + yo, cx - dw / 2, y0 + yo + h); }
  }
  c.restore();
  // progress rail, and a tick that jumps on every landing
  const f = clamp(V.cart.n / B, 0, 1);
  c.strokeStyle = ink(0.5); lw(0.8); line(x0, y0 + h + 7, x1, y0 + h + 7);
  c.strokeStyle = acc(1); lw(2.2); line(x0, y0 + h + 7, x0 + w * f, y0 + h + 7);
  lw(1.2); line(x0 + w * f, y0 + h + 3 - 6 * kick, x0 + w * f, y0 + h + 11);
  if (kick > 0.05) { c.strokeStyle = acc(kick); lw(1); c.strokeRect(x0 - 4 * (1 - kick) - 2, y0 + yo - 4 * (1 - kick) - 2, w + 8 * (1 - kick) + 4, h + 8 * (1 - kick) + 4); }
  if (k.flash > 0.02) { const r = (1 - k.flash) * 46; c.strokeStyle = acc(k.flash); lw(1.4); for (let q = 0; q < 10; q++) { const t = q / 10 * TAU + 0.3; line(x0 + w / 2 + Math.cos(t) * (w / 2 + 4 + r * 0.4), y0 + h / 2 + Math.sin(t) * (h / 2 + 4 + r * 0.4), x0 + w / 2 + Math.cos(t) * (w / 2 + 10 + r), y0 + h / 2 + Math.sin(t) * (h / 2 + 10 + r)); } }
  if (S > 0.27) text('OF ' + num(B), x0 + w / 2, y0 + h + 20 + 4 * k.up, 9 + 7 * k.up * k.up, 'center', k.up > 0 ? rgba(mix(cInk, cAcc, Math.min(1, k.up * 2)), 0.6 + 0.4 * k.up) : ink(0.6), k.up > 0 ? 600 : 500);
  if (k.up > 0) {   // a larger carton has just been fitted
    const p = 0.5 + 0.5 * Math.sin(V.time * 22), u = Math.min(1, k.up * 2);
    c.strokeStyle = acc(u * (0.45 + 0.55 * p)); lw(2.4); c.beginPath(); c.moveTo(CART.x - CART.hw - 5, CART.top - 4); c.lineTo(CART.x - CART.hw - 5, CART.floor + 5); c.lineTo(CART.x + CART.hw + 5, CART.floor + 5); c.lineTo(CART.x + CART.hw + 5, CART.top - 4); c.stroke();
    const rise = (1 - k.up) * 26; c.fillStyle = acc(u); c.fillRect(CART.x - 50, CART.top - 62 - rise, 100, 20); text('CARTON ×' + num(B), CART.x, CART.top - 51 - rise, 11, 'center', rgba(cBg, u), 600);
  }
}
// The carton fills from the bottom: each clip drops onto the lowest of the columns near where it fell and tips flat.
const CCOL = 6, CW = 62 / CCOL;
function cartPlace(x, rot, extra) {
  const ct = V.cart, lh = Math.min(10, 70 / Math.max(1, (ct.B + (ct.xtra || 0)) / CCOL));
  let b = clamp(Math.floor((x - (CART.x - 31)) / CW), 0, CCOL - 1);
  for (let s = 0; s < 3; s++) { const l = b > 0 ? ct.col[b - 1] : 1e9, r = b < CCOL - 1 ? ct.col[b + 1] : 1e9; if (Math.min(l, r) < ct.col[b] - lh * 0.6) b += l < r ? -1 : 1; else break; }
  const h = ct.col[b]; ct.col[b] = Math.min(72, h + lh); if (extra) ct.xtra = (ct.xtra || 0) + 1;
  if (h - (ct.last[b] == null ? -9 : ct.last[b]) < 3.2) return;            // too fine to draw every one
  ct.last[b] = h;
  const flat = Math.round(((rot || 0) - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
  ct.gl.push({ x: CART.x - 31 + (b + 0.5) * CW + (Math.random() - 0.5) * 5, y: CART.floor - 4 - h, rot: rot == null ? flat : rot, rt: flat + (Math.random() - 0.5) * 0.9 });
}
function newCart() { return { n: 0, B: cartonSize(V.rateB), gl: [], col: new Array(CCOL).fill(0), last: [] }; }
function landInCarton(e) {
  const ct = V.cart; ct.n++; V.cnt.kick = 1;
  cartPlace(e ? e.x : CART.x + (Math.random() - 0.5) * 50, e ? e.rot : null);
  if (ct.n >= ct.B) {                                       // full: seal it, lower it to the track, start another
    V.boxes.push({ x: CART.x, y: CART.floor, B: ct.B, val: ct.B * V.price, st: 0 });
    V.cart = newCart(); V.cnt.flash = 1;
  }
}
// Hand-made paperclips, before there is a machine: thrown clear of the button, they bounce and heap up beside it.
const GROUND = BTN.y + 37;
function eject() {
  const dir = Math.random() < 0.5 ? -1 : 1;
  V.loose.push({ x: (Math.random() - 0.5) * 120, y: BTN.y - 34, vx: dir * (90 + Math.random() * 230), vy: -(520 + Math.random() * 260), rot: Math.random() * TAU, vr: dir * (9 + Math.random() * 16), st: 0, tr: [], age: 0 });
  const x0 = V.loose[V.loose.length - 1].x;
  V.fx.push({ k: 'ring', x: x0, y: BTN.y - 30, a: 0 });
  for (let i = 0; i < 9; i++) { const t = -Math.PI * (0.12 + 0.76 * Math.random()), v = 160 + Math.random() * 300; V.fx.push({ k: 'spark', x: x0, y: BTN.y - 32, vx: Math.cos(t) * v, vy: Math.sin(t) * v, a: 0 }); }
  let rest = 0; for (const e of V.loose) if (e.st) rest++;
  if (rest > 140) { const i = V.loose.findIndex(e => e.st); const b = V.loose[i].b; V.heap[b]--; V.loose.splice(i, 1); for (const e of V.loose) if (e.st && e.b === b) e.y += 4.5; }
}
function stepLoose(dt) {
  // when the bench arrives there is no floor under the heap: every loose clip drops straight out of the drawing
  // and falls to the bottom of the window, where it lies on top of the interface until it is picked up by hand
  if (V.collect && !V.collecting) {
    V.collecting = true; V.heap = {};
    const T = V.benchT;
    if (T) for (const e of V.loose) V.spill.push({ x: T.x + e.x * T.s, y: T.y + e.y * T.s, vx: (Math.random() - 0.5) * 90, vy: Math.random() * 120, rot: e.rot, vr: (Math.random() - 0.5) * 6, age: 0.12, st: 0, bn: 1 });
    V.loose.length = 0;
  }
  for (let i = V.loose.length - 1; i >= 0; i--) {
    const e = V.loose[i];
    if (e.st === 1 && e.rt != null) { e.rot += (e.rt - e.rot) * Math.min(1, dt * 11); if (Math.abs(e.rt - e.rot) < 0.002) { e.rot = e.rt; e.rt = null; } }
    if (e.st === 1 && V.collecting) { e.wait = (e.wait || 0) - dt; if (e.wait <= 0) { e.st = 2; e.t = 0; e.x0 = e.x; e.y0 = e.y; e.x1 = CART.x + (Math.random() - 0.5) * 40; e.hop = 150 + Math.random() * 120; e.vr = 10 + Math.random() * 8; e.tr = []; e.age = 0; } }
    if (e.st !== 2) continue;
    e.t += dt / 0.8; e.age += dt; const u = Math.min(1, e.t), q = u * u * (3 - 2 * u);
    e.x = e.x0 + (e.x1 - e.x0) * q; e.y = e.y0 + (CART.top + 20 - e.y0) * u - Math.sin(Math.PI * u) * e.hop; e.rot += e.vr * dt;
    if (e.age - (e.tr.length ? e.tr[e.tr.length - 1][2] : -1) > 0.012) { e.tr.push([e.x, e.y, e.age]); if (e.tr.length > 14) e.tr.shift(); }
    if (u >= 1) { V.loose.splice(i, 1); V.cnt.kick = 1; cartPlace(e.x1, e.rot, true); V.fx.push({ k: 'tick', x: e.x1, y: CART.top + 4, a: 0 }); }
  }
  for (const e of V.loose) {
    if (e.st) continue;
    e.age += dt; e.vy += 1500 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.rot += e.vr * dt;
    if (e.tr.length === 0 || e.age - e.tr[e.tr.length - 1][2] > 0.012) { e.tr.push([e.x, e.y, e.age]); if (e.tr.length > 14) e.tr.shift(); }
    if (e.vy <= 0) continue;
    if (Math.abs(e.x) < 126 && e.y >= BTN.y - 34 && e.y < BTN.y) { e.y = BTN.y - 34; e.vy *= -0.45; e.vx += (e.x < 0 ? -1 : 1) * 140; e.vr *= 0.7; continue; }   // lands back on the button: skitters off
    if (Math.abs(e.x) < 136 && e.y >= BTN.y) e.x = (e.x < 0 ? -1 : 1) * 136;   // only if it has somehow got inside the button's body
    if (Math.abs(e.x) < 126) continue;   // still above the button: keep falling toward its top
    const b = Math.round(e.x / 15), g = GROUND - 5 - (V.heap[b] || 0) * 4.5;
    if (e.y >= g) {
      e.y = g;
      if (e.vy > 190) { e.vy *= -0.38; e.vx *= 0.55; e.vr *= 0.5; V.fx.push({ k: 'tick', x: e.x, y: GROUND, a: 0 }); }
      else {
        const l = V.heap[b - 1] || 0, r = V.heap[b + 1] || 0, h = V.heap[b] || 0;
        if (h > 5 && (l < h - 1 || r < h - 1) && Math.abs(e.x) > 160) { e.vx = (l < r ? -1 : 1) * 70; e.vy = -90; continue; }   // too steep: tumbles down the heap
        e.st = 1; e.b = b; V.heap[b] = h + 1; e.rt = Math.round((e.rot - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2 + (Math.random() - 0.5) * 0.4; e.tr.length = 0;   // it tips over onto whichever flat side is nearest
      }
    }
  }
  for (let i = V.fx.length - 1; i >= 0; i--) {
    const f = V.fx[i]; f.a += dt / (f.k === 'spark' ? 0.38 : f.k === 'ring' ? 0.32 : 0.2);
    if (f.k === 'spark') { f.vy += 900 * dt; f.x += f.vx * dt; f.y += f.vy * dt; }
    if (f.a >= 1) V.fx.splice(i, 1);
  }
}
function drawLoose() {
  const fade = 1;
  if (V.loose.length && V.mech < 0.98) { c.strokeStyle = ink(0.22 * (1 - V.mech)); lw(0.8); line(-420, GROUND, -126, GROUND); line(126, GROUND, 420, GROUND); }
  for (const f of V.fx) {
    c.strokeStyle = acc((1 - f.a) * fade); lw(1.3);
    if (f.k === 'ring') { c.beginPath(); c.ellipse(f.x, f.y, 14 + f.a * 70, 4 + f.a * 14, 0, Math.PI, TAU); c.stroke(); }
    else if (f.k === 'spark') line(f.x, f.y, f.x - f.vx * 0.035, f.y - f.vy * 0.035);
    else { line(f.x - 6 - f.a * 14, f.y, f.x - 3, f.y); line(f.x + 3, f.y, f.x + 6 + f.a * 14, f.y); }
  }
  for (const e of V.loose) {
    if (e.st !== 1 && e.tr.length > 1) { lw(1); for (let i = 1; i < e.tr.length; i++) { c.strokeStyle = acc(0.85 * (i / e.tr.length) * fade); line(e.tr[i - 1][0], e.tr[i - 1][1], e.tr[i][0], e.tr[i][1]); } }
    c.strokeStyle = acc(fade); lw(1.4); clipGlyph(e.x, e.y, e.st === 2 ? 26 - 11 * Math.min(1, e.t) : 26, e.rot);
  }
}
function stepClips(dt) {
  for (let i = V.ents.length - 1; i >= 0; i--) {
    const e = V.ents[i];
    if (e.st === 0) { e.vy += 900 * dt; e.y += e.vy * dt; if (e.y >= BELT.y - 5 + e.j) { e.y = BELT.y - 5 + e.j; e.st = 1; } }
    else if (e.st === 1) { e.x += V.bs * dt; if (e.x > BELT.x1 + 4) { e.st = 2; e.vx = 20 + Math.random() * 90; e.vy = 0; e.vr = (Math.random() - 0.5) * 14; } }
    else {
      e.vy += 900 * dt; e.y += e.vy * dt; e.x = Math.min(e.x + e.vx * dt, CART.x + 30); if (e.y > CART.top - 10 && e.x < CART.x - 30) e.x = CART.x - 30; e.rot += e.vr * dt;
      { const b = clamp(Math.floor((e.x - (CART.x - 31)) / CW), 0, CCOL - 1); if (e.y >= CART.floor - 6 - V.cart.col[b]) { V.ents.splice(i, 1); landInCarton(e); } }
    }
  }
  for (let i = V.boxes.length - 1; i >= 0; i--) {
    const b = V.boxes[i];
    if (b.st === 0) { b.y += 420 * dt; if (b.y >= TRACK) { b.y = TRACK; b.st = 1; } }
    else { b.x -= 190 * dt; if (b.x < -520) { V.boxes.splice(i, 1); V.shipped++; V.revenue += b.val; if (b.val > 0) V.floats.push({ t: '+' + usd(b.val), a: 0 }); } }
  }
  for (let i = V.floats.length - 1; i >= 0; i--) { V.floats[i].a += dt / 1.8; if (V.floats[i].a >= 1) V.floats.splice(i, 1); }
}

function frame(s, dt, I) {
  V.dt = dt;
  V.time += dt;
  // Every paperclip the simulation makes is stamped by a particular former, conveyed, boxed and dispatched.
  // In the plant the bench holds only the formers it had when the floor was leased, so it shows their share.
  const live = s.stage <= 3;
  const nH = benchHeads(s), L = headLayout(nH), shown = L.shown;
  if (V.lastClips == null || !live) { V.lastClips = s.clips; V.pressT = V.press; }
  const dC = Math.max(0, s.clips - V.lastClips); V.lastClips = s.clips;
  let share = 1;
  if (s.stage >= 2) { const I2 = SIM.info(s), want = I2.fCap > 0 ? s.formers * clamp(s.ff / I2.fCap, 0, 1) : 0; V.runF = V.runF == null ? want : V.runF + (want - V.runF) * Math.min(1, dt * 2); share = V.runF > 0.01 ? clamp(V.runF - (s.frames.f - 1) * 12, 0, nH) / V.runF : 0; }
  V.pressT += dC * share;
  if (V.pressT - V.press > 120) V.press = V.pressT - 120;            // returning after an absence
  const benchRate = live ? (s.stage <= 1 ? s.rate : s.ff * share) : 0;
  V.rateB = benchRate; V.price = live ? s.price : 0;
  const backlog = V.pressT - V.press, before = Math.floor(V.press + 1e-9);
  const dP = backlog > 0 ? Math.min(backlog, dt * (Math.max(benchRate, 3.5) + backlog * 4)) : 0;
  V.press += dP;
  V.stamp = Math.floor(V.press + 1e-9) - before;                     // strokes completed this frame = clips released
  V.spool += dP * 20 / wireR(s);                                     // one clip's length of wire per stroke
  V.gear += dP / Math.max(1, shown);                                 // the shaft turns once per cam cycle
  V.bs = 150 * Math.pow(Math.max(1, benchRate / 20), 0.6);           // the belt runs faster as output rises
  if (!live || V.z > 1.7) { V.ents.length = 0; V.boxes.length = 0; V.floats.length = 0; }
  else {
    for (let i = 0; i < V.stamp; i++) {
      if (!shown || V.mech < 0.5) continue;
      const hi = V.nSp++ % shown, p = L.pos[hi];
      V.hk[hi] = 1; V.hta[hi] = (V.hta[hi] || 0) + TAU; V.hc[hi] = (V.hc[hi] || 0) + 1;
      if (V.ents.length < 700) V.ents.push({ x: p.x + (Math.random() - 0.5) * 6 * L.sc, y: p.y + 160 * L.sc, j: (Math.random() - 0.5) * 7, rot: Math.PI / 2 + (Math.random() - 0.5) * 0.7, st: 0, vx: 0, vy: 0, vr: 0 });
      else landInCarton();
    }
    const kd = Math.max(4.5, benchRate / Math.max(1, shown) * 2.2);
    for (let i = 0; i < shown; i++) { if (V.hk[i] > 0) V.hk[i] = Math.max(0, V.hk[i] - dt * kd); V.ha[i] = (V.ha[i] || 0) + ((V.hta[i] || 0) - (V.ha[i] || 0)) * Math.min(1, dt * 14); }
    for (const g of V.cart.gl) if (g.rt != null) { g.rot += (g.rt - g.rot) * Math.min(1, dt * 12); if (Math.abs(g.rt - g.rot) < 0.003) { g.rot = g.rt; g.rt = null; } }
    if (V.ents.length) V.belt += dt * V.bs;
    const n = Math.max(1, Math.min(12, Math.ceil(dt / 0.017))), h = Math.min(dt, 0.2) / n;   // fixed small steps, whatever the frame rate
    for (let k = 0; k < n; k++) stepClips(h);
  }
  { const k = V.cnt, n = V.cart.n; k.disp += (n - k.disp) * Math.min(1, dt * (n < k.disp ? 7 : 16)); if (Math.abs(n - k.disp) < 0.004) k.disp = n; k.kick = Math.max(0, k.kick - dt * 7); k.flash = Math.max(0, k.flash - dt * 1.6); k.up = Math.max(0, k.up - dt / 2.6);
    if (live && V.cart.B !== V.lastB) { if (V.cart.B > (s.cartB || 25)) { k.up = 1; s.cartB = V.cart.B; SIM.log(s, 'Output now warrants a larger carton. Cartons hold ' + num(V.cart.B) + '.'); } V.lastB = V.cart.B; } }
  V.collect = s.stage >= 1;   // the floor goes the moment the bench begins to arrive
  if (s.stage === 0) V.collecting = false;
  if (s.stage >= 2 || V.z > 0.6) { V.loose.length = 0; V.fx.length = 0; V.heap = {}; }
  else if (V.loose.length || V.fx.length) { const n = Math.max(1, Math.min(12, Math.ceil(dt / 0.008))), h = Math.min(dt, 0.2) / n; for (let k = 0; k < n; k++) stepLoose(h); }
  { // Surplus paperclips pop out of the dispatch dock, swell to full size, and fall out of the drawing altogether:
    // they are simulated in window pixels and come to rest along the bottom edge of the window, on top of the interface.
    const want = s.stage >= 2 && s.stage <= 3 && V.z < 2.6 ? Math.ceil(s.jam * SIM.LOOSE_N - 1e-6) : 0, sp = V.spill;
    const FW = window.innerWidth, FLOOR = window.innerHeight - 40, T = V.plantT || { x: FW / 2, y: FLOOR / 2, s: 1 };
    if (s.stage > 3) for (let i = sp.length - 1; i >= 0; i--) if (sp[i].bn) sp.splice(i, 1);
    let nj = 0; for (const e of sp) if (!e.bn) nj++;            // clips from the button days (bn) are not surplus and are not counted
    for (let i = sp.length - 1; i >= 0 && nj > want; i--) if (!sp[i].bn) { const e = sp[i]; sp.splice(i, 1); nj--; if (e.st) { V.sheap[e.b]--; for (const o of sp) if (o.st && o.b === e.b && o.lv > e.lv) o.lv--; } }
    for (; nj < want; nj++) sp.push({ x: T.x + 500 * T.s, y: T.y + PCL * T.s, vx: -520 + Math.random() * 760, vy: -(380 + Math.random() * 420), rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 22, age: 0, st: 0 });
    const n = Math.max(1, Math.min(10, Math.ceil(dt / 0.009))), h = Math.min(dt, 0.2) / n;
    for (let q = 0; q < n && dt > 0; q++) for (const e of sp) {
      if (e.st) { if (e.rt != null) { e.rot += (e.rt - e.rot) * Math.min(1, h * 11); if (Math.abs(e.rt - e.rot) < 0.002) { e.rot = e.rt; e.rt = null; } } const g = FLOOR - 7 - e.lv * 9; e.y += (g - e.y) * Math.min(1, h * 14); continue; }
      e.age += h; e.vy += 1700 * h; e.x += e.vx * h; e.y += e.vy * h; e.rot += e.vr * h;
      if (e.x < 14) { e.x = 14; e.vx = Math.abs(e.vx) * 0.6; } if (e.x > FW - 14) { e.x = FW - 14; e.vx = -Math.abs(e.vx) * 0.6; }
      const b = Math.round(e.x / 30), g = FLOOR - 7 - (V.sheap[b] || 0) * 9;
      if (e.vy > 0 && e.y >= g) {
        e.y = g;
        if (e.vy > 260) { e.vy *= -0.36; e.vx *= 0.6; e.vr *= 0.5; }
        else { e.st = 1; e.b = b; e.lv = V.sheap[b] || 0; V.sheap[b] = e.lv + 1; e.rt = Math.round((e.rot - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2 + (Math.random() - 0.5) * 0.5; }
      }
    }
    for (let i = V.pfx.length - 1; i >= 0; i--) { V.pfx[i].a += dt / 0.6; if (V.pfx[i].a >= 1) V.pfx.splice(i, 1); }
  }
  if (s.stage >= 2 && live) {
    V.fl[0] += dt * 0.35 * (I.dCap ? s.fd / I.dCap : 0); V.fl[1] += dt * 0.35 * (I.fCap ? s.ff / I.fCap : 0); V.fl[2] += dt * 0.35 * (I.pCap ? s.fp / I.pCap : 0);
    { const was = Math.floor(V.truck);
      V.truck += dt * 0.9 * (I.lineCap ? Math.min(1, s.fp / I.lineCap) : 0);
      stepTrucks(s, dt, Math.floor(V.truck) > was && s.fp > 0); }
  }
  V.pulse += dt * (s.stage >= 7 ? 1 - SIM.morph(s) : 1);
  // once a computer is wired to it, the button is pressed without you; faster as the machine gets cleverer
  if (s.racks > 0 && s.stage >= 2 && s.stage <= 3 && !s.broken && s.ff > 0) { V.selfT = (V.selfT || 0) + dt * (0.7 + Math.min(2.3, s.iq / 60)); if (V.selfT >= 1) { V.selfT = 0; V.btn = 1; } }
  V.show = V.show === undefined ? 1 : V.show + ((V.hold ? 0 : 1) - V.show) * Math.min(1, dt * 2.2);
  V.btn = Math.max(0, V.btn - dt * 7); V.procFlash = Math.max(0, (V.procFlash || 0) - dt / 1.3);
  V.mech += ((s.stage >= 1 ? 1 : 0) - V.mech) * Math.min(1, dt * 1.6);
  const zt = zTarget(s);
  if (!V.inited) { V.z = zt; V.mech = s.stage >= 1 ? 1 : 0; V.inited = true; }
  V.z += (zt - V.z) * (1 - Math.exp(-dt * 0.75));
  if (Math.abs(zt - V.z) < 0.0015) V.z = zt;
  const z = V.z;

  // palette: paper by day, ink by night
  const d = smooth((z - 2.15) / 0.75);
  cBg = mix(PAPER, NIGHT, d); cInk = mix(INK0, INK1, d); cAcc = mix(ACC0, ACC1, d); cBlu = mix(BLU0, BLU1, d);
  const dq = Math.round(d * 50);
  if (dq !== V.dark) {
    V.dark = dq; const st = document.documentElement.style;
    st.setProperty('--bg', rgba(cBg, 1)); st.setProperty('--ink', rgba(cInk, 1)); st.setProperty('--dim', rgba(cInk, 0.58));
    st.setProperty('--line', rgba(cInk, 0.22)); st.setProperty('--acc', rgba(cAcc, 1)); st.setProperty('--bgt', rgba(cBg, 0.86));
  }

  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalAlpha = 1;
  c.fillStyle = rgba(cBg, 1); c.fillRect(0, 0, W, H);
  const cx = view.x + view.w / 2, cy = view.y + view.h / 2;
  if (!TARGETS) { FB.w = 240 * fitOf(0) * Math.pow(1.7, 0.6) / fitOf(6); FB.h = FB.w / 4; FB.k = FB.w / 341; }   // the last button is the size of the first
  let top, sc, ox = cx, oy = cy, f = 0;
  if (z <= 0) { top = 0; sc = fitOf(0) * Math.pow(1.7, -z); const t = clamp(-z / 0.6, 0, 1); ox = cx - BTN.x * sc * t; oy = cy - BTN.y * sc * t; }
  else {
    const k = Math.min(5, Math.floor(z)); f = z - k; top = f > 0 ? k + 1 : k;
    if (f === 0) sc = fitOf(k);
    else { const sl = SLOT[k + 1], fp = fitOf(k + 1), a = fitOf(k) / (sl.s * fp), cur = Math.pow(a, 1 - f), u = a > 1.0001 ? (cur - 1) / (a - 1) : 1 - f; sc = fp * cur; ox = cx - sl.x * sc * u; oy = cy - sl.y * sc * u; }
  }
  // drafting grid, tied to the zoom so the paper appears to recede
  const gs = 52 * Math.pow(2, ((-z * 1.5) % 1 + 1) % 1), gal = 0.05 + 0.03 * d;
  c.strokeStyle = ink(gal); c.lineWidth = 1; c.beginPath();
  for (let x = ((cx % gs) + gs) % gs; x < W; x += gs) { c.moveTo(x, 0); c.lineTo(x, H); }
  for (let y = ((cy % gs) + gs) % gs; y < H; y += gs) { c.moveTo(0, y); c.lineTo(W, y); }
  c.stroke();

  V.btnRect = null; V.hot = []; V.plantT = null;
  let k = top; TX = ox; TY = oy; S = sc;
  while (k >= 0) {
    c.setTransform(S * dpr, 0, 0, S * dpr, TX * dpr, TY * dpr);
    GA = (k === top && f > 0) ? smooth(f * 2.2) : 1; c.globalAlpha = GA;
    SCENES[k](s);
    if (k === 0) break;
    const sl = SLOT[k]; TX += sl.x * S; TY += sl.y * S; S *= sl.s; k--;
    if (S * 1000 < 2.5) break;
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalAlpha = 1;
  // overlay: the loose paperclips, above everything
  if (c2 && (V.spill.length || V.pfx.length || V.fxDirty)) {
    const c1 = c, S1 = S; c = c2; S = 1;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, window.innerWidth, window.innerHeight); c.globalAlpha = 1; c.lineCap = 'round';
    for (const e of V.spill) { const g = e.st ? 1 : Math.min(1, e.age / 0.55), sz = 6 + 28 * g * (2 - g); c.strokeStyle = rgba(cBg, 0.9); lw(4.2); clipGlyph(e.x, e.y, sz, e.rot); c.strokeStyle = acc(1); lw(1.8); clipGlyph(e.x, e.y, sz, e.rot); }
    for (const f of V.pfx) { c.strokeStyle = acc(1 - f.a); lw(1.5); circ(f.x, f.y, 10 + f.a * 34); text('+WIRE', f.x, f.y - 24 - f.a * 34, 12, 'center', acc(1 - f.a), 600); }
    V.fxDirty = V.spill.length + V.pfx.length > 0;
    c = c1; S = S1;
  }
}

function hit(x, y, s) {
  const r = s.stage === 8 ? V.endRect : V.btnRect;
  if (s.stage !== 8 && V.show < 0.5) return false;   // a button that is not drawn yet cannot be pressed
  return !!r && r.w > 26 && x >= r.x && x <= r.x + r.w && y >= r.y - 2 && y <= r.y + r.h + 6;
}
// The dock. A truck is parked in a berth (st 0), pulling out (1), away (2, no berth) or backing in (3).
function stepTrucks(s, dt, send) {
  const n = Math.min(s.trucks, SIM.TRUCK_MAX); let T = V.trk;
  if (!T || T.length > n || n - T.length > 2) { T = V.trk = []; for (let i = 0; i < n; i++) T.push({ b: i, st: 0, t: 0 }); }
  while (T.length < n) T.push({ b: -1, st: 2, t: 0, w: 0.4 });   // a new truck is delivered: it backs into a free berth, and the others carry on
  for (const k of T) {
    k.t += dt;
    if (k.st === 1 && k.t >= 0.9) { k.st = 2; k.b = -1; k.t = 0; k.w = 1.2 + Math.random() * 3.6; }
    else if (k.st === 2 && k.t >= k.w) { const free = []; for (let i = 0; i < n; i++) if (!T.some(o => o.b === i)) free.push(i); if (free.length) { k.b = free[Math.floor(Math.random() * free.length)]; k.st = 3; k.t = 0; } }
    else if (k.st === 3 && k.t >= 1.5) { k.st = 0; k.t = 0; }
  }
  if (send) { const p = T.filter(k => k.st === 0 && k.t > 0.6); if (p.length) { const k = p[Math.floor(Math.random() * p.length)]; k.st = 1; k.t = 0; } }
}
// the bay holding the plant back, and only while the plant is short of demand: the narrowest bay of a plant that already overproduces limits nothing
function limBay(s, I) { return I.lineCap < I.demandEff * 1.02 ? s.bn : ''; }
function spillAt(x, y) {   // window coordinates
  let best = -1, bd = 24 * 24;
  for (let i = 0; i < V.spill.length; i++) { const e = V.spill[i], d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y); if (d < bd) { bd = d; best = i; } }
  return best;
}
function pick(i) {
  const e = V.spill[i]; if (!e) return;
  V.pfx.push({ x: e.x, y: e.y, a: 0 }); V.spill.splice(i, 1);
  if (e.st) { V.sheap[e.b]--; for (const o of V.spill) if (o.st && o.b === e.b && o.lv > e.lv) o.lv--; }   // the ones above drop down
}
function hotAt(x, y) {
  for (let i = V.hot.length - 1; i >= 0; i--) { const h = V.hot[i]; if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h; }
  return null;
}

window.DRAW = {
  init(canvas, overlay) { cv = canvas; c = cv.getContext('2d'); cv2 = overlay || null; c2 = cv2 ? cv2.getContext('2d') : null; resize(); window.addEventListener('resize', resize); },
  frame, hit, hotAt, spillAt, pick, resize, V, view, zTarget,
  press(s, ok) { V.btn = 1; if (ok && s && s.stage === 0) eject(); if (s && (s.stage === 2 || s.stage === 3)) V.pressT += 1; }
};
})();
