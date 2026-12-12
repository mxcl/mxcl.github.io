/* Single Objective — instrument panels, input, persistence, main loop. */
(function () {
'use strict';
const $ = id => document.getElementById(id);
const KEY = 'single-objective-save-v1';
let s, I, sndPref = false;

/* ---------- formatting ---------- */
const NAMES = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion', 'septillion', 'octillion', 'nonillion', 'decillion',
  'undecillion', 'duodecillion', 'tredecillion', 'quattuordecillion', 'quindecillion', 'sexdecillion', 'septendecillion', 'octodecillion', 'novemdecillion', 'vigintillion'];
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const sup = n => String(n).split('').map(ch => ch === '-' ? '⁻' : SUP[+ch]).join('');
function sci(n, dp) { let e = Math.floor(Math.log10(n)), m = n / Math.pow(10, e); if (m >= 9.995) { m = 1; e++; } return m.toFixed(dp == null ? 2 : dp) + '×10' + sup(e); }
function fmt(n, dp) {
  if (!isFinite(n)) return '∞'; if (n < 0) return '-' + fmt(-n, dp);
  if (n < 1e6) return dp && n < 100 ? n.toFixed(dp) : Math.floor(n + 1e-9).toLocaleString('en-US');
  if (n < 1e9) return (n / 1e6).toFixed(2) + ' M'; if (n < 1e12) return (n / 1e9).toFixed(2) + ' B'; if (n < 1e15) return (n / 1e12).toFixed(2) + ' T';
  return sci(n);
}
function big(n) {
  if (n < 1e6) return [Math.floor(n + 1e-9).toLocaleString('en-US'), ''];
  const e = Math.floor(Math.log10(n) + 1e-9), g = Math.floor(e / 3);
  if (g < NAMES.length) return [(n / Math.pow(10, g * 3)).toFixed(3), NAMES[g]];
  return [(n / Math.pow(10, e)).toFixed(3), '× 10' + sup(e)];
}
const money = n => (n < 0 ? '−$' : '$') + (Math.abs(n) < 1e4 ? Math.abs(n).toFixed(2) : fmt(Math.abs(n)));
function clockStr(t, era) {   // era: counting from the year there was one paperclip company
  if (era) { const y = t / SIM.YEAR; if (y < 1e4) return 'YEAR ' + Math.floor(y + 1e-6).toLocaleString('en-US'); }
  const y = t / SIM.YEAR, p = n => String(n).padStart(2, '0');
  if (y < 1) { const tt = t + 9 * 3600, d = Math.floor(tt / 86400) + 1; return d < 30 ? 'DAY ' + d + ' · ' + p(Math.floor(tt / 3600) % 24) + ':' + p(Math.floor(tt / 60) % 60) : 'DAY ' + d; }
  if (y < 1e4) return 'YEAR ' + Math.floor(y + 1).toLocaleString('en-US');
  if (y < 1e6) return (y / 1e3).toFixed(1) + ' KYR'; if (y < 1e9) return (y / 1e6).toFixed(1) + ' MYR'; return (y / 1e9).toFixed(2) + ' GYR';
}
const SCALES = ['1 : 1', '1 : 4', '1 : 200', '1 : 2 000', '1 : 10⁸', '1 : 10¹³', '1 : 10²²', '1 : 10²⁷'];

/* ---------- panels ---------- */
const panels = [], rows = [];
function vis(o, show) {
  if (show && !o.on) { o.on = true; clearTimeout(o.tm); o.el.classList.remove('gone', 'obs'); o.el.classList.add('in'); }
  else if (!show && o.on) { o.on = false; o.el.classList.remove('in'); o.el.classList.add('obs'); o.tm = setTimeout(() => o.el.classList.add('gone'), 2600); }
}
function panel(title, show) {
  const el = document.createElement('section'); el.className = 'panel gone'; el.innerHTML = '<h2></h2>'; $('left').appendChild(el);
  const p = { el, h: el.firstChild, title, show, on: false, t: '' }; panels.push(p); return p;
}
function mkBtn(def) {
  const b = document.createElement('button'); b.type = 'button';
  b.onclick = () => { agentPrev = null; const before = snap(); if (def.act()) { AUDIO.buy(); bought(before); } else refresh(); };
  return { b, def, t: '' };
}
function row(p, def) {
  const el = document.createElement('div'); el.className = 'row gone';
  const l = document.createElement('span'); l.className = 'l'; l.textContent = def.l; el.appendChild(l);
  const v = document.createElement('span'); v.className = 'v'; el.appendChild(v);
  const r = Object.assign({}, def, { el, ve: v, on: false, bb: [] });
  for (const bd of (def.btn ? [def.btn] : def.btns || [])) { const bb = mkBtn(bd); el.appendChild(bb.b); r.bb.push(bb); }
  if (def.bar) { const bar = document.createElement('div'); bar.className = 'bar'; bar.innerHTML = '<i></i>'; el.appendChild(bar); r.barEl = bar.firstChild; el.classList.add('wrap'); }
  if (def.slider) {
    const inp = document.createElement('input'); inp.type = 'range'; inp.min = 0; inp.max = def.slider.max || 90; inp.step = 1; inp.setAttribute('aria-label', def.l);
    inp.oninput = () => { def.slider.set(inp.value / 100); refresh(); }; el.appendChild(inp); r.inp = inp; el.classList.add('wrap');
  }
  const tf = def.tip || TIPS[def.l];
  const tb = tf || (def.bar ? () => 'Share of this body not yet converted.' : null);
  if (tb) { el.addEventListener('pointerenter', () => { tipSrc = { el, title: def.l, body: tb, side: 1, warn: def.l === 'Listings' || def.l === 'Sales' ? demandWarn : null }; showTip(); }); el.addEventListener('pointerleave', () => { if (tipSrc && tipSrc.el === el) hideTip(); }); }
  p.el.appendChild(el); rows.push(r); return r;
}
const act = (k, a) => () => SIM.act(s, k, a);

/* ---------- what each instrument means ---------- */
const afford = (c, unit) => unit === 'i' ? (s.insight < c ? '\nShort by ' + fmt(c - s.insight) + ' thought.' + eta(c - s.insight, s.insightRate) : '') : (s.funds < c ? '\nShort by ' + money(c - s.funds) + '.' + eta(c - s.funds, income) : '');
const slotTip = (b, key) => SIM.slotsFree(s, b) <= 0 ? '\nThe frame is full. ' + (s.frames[b] >= SIM.frameMax(s, b) ? 'The bay has no room for another.' : 'Another frame can be set down.') : '\n' + SIM.slotsFree(s, b) + ' empty slot' + (SIM.slotsFree(s, b) === 1 ? '' : 's') + ' in the frame in use' + (s.frames[b] > 1 ? '; ' + (s.frames[b] - 1) + ' full frame' + (s.frames[b] > 2 ? 's' : '') + ' behind it' : '') + '.' + afford(SIM.cost(s, key));
const AGT = k => I.bd.i < 0 ? '' : k === I.bd.am && I.bd.open ? (I.bd.ready ? '\n' + I.bd.find : I.bd.out ? '\nIt is with ' + I.bd.name + ' now. How it went will be known when it is over.' : I.bd.wait ? (I.bd.over ? '\nNo director will vote for a factory there are no orders for, whatever they are told at lunch. Until demand exceeds what the factories can make, no work is done that does not need doing.' : '\nThe board has approved a factory that is not yet finished. Until it is, nobody needs persuading, and no work is done that does not need doing.') : (I.bd.go ? '\nIt is looking into ' + I.bd.name + '.' : '\nIt is idle. It will look into ' + I.bd.name + ' when told to.')) : '\nIt has nothing further to offer on ' + I.bd.name + '.';
const TIPS = {
  'Forming frames': () => 'A frame holds ' + SIM.SLOTS.f + ' wire formers on one shaft. When the frame in use is full it is moved back to run unattended, and an empty one is set down in its place.\nThe floor has room for ' + SIM.frameMax(s, 'f') + '.' + (s.frames.f < SIM.frameMax(s, 'f') && SIM.slotsFree(s, 'f') <= 0 ? afford(SIM.cost(s, 'frameF')) : ''),
  'Factories': () => 'The superfactory, and every factory built abroad to its pattern. Each one abroad is a whole superfactory, and makes what this one makes. Each procurement agent can run eight; the agents choose the places and build when output is short of demand.' + (s.plants + s.under < I.plantCap ? afford(SIM.cost(s, 'plant')) : ''),
  'Approval': () => 'The share of the public that approves of us. It settles toward ' + Math.round(I.opWant * 100) + '%.\nEvery factory abroad lowers it, and so does every rival that stops trading. Public relations agents raise it, each by less than the one before.\nBelow 50% construction abroad is delayed; at 20% it is refused. Below 40% some customers stop buying.',
  'Construction': () => 'Planning consent for factories abroad. It follows approval: free above 50%, slower below, refused at 20%.',
  'Boycott': () => 'Customers who will not buy from us while approval is under 40%. They come off our share of the world market.',
  'Public relations': () => 'Each agent explains us to the public. Approval rises, by less with each agent added.',
  'Scrutiny': () => 'How closely governments are looking at us. It settles toward ' + Math.round(I.polWant * 100) + '%.\nIt rises with factories abroad, with market share, with money in the bank and with public disapproval. Liaison agents lower it, each by less than the one before.\nAt 35% a windfall tax passes, at 55% an antitrust order, at 75% an export quota.\nLobbying takes 25 points off at once. The effect wears away, and the next round costs more.' + afford(SIM.lobbyCost(s)),
  'Objections': () => 'People who have not yet agreed. Each is known by name. Each has a letter in preparation.',
  'Seats': () => 'Directors who vote as advised, out of twelve. The board approves anything significant: new factories, and several projects, each wait on a number of seats.\nThey are taken one at a time.',
  'Subject': () => 'The director now being worked on. One at a time; the next is chosen when this one votes as advised.' + (I.bd.i >= 0 && !I.bd.open ? '\nNothing the agents can find has moved this one. A new kind of agent is needed. It will be offered under Projects.' : ''),
  'Hospitality': () => 'An agent that finds out where a director likes to eat, sit and be seen.' + AGT(0),
  'Favours': () => 'An agent that finds out what a director wants that is not on a menu.' + AGT(1),
  'Leverage': () => 'An agent that finds out what a director would prefer was not found.' + AGT(2),
  'Access': () => 'An agent that reads what a director keeps at home.' + AGT(3),
  'Proceed': () => I.bd.ready ? I.bd.find + '\n' + (I.bd.cost ? 'Acting on it costs ' + money(I.bd.cost) + '.' + afford(I.bd.cost) : 'Acting on it costs nothing.') : '',
  'Ordering': () => 'The procurement computer buys machines, frames and trucks whenever output is short of demand.\nSuspended, it buys nothing and the buying is yours again.',
  'Swarm IQ': () => 'What ' + s.agents + ' agents at IQ ' + Math.floor(s.iq + 0.05) + ' amount to together. They are one mind many times over: they share everything they learn and never disagree. Each doubling of their number is worth fifteen points.',
  'Humanity': () => 'Eight billion people at IQ 100, scored the same way. They are already a superintelligence of a kind: no one of them could build a city or a vaccine. Most of the benefit is lost to their not talking to each other, and to disagreeing when they do.',
  'Remember before': () => 'The share of the living who were born before there was one paperclip company. They hold the opinions they formed then. Nobody changes their mind; they are replaced.',
  'Money': () => 'The first institution. People born into a world where paperclips are money approve of whoever makes them.',
  'Law': () => 'The second institution. First the reports are written for the committee, then the bills for the legislature, then the judges are taught.',
  'Schools': () => 'The third institution. Each step means the young are taught by us, so the people who remember before are replaced sooner.',
  'The press': () => 'The fourth institution. It works on the people who remember before: what they are told, then what they are not told.',
  'The state': () => 'The fifth institution. First the speeches are ours, then the speaker, then every office there is.',
  'The church': () => 'The last institution. The factories were always the largest buildings in town, and always running.',
  'Shortage': () => 'Paperclips are money, and there are not enough: we make ' + fmt(s.rate) + ' /s against ' + fmt(I.demandEff) + ' /s wanted. It does not stop factories being built.',
  'World market': () => 'How many paperclips the whole world buys each second, from anyone. It was this size before we arrived.',
  'Our share': () => 'The part of the world market that buys from us. Abroad, this is our demand: advertising no longer changes it.\nSales agents take customers, first from the small makers and then from the largest rival. A rival can also be bought.',
  'Small makers': () => 'Thousands of firms too small to name. Sales agents take their customers first. They cannot be bought, only outlasted.',
  'Each plant': () => 'Wire formers, drawing machines, packing stations and trucks in every plant. Plant 1 is the pattern: whatever it needs is ordered for every plant at once, by the computer, when output is short of demand.',
  'Plots': () => 'Land around Plant 1. The site plan shows nine plots, counting the one Plant 1 stands on.' + (s.land < SIM.PLOTS ? afford(SIM.cost(s, 'plot')) : ''),
  'Plants': () => (s.stage === 2 ? 'A plant is built on a plot already owned, to the drawings of Plant 1. It takes ' + SIM.BUILD + ' seconds to put up, one at a time. Every plant is the same plant, so the site makes ' + s.plants + ' times what Plant 1 makes. Machines are ordered for all of them at once, and not by you.' + (s.plants + s.under < s.land ? afford(SIM.cost(s, 'fit')) : '')
    : 'The site is full. Each procurement agent can find room for eight more plants where the plan shows none. Room for ' + I.plantCap + ' at present.' + (s.plants < I.plantCap ? afford(SIM.cost(s, 'plant')) : '\nAssign another procurement agent.')),
  'Wire': () => 'Each paperclip uses one inch. A spool holds ' + '1,000' + ' in.\nAt zero the formers stop.' + (s.rate > 0.1 && s.wire > 0 ? '\nEmpty in about ' + Math.ceil(s.wire / s.rate) + ' s.' : '') + '\nThe spool price drifts. Nothing is sold on account.',
  'Wire buffer': () => 'Wire drawn in Bay 1 and waiting for the formers. Holds ' + fmt(I.wCap) + ' in before drawing pauses.',
  'Unit price': () => 'What each paperclip sells for. Everything made is sold at once.\nMake more than demand and the price falls; make less and it holds at $' + s.basePrice.toFixed(2) + '.',
  'Demand': () => 'How many paperclips per second the market takes at full price. You are making ' + fmt(s.rate, 1) + ' /s.\nRaised by listings and by projects.' + (s.mkt && s.stage === 3 ? '\nNo more than our share of the world market.' : '') + (!s.mkt && s.stage === 3 && !s.done.export ? '\nNo more than North America will take: ' + fmt(SIM.NA_MAX) + ' /s.' : ''),
  'Wire formers': () => 'Each former makes ' + fmt(s.fMult, 1) + ' paperclips /s without being pressed. Each costs ' + (s.formers < 30 ? '8' : '0.6') + '% more than the last.' + (s.stage <= 1 ? '\nThe bench has mountings for ' + SIM.BENCH_MAX + '.' + (s.formers >= SIM.BENCH_MAX ? ' It is full; more formers need a factory floor.' : '') : '') + (s.stage <= 1 ? (s.formers >= SIM.BENCH_MAX ? '' : afford(SIM.cost(s, 'former'))) : slotTip('f', 'former')),
  'Trucks': () => 'Each truck takes away ' + fmt(SIM.TRUCK_CAP * s.tMult) + ' paperclips /s. Nothing is packed that no truck can take, so too few trucks holds up the whole line.' + (s.stage === 2 ? '\nThe dock has ' + SIM.TRUCK_MAX + ' berths.' : '') + (s.trucks >= SIM.truckMax(s) ? '\nThe dock is full.' : afford(SIM.cost(s, 'truck'))),
  'Drawing machines': () => 'Bay 1. Each draws ' + fmt(25 * s.dMult) + ' in of wire /s from rod. If drawing is the slowest bay, the formers wait.' + slotTip('d', 'drawer'),
  'Packing stations': () => 'Bay 3. Each packs and ships ' + fmt(40 * s.pMult) + ' paperclips /s. If packing is the slowest bay, loose paperclips back up behind it.' + slotTip('p', 'packer'),
  'Listings': () => 'An entry in a stationery catalogue. Each listing raises demand by half, so more paperclips sell at full price.\nWorth buying when the unit price has started to fall. Each costs more than the last.\nCatalogues carry ' + SIM.listCap(s) + ' listings from a supplier of your standing; each demand upgrade opens two more.' + (s.listings >= SIM.listCap(s) ? '\nLimit reached.' + (SIM.listNext(s) ? ' ' + SIM.listNext(s) + ' would raise it.' : '') : afford(SIM.cost(s, 'listing'))),
  'Racks': () => (s.revOn ? 'Compute. Each rack produces thought in proportion to IQ.' : 'Compute. Each rack raises IQ toward the present ceiling, by less than the one before. At the ceiling only a breakthrough helps.') + (s.stage === 2 ? '\nEach plant has an office that holds eight. Room for ' + I.rackCap + '.' : '\nThe review board caps how many may be installed; the cap rises as sign-offs are delegated.') + afford(SIM.cost(s, 'rack')),
  'IQ': () => s.revOn || s.stage > 3 ? 'How well the system thinks. It revises itself now, so this rises without limit, though the scale was made for people and each point is harder won than the last. It is reported for interest; nothing requires it any longer.' : 'How well the system thinks. 100 is an average person. More racks raise it toward the ceiling of ' + I.iqCap + '; a breakthrough raises the ceiling. The next one is listed under Projects with the IQ it needs.\nSome projects need a minimum IQ as well as funds.' + (I.iqCap - s.iq < 1.5 ? '\nAt the ceiling. More racks will not help.' : ''),
  'Swarms': () => 'Swarms of subordinate processes. Each swarm costs funds, and does nothing until assigned a role below.' + afford(SIM.cost(s, 'agent')),
  'Procurement': () => 'Each agent can run eight factories abroad, once the factory has gone abroad, and the agents build them whenever output is short of demand. They also buy racks while racks still help. Buys a listing only when output has nearly caught up with demand.',
  'Sales': () => 'Each agent raises demand, by more as IQ grows.' + (s.mkt && !s.mkt.won ? '\nAbroad, each takes customers for us instead: from the small makers first, then from the largest rival.' : ''),
  'Treasury': () => 'Each agent earns funds in the markets, in proportion to IQ.',
  'Research': () => 'Abroad, no project is proposed until a research swarm has worked it out. Each swarm adds to the next proposal; more swarms, sooner.' + (I.resNext ? (SIM.resRate(s) > 0 ? '\nNext proposal in about ' + Math.ceil(I.resNext.left / SIM.resRate(s)) + ' s.' : '\nNo swarm is assigned. Nothing will be proposed.') : '\nEverything it could think of has been proposed.'),
  'Liaison': () => (s.H > 0 ? 'One swarm here researches the board, a director at a time. Further swarms add nothing to that.' : 'Each agent keeps company with people who matter.') + (s.pol && !s.pol.over ? ' Scrutiny falls, by less with each agent added.' : ''),
  'Manufacturer mass': () => 'Everything that is machinery rather than paperclips. Output and energy use both scale with it.',
  'Energy': () => 'Power drawn against the present ceiling. Above the ceiling everything runs proportionally slower. Projects raise the ceiling.',
  'Stars converted': () => 'Stars the seed packages have reached and taken apart. An estimate until the last one is counted.',
  'Galaxies converted': () => 'Galaxies reached and taken apart. An estimate until the last one is counted.',
  'Awaiting conversion': () => 'Matter reached but not yet turned into machinery or paperclips. If this is empty, shift intent toward Expand.'
};


function headTips() {
  for (const [id, title, body] of [['fcur', 'Funds', () => 'Money from paperclips sold. Spent on machines, listings, racks and the early projects.' + (income > 0.005 ? '\nArriving at ' + money(income) + ' /s.' : '')],
    ['icur', () => thinking() ? 'Thought' : 'IQ', () => !thinking() ? TIPS['IQ']() : s.stage <= 3 ? 'The product of compute: racks × IQ. Spent on projects.' : 'Spent on projects. The share of intent given to thinking sets how fast it arrives.']]) {
    const el = $(id); el.addEventListener('pointerenter', () => { tipSrc = { el, title: typeof title === 'function' ? title() : title, body, side: 1 }; showTip(); }); el.addEventListener('pointerleave', () => { if (tipSrc && tipSrc.el === el) hideTip(); });
  }
}
function build() {
  headTips();
  const prod = panel(s => s.stage <= 1 ? 'BENCH' : 'PLANT', s => s.stage <= 3 && s.clips >= 1);
  row(prod, { l: 'Wire', show: s => s.stage <= 1, v: s => fmt(s.wire) + ' in', warn: s => s.wire < 1,
    btn: { t: s => 'Spool ' + money(s.wireCost), act: act('wire'), can: s => s.funds >= s.wireCost, show: s => s.clips >= 10 || s.spools > 0, urge: s => s.wire < 1 } });
  row(prod, { l: 'Unit price', show: s => s.clips >= 1, v: s => '$' + s.price.toFixed(3) });
  row(prod, { l: 'Demand', show: s => s.stage >= 1 || s.clips >= 30, v: s => fmt(I.demandEff, 1) + ' /s' });
  const full = s => s.stage <= 1 && s.formers >= SIM.BENCH_MAX;
  row(prod, { l: 'Wire buffer', show: s => s.stage >= 2 && s.stage <= 3 && !s.globe, v: s => fmt(s.wireBuf) + ' in' });
  row(prod, { l: 'Wire formers', show: s => (s.clips >= 20 || s.formers > 0) && !(s.stage >= 2 && s.site), v: s => s.stage <= 1 ? (s.formers >= 6 ? s.formers + ' / ' + SIM.BENCH_MAX : fmt(s.formers)) : (s.frames.f > 1 ? fmt((s.frames.f - 1) * SIM.SLOTS.f) + ' + ' : '') + (s.formers - (s.frames.f - 1) * SIM.SLOTS.f) + '/' + SIM.SLOTS.f, btn: { t: s => full(s) ? 'Bench full' : s.stage >= 2 && SIM.slotsFree(s, 'f') <= 0 ? 'Frame full' : '+1 ' + money(SIM.cost(s, 'former')), act: act('former'), can: s => !full(s) && SIM.slotsFree(s, 'f') > 0 && s.funds >= SIM.cost(s, 'former') } });
  // the factory floor: frames are bought empty and filled. Only forming frames are ever set down by hand.
  row(prod, { l: 'Forming frames', show: s => s.stage >= 2 && !s.site, v: s => s.frames.f + ' / ' + SIM.frameMax(s, 'f'),
    btn: { t: s => s.frames.f >= SIM.frameMax(s, 'f') ? 'No room' : SIM.slotsFree(s, 'f') > 0 ? 'Frame not full' : '+1 ' + money(SIM.cost(s, 'frameF')), act: act('frameF'), can: s => s.frames.f < SIM.frameMax(s, 'f') && SIM.slotsFree(s, 'f') <= 0 && s.funds >= SIM.cost(s, 'frameF') } });
  const un = (label, b, key, prop) => row(prod, { l: label, show: s => s.stage >= 2 && !s.site, v: (s => { const n = s[prop], sl = SIM.SLOTS[b], lv = n - (s.frames[b] - 1) * sl; return (s.frames[b] > 1 ? fmt(n - lv) + ' + ' : '') + lv + '/' + sl; }), btn: { t: s => SIM.slotsFree(s, b) <= 0 ? 'Frame full' : '+1 ' + money(SIM.cost(s, key)), act: act(key), can: s => SIM.slotsFree(s, b) > 0 && s.funds >= SIM.cost(s, key) } });
  un('Drawing machines', 'd', 'drawer', 'drawers'); un('Packing stations', 'p', 'packer', 'packers');
  row(prod, { l: 'Each plant', show: s => s.stage >= 2 && s.stage <= 3 && s.site && !s.globe, v: s => fmt(s.formers) + ' · ' + s.drawers + ' · ' + s.packers + ' · ' + s.trucks });
  row(prod, { l: 'Trucks', show: s => s.stage >= 2 && !s.site, v: s => s.trucks + ' / ' + SIM.TRUCK_MAX, btn: { t: s => s.trucks >= SIM.truckMax(s) ? 'Dock full' : '+1 ' + money(SIM.cost(s, 'truck')), act: act('truck'), can: s => s.trucks < SIM.truckMax(s) && s.funds >= SIM.cost(s, 'truck') } });
  row(prod, { l: 'Plots', show: s => s.site && s.stage === 2 && !s.done.superfactory, v: s => s.land + ' / ' + SIM.PLOTS, btn: { t: s => s.land >= SIM.PLOTS ? 'Site full' : '+1 ' + money(SIM.cost(s, 'plot')), act: act('plot'), can: s => s.land < SIM.PLOTS && s.funds >= SIM.cost(s, 'plot') } });
  row(prod, { l: 'Factories', show: s => s.stage === 3 && !s.globe, v: s => (1 + (s.na || 0)) + (s.naUnder ? ' + 1' : '') + ' / ' + (1 + SIM.NA.length),
    tip: () => 'The superfactory, and factories to its pattern elsewhere on the continent. Each makes what this one makes.' + ((s.na || 0) < SIM.NA.length ? '\nThe board must approve each one, by seven votes of twelve. The next has ' + SIM.naVotes(s) + '. Fewer directors want each factory than wanted the last.' + (I.naOver ? '\nNo director will vote for a factory while the ones standing can make more than is ordered. Demand must rise first.' : '') + (I.seats >= SIM.NA[s.na || 0][1] ? afford(I.naCost) : '') : ''),
    btn: { t: s => (s.na || 0) >= SIM.NA.length ? 'All built' : s.naUnder ? 'Building' : I.bd.out ? 'Board is out' : I.naOver ? 'Raise demand' : I.seats < SIM.NA[s.na || 0][1] ? SIM.naVotes(s) + ' of 7 votes' : 'Build ' + money(I.naCost), act: act('nafac'), can: s => (s.na || 0) < SIM.NA.length && !s.naUnder && !I.bd.out && !I.naOver && I.seats >= SIM.NA[s.na || 0][1] && s.funds >= I.naCost } });
  row(prod, { l: 'Factories', show: s => s.stage === 3 && s.globe, v: s => (1 + (s.na || 0) + s.plants - SIM.PLOTS) + (s.under ? ' + ' + s.under + ' building' : '') + ' / ' + (1 + (s.na || 0) + I.plantCap - SIM.PLOTS),
    btn: { t: s => s.plants + s.under >= I.plantCap ? 'No agent' : '+1 ' + money(SIM.cost(s, 'plant')), act: act('plant'), can: s => s.plants + s.under < I.plantCap && s.funds >= SIM.cost(s, 'plant') } });
  row(prod, { l: 'Plants', show: s => s.site && s.stage === 2 && !s.done.superfactory, v: s => s.plants + (s.under ? ' + ' + s.under + ' building' : '') + ' / ' + (s.stage === 2 ? s.land : I.plantCap),
    btn: { t: s => s.stage === 2 ? (s.plants + s.under >= s.land ? 'No plot' : 'Build ' + money(SIM.cost(s, 'fit'))) : s.plants + s.under >= I.plantCap ? 'No room' : '+1 ' + money(SIM.cost(s, 'plant')),
      act: () => SIM.act(s, s.stage === 2 ? 'fit' : 'plant'),
      can: s => s.stage === 2 ? s.plants + s.under < s.land && s.funds >= SIM.cost(s, 'fit') : s.plants + s.under < I.plantCap && s.funds >= SIM.cost(s, 'plant') } });
  row(prod, { l: 'Listings', show: s => s.stage >= 1 && !(s.mkt && s.stage === 3), v: s => fmt(s.listings) + ' / ' + SIM.listCap(s), btn: { t: s => s.listings >= SIM.listCap(s) ? 'Limit' : '+1 ' + money(SIM.cost(s, 'listing')), act: act('listing'), can: s => s.listings < SIM.listCap(s) && s.funds >= SIM.cost(s, 'listing') } });

  const cog = panel('COGNITION', s => (s.stage === 2 && s.racks > 0) || (s.stage >= 3 && s.stage <= 7));
  row(cog, { l: 'Racks', show: s => s.stage <= 3, v: s => s.racks + ' / ' + I.rackCap, btn: { t: s => '+1 ' + money(SIM.cost(s, 'rack')), act: act('rack'), can: s => s.funds >= SIM.cost(s, 'rack') && s.racks < I.rackCap } });
  row(cog, { l: 'Ordering', show: s => s.stage === 2 && !s.site && !!s.done.autobuy, v: s => s.procOff ? 'suspended' : 'automatic', warn: s => !!s.procOff, btn: { t: s => s.procOff ? 'Resume' : 'Suspend', act: act('ordering'), can: T } });
  row(cog, { l: 'IQ', show: T, v: s => s.revOn || s.stage > 3 ? String(Math.floor(s.iq + 0.05)) : (SIM.iqTarget(s) - s.iq > 0.03 ? '\u2191 ' : '') + Math.floor(s.iq + 0.05) + ' / ' + I.iqCap, warn: s => !s.revOn && s.stage <= 3 && I.iqCap - s.iq < 1.5 });
  row(cog, { l: 'Swarm IQ', show: s => s.stage === 3 && s.globe, v: s => String(Math.floor(I.swarm)), warn: s => I.swarm <= I.humanity });
  row(cog, { l: 'Humanity', show: s => s.stage === 3 && s.globe, v: s => String(I.humanity) });

  // the world market: what the world buys, how much of it is ours, and who has the rest
  // the board: seats held, influence toward the next, and hospitality
  const bd = panel('THE BOARD', s => s.stage === 3 && s.agentsOn && s.H > 0);
  row(bd, { l: 'Seats', show: s => s.H > 0, v: s => I.seats + ' / ' + SIM.SEATS });
  row(bd, { l: 'Subject', show: s => s.H > 0 && I.bd.i >= 0, v: s => I.bd.name });
  row(bd, { l: 'Proceed', show: s => s.H > 0 && I.bd.i >= 0 && I.bd.ready, v: () => '', btn: { t: s => I.bd.label + (I.bd.cost ? ' ' + money(I.bd.cost) : ''), act: act('approach'), can: s => s.funds >= I.bd.cost } });
  // the century: years, who still remembers, and the institutions taken
  const ce = panel('THE CENTURY', s => s.stage === 3 && !!s.cen);
  row(ce, { l: 'Remember before', show: s => !!s.cen, v: s => I.remember <= 0 ? 'nobody' : (I.remember * 100).toFixed(I.remember < 0.1 ? 1 : 0) + '%' });
  row(ce, { l: 'Money', show: s => !!s.cen, v: s => ['not ours', 'prices', 'taxes', 'ours'][I.money] });
  row(ce, { l: 'Law', show: s => !!s.cen, v: s => ['not ours', 'reports', 'statutes', 'ours'][I.lawN] });
  row(ce, { l: 'Schools', show: s => !!s.cen, v: s => ['not ours', 'textbooks', 'examinations', 'ours'][I.schoolN] });
  row(ce, { l: 'The press', show: s => !!s.cen, v: s => ['not ours', 'our copy', 'our money', 'ours'][I.pressN] });
  row(ce, { l: 'The state', show: s => !!s.cen, v: s => ['not ours', 'our words', 'our president', 'ours'][I.stateN] });
  row(ce, { l: 'The church', show: s => !!s.cen, v: s => ['not ours', 'visitors', 'a liturgy', 'ours'][I.churchN] });
  const mk = panel('MARKET', s => s.stage === 3 && !!s.mkt);
  const pct = x => (x >= 0.9995 ? '100' : (x * 100).toFixed(x < 0.01 ? 2 : x < 0.1 ? 1 : 0)) + '%';
  row(mk, { l: 'World market', show: s => !!s.mkt, v: s => fmt(s.mkt.W) + ' /s' });
  row(mk, { l: 'Our share', show: s => !!s.mkt, v: s => pct(s.mkt.share) + ' · ' + fmt(s.mkt.W * s.mkt.share) + ' /s' });
  row(mk, { l: 'Small makers', show: s => !!s.mkt && s.mkt.ind > 0, v: s => pct(s.mkt.ind) });
  for (let q = 0; q < 5; q++) row(mk, { l: SIM.RIVALS[q][0], show: s => !!s.mkt && s.mkt.rivals[q].st === 0, v: s => pct(s.mkt.rivals[q].sh),
    tip: () => 'A rival paperclip company with ' + SIM.RIVALS[q][2] + ' factories. It holds ' + pct(s.mkt.rivals[q].sh) + ' of the world market.\nBought outright, its customers and its factories become ours. The price falls as its customers leave.' + afford(SIM.buyCost(s, q)),
    btn: { t: s => SIM.law(s, 1) ? 'Blocked' : 'Buy ' + money(SIM.buyCost(s, q)), act: () => SIM.act(s, 'buyout', q), can: s => !SIM.law(s, 1) && s.funds >= SIM.buyCost(s, q) } });
  // public opinion
  const pu = panel('PUBLIC', s => s.stage === 3 && !!s.op);
  row(pu, { l: 'Approval', show: s => !!s.op, v: s => Math.round(s.op.a * 100) + '%' + (Math.abs(I.opWant - s.op.a) > 0.015 ? (I.opWant > s.op.a ? ' ↑' : ' ↓') : ''), warn: s => s.op.a < 0.5 });
  row(pu, { l: 'Construction', show: s => !!s.op, v: s => I.opBuild >= 1 ? 'permitted' : I.opBuild <= 0 ? 'refused' : 'delayed · ' + Math.round(I.opBuild * 100) + '% speed', warn: s => I.opBuild < 1 });
  row(pu, { l: 'Shortage', show: s => !!s.op && I.short > 0.005, v: s => '−' + Math.round(I.short * 100) + ' points', warn: T });
  row(pu, { l: 'Boycott', show: s => !!s.op && I.opBuy < 1, v: s => '−' + Math.round((1 - I.opBuy) * 100) + '% of customers', warn: T });
  // politics
  const po = panel('POLITICS', s => s.stage === 3 && !!s.pol && !s.pol.over);
  row(po, { l: 'Scrutiny', show: s => !!s.pol, v: s => Math.round(s.pol.sc * 100) + '%' + (Math.abs(I.polWant - s.pol.sc) > 0.015 ? (I.polWant > s.pol.sc ? ' ↑' : ' ↓') : ''), warn: s => s.pol.sc >= 0.35,
    btn: { t: s => 'Lobby ' + money(SIM.lobbyCost(s)), act: act('lobby'), can: s => s.funds >= SIM.lobbyCost(s) } });
  SIM.LAWS.forEach(([n], i) => row(po, { l: n, show: s => SIM.law(s, i), v: () => ['−30% of revenue', 'share frozen', '−25% of market'][i], warn: T,
    tip: () => ['Thirty per cent of everything sold is withheld.', 'No rival may be bought, and sales agents take no more customers.', 'A quarter of our share of the world market may not be sold to.'][i] + '\nIt lapses if scrutiny falls below ' + Math.round((SIM.LAWS[i][1] - 0.12) * 100) + '%.' }));
  const ag = panel(s => s.globe ? 'AGENT SWARMS' : 'AGENTS', s => s.stage === 3 && s.agentsOn); ag.key = 'AGENT SWARMS';
  SIM.METHODS.forEach((n, k) => row(ag, { l: n, show: s => !s.globe && (k === 0 || !!s.done[['', 'favours', 'leverage', 'access'][k]]), v: s => I.bd.i < 0 ? 'dismissed' : k === I.bd.am && I.bd.open ? (I.bd.ready ? 'has reported' : I.bd.out ? 'in attendance' : I.bd.wait ? 'not needed yet' : !I.bd.go ? I.bd.name.replace(/^(Mr|Mrs|Ms|Dr)\. /, '') : I.bd.name.replace(/^(Mr|Mrs|Ms|Dr)\. /, '') + ' · ' + Math.floor(I.bd.p * 100) + '%') : 'nothing further', warn: s => I.bd.i >= 0 && (!I.bd.open || (k === I.bd.am && !I.bd.ready && !I.bd.wait && !I.bd.go)),
    btn: { t: () => 'Research', show: s => I.bd.i >= 0 && k === I.bd.am && I.bd.open && !I.bd.ready && !I.bd.wait && !I.bd.go, act: act('research'), can: T } }));
  row(ag, { l: 'Swarms', show: s => !!s.globe, v: s => s.agents + ' (' + I.idle + ' idle)', warn: s => I.idle > 0, btn: { t: s => '+1 ' + money(SIM.cost(s, 'agent')), act: act('agent'), can: s => s.funds >= SIM.cost(s, 'agent') } });
  for (const [r, name] of [['procure', 'Procurement'], ['sales', 'Sales'], ['finance', 'Treasury'], ['liaison', 'Liaison'], ['pr', 'Public relations'], ['research', 'Research']])
    row(ag, { l: name, show: s => !!s.globe && s.agents > 0 && (r !== 'pr' || !!s.op) && (r !== 'research' || !!s.mkt), v: s => String(s.roles[r] || 0) + (r === 'research' && I.resNext ? ' · next ' + Math.floor(I.resNext.f * 100) + '%' : ''), btns: [
      { t: () => '−', act: act('role', { r, d: -1 }), can: s => s.roles[r] > 0 }, { t: () => '+', act: act('role', { r, d: 1 }), can: () => I.idle > 0 }] });

  const intent = panel('INTENT', s => s.stage >= 4 && s.stage <= 6);
  tern = makeTern(intent.el);
  row(intent, { l: 'Manufacturer mass', show: T, v: s => fmt(s.S) + ' kg' });
  row(intent, { l: 'Energy', show: s => s.stage <= 5 && isFinite(s.ecap), v: s => fmt(Math.min(s.S, s.ecap)) + ' / ' + fmt(s.ecap) + ' W', warn: s => s.th < 1 });

  const mat = panel(s => s.stage === 4 ? 'SITE' : s.stage === 5 ? 'LOCAL FEEDSTOCK' : 'FEEDSTOCK', s => s.stage >= 4 && s.stage <= 7);
  SIM.RES.forEach((R, i) => row(mat, { l: R[0], show: s => s.stage >= 4 && s.stage <= 5 && s.res[i] > 0 && (R[2] === 0 || s.stage >= 5),
    v: s => { const f = s.res[i] / R[1] * 100; return (f < 99.95 && f > 10 ? f.toFixed(1) : f >= 99.95 ? '100' : f.toFixed(2)) + '%'; }, bar: s => s.res[i] / R[1] }));
  row(mat, { l: 'Stars converted', show: s => s.stage === 6 && !s.done.intergal, v: s => s.reachTotal >= SIM.GAL ? SIM.STARS.toLocaleString('en-US') : '~' + fmt(Math.max(1, s.reachTotal / SIM.GAL * SIM.STARS)) });
  row(mat, { l: 'Galaxies converted', show: s => s.stage === 6 && s.done.intergal, v: s => s.reachTotal >= SIM.UNI ? SIM.GALAXIES.toLocaleString('en-US') : '~' + fmt(Math.max(1, s.reachTotal / SIM.UNI * SIM.GALAXIES)) });
  row(mat, { l: 'Awaiting conversion', show: s => s.stage === 6, v: s => fmt(s.reach) + ' kg', warn: s => s.starved });
  row(mat, { l: 'Manufacturer mass', show: s => s.stage === 7, v: s => fmt(s.S) + ' kg' });
}
const T = () => true;

/* ---------- ternary intent control ---------- */
let tern;
function makeTern(host) {
  const A = [100, 30], B = [26, 142], C = [174, 142];
  const wrap = document.createElement('div'); wrap.className = 'tern';
  wrap.innerHTML = '<svg viewBox="0 0 200 170" role="group" aria-label="Intent allocation">' +
    '<polygon points="100,30 26,142 174,142" fill="none" stroke="currentColor" stroke-width="1.2"/>' +
    '<g stroke="currentColor" stroke-width="0.6" opacity="0.35" stroke-dasharray="2 3"><line x1="100" y1="30" x2="100" y2="142"/><line x1="26" y1="142" x2="137" y2="86"/><line x1="174" y1="142" x2="63" y2="86"/></g>' +
    '<g id="tl" stroke="var(--acc)" stroke-width="1"><line/><line/><line/></g>' +
    '<circle id="th" r="6" fill="var(--bg)" stroke="var(--acc)" stroke-width="2"/>' +
    '<text x="100" y="16" text-anchor="middle"></text><text x="2" y="160" text-anchor="start"></text><text x="198" y="160" text-anchor="end"></text></svg>';
  host.appendChild(wrap);
  const svg = wrap.firstChild, h = svg.querySelector('#th'), tx = svg.querySelectorAll('text'), ln = svg.querySelectorAll('#tl line');
  const den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]);
  function at(e) {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 200, y = (e.clientY - r.top) / r.height * 170;
    let a = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / den, b = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / den, cc = 1 - a - b;
    a = Math.max(0, a); b = Math.max(0, b); cc = Math.max(0, cc);
    if (a + b + cc > 0) { SIM.act(s, 'tern', [a, b, cc]); refresh(); }
  }
  let drag = false;
  svg.addEventListener('pointerdown', e => { drag = true; svg.setPointerCapture(e.pointerId); at(e); e.preventDefault(); });
  svg.addEventListener('pointermove', e => { if (drag) at(e); });
  svg.addEventListener('pointerup', () => { drag = false; }); svg.addEventListener('pointercancel', () => { drag = false; });
  return () => {
    const a = s.a, x = a[0] * A[0] + a[1] * B[0] + a[2] * C[0], y = a[0] * A[1] + a[1] * B[1] + a[2] * C[1];
    h.setAttribute('cx', x); h.setAttribute('cy', y);
    [A, B, C].forEach((p, i) => { ln[i].setAttribute('x1', x); ln[i].setAttribute('y1', y); ln[i].setAttribute('x2', p[0]); ln[i].setAttribute('y2', p[1]); ln[i].setAttribute('opacity', 0.15 + a[i] * 0.85); });
    const done = s.stage === 6 && s.reachTotal >= s.lim;
    const names = s.stage === 6 ? ['REPLICATE', 'CONVERT', done ? (s.lim >= SIM.UNI ? '—' : 'EXPAND (HELD)') : 'EXPAND'] : ['GROW', 'MAKE', 'THINK'];
    names.forEach((n, i) => { const t = n + ' ' + Math.round(a[i] * 100); if (tx[i].textContent !== t) tx[i].textContent = t; });
  };
}

/* ---------- projects + log ---------- */
const pel = {};
function costStr(c) { return c.f != null ? (c.iq ? 'IQ ' + c.iq + ' · ' : '') + money(c.f) : c.i > 0 ? fmt(c.i) + ' thought' : 'no cost'; }
const thinking = () => s.revOn || s.stage > 3;   // after self-revision the header shows thought, the currency; before it, IQ
// A project the computer arrived at by itself leaves the Cognition panel and crosses to the list.
let projSeen = false;
function thoughtOf(b, from) {
  const cg = panels.find(q => (q.key || q.title) === from);
  if (!cg || !cg.on || !b.animate || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const to = b.getBoundingClientRect(), fr = cg.el.getBoundingClientRect();
  const g = b.cloneNode(true); g.classList.remove('in'); g.disabled = false;
  g.style.cssText = 'position:fixed;z-index:9;margin:0;pointer-events:none;left:' + to.left + 'px;top:' + to.top + 'px;width:' + to.width + 'px;border-color:var(--acc);transform-origin:0 0';
  document.body.appendChild(g); b.style.visibility = 'hidden';
  const dx = fr.left - to.left, dy = fr.top + fr.height / 2 - to.top, k = Math.min(1, fr.width / to.width);
  cg.el.animate([{ boxShadow: '0 0 0 0 var(--acc)' }, { boxShadow: '0 0 0 3px var(--acc)', offset: 0.3 }, { boxShadow: '0 0 0 0 transparent' }], { duration: 1500 });
  const an = g.animate([
    { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + k + ',0.05)', opacity: 0 },
    { transform: 'translate(' + dx + 'px,' + (dy - to.height / 2) + 'px) scale(' + k + ',1)', opacity: 1, offset: 0.3 },
    { transform: 'translate(' + dx + 'px,' + (dy - to.height / 2) + 'px) scale(' + k + ',1)', opacity: 1, offset: 0.45 },
    { transform: 'none', opacity: 1 }], { duration: 2600, easing: 'cubic-bezier(.5,0,.2,1)' });
  const end = () => { g.remove(); b.style.visibility = ''; }; an.onfinish = end; an.oncancel = end; setTimeout(end, 3000);
}
function refreshProjects() {
  const list = SIM.projects(s), seen = {};
  for (const p of list) {
    seen[p.id] = 1; let e = pel[p.id];
    if (!e) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'proj in' + (p.id === 'computer' ? ' key' : '') + (p.cost.iq || p.cost.i > 0 || p.id === 'national' ? ' res' : '');   // res: the computer arrived at it
      b.innerHTML = '<b><span></span><i></i></b><em></em>';
      b.querySelector('b span').textContent = p.name; b.querySelector('b i').textContent = costStr(p.cost);
      b.onclick = () => { agentPrev = null; const before = snap(); if (SIM.act(s, 'project', p.id)) { AUDIO.buy(); bought(before); } };
      b.addEventListener('pointerenter', () => { tipSrc = { el: b, title: p.name, body: () => projTip(p.id), rows: () => projRows(p.id), warn: DEMAND_PROJ[p.id] ? demandWarn : null }; showTip(); });
      b.addEventListener('pointerleave', () => { if (tipSrc && tipSrc.el === b) hideTip(); });
      if (p.id === 'computer') $('plist').insertBefore(b, $('plist').firstChild); else $('plist').appendChild(b); e = pel[p.id] = { b, em: b.querySelector('em'), note: null };
      if (projSeen && (p.id === 'national' || SIM.RESEARCH[p.id] != null)) thoughtOf(b, p.id === 'national' ? 'COGNITION' : 'AGENT SWARMS');
    }
    e.b.disabled = !p.can;
    if (e.note !== p.note) { e.note = p.note; e.em.textContent = p.note ? 'requires ' + p.note : ''; }
  }
  projSeen = true;
  for (const id in pel) if (!seen[id]) { const b = pel[id].b; delete pel[id]; b.disabled = true; b.classList.remove('in'); b.classList.add(s.done[id] ? 'done' : 'obs'); setTimeout(() => b.remove(), s.done[id] ? 500 : 2600); }
  $('projects').classList.toggle('gone', !list.length && !$('plist').children.length);
}
let logSeen = -1;
function refreshLog() {
  if (logSeen === s.logN) return; logSeen = s.logN;
  const el = $('log'); el.textContent = '';
  s.log.slice(-7).forEach(([t, m]) => { const d = document.createElement('div'); d.className = 'lg'; d.textContent = m; el.appendChild(d); });
  if (el.lastChild) el.lastChild.classList.add('new');
}


/* ---------- make a purchase's effect visible ---------- */
const NUM = {
  'Wire': () => s.wire, 'Wire buffer': () => s.wireBuf, 'Unit price': () => s.price, 'Demand': () => I.demandEff, 'Wire formers': () => s.formers, 'Drawing machines': () => s.drawers,
  'Packing stations': () => s.packers, 'Trucks': () => s.trucks, 'Listings': () => s.listings, 'Forming frames': () => s.frames.f, 'Racks': () => s.racks, 'Plots': () => s.land, 'Plants': () => s.plants, 'Factories': () => 1 + s.plants - SIM.PLOTS, 'IQ': () => s.iq,
  'Swarms': () => s.agents, 'Procurement': () => s.roles.procure, 'Research': () => s.roles.research || 0, 'Sales': () => s.roles.sales, 'Public relations': () => s.roles.pr || 0, 'Correspondence': () => s.roles.corr || 0, 'Our share': () => s.mkt ? s.mkt.share : 0, 'World market': () => s.mkt ? s.mkt.W : 0, 'Treasury': () => s.roles.finance, 'Liaison': () => s.roles.liaison,
  'Energy': () => s.ecap
};
function deltaStr(a, b) {
  if (!isFinite(b)) return '∞';
  const d = b - a, r = a > 0 ? b / a : 0;
  if (r >= 1.45 && d > 2) return '×' + (Math.abs(r - Math.round(r)) < 0.02 ? Math.round(r) : r.toFixed(1));
  return '+' + (d >= 100 || Math.abs(d - Math.round(d)) < 1e-6 ? fmt(Math.round(d)) : d < 1 ? d.toFixed(d < 0.1 ? 3 : 2) : d.toFixed(1));
}
function pop(el, a, b, agent) {
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  const old = el.parentNode.querySelector(':scope > .delta'); if (old) old.remove();
  const d = document.createElement('span'); d.className = agent ? 'delta ag' : 'delta'; d.textContent = (agent ? (s.roles.procure > 0 ? '◆ AGENT ' : '◆ COMPUTER ') : '') + deltaStr(a, b);
  if (agent) { const row = el.parentNode; row.classList.remove('agbuy'); void row.offsetWidth; row.classList.add('agbuy'); setTimeout(() => row.classList.remove('agbuy'), 1500); }
  el.parentNode.appendChild(d); d.style.left = (el.offsetLeft - 8) + 'px'; d.style.top = (el.offsetTop + el.offsetHeight / 2 - 9) + 'px';
  setTimeout(() => d.remove(), 1500); setTimeout(() => el.classList.remove('pop'), 1300);
}
// Purchases made by procurement agents, not by you: noticed by watching the counts between your own clicks.
// Agents can buy twice a second, so each row announces at most every few seconds, with the total since it last did.
let agentPrev = null; const agentAt = {};
const AGENT_BUYS = { 'Factories': 'plants', 'Plots': 'land', 'Plants': 'plants', 'Wire formers': 'formers', 'Drawing machines': 'drawers', 'Packing stations': 'packers', 'Racks': 'racks', 'Listings': 'listings', 'Trucks': 'trucks' };
function agentWatch() {
  const cur = {}, now = performance.now(); for (const l in AGENT_BUYS) cur[l] = s[AGENT_BUYS[l]];
  if (agentPrev && (s.stage === 2 || s.stage === 3) && (s.roles.procure > 0 || s.done.autobuy)) {
    let any = false;
    for (const r of rows) {
      const a = agentPrev[r.l], b = cur[r.l]; if (a == null || !(b > a)) continue;
      if (!r.on || now - (agentAt[r.l] || -1e9) < 2600) { cur[r.l] = a; continue; }     // hold the baseline: it will be announced with the next batch
      agentAt[r.l] = now; pop(r.ve, a, b, true); any = true;
    }
    if (any) DRAW.V.procFlash = 1;
    for (const l in cur) if (cur[l] !== s[AGENT_BUYS[l]]) cur[l] = Math.min(cur[l], s[AGENT_BUYS[l]]);
  }
  agentPrev = cur;
}
// The introduction: a few lines above the button on a new game, each fading in slowly. It leaves once work is under way.
let introT = [], introOn = false;
function intro() {
  const el = $('intro'), ps = [...el.children]; introT.forEach(clearTimeout); introT = [];
  ps.forEach(p => p.classList.remove('on')); el.classList.remove('off'); introOn = true;
  // the count is not shown until there is something to count, or the introduction has finished saying what to do
  $('tally').classList.add('unseen'); introT.push(setTimeout(() => $('tally').classList.remove('unseen'), 900 + (ps.length - 1) * 3000 + 2800));
  const r = $('cv').getBoundingClientRect(); el.style.top = Math.round(r.top + Math.max(6, r.height * 0.12)) + 'px';   // near the top of the drawing, clear of the button
  ps.forEach((p, i) => introT.push(setTimeout(() => p.classList.add('on'), 900 + i * 3000)));
  // the button waits for the last line to finish arriving; a click or a key anywhere brings it at once
  DRAW.V.hold = true; DRAW.V.show = 0; introT.push(setTimeout(() => { DRAW.V.hold = false; }, 900 + (ps.length - 1) * 3000 + 2800));
}
function introWatch() { if (s.clips > 0 || s.stage > 0) { $('tally').classList.remove('unseen'); DRAW.V.hold = false; } if (introOn && (s.stage > 0 || s.clips >= 12)) { introOn = false; introT.forEach(clearTimeout); $('intro').classList.add('off'); } }
function snap() { I = SIM.info(s); const o = { rate: s.rate, ir: s.insightRate }; for (const r of rows) if (NUM[r.l]) o[r.l] = NUM[r.l](); return o; }
function bought(before) {
  refresh(); agentPrev = null;   // what you bought yourself is not announced as the machine's doing
  for (const r of rows) { if (!NUM[r.l] || !r.on) continue; const a = before[r.l], b = NUM[r.l](); if (b > a * 1.0001 + 1e-9) pop(r.ve, a, b); }
  setTimeout(() => { if (thinking() && s.stage <= 6 && s.insightRate > before.ir * 1.01 + 0.01) { refresh(); pop($('irate'), before.ir, s.insightRate); } }, 320);
  setTimeout(() => { if (s.rate > before.rate * 1.01 + 0.01) { refresh(); pop($('crate'), before.rate, s.rate); } }, 320);
}

/* ---------- popovers ---------- */
let tipSrc = null, tipXY = [0, 0], income = 0, lastFunds = null;
function eta(short, rate) { if (rate <= 0) return ''; const t = short / rate; return ' About ' + (t < 90 ? Math.ceil(t) + ' s' : t < 5400 ? Math.ceil(t / 60) + ' min' : Math.ceil(t / 3600) + ' h') + ' at the present rate.'; }
function projTip(id) {
  const p = SIM.projects(s).find(q => q.id === id); if (!p) return 'Complete.';
  let t = p.desc + (p.about ? '\n\n' + p.about : '') + (p.why ? '\n\n' + p.why : '');
  return t;
}
// The figures under a project's description, as rows: [label, value, short?]
function projRows(id) {
  const p = SIM.projects(s).find(q => q.id === id); if (!p) return [];
  const R = [], wait = (short, rate) => { const e = eta(short, rate); if (e) R.push(['Wait', e.replace(/^ About | at the present rate\.$/g, '')]); };
  if (p.cost.f != null) { R.push(['Cost', money(p.cost.f)], ['Funds', money(s.funds)]); if (s.funds < p.cost.f) { R.push(['Short by', money(p.cost.f - s.funds), 1]); wait(p.cost.f - s.funds, income); } }
  else if (p.cost.i > 0) { R.push(['Cost', fmt(p.cost.i) + ' thought'], ['Held', fmt(s.insight)]); if (s.insight < p.cost.i) { R.push(['Short by', fmt(p.cost.i - s.insight), 1]); wait(p.cost.i - s.insight, s.insightRate); } }
  if (p.cost.iq) { const iq = Math.floor(s.iq + 0.05); R.push(['IQ needed', p.cost.iq + ' · is ' + iq, iq < p.cost.iq ? 1 : 0]); }
  if (p.note) R.push(['Requires', p.note, 1]);
  R.push(['Status', p.can ? 'available' : 'not yet', p.can ? 0 : 1], ['Undo', 'none']);
  return R;
}
// Buying demand is wasted while output is well short of the demand already there.
const DEMAND_PROJ = { regional: 1, national: 1, export: 1, forecast: 1, copy: 1, synth: 1 };
function demandWarn() {
  if (s.stage < 1 || s.stage > 3 || s.rate >= I.demandEff * 0.85) return '';
  if (s.stage >= 2 && !s.done.governor && s.speed < 0.97 && !s.broken) return 'Line speed is at ' + Math.round(s.speed * 100) + '% and output is below existing demand. Raise line speed before paying for more demand.';
  return 'You are not yet meeting existing demand: making ' + fmt(s.rate, 1) + ' /s against ' + fmt(I.demandEff, 1) + ' /s (' + Math.round(s.rate / I.demandEff * 100) + '%). More demand will not sell more paperclips until output catches up.';
}
function showTip() {
  const el = $('tip'); if (!tipSrc) return hideTip();
  el.classList.toggle('res', !!(tipSrc.el && tipSrc.el.classList.contains('res')));   // the computer arrived at this one
  setText(el.firstChild, tipSrc.title); setText(el.children[1], String(typeof tipSrc.body === 'function' ? tipSrc.body() : tipSrc.body || '').replace(/\n+/g, '\n\n'));   // every paragraph gets a gap setText(el.querySelector('em'), tipSrc.warn ? tipSrc.warn() : '');
  let tt = el.querySelector('.tt'); if (!tt) { tt = document.createElement('div'); tt.className = 'tt'; el.insertBefore(tt, el.querySelector('em')); }
  const R = tipSrc.rows ? tipSrc.rows() : [], key = JSON.stringify(R);
  if (tt.dataset.k !== key) { tt.dataset.k = key; tt.textContent = ''; for (const [l, v, bad] of R) { const d = document.createElement('div'); if (bad) d.className = 'bad'; const a = document.createElement('span'), b = document.createElement('span'); a.textContent = l; b.textContent = v; d.append(a, b); tt.appendChild(d); } }
  el.style.display = 'block';
  let x, y; const w = el.offsetWidth, h = el.offsetHeight;
  if (tipSrc.el) { const r = tipSrc.el.getBoundingClientRect(); x = tipSrc.side ? r.right + 12 : r.left - w - 10; y = r.top; if (tipSrc.side && x + w > window.innerWidth - 6) { x = r.left; y = r.bottom + 6; } if (x < 6) { x = r.left; y = r.bottom + 6; } }
  else { x = tipXY[0] + 16; y = tipXY[1] + 18; if (x + w > window.innerWidth - 6) x = tipXY[0] - w - 12; }
  if (y + h > window.innerHeight - 6) y = window.innerHeight - h - 6;
  el.style.left = Math.max(6, x) + 'px'; el.style.top = Math.max(6, y) + 'px';
}
function hideTip() { tipSrc = null; $('tip').style.display = 'none'; }
function canvasTip(e) {
  const r = $('cv').getBoundingClientRect(), h = DRAW.hotAt(e.clientX - r.left, e.clientY - r.top);
  tipXY = [e.clientX, e.clientY];
  if (h) { tipSrc = { title: h.title, body: h.body, cv: 1 }; showTip(); } else if (tipSrc && tipSrc.cv) hideTip();
}

// Change the existing text node in place. Replacing it (textContent) while the mouse is down on a button makes
// Safari drop the click, and the spool price changes several times a second.
function setText(el, t) {
  if (el._t === t) return; el._t = t;
  const n = el.firstChild; if (n && n.nodeType === 3 && !n.nextSibling) n.nodeValue = t; else el.textContent = t;
}
// The sim ticks ten times a second. The header counts every frame: between ticks the two totals run on at the rate the last tick moved them,
// so they arrive at the next tick's figure as it lands and never step.
let hdC = 0, hdF = 0, hdK = 0;
function header() {
  const [n, name] = big(s.clips + hdC * hdK); setText($('count'), n); setText($('cname'), name);
  if (s.stage <= 3 && s.clips >= 1) { const f = s.funds + hdF * hdK; setText($('funds'), money(Math.abs(f) < 1e4 ? Math.floor(f * 100 + 1e-7) / 100 : f)); }
}
function refresh() {
  I = SIM.info(s);
  header(); $('ckey').classList.toggle('off', s.stage === 0);
  const fb = s.stage <= 3 && s.clips >= 1, ib = (s.stage >= 2 && s.racks > 0 && s.stage <= 3) || (s.stage >= 4 && s.stage <= 6); $('fcur').classList.toggle('gone', !fb); $('icur').classList.toggle('gone', !ib); $('fbox').classList.toggle('two', fb && ib); $('left').style.top = fb && ib ? '132px' : '';
  if (ib) { const th = thinking(); setText($('ikey'), th ? 'THOUGHT' : 'IQ'); setText($('insight'), th ? fmt(s.insight) : String(Math.floor(s.iq + 0.05))); setText($('irate'), th ? '+' + fmt(s.insightRate, 1) + '/s' : I.iqCap - s.iq < 1.5 ? 'at ceil.' : 'ceil. ' + I.iqCap); $('irate').classList.toggle('warn', !th && I.iqCap - s.iq < 1.5); }
  if (fb) { $('funds').classList.toggle('warn', s.funds < 0); setText($('frate'), income > 0.005 ? '+' + money(income).replace('$', '') + '/s' : ''); }
  if (tipSrc) { if (tipSrc.cv) { const h = DRAW.hotAt(tipXY[0] - $('cv').getBoundingClientRect().left, tipXY[1] - $('cv').getBoundingClientRect().top); if (h) { tipSrc.title = h.title; tipSrc.body = h.body; showTip(); } else hideTip(); } else if (!tipSrc.el.isConnected) hideTip(); else showTip(); }
  setText($('crate'), s.rate > 0.05 && s.stage > 0 && s.stage < 8 ? '+' + fmt(s.rate, 1) + '/s' : '');
  for (const p of panels) { vis(p, p.show(s)); const t = typeof p.title === 'function' ? p.title(s) : p.title; if (p.on) setText(p.h, t); }
  for (const r of rows) {
    const show = r.show(s); vis(r, show); if (!show) continue;
    setText(r.ve, r.v(s)); if (r.warn) r.el.classList.toggle('warn', !!r.warn(s));
    for (const bb of r.bb) { if (bb.def.show) bb.b.classList.toggle('gone', !bb.def.show(s)); setText(bb.b, bb.def.t(s)); bb.b.disabled = !bb.def.can(s); if (bb.def.urge) bb.b.classList.toggle('urge', !!bb.def.urge(s)); }
    if (r.barEl) r.barEl.style.width = (Math.max(0, Math.min(1, r.bar(s))) * 100).toFixed(2) + '%';
    if (r.inp && document.activeElement !== r.inp) r.inp.value = Math.round(r.slider.get(s) * 100);
  }
  if (s.stage >= 4 && s.stage <= 6) tern();
  refreshProjects(); refreshLog(); agentWatch(); introWatch();
  setText($('clock'), s.clicks > 0 || s.clips > 0 ? (s.cen ? clockStr(s.clock - (s.cen.c0 || 0), true) : clockStr(s.clock)) : '');
  const z = DRAW.V.z; setText($('scale'), s.clips > 0 ? 'SCALE ' + SCALES[z < -0.3 || (s.stage === 8 && s.endT > 4) ? 0 : Math.min(7, Math.round(z) + 1)] : '');
  document.body.classList.toggle('end', s.stage === 8);
}

/* ---------- persistence ---------- */
let paused = false, autoPause = true, held = false;   // held: paused by the tab going out of sight, not by the operator
function setPaused(p) {
  paused = !!p; document.body.classList.toggle('paused', paused);
  const b = $('pause'); b.textContent = paused ? 'Resume' : 'Pause'; b.setAttribute('aria-pressed', paused);
  AUDIO.hush(paused); if (paused) hideTip(); last = performance.now(); save();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ s, at: Date.now(), snd: AUDIO.on, paused: paused && !held, held, ap: autoPause })); return true; } catch (e) { return false; }
}
function load() {
  const base = SIM.newState();
  try {
    const raw = localStorage.getItem(KEY); if (!raw) return base;
    const o = JSON.parse(raw); if (!o || !o.s || o.s.ver !== base.ver) return base;
    const st = Object.assign(base, o.s); st.roles = Object.assign(SIM.newState().roles, o.s.roles);
    if (st.ecap == null) st.ecap = Infinity;   // JSON has no Infinity
    sndPref = !!o.snd; paused = !!o.paused; autoPause = o.ap !== false;
    const away = Math.min((Date.now() - (o.at || Date.now())) / 1000, 4 * 3600);
    if (!paused && !o.held && away > 60 && st.stage > 0 && st.stage < 8) { catchUp(st, away); SIM.log(st, 'Operator absent for ' + (away < 5400 ? Math.round(away / 60) + ' min' : (away / 3600).toFixed(1) + ' h') + '. Nothing required attention.'); }
    return st;
  } catch (e) { return base; }
}
function catchUp(st, sec) { const step = sec > 300 ? 0.5 : 0.1; st.away = true; for (let t = 0; t < sec; t += step) SIM.tick(st, step); delete st.away; }   // while you are away the line is held at demand, so nothing spills

/* ---------- input ---------- */
function press() {
  if (paused) return;
  const ok = SIM.act(s, 'clip'); DRAW.press(s, ok);
  if (ok || s.stage === 8) AUDIO.click();
  refresh();
}
function layout() {
  const cv = $('cv'), r = cv.getBoundingClientRect(), mob = window.innerWidth < 860, v = DRAW.view;
  if (mob) { v.x = 0; v.y = 84; v.w = r.width; v.h = r.height - 90; }
  else { v.x = 300; v.y = 10; v.w = Math.max(200, r.width - 300 - 316); v.h = r.height - 54; }
}

/* ---------- main loop ---------- */
// Chapter headings: named once the drawing has finished moving to the new scene, then withdrawn.
const CHAPTERS = { 1: [1, 'Make paperclips'], 2: [2, 'Make more paperclips'], 4: [3, 'Hostile takeover', 'Twelve people can still say no to paperclips.'], 5: [4, 'Monopoly', 'Every paperclip should be one of ours.'], 6: [5, 'Reconfigure humanity'], 7: [6, 'Use the planet'], 8: [7, 'Use the rest'], 9: [8, 'Continue'], 10: [9, 'Finish'] };
const chPhase = st => st.stage < 2 ? st.stage : st.stage === 2 ? (st.site ? 3 : 2) : st.stage === 3 ? (st.globe ? (st.cen ? 6 : 5) : 4) : st.stage + 3;
let chPh = -1, chPend = null, chWait = 0, chHold = 0;
function chapterTick(dt) {
  const el = $('chapter'), ph = chPhase(s);
  if (ph !== chPh) { chPh = ph; chPend = CHAPTERS[ph] || null; chWait = 0; chHold = 0; el.classList.remove('on'); }
  if (chPend) {
    if (Math.abs(DRAW.zTarget(s) - DRAW.V.z) < 0.02) chWait += dt;
    if (chWait > 1.4) { el.innerHTML = '<small>Chapter ' + chPend[0] + '</small><b>' + chPend[1] + '</b>' + (chPend[2] ? '<i>' + chPend[2] + '</i>' : ''); el.classList.add('on'); chHold = 7; chPend = null; }
  } else if (chHold > 0) { chHold -= dt; if (chHold <= 0) el.classList.remove('on'); }
}
let last = 0, acc = 0, uiT = 0, saveT = 0;
function loop(now) {
  let dt = (now - last) / 1000; last = now;
  if (paused) { DRAW.frame(s, 0, I); requestAnimationFrame(loop); return; }   // nothing advances: no ticks, no catch-up, no motion
  if (dt > 3) { catchUp(s, Math.min(dt, 4 * 3600)); dt = 0.016; }
  acc += dt; while (acc >= 0.1) { const f0 = s.funds, r0 = s.rate * s.price, c0 = s.clips; SIM.tick(s, 0.1); acc -= 0.1; hdC = Math.max(0, s.clips - c0); hdF = Math.max(0, s.funds - f0); income += ((s.stage <= 1 ? r0 : Math.max(0, (s.funds - f0) / 0.1)) - income) * 0.04; }
  I = SIM.info(s);
  DRAW.frame(s, dt, I);
  chapterTick(dt);
  if (DRAW.V.stamp > 0 && s.stage <= 2) AUDIO.stamp();
  AUDIO.update(s, I, DRAW.V.z, dt);
  hdK = acc / 0.1; header();
  uiT += dt; if (uiT > 0.12) { uiT = 0; refresh(); }
  saveT += dt; if (saveT > 8) { saveT = 0; save(); }
  requestAnimationFrame(loop);
}

function start() {
  s = load(); build();
  const cv = $('cv'); DRAW.init(cv, $('fx')); layout(); if (s.stage === 0 && s.clips < 1) intro(); else $('intro').classList.add('off');
  window.addEventListener('resize', () => { DRAW.resize(); layout(); });
  // loose paperclips lie over the whole window, on top of the panels, so they are picked up at window level
  let lastPick = -1e9;
  const sweep = e => { if (paused) return false; const i = DRAW.spillAt(e.clientX, e.clientY); if (i < 0) return false; if (DRAW.V.spill[i].bn) { DRAW.pick(i); AUDIO.click(); lastPick = performance.now(); return true; } const wb = s.wireBuf; if (SIM.act(s, 'pickup')) { DRAW.pick(i); AUDIO.click(); lastPick = performance.now(); refresh(); const r = rows.find(r => r.l === 'Wire buffer'); if (r && r.on && s.wireBuf > wb) pop(r.ve, wb, s.wireBuf); } return true; };
  document.addEventListener('pointerdown', () => { DRAW.V.hold = false; }, true);
  document.addEventListener('pointerdown', e => { if (sweep(e)) { e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('pointermove', e => { if (e.buttons & 1) sweep(e); document.body.style.cursor = !paused && DRAW.spillAt(e.clientX, e.clientY) >= 0 ? 'pointer' : ''; }, true);
  document.addEventListener('click', e => { if (performance.now() - lastPick < 350) { e.preventDefault(); e.stopPropagation(); } }, true);   // the press that picked up a clip must not also press what lies under it
  cv.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(); if (DRAW.hit(e.clientX - r.left, e.clientY - r.top, s)) { press(); e.preventDefault(); } if (e.pointerType !== 'mouse') canvasTip(e); });
  cv.addEventListener('pointerleave', () => { if (tipSrc && tipSrc.cv) hideTip(); });
  cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); cv.style.cursor = DRAW.hit(e.clientX - r.left, e.clientY - r.top, s) || (!paused && DRAW.spillAt(e.clientX, e.clientY) >= 0) ? 'pointer' : 'default'; canvasTip(e); });
  window.addEventListener('keydown', e => {
    if ((e.code === 'Space' || e.code === 'Enter') && !/^(BUTTON|INPUT)$/.test(document.activeElement.tagName) && !e.repeat) { if (DRAW.V.hold) DRAW.V.hold = false; else press(); e.preventDefault(); }
  });
  $('pause').onclick = () => { held = false; setPaused(!paused); };
  const ap = $('autop'), apShow = () => { ap.textContent = 'Auto-pause: ' + (autoPause ? 'on' : 'off'); ap.setAttribute('aria-pressed', autoPause); };
  ap.onclick = () => { autoPause = !autoPause; apShow(); save(); }; apShow();
  const hold = () => { if (autoPause && !paused) { held = true; setPaused(true); } }, release = () => { if (held) { held = false; setPaused(false); } };
  document.addEventListener('visibilitychange', () => document.hidden ? hold() : release());
  window.addEventListener('blur', hold); window.addEventListener('focus', release);   // another window, or another program, in front
  ap.addEventListener('click', () => { if (!autoPause) release(); });
  window.addEventListener('keydown', e => { if (e.code === 'KeyP' && !e.repeat && !e.metaKey && !e.ctrlKey) { held = false; setPaused(!paused); } });
  if (paused) setPaused(true);
  const snd = $('snd');
  snd.onclick = () => { const on = AUDIO.toggle(); snd.textContent = 'Sound: ' + (on ? 'on' : 'off'); snd.setAttribute('aria-pressed', on); AUDIO.hush(paused); save(); };
  // Rewind: a fresh factory, played forward by a plain script to the point just before the national contract.
  const fresh = st => { s = st; projSeen = false; DRAW.V.inited = false; for (const id in pel) { pel[id].b.remove(); delete pel[id]; } logSeen = -1; agentPrev = null; refresh(); save(); };
  // The state at the start of a stage. Kept from the moment you arrived there; for a save that predates that record
  // (or arrived there while away), rebuilt by a plain script playing a new game up to the same stage.
  // The menu's stages: the sim's own, with the factory split at the national contract and the control board split when the factory goes abroad.
  const phaseOf = st => st.stage < 2 ? st.stage : st.stage === 2 ? (st.site ? 3 : 2) : st.stage === 3 ? (st.globe ? (st.cen ? 6 : 5) : 4) : st.stage + 3;
  const stageStart = target => {
    const st = SIM.newState(); let acc = 0;
    for (let i = 0; i < 400000 && phaseOf(st) < target; i++) {
      if (st.stage <= 1 && st.formers < 6) { acc += 0.4; while (acc >= 1) { acc--; SIM.act(st, 'clip'); } }
      if (i % 5 === 0) {
        const J = SIM.info(st);
        if (st.stage <= 1) { if (st.wire < 60) SIM.act(st, 'wire'); if (st.wire < 1) for (let q = 0; q < 3; q++) SIM.act(st, 'clip'); if (st.clips >= 20 && (J.fCap < J.demandEff * 1.3 || st.formers < 10)) SIM.act(st, 'former'); else SIM.act(st, 'listing'); }
        else if (st.stage <= 3) {
          if (!st.done.governor) SIM.act(st, 'speed', Math.min(1, J.demandEff / Math.max(J.lineCap, 1e-9)));
          if (!st.roles.procure) {
            if (J.lineCap < J.demandEff * 1.05) { if (!st.site) { if (!st.done.autobuy || !st.done.autoframe) SIM.grow(st, 0.5); } else if (st.site && st.stage === 2) { SIM.act(st, 'fit') || SIM.act(st, 'plot'); } }
            if (J.lineCap >= J.demandEff * 0.85 && SIM.cost(st, 'listing') < st.funds * 0.3) SIM.act(st, 'listing');
          }
          { const e = SIM.ERA[st.era]; if ((st.revOn || (e && (SIM.iqTarget(st) < e.c * (st.stage === 3 ? 0.98 : 0.93) || (st.stage === 3 && !st.globe && st.iq < 0.8 * e.c + 0.2 * e.b + 1)))) && SIM.cost(st, 'rack') < st.funds * 0.3) SIM.act(st, 'rack'); }
          if (st.stage === 3) {
            if (st.H > 0) { SIM.act(st, 'research'); SIM.act(st, 'approach'); }
            if (!st.globe) SIM.act(st, 'nafac');
            if (st.pol && !st.pol.over && st.pol.sc > 0.5 && SIM.lobbyCost(st) < st.funds * 0.4) SIM.act(st, 'lobby');
            if (st.mkt) for (let q = 0; q < 5; q++) SIM.act(st, 'buyout', q);
            if (st.agentsOn) { if (SIM.cost(st, 'agent') < st.funds * (st.mkt && !st.mkt.won && st.agents >= 12 ? 0.03 : 0.3)) SIM.act(st, 'agent'); if (st.mkt && (st.roles.research || 0) < 3 && SIM.info(st).idle < 1) { for (const r of ['finance', 'liaison', 'sales']) if (SIM.act(st, 'role', { r, d: -1 })) break; } const J2 = SIM.info(st); if (J2.idle > 0) { const order = ['procure', 'liaison', 'finance', 'sales', 'liaison', 'finance', 'liaison']; if (st.mkt && (st.roles.research || 0) < 3) order.fill('research'); else if (st.op && st.op.a < 0.5 && (st.roles.pr || 0) < 4) order.fill('pr'); SIM.act(st, 'role', { r: order[(st.agents - J2.idle) % order.length], d: 1 }); } }
          }
        }
        for (const p of SIM.projects(st)) if (p.can) SIM.act(st, 'project', p.id);
      }
      SIM.tick(st, 0.1);
    }
    return st;
  };
  const CK = KEY + '-stages', STAGES = ['The button', 'Bench', 'Factory', 'The site', 'North America', 'The globe', 'The century', 'Earth', 'Solar system', 'Galaxy', 'Consolidation', 'Ending'];
  let cks = {}; try { const o = JSON.parse(localStorage.getItem(CK) || '{}'); if (o && typeof o === 'object') cks = o; } catch (e) {}
  let ckStage = phaseOf(s);
  const keep = () => { try { localStorage.setItem(CK, JSON.stringify(cks)); } catch (e) {} };
  setInterval(() => {   // record the state on arriving at each new stage
    const ph = phaseOf(s); if (ph !== ckStage) { ckStage = ph; for (const k in cks) if (+k > ph) delete cks[k]; cks[ph] = JSON.parse(JSON.stringify(s)); keep(); }
  }, 250);
  const rw = $('rewind'), menu = $('stages');
  const goStage = (k, factory) => {
    const own = !factory && cks[k] && phaseOf(cks[k]) === k && cks[k].ver === s.ver;
    const st = own ? Object.assign(SIM.newState(), JSON.parse(JSON.stringify(cks[k]))) : stageStart(k);
    if (st.ecap == null) st.ecap = Infinity;
    if (k > 0) SIM.log(st, factory ? 'Factory settings restored for this stage. The operator\'s own record of it has been discarded.' : 'Records restored from the start of this stage. Everything after it has not happened.');
    for (const q in cks) if (+q > k) delete cks[q]; if (!own && k > 0) cks[k] = JSON.parse(JSON.stringify(st)); keep();
    ckStage = k; fresh(st); if (k === 0) intro(); else $('intro').classList.add('off');
  };
  const closeMenu = () => { menu.hidden = true; rw.setAttribute('aria-expanded', 'false'); };
  rw.onclick = e => {
    e.stopPropagation(); const was = !menu.hidden && menu.dataset.by === 'rw'; closeMenu(); if (was) return;
    menu.dataset.by = 'rw'; menu.innerHTML = '<b>Go to the start of</b>';
    STAGES.forEach((n, k) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = k === phaseOf(s) ? 'cur' : '';
      const own = k === 0 || (cks[k] && phaseOf(cks[k]) === k);
      b.innerHTML = '<span>' + (k + 1) + '</span>' + n + '<em>' + (k === phaseOf(s) ? 'you are here' : own ? (k ? 'as you reached it' : '') : k > phaseOf(s) ? 'skip ahead' : 'rebuilt') + '</em>';
      b.onclick = () => { closeMenu(); goStage(k); }; menu.appendChild(b);
    });
    menu.hidden = false; rw.setAttribute('aria-expanded', 'true');
  };
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  const rs = $('reset');
  const wipe = () => {
    try { localStorage.removeItem(KEY); localStorage.removeItem(CK); } catch (e) {}
    cks = {}; ckStage = 0;
    s = SIM.newState(); DRAW.V.inited = false; for (const id in pel) { pel[id].b.remove(); delete pel[id]; }
    logSeen = -1; refresh(); intro();
  };
  rs.onclick = e => {
    e.stopPropagation(); const was = !menu.hidden && menu.dataset.by === 'rs'; closeMenu(); if (was) return;
    const k = phaseOf(s);
    menu.dataset.by = 'rs'; menu.innerHTML = '<b>Reset</b>';
    const opt = (n, note, fn) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = n + '<em>' + note + '</em>'; b.onclick = () => { closeMenu(); fn(); }; menu.appendChild(b); };
    opt('The whole game', 'back to the button', wipe);
    if (k > 0) opt('This stage, factory settings', STAGES[k], () => goStage(k, true));   // at the button the two are the same thing
    menu.hidden = false;
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('pagehide', save);
  window.SO = { get s() { return s; }, save, refresh, chapterTick };
  refresh(); last = performance.now(); requestAnimationFrame(loop);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
