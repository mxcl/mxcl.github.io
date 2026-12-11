/* Single Objective — procedural sound. Every layer is driven by simulation state. */
(function () {
'use strict';
let ac = null, on = false, master, noiseBuf, L = {}, blipT = 0;

function osc(type, freq, gain, dest) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = freq; g.gain.value = 0;
  o.connect(g); g.connect(dest || master); o.start(); return { o, g, base: gain };
}
function init() {
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0.0001; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // plant: motor hum through a lowpass
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180; lp.connect(master);
  L.lp = lp; L.hum1 = osc('sawtooth', 48, 0.05, lp); L.hum2 = osc('sawtooth', 72.3, 0.03, lp);
  // compute: mains hum, slightly detuned so it beats
  L.el1 = osc('sine', 100, 0.05); L.el2 = osc('sine', 150.4, 0.03); L.el3 = osc('triangle', 401, 0.008);
  // planetary: filtered noise
  const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
  const nf = ac.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 70; nf.Q.value = 0.7;
  const ng = ac.createGain(); ng.gain.value = 0; n.connect(nf); nf.connect(ng); ng.connect(master); n.start();
  L.rumble = ng; L.rumbleF = nf;
  // cosmic: a slow chord through a feedback delay
  const dl = ac.createDelay(1.5), fb = ac.createGain(), pad = ac.createGain();
  dl.delayTime.value = 0.83; fb.gain.value = 0.55; pad.gain.value = 1;
  pad.connect(master); pad.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(master);
  L.pad = [55, 82.41, 123.47, 185, 277.18, 415.3, 622.25].map((f, i) => { const p = osc('sine', f, 0.045 / (1 + i * 0.35), pad); p.f = f; return p; });
}
function burst(freq, q, vol, dur, thump) {
  if (!on) return;
  const t = ac.currentTime, n = ac.createBufferSource(); n.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  n.connect(f); f.connect(g); g.connect(master); n.start(t, Math.random()); n.stop(t + dur + 0.02);
  if (thump) {
    const o = ac.createOscillator(), og = ac.createGain(); o.frequency.setValueAtTime(thump, t); o.frequency.exponentialRampToValueAtTime(thump / 2.2, t + 0.07);
    og.gain.setValueAtTime(vol * 0.9, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.09); o.connect(og); og.connect(master); o.start(t); o.stop(t + 0.1);
  }
}
function blip(f) {
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f;
  g.gain.setValueAtTime(0.012, t); g.gain.exponentialRampToValueAtTime(0.0003, t + 0.06); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.07);
}
const set = (node, v, tc) => node.gain.setTargetAtTime(v, ac.currentTime, tc || 0.4);
const cl = (x, a, b) => x < a ? a : x > b ? b : x;

window.AUDIO = {
  get on() { return on; },
  toggle() {
    if (!ac) { try { init(); } catch (e) { return false; } }
    on = !on; if (on && ac.state === 'suspended') ac.resume();
    master.gain.setTargetAtTime(on ? 0.9 : 0.0001, ac.currentTime, 0.15); return on;
  },
  click() { burst(2400, 2.5, 0.5, 0.035, 170); },
  stamp() { burst(900, 3, 0.16, 0.03, 95); },
  buy() { burst(5200, 6, 0.12, 0.02); },
  hush(p) { if (ac && master) master.gain.setTargetAtTime(p || !on ? 0.0001 : 0.9, ac.currentTime, 0.1); },
  update(s, I, z, dt) {
    if (!on) return;
    const st = s.stage, lineOn = st === 2 || st === 3;
    const flow = lineOn && I.fCap ? s.ff / I.fCap : 0;
    set(L.hum1.g, L.hum1.base * flow); set(L.hum2.g, L.hum2.base * flow);
    L.lp.frequency.setTargetAtTime(140 + 60 * cl(Math.log10(s.rate + 1), 0, 6), ac.currentTime, 0.5);
    const comp = st === 3 ? cl(s.racks / 40, 0.08, 1) : (st === 4 ? 0.5 : 0);
    set(L.el1.g, L.el1.base * comp); set(L.el2.g, L.el2.base * comp); set(L.el3.g, L.el3.base * comp);
    if (st === 3) {
      blipT -= dt * (1 + cl(Math.log10(s.insightRate + 1), 0, 6) * 2.2);
      if (blipT <= 0) { blipT = 0.6 + Math.random(); blip(900 * Math.pow(2, Math.floor(Math.random() * 9) / 6)); }
    }
    set(L.rumble, (st === 4 || st === 5) ? 0.5 * (0.3 + 0.7 * s.th) : 0, 0.8);
    L.rumbleF.frequency.setTargetAtTime(st === 5 ? 50 : 75, ac.currentTime, 1);
    const mo = SIM.morph(s), t = ac.currentTime;
    L.pad.forEach((p, i) => {
      const need = [4.4, 4.4, 4.7, 5, 5.2, 6, 6][i];             // each partial enters as the view widens
      let g = cl((z - need) * 1.5, 0, 1) * (0.6 + 0.4 * Math.sin(t * (0.07 + i * 0.031) + i * 2));
      if (st === 5 && i < 2) g = Math.max(g, 0.5);
      if (st >= 7) g *= 1 - mo;
      if (st === 8) g = 0;
      set(p.g, p.base * g, 1.2);
      p.o.frequency.setTargetAtTime(st >= 7 ? p.f + (110 * Math.round(p.f / 110 || 1) - p.f) * mo : p.f, t, 0.8);  // partials collapse toward one tone
    });
  }
};
})();
