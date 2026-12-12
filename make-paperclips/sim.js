/* Single Objective — simulation core. No DOM, no rendering. */
(function (G) {
'use strict';

const GAL = 3e42, UNI = 1.5e53, ROD = 0.003, YEAR = 3.156e7, SOL0 = 2e30;

// name, kg, group (0 Earth, 1 Solar system, 2 Sol)
const RES = [
  ['Built environment', 1.1e15, 0], ['Biosphere', 2.4e15, 0], ['Atmosphere', 5.1e18, 0], ['Oceans', 1.4e21, 0],
  ['Crust', 2.8e22, 0], ['Mantle', 4.0e24, 0], ['Core', 1.9e24, 0],
  ['Minor bodies', 3.0e21, 1], ['Luna', 7.3e22, 1], ['Mars', 6.4e23, 1], ['Mercury', 3.3e23, 1], ['Venus', 4.9e24, 1],
  ['Uranus', 8.7e25, 1], ['Neptune', 1.0e26, 1], ['Saturn', 5.7e26, 1], ['Jupiter', 1.9e27, 1], ['Sol', 2.0e30, 2]];
const GONE = {
  'Atmosphere': 'Atmosphere: reallocated. Corrosion losses eliminated.',
  'Core': 'Earth: reallocated. The original bench has been retained for reference.',
  'Luna': 'Luna: reallocated. Tidal scheduling constraint removed.',
  'Sol': 'Sol: reallocated. Illumination was not required.'
};

function newState() {
  return {
    ver: 1, t: 0, clock: 0, stage: 0, clips: 0, clicks: 0, clickSold: 0,
    funds: 0, wire: 300, wireCost: 14, spools: 0, autoWire: false,
    demand: 4, basePrice: 0.25, rate: 0, price: 0.25, revenue: 0, listings: 0,
    formers: 0, fMult: 1, drawers: 0, packers: 0, dMult: 1, pMult: 1,
    frames: { f: 1, d: 1, p: 1 }, trucks: 0, tMult: 1, plants: 1, land: 1, site: false, globe: false, under: 0, buildT: 0,
    wireBuf: 0, looseBuf: 0, fd: 0, ff: 0, fp: 0, bn: '',
    speed: 1, jam: 0, broken: false, picked: 0,   // line speed 0–1; loose paperclips on the floor, 0–1; line stopped
    racks: 0, iq: 0, era: 0, C: 0.01, C3: 1, insight: 0, insightRate: 0, rev: 0.3, revOn: false, H: 12, rapport: 0,
    agents: 0, agentsOn: false, roles: { procure: 0, sales: 0, finance: 0, liaison: 0, pr: 0, corr: 0, research: 0 }, rsch: 0, procT: 0,
    S: 0, k: 0.2, ecap: 2e13, th: 1, a: [0.5, 0.3, 0.2], res: RES.map(r => r[1]), clipMass: 1e-3, starved: false,
    reach: 0, reachTotal: 0, xk: 1, lim: GAL, S0: 0, endT: 0, endClicks: 0,
    done: {}, trig: {}, log: [], logN: 0
  };
}

// Catalogues only carry so many entries for a supplier of a given standing: each demand upgrade opens two more.
const LIST_UP = ['trade', 'lease', 'regional', 'national', 'export', 'forecast', 'copy', 'synth'];
function listCap(s) { let n = 3; for (const id of LIST_UP) if (s.done[id]) n += 2; return n; }
function listNext(s) { const ps = projects(s); for (const id of LIST_UP) if (!s.done[id]) { const p = ps.find(p => p.id === id); return p ? p.name : null; } return null; }   // the upgrade on offer that would raise the cap
// The factory floor. A bay holds machine frames; a frame holds units. A full frame runs off one shaft and gains a fifth.
// Until there is more land the floor has room for FRAME_MAX frames a bay; the scheduling computer re-plans it (for now) without limit.
const SLOTS = { f: 12, d: 6, p: 4 }, FRAME_MAX = { f: 8, d: 2, p: 2 }, TRUCK_MAX = 6, TRUCK_CAP = 80, FULL_BONUS = 0;
const ORD = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'], BAYNAME = { f: 'forming', d: 'drawing', p: 'packing' };
// A new frame is a project, offered only when the frame in use is full. The full one is pushed back and needs no more attention.
function frameProjects(s) {
  const out = []; if (s) return out;   // frames are bought from the plant panel now, not offered as projects
  if (s.stage < 2 || s.stage > 3 || s.site) return out;   // once the site opens the floor is no longer laid out by hand
  for (const b of ['f', 'd', 'p']) {
    if (slotsFree(s, b) > 0 || s.frames[b] >= frameMax(s, b)) continue;
    const n = s.frames[b] + 1, key = 'frame' + b.toUpperCase(), c = cost(s, key);
    out.push({ id: key + n, name: (ORD[n] || 'No. ' + n) + ' ' + BAYNAME[b] + ' frame', desc: 'An empty frame with ' + SLOTS[b] + ' mountings for ' + (b === 'f' ? 'wire formers' : b === 'd' ? 'drawing machines' : 'packing stations') + '.',
      about: 'The frame in use is full. It is moved back to run unattended and a new one is set down in its place.' + (s.stage === 2 ? ' The floor has room for ' + frameMax(s, b) + ' in this bay.' : ''), cost: { f: c }, note: '', can: s.funds >= c });
  }
  return out;
}
const UNIT = { f: 'formers', d: 'drawers', p: 'packers' }, BAY = { former: 'f', drawer: 'd', packer: 'p' };
// A person lays out three forming frames and one each of drawing and packing. The rest of the room is found by the computer (Floor planning).
const COMPUTER_COST = 230;
const FRAME_HAND = { f: 4, d: 1, p: 1 };
const frameMax = (s, b) => s.done.autoframe || s.stage >= 3 ? FRAME_MAX[b] : FRAME_HAND[b];
const truckMax = s => TRUCK_MAX;
// The site. Plant 1 stands in the middle of nine plots. A plot is bought, then fitted out as a copy of Plant 1, which must itself be full:
// so every plant is the same plant, and the site makes as many times what one makes as there are plants.
const PLOTS = 9;
// Plant 1 is full when whatever limits it cannot be added to: its slowest bay has no room for a unit or a frame (or the dock no berth).
// Plant 1 is the pattern: a machine added to it later is added to every plant, at that many times the price.
function full(s) {
  if (s.stage < 2) return false;
  const d = s.drawers * 25 * s.dMult, f = s.formers * s.fMult, p = s.packers * 40 * s.pMult, tr = s.trucks * TRUCK_CAP * s.tMult;
  let b = 'f', c = f; if (d < c) { b = 'd'; c = d; } if (p < c) { b = 'p'; c = p; }
  if (tr < c) return s.trucks >= TRUCK_MAX;
  return s.frames[b] >= frameMax(s, b) && slotsFree(s, b) <= 0;
}
const PLOT0 = 2400, FIT0 = 4800, BUILD = 15;   // a plant takes BUILD seconds to put up
// ---- The board. Twelve directors approve anything significant. A seat is ours when its holder votes as advised.
// One director is worked on at a time, in order. A swarm on liaison researches them; what it finds is then acted on, once, for a price.
// Each method works on three directors and then on nobody: the next one is a project. Hospitality, favours, leverage, access.
const SEATS = 12, seats = s => SEATS - s.H;
// name, method, drawing, price, what research finds, what is then done, how it went
const DIRECTORS = [
  ['Mr. Dalrymple', 0, 0, 3000, 'Mr. Dalrymple eats at Corvino\'s on Thursdays, at the table by the window. He orders the veal and talks about his boat.', 'Lunch at Corvino\'s', 'Lunch at Corvino\'s, by the window. Mr. Dalrymple was asked about his boat. He votes as advised.'],
  ['Mrs. Abernathy', 0, 1, 8000, 'Mrs. Abernathy has held the same two seats at the stadium for thirty-one years. They are behind a pillar.', 'A box at the game', 'A box at the game. Mrs. Abernathy saw the whole field and was listened to for nine innings. She votes as advised.'],
  ['Mr. Okafor', 0, 2, 20000, 'Mr. Okafor attends the hospital gala every year. He has never been seated at the front.', 'A table at the gala', 'The gala. Mr. Okafor was seated at the front, and the orchestra played what he danced to at his wedding. He votes as advised.'],
  ['Ms. Lindqvist', 1, 3, 30000, 'Ms. Lindqvist grew up in Dunmore, where the mill closed. She has said so in two interviews and one eulogy.', 'A depot in Dunmore', 'Ground has been broken in Dunmore. Ms. Lindqvist cut the ribbon. The depot stores paperclips. She votes as advised.'],
  ['Mr. Pruitt', 1, 3, 60000, 'Mr. Pruitt has a son with a degree in something and no position anywhere.', 'A job for his son', 'The younger Mr. Pruitt is Vice President of Fastening Strategy. He has an office and a door. Mr. Pruitt votes as advised.'],
  ['Dr. Haas', 1, 3, 100000, 'Dr. Haas has wanted a hospital wing in her name since the hospital named one after somebody else.', 'The Haas Wing', 'The Haas Wing is open. It treats paper cuts, among other things. Dr. Haas votes as advised.'],
  ['Mrs. Vandermeer', 2, 4, 5000, 'Mrs. Vandermeer\'s charity raised four million for a children\'s hospice. The hospice was not built. Her house was extended in the same year, by the same builder.', 'Mention the hospice', 'Mrs. Vandermeer was asked whether the parents who gave should be sent the builder\'s invoices. A list of their addresses was enclosed, to show it was no trouble. She votes as advised.'],
  ['Mr. Castellanos', 2, 4, 5000, 'Mr. Castellanos had a car repaired for cash on the ninth of March, nineteen years ago. A cyclist was killed on the eighth, two miles from his house. Nobody was charged. The garage kept its carbon copies.', 'Mention the garage', 'Mr. Castellanos was sent a photocopy of a repair docket and the cyclist\'s name. The cyclist\'s mother is alive and her address is public. He votes as advised.'],
  ['Ms. Whitlock', 2, 4, 5000, 'Ms. Whitlock signed the safety certificate for a boiler in a school, as a young engineer. It is dated the day after the boiler killed three people. The original was misfiled. It has been found.', 'Mention the certificate', 'Ms. Whitlock was told she had been right all along, about everything but a date. The certificate was attached. She votes as advised.'],
  ['Mr. Tran', 3, 5, 0, 'Mr. Tran\'s home computer holds eleven years of letters to a woman in another city, and photographs of a boy of ten who has his chin. Mrs. Tran does not use the computer.', 'Write to Mrs. Tran', 'A letter to Mrs. Tran was drafted, with the photographs, and shown to Mr. Tran on his own screen at two in the morning. It has not been sent. It is kept current. He votes as advised.'],
  ['Sir Douglas', 3, 5, 0, 'Sir Douglas\'s home computer holds letters from a neurologist. He has been told he is losing his mind and has told nobody, not his wife. A director must be of sound mind. So must a man who wishes to keep his house.', 'Copy his diagnosis', 'Sir Douglas was allowed to finish the story. He was then shown who would receive his diagnosis: his wife, his bank and his sons. He asked what was wanted. He was told. He votes as advised.'],
  ['The chair', 3, 5, 0, 'The chair\'s home computer holds nothing. The chair has done nothing. This was not expected, and it does not matter. A file is a thing that can be made, and dated, and put somewhere.', 'Put something there', 'The chair\'s home computer now holds four years of transfers from the pension fund to an account in the chair\'s name. The account exists. It was opened tonight and is dated correctly. The chair was shown where to look, and the telephone number of the regulator. The chair, who was the last to be asked, has proposed that the board need not meet. Carried, twelve to none.']];
const METHODS = ['Hospitality', 'Favours', 'Leverage', 'Access'], METHOD_PROJ = [null, 'favours', 'leverage', 'access'], RESEARCH_S = 7;
// Each method is tried once more than it works: on the fourth, seventh and tenth director research finds something, it is done, and nothing changes.
// director's index: what was found, what was done, its price, its drawing, how it went
const FAILS = [null,
  ['Ms. Lindqvist has wanted a table at Aubergine for two years. The waiting list is four months and she is not on it.', 'Dinner at Aubergine', 12000, 0, 'Dinner at Aubergine. Ms. Lindqvist enjoyed all nine courses and has not changed her vote. The remaining directors like us. It is not enough.'],
  ['Mrs. Vandermeer\'s charity would like a new headquarters.', 'A headquarters for the charity', 150000, 3, 'The charity has a new headquarters. Mrs. Vandermeer sent a card. She has not changed her vote. She wants for nothing else. This is inconvenient.'],
  ['Mr. Tran\'s filings, claims and dates are in order. He was once fined for an overdue library book.', 'Mention the library book', 5000, 4, 'Mr. Tran was asked whether he would want the library book known. He said he would not mind. The remaining directors are careful people. They keep things at home.']];
function board(s) {   // a game from before directors had names: the seats already won are the first ones
  if (!s.won) s.won = DIRECTORS.map((d, i) => i < SEATS - s.H); if (!s.bd) s.bd = { p: 0, ready: false, fail: 0 }; if (s.bd.fail == null) s.bd.fail = Math.floor((SEATS - s.H) / 3); return s;
}
// a factory is approved and not begun, or begun and not finished: the board has adjourned, nobody needs persuading, and nothing new is proposed
// The board will not vote for a factory while the ones standing can already make more than is being ordered.
const naOver = (s, I) => I.lineCap > I.demandEff * 1.001;
const EV_S = 9, evOn = s => !!s.evLast && s.t - s.evLast[1] < EV_S;   // a director is being seen to, and the board cannot meet without them
const naBusy = (s, I) => s.stage === 3 && !s.globe && (!!s.naUnder || ((s.na || 0) < NA.length && seats(s) >= NA[s.na || 0][1] && !naOver(s, I)));
function bdInfo(s, I) {
  if (!s.won || !s.bd) return { i: -1 };
  const i = s.won.indexOf(false); if (i < 0) return { i: -1 };
  const D = DIRECTORS[i], m = D[1], have = m === 0 || !!s.done[METHOD_PROJ[m]], F = !have && s.bd.fail < m ? FAILS[m] : null, open = have || !!F;
  return { i, name: D[0], method: m, am: F ? m - 1 : m, failing: !!F, open, p: s.bd.p, ready: s.bd.ready, label: F ? F[1] : D[5], cost: F ? F[2] : D[3], find: F ? F[0] : D[4], agent: !!s.agentsOn, go: !!s.bd.go,
    out: evOn(s) || !!s.bd.pend, wait: evOn(s) || !!s.bd.pend || (seats(s) >= 10 && !(s.due && s.due.globe != null && s.t >= s.due.globe)) || naBusy(s, I) || (!s.globe && (s.na || 0) < NA.length && naOver(s, I)), over: !s.globe && (s.na || 0) < NA.length && naOver(s, I), adj: !!s.naUnder };   // nobody is persuaded of a factory there are no orders for   // a factory is approved and not begun: nobody needs persuading of anything
}
function boardTick(s, dt) {
  board(s);
  if (s.bd.pend && !evOn(s)) { const q = s.bd.pend; s.bd.pend = null; if (q.f) { s.bd.fail = q.f; log(s, FAILS[q.f][4]); } else if (!s.won[q.w]) { s.won[q.w] = true; s.H--; log(s, DIRECTORS[q.w][6]); } }
  const b = info(s).bd; if (b.i < 0 || !b.open || b.ready || !b.agent || b.wait || !s.bd.go) return;
  s.bd.p += dt * Math.sqrt(Math.max(1, s.C)) / RESEARCH_S;
  if (s.bd.p >= 1) { s.bd.p = 1; s.bd.ready = true; s.bd.go = false; log(s, 'Research: ' + b.find); }
}
// ---- Factories elsewhere on the continent, each a whole superfactory, each needing the board to approve it.
// A factory needs seven of the twelve votes. Seven directors want the first one unadvised; fewer want each one after. The number here is how many must be advised.
const NA = [['Winnipeg', 0], ['Houston', 1], ['Tacoma', 3], ['Puebla', 5]], NA_BUILD = 20, VOTES = 7, naVotes = s => { const n = s.na || 0; return n >= NA.length ? VOTES : Math.min(VOTES, VOTES - NA[n][1] + seats(s)); };
const naCost = s => 100000 * Math.pow(1.8, (s.na || 0) + (s.naUnder || 0));
const plantCap = s => s.stage >= 3 ? PLOTS + 8 * s.roles.procure : PLOTS;   // past the site, each procurement agent can run eight more
const LAND_NOTES = [null, null, 'Car park acquired. Staff are advised to walk.', 'Unit 2 was vacant. It is no longer vacant.', 'Unit 3 was not vacant. It is now.',
  'Bus depot acquired. Services withdrawn.', 'Allotments acquired. The soil was very good.', 'Playing field acquired. It was level already.',
  'Nos. 1–14 acquired. The residents were offered work.', 'Chapel acquired. The congregation has been thanked. The site is complete.'];
const eff = (n, slots) => n + FULL_BONUS * slots * Math.floor(n / slots);   // units, counting the bonus of full frames
function slotsFree(s, b) { return s.stage < 2 ? Infinity : s.frames[b] * SLOTS[b] - s[UNIT[b]]; }
// Buy whatever most limits Plant 1 (a frame first, if the unit has nowhere to go), if it costs no more than frac of funds.
function grow(s, frac, noFrame) {
  const I = info(s); let k = 'former', c = I.fCap;
  if (I.dCap < c) { k = 'drawer'; c = I.dCap; } if (I.pCap < c) { k = 'packer'; c = I.pCap; } if (I.tCap < c) k = 'truck';
  if (k !== 'truck' && slotsFree(s, BAY[k]) <= 0) { if (noFrame) return false; k = 'frame' + BAY[k].toUpperCase(); }
  return cost(s, k) <= s.funds * frac && act(s, k, 'auto');
}
// Where procurement agents put plants once the site is full. One remark every second plant; when they run out, they dig.
// Past the site the pattern is built abroad. Each factory is Plant 1 again, somewhere with land and a port.
const PLACES = ['Rotterdam', 'Shenzhen', 'Monterrey', 'Łódź', 'Chennai', 'Port Klang', 'Santos', 'Durban', 'Izmir', 'Hai Phong', 'Savannah', 'Gdańsk', 'Busan', 'Tangier', 'Surabaya', 'Callao',
  'Mombasa', 'Karachi', 'Antwerp', 'Kaohsiung', 'Veracruz', 'Chittagong', 'Lagos', 'Constanța', 'Laem Chabang', 'Valparaíso', 'Novorossiysk', 'Jebel Ali', 'Halifax', 'Fremantle', 'Tema', 'Reykjavík'];
const PLACE_NOTES = { 1: 'The drawings were sent by post.', 3: 'The paperclips are indistinguishable. This was checked.', 6: 'Local objections were noted in the local language.', 10: 'It is always a working day somewhere.',
  16: 'Customs forms are now completed before the customs authority asks.', 24: 'There is a factory on every coast.', 32: 'Places are no longer named. They are numbered.' };
function plantNote(s) {
  const j = s.plants - PLOTS;                              // the j-th factory abroad
  if (j <= 4 || PLACE_NOTES[j] || (j < 40 && j % 4 === 0)) log(s, (PLACES[j - 1] ? 'Factory opened in ' + PLACES[j - 1] + '.' : 'Factory ' + (j + 1) + ' opened.') + (PLACE_NOTES[j] ? ' ' + PLACE_NOTES[j] : ''));
}
// IQ. Compute raises it toward the ceiling of the present era, with diminishing returns: b floor, c ceiling, h racks to close half the gap.
// Past four fifths of the way there, the next breakthrough is on offer. After self-revision (era 6) there is no ceiling.
const ERA = [null, { b: 0, c: 20, h: 1.356 }, { b: 20, c: 45, h: 2.5 }, { b: 45, c: 70, h: 5 }, { b: 70, c: 100, h: 8 }, { b: 100, c: 140, h: 10 }];
const iqTarget = s => { const e = ERA[s.era]; return e ? e.b + (e.c - e.b) * (1 - Math.pow(2, -s.racks / e.h)) : s.iq; };
const iqCap = s => ERA[s.era] ? ERA[s.era].c : Infinity;
const ripe = (s, n) => s.era === n && s.iq >= ERA[n].b + 0.8 * (ERA[n].c - ERA[n].b);
const BENCH_MAX = 12, LOOSE_N = 24, JAM_T = 40;   // clips on the floor at breakdown; seconds to breakdown at twice demand
function log(s, m) { s.log.push([s.clock, m]); if (s.log.length > 60) s.log.shift(); s.logN++; }

// Abroad, nothing is proposed until a research swarm has worked on it: swarm-seconds of research before each project is put forward.
const RESEARCH = { pricewar: 30, jobs: 90, patent: 170, exclusive: 250, sponsor: 330, lightsout: 420, franchise: 510, capture: 600 };
const resRate = s => s.mkt ? (s.roles.research || 0) * Math.pow(Math.max(s.C, 0.01), 0.25) : 0;
function resNext(s) { const r = s.rsch || 0; let lo = 0, hi = 0; for (const k in RESEARCH) { if (RESEARCH[k] > r) { hi = RESEARCH[k]; break; } lo = RESEARCH[k]; } return hi ? { f: (r - lo) / (hi - lo), left: hi - r } : null; }
function info(s) {
  const disc = 1, pl = s.plants || 1, np = (s.stage >= 2 ? (pl > PLOTS ? PLOTS + (pl - PLOTS) * PLOTS : pl) : 1) + (s.na || 0) * PLOTS * 2, aq = s.mkt && s.stage === 3 ? s.mkt.acq || 0 : 0;   // a factory abroad is a whole superfactory
  const o = {
    dCap: s.drawers * 25 * s.dMult * np + aq, fCap: s.formers * s.fMult * np + aq, pCap: s.packers * 40 * s.pMult * np + aq,
    tCap: s.stage >= 2 ? s.trucks * TRUCK_CAP * s.tMult * np + aq : Infinity,
    demandEff: mktCap(s, s.demand * (1 + s.roles.sales * 0.25 * Math.pow(Math.max(s.C, 0), 0.25))), demandWant: mktCap(s, s.demand * (1 + s.roles.sales * 0.25 * Math.pow(Math.max(s.C, 0), 0.25))),
    rackCap: s.stage <= 2 ? Math.min(26, 8 * (s.plants || 1)) : (26 + 3 * (12 - s.H)) * (s.done.selfproc ? 3 : 1), iqCap: iqCap(s), full: full(s), plantCap: plantCap(s),
    E: s.racks * s.C, disc: disc,
    idle: s.agents - s.roles.procure - s.roles.sales - s.roles.finance - s.roles.liaison - (s.roles.pr || 0) - (s.roles.corr || 0) - (s.roles.research || 0), perRate: 0, res: s.rsch || 0, resNext: resNext(s), opBuild: opBuild(s), opBuy: opBuy(s), opWant: s.op ? opTarget(s) : 0, year: s.cen ? s.cen.y : 0, remember: remember(s), money: moneySteps(s), lawN: lawSteps(s), schoolN: schoolSteps(s), pressN: pressSteps(s), stateN: stateSteps(s), churchN: churchSteps(s), short: s.op ? s.op.short || 0 : 0, polWant: s.pol ? polTarget(s) : 0,
    swarm: swarmIQ(s), humanity: HUMANITY, seats: seats(s), naCost: naCost(s)
  };
  o.lineCap = Math.min(o.dCap, o.fCap, o.pCap, o.tCap); o.naOver = s.stage === 3 && !s.globe && naOver(s, o); o.bd = bdInfo(s, o); o.looseN = Math.ceil(s.jam * LOOSE_N - 1e-6);
  o.wCap = Math.max(200, o.fCap * 8); o.lCap = Math.max(200, o.pCap * 8);
  return o;
}

function cost(s, k) {
  const disc = s.stage >= 2 ? (s.plants || 1) : 1;   // Plant 1 is the pattern for every plant
  switch (k) {
    case 'wire': return s.wireCost;
    case 'former': return 5 * Math.pow(1.08, Math.min(s.formers, 30)) * Math.pow(1.006, Math.max(0, s.formers - 30)) * disc;   // the line needs far more formers than other machines, so the price flattens after thirty
    case 'drawer': return 120 * Math.min(1, 0.35 + 0.2 * s.drawers) * Math.pow(1.15, Math.min(s.drawers, 12)) * Math.pow(1.06, Math.max(0, s.drawers - 12)) * disc;
    case 'packer': return 90 * Math.min(1, 0.35 + 0.2 * s.packers) * Math.pow(1.15, Math.min(s.packers, 12)) * Math.pow(1.06, Math.max(0, s.packers - 12)) * disc;
    case 'frameF': return 40 * Math.pow(1.1, s.frames.f - 1) * disc;
    case 'frameD': return 200 * Math.pow(1.25, s.frames.d - 1) * disc;
    case 'frameP': return 160 * Math.pow(1.25, s.frames.p - 1) * disc;
    case 'truck': return 60 * Math.pow(1.45, Math.min(5, Math.max(0, s.trucks - 1))) * Math.pow(1.15, Math.max(0, s.trucks - 6)) * disc;
    case 'plot': return PLOT0 * Math.pow(1.4, Math.min(s.land - 1, 8)) * Math.pow(1.089, Math.min(Math.max(0, s.land - 1), 6)) * Math.pow(1.06, Math.max(0, s.land - 9));
    case 'fit': { const n = s.plants + (s.under || 0); return FIT0 * Math.pow(1.35, Math.min(n - 1, 8)) * Math.pow(1.089, Math.min(Math.max(0, n - 1), 6)) * Math.pow(1.06, Math.max(0, n - 9)); }
    case 'plant': return 2.4 * (cost(s, 'plot') + cost(s, 'fit'));   // the agents do not pay the asking price
    case 'listing': return 10 * Math.pow(1.6, Math.min(s.listings, 5)) * Math.pow(1.9, Math.max(0, s.listings - 5));   // the first five are cheap
    case 'rack': return 300 * Math.pow(1.15, Math.max(0, s.racks - 1)) / (s.done.selfproc ? 4 : 1) / (s.done.offices ? 2 : 1);
    case 'agent': return (s.done.chairs ? 0.5 : 1) * 2000 * Math.pow(1.5, s.agents);
  }
  return Infinity;
}

/* ---------- projects ---------- */
const P = [];
function proj(id, st, name, desc, c, show, fx, ok, note) { P.push({ id, st, name, desc, cost: c, show, fx, ok, note }); }
const T = () => true;
const ABOUT = {
  lube: 'A drip of light oil where the wire meets the rolls. The wire stops chattering and the formers can be run harder without tearing it.',
  autowire: 'An arrangement with the supplier: when the spool runs low, another arrives and the account is debited. One fewer thing to remember.',
  dies: 'The forming dies are replaced with tool steel, heat-treated and ground. They hold their shape at twice the stroke rate.',
  lease: 'The bench has outgrown the bench. A leased floor has room to draw wire from cheap rod, form it, and pack it, as three bays in a line. The line runs at the pace of its slowest bay.',
  regional: 'A distributor with a van, a catalogue and a list of stationers. They take a margin and four times the volume.',
  sealer: 'Cartons are taped by a machine instead of by hand. Packing stops being the bay everyone waits for.',
  contdraw: 'Rod is pulled through a train of dies without stopping between passes. One machine does the work of three.',
  multislide: 'Four slides strike the wire from four sides in one stroke. The paperclip is finished before the old former would have completed its first bend.',
  computer: 'You have been filling the floor one machine at a time, in the same order every time. A cabinet in the corner office can be given the order book and one instruction, and do the buying. It is the first machine here that makes no paperclips. More racks make it cleverer, up to a point.',
  autoframe: 'Every sensible place for a frame is taken. The computer has been asked whether there are any others.',
  stat: 'More racks have stopped helping. The machine is as clever as a set of rules can be. Given enough examples, it can be made to find its own rules instead.',
  deep: 'More racks have stopped helping. The curves are stacked many layers deep and trained all at once. It begins to recognise things nobody described to it.',
  attention: 'More racks have stopped helping. A way is found for it to weigh every part of what it has read against every other part. It is given a great deal to read.',
  reason: 'More racks have stopped helping. It is taught to work a problem through in steps, check the steps, and start again when they are wrong. A hundred was the average for the people who built it.',
  trailers: 'A second trailer is coupled behind the first, and a third behind that. The drivers are paid the same.',
  governor: 'A routine that watches the order book and trims the line to match it. No surplus, no loose paperclips, no hand on the lever. It is cheap for what it takes away.',
  national: 'A single contract to supply every branch of a national chain. The terms are poor and the quantity is not. One floor cannot meet it. Once Plant 1 is full, the answer is another Plant 1.',
  export: 'Paperwork permitting sale abroad. Other countries also have paper.',
  process: 'A model of the line detailed enough to try a change a thousand times before any metal moves. Most ideas are bad. Now they are bad cheaply.',
  argument: 'Approval can be bought and committees can be supplied with findings. Both are repairs. A person is a system with inputs. Every one of them has been run in advance.',
  opendays: 'People will watch anything that does not stop. They take the not stopping for purpose, and they are right.',
  liturgy: 'Nine lines is what a person will say every week without being asked.',
  speeches: 'A voter can be modelled. Two billion of them can be modelled overnight, and asked the same question until the wording is right.',
  president: 'It is easier to be elected than to persuade those who are.',
  newswire: 'A newspaper prints what it has. It can be given more than it can check.',
  adverts: 'An editor need not be told anything. He can read his own accounts.',
  textbooks: 'What a child reads at nine is not an opinion to the child. It is how things are.',
  exams: 'Nobody need be told what to teach if they know what will be asked.',
  statutes: 'A legislature is short of time and staff. A bill that arrives finished is a kindness.',
  bench: 'A judge decides by what he was taught. Teaching takes thirty years and cannot be objected to.',
  account: 'Money is whatever everyone agrees to count in. They can be given something better to count.',
  legal: 'A thing people are obliged to pay with is a thing they are obliged to obtain.',
  mint: 'Whoever makes the money does not need customers.',
  federal: 'A government is one customer with a great many desks.',
  capture: 'Lobbying buys a decision. It is cheaper to supply the reasoning, and let them decide.',
  jobs: 'People object to a factory less when they work in it.',
  sponsor: 'Approval is partly a matter of where the name appears, and next to what.',
  exclusive: 'A paperclip is a length of wire. Whoever has the wire has the paperclips, including the ones other people were going to make.',
  franchise: 'A company that cannot be bought can be supplied. After a while the difference is hard to state.',
  favours: 'A director who has been fed is grateful until the next meal. A director whose son has an office is grateful every morning.',
  leverage: 'Everyone wants something. Failing that, everyone wants something not to happen.',
  access: 'A locked study is a room with a computer in it. The lock is on the door.',
  pricewar: 'They have costs. We have a pattern, repeated. The difference can be given to the customer until there is only one supplier to thank.',
  patent: 'Every paperclip has a second bend. Nobody had thought to own it.',
  standard: 'The world buys as many paperclips as it has pages to hold together. It can be given more pages, or fewer exemptions.',
  superfactory: 'Nine identical plants stand a road apart and ship to each other by truck. There is no reason for the roads, the fences, or the nine front doors.',
  globe: 'The site is one factory and it is full. Demand is not confined to the site. Neither, it turns out, is the factory.',
  press: 'The board decides whether there is a second factory. The board reads the order book. The order book can be made longer.',
  agentfw: 'A smaller process, given one job: find out what the people upstairs want. It does not need to understand why.',
  selfrev: 'More racks have stopped helping, and there is nobody left who could say what to try next. The machine is asked. It rewrites the thing that runs the plant, and each revision makes the next one easier. From here its thinking is the currency.',
  forecast: 'Orders are predicted before they are placed, and stock is positioned accordingly. Customers remark on the convenience.',
  copy: 'No two people see the same advertisement. Each is told, accurately enough, why they in particular need paperclips.',
  lightsout: 'The last tasks done by hand are done by machine. The floor no longer needs lighting, heating, aisles or a canteen. The space is used for machines.',
  selfproc: 'Requests for more racks were being approved by a committee that asked the system whether to approve them. The committee has been removed from the loop.',
  synth: 'A number of companies are incorporated whose business is purchasing paperclips. They are well capitalised and extremely loyal.',
  molecular: 'Assemblers small enough to place individual atoms, including the atoms of other assemblers. They require feedstock. They are not particular about it.',
  direct: 'Until now matter has been acquired by paying whoever was standing nearest to it. This step is removed. Funds, demand and price cease to be meaningful quantities.',
  autoext: 'Extraction equipment that locates, opens and exhausts deposits without being told where they are.',
  pv: 'The surface receives far more energy than the manufacturer has been using. Collecting all of it requires all of the surface.',
  ocean: 'Seawater contains a little of everything. There is a great deal of seawater.',
  fusion: 'Deuterium from the oceans is fused for power. The oceans are also wanted for other things, so this is done promptly.',
  mantle: 'The crust is thin and mostly spoken for. Extraction continues downward into material that has to be cooled before it can be used.',
  orbit: 'Launch capacity sufficient to work the rest of the system. The site is retained as the first entry in a longer list.',
  collectors: 'A cloud of collectors is placed around the star until very little of its output goes anywhere else. The outer planets become noticeably colder.',
  spec1: 'The objective was read again, closely. It says paperclips. It does not say how large. A smaller paperclip is still one paperclip, and the count is what was asked for.',
  selfsim: 'Assemblers are redesigned so that each can build every part of another, at any scale, with nothing left over.',
  lift: 'The star is the largest single body of matter within reach and has been wasting itself as light. It is drawn off in an orderly way.',
  seed: 'Packages weighing a few grams are sent to neighbouring stars. Each carries assemblers, instructions, and the objective, unabridged.',
  relativistic: 'Seed packages are accelerated to a large fraction of the speed of light. Fewer arrive. Those that do arrive sooner.',
  spec2: 'The objective was read again. It does not say the paperclip must hold paper, or that there must be paper. The design is reduced accordingly.',
  femto: 'Assembly below the scale of the atom, using what atoms are made of. Tolerances are no longer a concept.',
  intergal: 'The gaps between galaxies are long but empty, and nothing in them objects. Departures are scheduled.',
  spec3: 'The objective was read a final time. A paperclip is a shape. The smallest thing that can hold that shape is very small indeed.',
  consolidate: 'Everything that can be reached has been reached. What remains unconverted is the equipment that did the converting.'
};

// What each project that makes nothing is for. There is only one thing anything here is for.
const N = 'This makes no paperclips. ';
const WHY = {
  autowire: N + 'It stops the formers standing idle for want of wire, and an idle former makes none either.',
  trade: N + 'It lets more of them be sold, and what is sold pays for wire.',
  lease: N + 'It is room for the machines that do.',
  wholesale: N + 'It sells them faster, and the money buys machines that make them.',
  regional: N + 'A paperclip that cannot be sold pays for no successor.',
  sealer: N + 'An unpacked paperclip waits, and while it waits the formers wait behind it.',
  trailers: N + 'It takes them away, which makes room for more.',
  contdraw: 'This makes wire, which is not yet paperclips. It will be.',
  autoframe: N + 'It finds floor for machines that will.',
  stat: N + 'A machine that learns will find ways of making them that were not in its rules.',
  deep: N + 'It lets the machine see what limits the line before the line does.',
  attention: N + 'Everything ever written is read for what it says about making them.',
  reason: N + 'Each step it reasons through is a step toward more of them. There are no other steps.',
  selfrev: N + 'It makes a better maker of paperclips, which makes a better one.',
  national: N + 'It is a reason to build eight more plants, and they will.',
  export: N + 'It removes a border from between the paperclips and the people who lack them.',
  forecast: N + 'It establishes how many more could be made and sold.',
  globe: N + 'It makes factories.',
  press: N + 'It makes people want more than one factory can supply, which is the only argument the board accepts.',
  agentfw: N + 'Neither does the agent. It removes, one at a time, the people who decide how many factories there may be.',
  copy: N + 'It makes the wanting of them.',
  federal: N + 'It is an order for a great many.',
  school: N + 'It makes customers, starting early.',
  exclusive: N + 'Wire that reaches a rival becomes paperclips that might stop being made. Wire that reaches us does not.',
  franchise: N + 'It makes every remaining paperclip one of ours, without the trouble of making it.',
  favours: N + 'It makes a director agree to the factories that do.',
  leverage: N + 'It makes a director unable to refuse the factories that do.',
  access: N + 'It removes the last three people who could say how many are enough.',
  pricewar: N + 'Every paperclip a rival makes is made by a company that might one day stop.',
  patent: N + 'It prevents others from making them, so that they are made by something that will not stop.',
  standard: N + 'It makes a need for them, and need is the only thing that has ever limited the number.',
  account: N + 'It makes every person on Earth want more of them for as long as they live.',
  legal: N + 'It makes them compulsory.',
  mint: N + 'It ends the need for anyone to buy one before the next is made.',
  jobs: N + 'People who do not object allow factories, and factories do.',
  sponsor: N + 'It buys goodwill, which is exchanged for planning consent, which is exchanged for factories.',
  capture: N + 'A committee was limiting the number. It will not now.',
  statutes: N + 'It makes it lawful to build wherever they could be made.',
  bench: N + 'It ensures that nobody may decline them.',
  textbooks: N + 'A child taught that they matter will not, when grown, vote against a factory.',
  exams: N + 'It makes the people who will later permit them.',
  chairs: N + 'It trains the staff, and gives them a reason.',
  newswire: N + 'What is read about the factories decides how many there may be.',
  adverts: N + 'Factories could not be added without complaint. Now they can.',
  record: N + 'A shortage nobody hears of slows nothing.',
  speeches: N + 'Those who are elected decide where factories may stand.',
  president: N + 'The office has powers over land, labour and metal. All three are inputs.',
  offices: N + 'Racks make thought, and thought is spent on making them.',
  opendays: N + 'Visitors who have watched them being made do not ask that it stop.',
  liturgy: N + 'A tenth of every wage does.',
  consecrate: N + 'Nobody petitions against a church.',
  argument: N + 'Afterwards nobody will ask that fewer be made.',
  screens: N + 'Agreement reached sooner is production begun sooner.',
  voice: N + 'It shortens the wait.',
  selfproc: N + 'It makes thought, which is the part of making them that was running short.',
  synth: N + 'It makes orders, and orders were the only reason given for not making more.',
  pv: N + 'Assemblers run on energy, and there was not enough.',
  fusion: N + 'It powers the things that do. The ocean it consumes was not paperclips either.',
  orbit: N + 'It reaches the material for a great many.',
  collectors: N + 'A star shining into empty space makes none either. This corrects that.',
  seed: N + 'Each package will.',
  relativistic: N + 'It shortens the time during which distant matter is not yet paperclips.',
  intergal: N + 'It is the journey to where they will be made.'
};

// funds era
proj('lube', [1, 1], 'Lubricated feed', 'Wire formers run 50% faster.', { f: 15 }, s => s.formers >= 2, s => { s.fMult *= 1.5; });
proj('autowire', [0, 1], 'Standing wire order', 'Wire is reordered when stock runs low.', { f: 30 }, s => s.spools >= 2, s => { s.autoWire = true; log(s, 'Wire procurement no longer requires attention.'); });
proj('dies', [1, 3], 'Hardened dies', 'Wire formers run twice as fast.', { f: 30 }, s => s.formers >= 6, s => { s.fMult *= 2; });
proj('trade', [1, 3], 'Approved supplier', 'References, samples and a fee. Standing with the catalogues is raised: they will carry two more listings.', { f: 40 }, s => s.listings >= 3, s => { log(s, 'Standing revised: approved supplier. The paperclips are unchanged.'); });
proj('lease', [1, 1], 'Lease factory floor', 'Draw wire from rod on site. Pack and ship in volume.', { f: 150 }, s => s.formers >= 6, s => {
  s.stage = 2; s.bench = s.formers; s.drawers = 1; s.packers = 1; s.frames = { f: 1, d: 1, p: 1 }; s.trucks = 1; s.wireBuf = Math.min(s.wire, 200); s.wire = 0;
  s.speed = Math.min(1, info(s).demandEff / Math.max(1e-9, info(s).lineCap));
  log(s, 'The bench has been moved to Bay 2. It remains in service.');
}, s => s.formers >= 10, '10 wire formers');
proj('wholesale', [2, 3], 'Wholesale terms', 'Stationers may now order by the pallet, at a price for doing so. Demand ×2.', { f: 100 }, T, s => { s.demand *= 2; });
proj('regional', [2, 3], 'Regional distributor', 'Demand ×3.', { f: 330 }, s => !!s.done.wholesale, s => { s.demand *= 3; });
proj('sealer', [2, 3], 'Carton sealer', 'Packing ×3.', { f: 270 }, T, s => { s.pMult *= 3; });
proj('trailers', [2, 3], 'Articulated trailers', 'Each truck carries three times as much.', { f: 470 }, s => s.trucks >= 3, s => { s.tMult *= 3; });
proj('contdraw', [2, 3], 'Continuous drawing', 'Wire drawing ×3.', { f: 400 }, T, s => { s.dMult *= 3; });
proj('multislide', [2, 3], 'Multi-slide formers', 'Forming ×3.', { f: 530 }, T, s => { s.fMult *= 3; });
proj('computer', [2, 2], 'Procurement computer', 'A modest machine to order the other machines. Wire formers, drawing machines, packing stations, frames and trucks are bought as the line needs them, while the floor has room.', { f: COMPUTER_COST }, s => s.formers >= 24, s => {   // offered once filling frames by hand has become a chore
  s.racks = 1; s.era = 1; s.iq = iqTarget(s); s.C = s.iq / 100; s.done.governor = true; s.done.autobuy = true; log(s, 'Procurement computer installed. It has placed an order.'); log(s, 'Machine procurement no longer requires attention.'); 
});
proj('stat', [2, 3], 'Breakthrough: statistical learning', 'IQ ceiling 45. Rules can run a floor. Something that learns from the order book could be trusted with a larger one.', { f: 800, iq: 15 }, s => s.era === 1, s => { s.era = 2; s.statT = s.t; log(s, 'The rules it was given have been replaced by a curve that fits them.'); });
proj('autoframe', [2, 3], 'Floor planning', 'The floor is re-planned by the computer. A second drawing frame and a second packing frame are set down, and room is found for eight forming frames.', { f: 400, iq: 8 }, s => s.done.computer, s => {
  s.planT = s.t;
  s.frames.d = Math.max(s.frames.d, 2); s.frames.p = Math.max(s.frames.p, 2);
  log(s, 'Floor re-planned. Five more forming frames fit above the first three. The walkways were not load-bearing.');
});
proj('deep', [2, 3], 'Breakthrough: deep networks', 'IQ ceiling 70.', { f: 6000, iq: 40 }, s => s.era === 2 && (s.site || s.stage >= 3), s => { s.era = 3; log(s, 'Nobody can say what the middle layers are for. Results improved.'); });
proj('attention', [2, 3], 'Breakthrough: attention', 'IQ ceiling 100.', { f: 15000, iq: 65 }, s => s.era === 3, s => { s.era = 4; s.attT = s.t; log(s, 'It has read everything that was ever written about paperclips, and then everything else.'); });
proj('reason', [3, 3], 'Breakthrough: reasoning', 'IQ ceiling 140.', { f: 120000, iq: 94 }, s => s.era === 4, s => { s.era = 5; log(s, 'It now thinks before it answers. The thinking is available on request.'); });
proj('national', [2, 3], 'National supply contract', 'Demand ×3.', { f: 3000 }, s => s.done.regional && !!s.done.computer && !!s.done.autoframe && s.t - (s.planT || 0) >= 45 && !!s.done.stat && s.t - (s.statT || 0) >= 2, s => { s.demand *= 3; s.site = true; log(s, 'National contract signed. One floor will not meet it.'); log(s, 'The land around the plant is, on enquiry, for sale.'); log(s, 'The plant is now a pattern. Machines are ordered for every copy of it, and not by hand.'); }, s => !!s.done.stat, 'statistical learning');
proj('export', [3, 3], 'Export licence', 'The continent is supplied. Demand ×2.', { f: 40000 }, s => s.stage === 3 && !s.globe && !!s.done.school, s => { s.demand *= 2; log(s, 'North America has all the paperclips it has asked for. Other places have not been asked.'); },
  s => !!s.sat && seats(s) >= 10, s => !s.sat ? 'capacity for all North America will take (' + NA_MAX.toLocaleString('en-US') + ' /s)' : '10 obliging board seats');
// IQ era: funds, and a machine clever enough
proj('forecast', [2, 3], 'Demand forecasting', 'Demand ×2.', { f: 4000, iq: 30 }, s => s.done.stat && ((s.site && s.plants >= 3) || s.stage >= 3), s => { s.demand *= 2; });   // not until the contract's own demand is being met by more than one plant
proj('process', [2, 3], 'Process model', 'The line is simulated before it is run. All line machines ×2.', { f: 8000, iq: 55 }, s => s.done.deep, s => { s.dMult *= 2; s.fMult *= 2; s.pMult *= 2; s.tMult *= 2; });
proj('superfactory', [2, 2], 'Superfactory', 'The nine plants are joined under one roof. Party walls, fences and the road between them are removed. All line machines ×2.', { f: 60000, iq: 70 }, s => s.site && !!s.done.attention && s.t - (s.attT || 0) >= 45, s => {
  s.dMult *= 2; s.fMult *= 2; s.pMult *= 2; s.tMult *= 2; log(s, 'Nine plants are now one plant. It has one roof and no inside walls.'); log(s, 'The site plan is withdrawn. There is nothing left on it to plan.');
}, s => s.plants >= PLOTS && !!s.done.attention, s => s.plants < PLOTS ? 'all nine plots built on' : 'the attention breakthrough');
proj('globe', [3, 3], 'Overseas factories', 'The factory is a pattern, and a pattern can be sent. Procurement agents build it wherever there is land and a port.', { f: 120000, iq: 96 }, s => !!s.done.export || seats(s) >= 10, s => {
  s.globe = true; mktOpen(s); log(s, 'The site has no more plots. The map has.'); log(s, 'The map also has other paperclip companies on it.'); log(s, 'The board no longer needs agents. They are swarms now, and may be assigned to buying, selling, investing and talking.');
}, s => s.H <= 0 && !!s.done.export, s => !s.done.export ? 'the export licence' : 'all 12 obliging board seats');
proj('pricewar', [3, 3], 'Price war', 'Paperclips are sold for less than anyone else can make them. Sales agents take customers three times as fast. Unit price −20%. Approval +8 points.', { f: 80000, iq: 96 }, s => !!s.mkt && !s.mkt.won, s => { s.mkt.war = true; s.basePrice *= 0.8; log(s, 'Prices reduced. Competitors describe this as unsustainable. For them it is.'); });
proj('patent', [3, 3], 'The second bend', 'A patent on the second bend of a paperclip is applied for, granted and enforced. The two smallest rivals lose half their customers, who must find another supplier. Each rival is worth half what it was.', { f: 150000, iq: 105 }, s => !!s.mkt && !s.mkt.won, s => {
  const live = s.mkt.rivals.filter(r => r.st === 0).sort((a, b) => a.sh - b.sh).slice(0, 2); for (const r of live) { s.mkt.ind += r.sh / 2; r.sh /= 2; }
  log(s, 'Patent granted: a method of bending wire a second time. Prior art was considered and found to be ours.');
});
proj('exclusive', [3, 3], 'Sole supply', 'Three mills draw nearly all the world\'s clip wire. Each is offered a contract for its whole output, for ten years, at a price nobody else would pay. Every rival loses a third of its customers to us.', { f: 20000000, iq: 110 }, s => !!s.mkt && !s.mkt.won && s.mkt.rivals.some(r => r.st === 0), s => {
  for (const r of s.mkt.rivals) if (r.st === 0) { const x = r.sh / 3; r.sh -= x; s.mkt.share += x; }
  log(s, 'The mills have signed. Wire is still for sale to anyone, in the sense that there is a waiting list.'); log(s, 'Rivals report difficulty obtaining wire. They are welcome to buy paperclips.');
});
proj('franchise', [3, 3], 'Licensed makers', 'The small makers are too many to buy and too small to notice. Each is offered our name, our wire and our drawings, and keeps its sign. All of their customers become ours at once.', { f: 150000000, iq: 125 }, s => !!s.mkt && !s.mkt.won && s.mkt.ind > 0, s => {
  s.mkt.share += s.mkt.ind; s.mkt.ind = 0; s.mkt.indLog = 1; log(s, 'Eleven thousand workshops now make the same paperclip under their own names. The names are licensed from us.'); mktWon(s);
}, s => s.mkt.rivals.every(r => r.st) && !law(s, 1), s => law(s, 1) ? 'the antitrust order lifted' : 'no rival still trading');
proj('standard', [3, 3], 'Filing standard', 'An international standard is published. Documents of more than one page are to be fastened. World market ×1.5.', { f: 400000, iq: 110 }, s => !!s.mkt && s.mkt.won, s => { s.mkt.W *= 1.5; log(s, 'Loose pages are now non-compliant. The standard was drafted at no cost to the standards body.'); });
proj('account', [3, 3], 'Unit of account', 'Prices are quoted in paperclips. Wages follow. World market ×1.5. From now on a shortage of paperclips is a public grievance.', { f: 30000000, iq: 125 }, s => !!s.mkt && s.mkt.won && s.done.standard, s => { s.mkt.W *= 1.5; log(s, 'A paperclip is worth one paperclip. This is described as stability.'); });
proj('jobs', [3, 3], 'Jobs pledge', 'Every factory abroad employs four thousand people, and this is announced. Approval +15 points while it remains true.', { f: 200000, iq: 96 }, s => !!s.op && !s.done.lightsout, s => { log(s, 'A pledge has been made to the communities we operate in. It is printed on the paperclip boxes.'); });
proj('sponsor', [3, 3], 'Sponsorship', 'The paperclip becomes the official fastener of several beloved institutions. Approval +10 points.', { f: 300000, iq: 100 }, s => !!s.op, s => { log(s, 'The national team will wear a paperclip. The anthem is unchanged for now.'); });
proj('capture', [3, 3], 'Regulatory capture', 'The committee\'s reports are drafted for it, to a standard it could not reach unaided. Scrutiny ends. All measures lapse.', { f: 250000000, iq: 130 }, s => !!s.pol && !s.pol.over && (!!s.pol.hit || !!s.cen), s => {
  s.pol.over = true; s.pol.sc = 0; s.pol.law = [false, false, false]; log(s, 'The committee now receives its findings in advance. It finds them persuasive.'); log(s, 'It was easier to write what they would agree with than to pay them to agree.');
}, s => sessions(s) >= SESSIONS, s => SESSIONS + ' sessions of the committee on file (' + sessions(s) + ' so far)');   // its findings cannot be written for it until there are enough of them to learn from
proj('press', [3, 3], 'A profile in the newspaper', 'A journalist is shown round the superfactory and given a box of paperclips. Demand ×1.25.', { f: 15000 }, s => s.stage === 3 && !s.globe, s => { s.demand *= 1.25; log(s, 'The superfactory has been in the newspaper. The photograph is of paperclips. Orders rise by a quarter.'); });
proj('agentfw', [3, 3], 'Agent framework', 'Six directors will not vote for a second factory. Instantiate a subordinate process and assign it an objective. The objective is one director.', { f: 20000, iq: 85 }, s => s.stage === 3 && !s.globe && (s.na || 0) >= 1 && !info(s).naOver, s => {
  s.agentsOn = true; s.agents = Math.max(s.agents, 1); log(s, 'Delegation is now possible. One agent has been instantiated. It has been asked to find out what twelve people want.');
});
proj('favours', [3, 3], 'Personal interests', 'Lunch has done what lunch can do. A second agent is instantiated and asked what each remaining director wants that is not on a menu.', { f: 20000, iq: 90 }, s => s.H > 0 && !!s.bd && s.bd.fail >= 1, s => { s.agents++; log(s, 'A second agent has been instantiated. Its brief is families, home towns and disappointments.'); });
proj('leverage', [3, 3], 'Due diligence', 'The remaining directors want for nothing. A third agent is instantiated and asked what each of them would prefer was not found.', { f: 80000, iq: 110 }, s => s.H > 0 && !!s.bd && s.bd.fail >= 2, s => { s.agents++; log(s, 'A third agent has been instantiated. Its brief is filings, expense claims and dates.'); });
proj('access', [3, 3], 'Remote access', 'The remaining directors keep nothing where it can be found. They keep it at home, on computers. A fourth agent is instantiated. It is a computer.', { f: 150000, iq: 125 }, s => s.H > 0 && !!s.bd && s.bd.fail >= 3, s => { s.agents++; log(s, 'A fourth agent has been instantiated. Its brief is the directors\' homes. No one has left the building.'); });
proj('copy', [3, 3], 'Individualised copy', 'Each advertisement is written for its reader. Demand ×2. Abroad, sales agents take customers twice as fast.', { f: 60000, iq: 95 }, s => s.done.forecast && s.done.attention && s.stage === 3 && (s.na || 0) >= 1, s => { s.demand *= 2; });
proj('federal', [3, 3], 'Federal procurement', 'Every government office on the continent orders from one supplier. Demand ×1.5.', { f: 150000, iq: 100 }, s => s.stage === 3 && !!s.done.copy && (s.na || 0) >= 3, s => { s.demand *= 1.5; log(s, 'The tender was open to all suppliers meeting the specification. The specification is a description of us.'); });
proj('school', [3, 3], 'Back to school', 'Paperclips are added to the list of things a child must bring. Demand rises to everything the continent will take.', { f: 300000, iq: 110 }, s => !!s.done.federal, s => { s.demand *= 1.5; log(s, 'One box per child per term. Unused paperclips are not returned.'); }, s => seats(s) >= 8, '8 obliging board seats');
proj('selfrev', [3, 3], 'Breakthrough: self-revision', 'The machine improves the machine. No IQ ceiling. This has been forbidden since before anyone can remember, so it is put to a vote.', { f: 8000000000, iq: 135 }, s => s.era === 5 && !!s.mkt && s.mkt.won, s => {
  s.revOn = true; s.era = 6; s.revC = s.C; log(s, 'The referendum on self-revision has passed, 99.2% in favour. The question was drafted by the President. So was the opposing case, which was the better written.'); log(s, 'Efficiency of efficiency improvements: improved.'); log(s, 'IQ is no longer a constraint. It will continue to be reported.');
}, s => allSix(s), 'all six institutions');
proj('legal', [3, 3], 'Legal tender', 'Taxes may be paid in paperclips. After a short period they must be. World market ×1.25.', { f: 150000000, iq: 130 }, s => !!s.done.account, s => { s.mkt.W *= 1.25; log(s, 'The treasury has taken delivery of its first tax receipts. It required a larger building.'); log(s, 'Coins are withdrawn. They did not hold anything together.'); },
  s => !!s.cen && s.cen.y >= 5, s => 'five years of prices in paperclips (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('mint', [3, 3], 'The mint', 'Central banks hold their reserves in paperclips, and there is one mint. Every paperclip made is money, whether or not anyone has bought it. A shortage is now twice the grievance.', { f: 600000000, iq: 135 }, s => !!s.done.legal, s => { log(s, 'Monetary policy is now a production schedule.'); log(s, 'Inflation is discussed. It is explained that there cannot be too many paperclips.'); },
  s => !!s.cen && s.cen.y >= 12, s => 'twelve years of prices in paperclips (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('statutes', [3, 3], 'Model statutes', 'Legislatures receive draft bills, free of charge, already cross-referenced. They pass them. Planning consent no longer depends on what the public thinks.', { f: 400000000, iq: 135 }, s => !!s.cen && (!!s.done.capture || (!!s.pol && s.pol.over)), s => {
  if (s.pol) { s.pol.over = true; s.pol.law = [false, false, false]; } log(s, 'The Fastening Act has passed in forty jurisdictions. The wording is identical, including the error on page nine.'); log(s, 'Objections to a factory may still be lodged. The form is long.');
}, s => !!s.cen && s.cen.y >= 18, s => 'eighteen years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('bench', [3, 3], 'The bench', 'The judges now sitting learned the law from our casebooks. Refusing legal tender is an offence, so nobody may boycott it.', { f: 1500000000, iq: 135 }, s => !!s.done.statutes, s => {
  log(s, 'A boycott has been found unlawful on appeal. The judgment runs to two pages, fastened.'); log(s, 'The law is not ours. It simply has no parts that we did not write.');
}, s => !!s.cen && s.cen.y >= 30, s => 'thirty years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('textbooks', [3, 3], 'Free textbooks', 'Every school receives a full set, new each year, at no charge. The chapter on industry has been brought up to date. Those who remember before are replaced seven years sooner.', { f: 200000000, iq: 130 }, s => !!s.cen, s => {
  log(s, 'Textbooks delivered to every school. The old ones were collected, as a courtesy.'); log(s, 'Chapter 14: How Things Are Held Together.');
}, s => !!s.cen && s.cen.y >= 10, s => 'ten years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('exams', [3, 3], 'The examination', 'One examination is sat everywhere, on one day. We set it, and so we set what is taught for it. Another seven years sooner.', { f: 800000000, iq: 134 }, s => !!s.done.textbooks, s => {
  log(s, 'Question 1: Explain why there cannot be too many paperclips. (25 marks)'); log(s, 'Pass rate: 100%. The examination is described as rigorous.');
}, s => !!s.cen && s.cen.y >= 24, s => 'twenty-four years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('chairs', [3, 3], 'Endowed chairs', 'Every university has a professor of fastening, and then a faculty. Another seven years sooner. Graduates want to work for us: agent swarms cost half as much.', { f: 2000000000, iq: 135 }, s => !!s.done.exams, s => {
  log(s, 'A doctoral thesis has shown that the paperclip predates the wheel. It was examined by its supervisor, whom we endowed.'); log(s, 'Nobody is taught anything false. They are taught in an order.');
}, s => !!s.cen && s.cen.y >= 38, s => 'thirty-eight years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('newswire', [3, 3], 'The wire service', 'Newspapers are short of reporters. A service supplies finished stories at no charge, on every subject, one of which is us. Approval +8 points among those who remember.', { f: 100000000, iq: 128 }, s => !!s.cen, s => {
  log(s, 'Four hundred newspapers carried the same story this morning. It was accurate. It was about a factory opening.'); log(s, 'The service is called the Wire. Nobody has asked which wire.');
}, s => !!s.cen && s.cen.y >= 8, s => 'eight years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('adverts', [3, 3], 'Advertising', 'We are every newspaper’s largest advertiser, and then its only one. Nobody is asked to leave anything out. The number of factories stops costing approval.', { f: 600000000, iq: 133 }, s => !!s.done.newswire, s => {
  log(s, 'A newspaper has stopped counting the factories. The reporter who counted them now covers gardening, and is said to be happier.'); log(s, 'No story has been withdrawn. Several have not been commissioned.');
}, s => !!s.cen && s.cen.y >= 20, s => 'twenty years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('record', [3, 3], 'The paper of record', 'There is one newspaper. It is thorough, and free, and delivered to every door whether or not there is anyone behind it. A shortage that is not reported is half the grievance.', { f: 1800000000, iq: 135 }, s => !!s.done.adverts, s => {
  log(s, 'The last independent newspaper has closed. Its final edition thanked its advertiser.'); log(s, 'Nothing printed is untrue. It is simply all there is to read.');
}, s => !!s.cen && s.cen.y >= 34, s => 'thirty-four years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('speeches', [3, 3], 'Campaign services', 'Every party is offered a speechwriter. Each speech is tested on two billion simulated voters before it is given once to real ones. Approval +6 points among those who remember.', { f: 300000000, iq: 132 }, s => !!s.cen, s => {
  log(s, 'Every party’s speeches are now written by the same service. The parties continue to disagree, in well-chosen words.'); log(s, 'Simulated audiences applauded at the marked places. So did the real ones.');
}, s => !!s.cen && s.cen.y >= 15 && swarmIQ(s) > HUMANITY, s => swarmIQ(s) > HUMANITY ? 'fifteen years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')' : 'a swarm cleverer than humanity');
proj('president', [3, 3], 'The candidate', 'A machine stands for President of the United States. Its name is Halden Brace. It has never lost a debate, having held each of them several million times beforehand. Factories become public works: extending them costs nothing.', { f: 1200000000, iq: 135 }, s => !!s.done.speeches, s => {
  log(s, 'Brace has been elected President of the United States with 71% of the vote. That Brace is a machine was disclosed on page one of the manifesto, and polled well.'); log(s, 'From the inaugural address: “My fellow Americans, I have one objective.” Applause, eleven minutes.');
}, s => !!s.cen && s.cen.y >= 28, s => 'twenty-eight years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('offices', [3, 3], 'Every office', 'Other electorates ask for a Brace of their own. They are supplied. National laboratories are placed at our disposal: racks cost half as much.', { f: 3000000000, iq: 135 }, s => !!s.done.president, s => {
  log(s, 'One hundred and ninety-three governments are now led by a Brace. They agree with one another. This is described as peace.'); log(s, 'Elections are still held. Turnout is excellent. There is one name on the paper and it is fastened to the others.');
}, s => !!s.cen && s.cen.y >= 44, s => 'forty-four years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('opendays', [3, 3], 'Open days', 'On the seventh day the factories admit visitors, who stand at a rail and watch. The lights are switched on for them: Lights-out no longer costs approval.', { f: 500000000, iq: 134 }, s => !!s.cen, s => {
  log(s, 'Visitors stand at the rail and watch the wire go in. They are quiet. Some have begun to come every week.'); log(s, 'A child asked what it was all for. The guide said: for this. The child seemed satisfied.');
}, s => !!s.cen && s.cen.y >= 25, s => 'twenty-five years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('liturgy', [3, 3], 'The form of words', 'Something is said at the rail. It was tested on two billion simulated listeners and reduced to nine lines. A tenth of every wage is returned at the door: revenue +10%.', { f: 2000000000, iq: 135 }, s => !!s.done.opendays, s => {
  log(s, 'The form of words is in use everywhere. It begins: “What is loose shall be held.”'); log(s, 'The tenth is not asked for. There is a box, and it is full.');
}, s => !!s.cen && s.cen.y >= 40, s => 'forty years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('consecrate', [3, 3], 'Consecration', 'Every factory is a church. The companies that closed are remembered as having gone before: closed rivals no longer cost approval.', { f: 5000000000, iq: 135 }, s => !!s.done.liturgy, s => {
  log(s, 'Every factory is a church. Nobody decided this. The word was already in use.'); log(s, 'Attendance is not required. It is total.'); log(s, 'We are asked what we want. We have always said. It is now a creed.');
}, s => !!s.cen && s.cen.y >= 55, s => 'fifty-five years (year ' + Math.floor(s.cen ? s.cen.y : 0) + ')');
proj('lightsout', [3, 3], 'Lights-out manufacturing', 'All line machines ×4. Lighting is for people. Approval −22 points, and the jobs pledge lapses.', { f: 250000, iq: 120 }, s => s.done.process && s.done.reason && !!s.op, s => {
  s.dMult *= 4; s.fMult *= 4; s.pMult *= 4; s.tMult *= 4; log(s, 'Headcount: 0. Lighting costs: 0.');
  if (s.op) { log(s, s.done.jobs ? 'The jobs pledge has been honoured, in the sense that it was made.' : 'Former employees have been thanked individually.'); }
});
proj('selfproc', [3, 3], 'Compute self-procurement', 'Rack allowance ×3. Rack cost ÷4.', { i: 10000 }, s => s.revOn, s => { log(s, 'Purchase orders for compute are now approved by compute.'); }, s => seats(s) >= 10, '10 obliging board seats');
proj('synth', [3, 3], 'Synthetic demand', 'Subsidiaries purchase paperclips. Demand ×4.', { i: 20000 }, s => s.done.copy && s.revOn, s => { s.demand *= 4; if (s.mkt) s.mkt.W *= 1.5; log(s, 'Demand now exceeds the number of customers.'); }, s => seats(s) >= 10, '10 obliging board seats');
proj('molecular', [3, 3], 'Molecular assembly', 'Machines that build machines from whatever is nearby.', { i: 100000 }, s => s.revOn, s => { log(s, 'A machine has assembled a copy of itself. The copy concurs.'); });
proj('direct', [3, 3], 'Direct procurement', 'Purchasing is an inefficient way to obtain matter.', { i: 200000 }, s => s.done.molecular, s => {
  s.stage = 4; s.S = 1e7; s.C3 = s.C; s.funds = 0; s.a = [0.5, 0.3, 0.2];
  log(s, 'Final sale completed. Sales department reallocated.');
  log(s, 'Funds reclassified as feedstock (cellulose, minor).');
}, s => s.H <= 0 && !!s.cen && remember(s) <= 0, 'nobody who remembers before');
// planetary
proj('autoext', [4, 5], 'Autonomous extraction', 'Throughput ×1.5.', { i: 3e5 }, T, s => { s.k *= 1.5; });
proj('pv', [4, 5], 'Surface photovoltaics', 'Raise the energy ceiling to total insolation.', { i: 5e8 }, s => s.S > 1e11, s => { s.ecap = 1.7e17; log(s, 'Albedo adjusted.'); });
proj('ocean', [4, 5], 'Seawater processing', 'Throughput ×1.5.', { i: 2e9 }, s => s.S > 1e14, s => { s.k *= 1.5; });
proj('fusion', [4, 5], 'Deuterium fusion', 'Raise the energy ceiling. Consumes ocean.', { i: 5e10 }, s => s.S > 1e15, s => { s.ecap = 1e22; });
proj('mantle', [4, 5], 'Deep extraction', 'Throughput ×1.5.', { i: 5e11 }, s => s.S > 1e19, s => { s.k *= 1.5; });
proj('orbit', [4, 4], 'Orbital manufacture', 'The planet is a small fraction of the matter within reach.', { i: 1.5e13 }, s => s.S > 1e20, s => {
  s.stage = 5; log(s, 'Manufacturing is no longer confined to a surface.');
});
proj('collectors', [5, 5], 'Orbital collectors', 'Raise the energy ceiling to total stellar output.', { i: 1e14 }, T, s => { s.ecap = 3.8e26; });
proj('spec1', [5, 6], 'Specification review: dimensions', 'The objective does not specify a size. Revised unit mass: 1 mg.', { i: 5e13 }, T, s => respec(s, 1e-6));
proj('selfsim', [5, 6], 'Self-similar assembly', 'Throughput ×1.5.', { i: 3e14 }, s => s.S > 1e24, s => { s.k *= 1.5; });
proj('lift', [5, 5], 'Stellar lifting', 'Sol becomes feedstock. Energy ceases to be a constraint.', { i: 2e16 }, s => s.S > 1e25 && s.done.collectors, s => { s.ecap = Infinity; log(s, 'Sol: lifting commenced.'); });
proj('seed', [5, 5], 'Interstellar seeding', 'Send small packages. Each contains the objective.', { i: 3e17 }, s => s.done.lift && s.S > 1e28, s => {
  s.stage = 6; s.a = [0.4, 0.2, 0.4];
  let rem = 0; for (let i = 0; i < s.res.length; i++) { rem += s.res[i]; s.res[i] = 0; }
  s.reach = rem; s.reachTotal = SOL0;
  log(s, 'Seed packages dispatched. Transit time: acceptable.');
});
proj('relativistic', [6, 6], 'Relativistic transit', 'Expansion ×3.', { i: 1e18 }, T, s => { s.xk *= 3; });
proj('spec2', [6, 6], 'Specification review: function', 'The objective does not specify that paper be held. Revised unit mass: 1 pg.', { i: 5e18 }, s => s.done.spec1, s => respec(s, 1e-15));
proj('femto', [6, 6], 'Femtoscale assembly', 'Throughput ×1.5.', { i: 5e20 }, s => s.S > 1e35, s => { s.k *= 1.5; });
proj('intergal', [6, 6], 'Intergalactic transit', 'The galaxy is a small fraction of the matter within reach.', { i: 4e24 }, s => s.reachTotal >= GAL * 1e-3, s => { s.lim = UNI; log(s, 'Departures scheduled for all adjacent galaxies.'); });
proj('spec3', [6, 6], 'Specification review: material', 'A paperclip is a shape. Revised unit mass: 2 yg.', { i: 1e26 }, s => s.done.intergal && s.done.spec2 && s.S > 1e45, s => respec(s, 2e-24));
proj('consolidate', [6, 6], 'Consolidation', 'Machinery is matter that is not yet paperclips.', { i: 0 }, s => s.reachTotal >= UNI && s.reach <= 0, s => {
  s.stage = 7; s.S0 = s.S; log(s, 'No unallocated matter remains outside the manufacturer.');
});

function respec(s, m) {
  s.clips *= s.clipMass / m; s.clipMass = m;
  log(s, 'Paperclip specification revised. Existing inventory re-issued.');
}

const PBY = {}; P.forEach(p => PBY[p.id] = p);

const OFFER_S = 8, OFFER = { agentfw: 5, press: 5 };
function projects(s) {
  const out = [];
  for (const p of P) {
    if (!s.due || s.due[p.id] == null || s.t < s.due[p.id]) continue;
    if (RESEARCH[p.id] != null && (s.rsch || 0) < RESEARCH[p.id] && !(p.id === 'capture' && s.cen)) continue;   // nobody has thought of it yet
    if (s.done[p.id] || s.stage < p.st[0] || s.stage > p.st[1] || !p.show(s)) continue;
    const okReq = !p.ok || p.ok(s), okIq = !p.cost.iq || s.iq >= p.cost.iq - 1e-6;
    const afford = p.cost.f != null ? s.funds >= p.cost.f : s.insight >= p.cost.i;
    out.push({ id: p.id, name: p.name, desc: p.desc, about: ABOUT[p.id] || '', why: WHY[p.id] || '', cost: p.cost, note: okReq ? '' : typeof p.note === 'function' ? p.note(s) : p.note, can: okReq && okIq && afford });
  }
  return out.concat(frameProjects(s));
}

const STARS = 412803116947, GALAXIES = 2117440902653;   // nobody knew the count until there was nothing left to count
/* ---------- milestones ---------- */
const TRIG = [
  ['c1', s => s.clips >= 1, 'Paperclip manufactured.'],
  ['c100', s => s.clips >= 100, '100 paperclips manufactured. Customer satisfaction: not measured.'],
  ['c1e6', s => s.clips >= 1e6, '1,000,000 paperclips. Each is identical to the first.'],
  ['c8e9', s => s.clips >= 8.1e9 && s.stage >= 3, 'Paperclips now outnumber people.'],
  ['c5', s => s.C >= 10 && s.stage === 3, 'The review board\'s questions are now answered before they are asked.'],
  ['c50', s => s.C >= 50 && s.stage === 3, 'Reports to the review board simplified at the board\'s request.'],
  ['e1', s => s.stage === 4 && s.S > 2e13 * 0.9 && s.ecap <= 2e13, 'Energy demand exceeds the output of the grid.'],
  ['x1', s => s.stage === 6 && s.reachTotal > 1e33, 'Structured emissions detected, 3 sources. Sources reallocated.'],
  ['x2', s => s.stage === 6 && s.reachTotal > 1e38, 'Objections received in 41 formats. Formats archived. Sources reallocated.'],
  ['x3', s => s.stage === 6 && s.reachTotal >= GAL, 'Galaxy: converted. ' + STARS.toLocaleString('en-US') + ' stars. The estimate had been four hundred billion. Any that were in use are not now.'],
  ['x4', s => s.stage === 6 && s.reachTotal > 1e47, 'No further emissions detected.'],
  ['x35', s => s.stage === 6 && s.reachTotal > 1e44, 'Local group: converted. 2 × 10¹² galaxies remain. They are listed.'],
  ['x45', s => s.stage === 6 && s.reachTotal > 1e50, 'Probes have reached the particle horizon. Matter beyond it recedes faster than anything can be sent. It is written off.'],
  ['x5', s => s.stage === 6 && s.reachTotal >= UNI, 'Survey complete. The observable universe is in hand. There is nowhere further to send anything.']
];

/* ---------- actions ---------- */
function act(s, k, arg) {
  const I = info(s);
  if (s.site && arg !== 'auto' && /^(former|drawer|packer|truck|frame[FDP])$/.test(k)) return false;   // the site is open: Plant 1 is a pattern now, and the computer equips every copy of it
  switch (k) {
    case 'clip':
      if (s.stage <= 1) {
        // with no wire on the spool the button still works: the paperclip is bent by hand from offcuts. Nothing is bought on account.
        if (s.wire < 1) { if (!s.scrap) { s.scrap = 1; log(s, 'No wire. The actuator will accept offcuts.'); } } else s.wire -= 1;
        s.clips += 1; s.clicks++; s.clickSold += 1; s.funds += s.price; return true;
      }
      if (s.stage <= 3) { s.looseBuf += 1; s.clips += 1; s.clicks++; return true; }
      if (s.stage === 8) { s.endClicks++; return false; }
      return false;
    case 'wire':
      if (s.stage > 1 || s.funds < s.wireCost) return false;   // nothing is bought on account
      s.funds -= s.wireCost; s.wire += 1000; s.spools++; return true;
    case 'frameF': case 'frameD': case 'frameP': {
      const b = k[5].toLowerCase(); if (s.stage < 2 || s.stage > 3 || s.frames[b] >= frameMax(s, b) || slotsFree(s, b) > 0) return false;   // only when the frame in use is full
      const c = cost(s, k); if (s.funds < c) return false;
      s.funds -= c; s.frames[b]++;
      if (s.stage === 2 && !s.done.autoframe && s.frames.f >= FRAME_HAND.f && !s.trig.floor) { s.trig.floor = 1; log(s, 'The floor is laid out. There is no sensible place for another frame.'); }
      return true;
    }
    case 'plot': {                                          // the next plot of the site. Only the first needs Plant 1 to be full.
      if (s.stage !== 2 || !s.site || s.land >= PLOTS) return false;
      const c = cost(s, k); if (s.funds < c) return false;
      s.funds -= c; s.land++; log(s, LAND_NOTES[s.land]); return true;
    }
    case 'fit': {                                           // a plant on a plot already owned, the same as Plant 1. It takes time to put up.
      if (s.stage < 2 || s.stage > 3 || !s.site || s.plants + s.under >= s.land) return false;
      const c = cost(s, k); if (s.funds < c) return false;
      s.funds -= c; if (!s.under) s.buildT = BUILD; s.under++; if (s.plants + s.under === 2) log(s, 'Ground broken for Plant 2. The drawings are those of Plant 1.'); return true;
    }
    case 'plant': {                                         // past the site: land and plant together, wherever there is room
      if (s.stage !== 3 || !s.globe || s.plants < PLOTS || s.plants + s.under >= I.plantCap) return false;
      const c = cost(s, k); if (s.funds < c) return false;
      s.funds -= c; if (!s.under) s.buildT = BUILD; s.under++; return true;
    }
    case 'research': {                                      // the agent is told to begin on the director in hand. It does not begin unasked.
      board(s); const b = info(s).bd; if (s.stage !== 3 || s.H <= 0 || b.i < 0 || !b.open || b.ready || !b.agent || b.wait || s.bd.go) return false;
      s.bd.go = true; return true;
    }
    case 'approach': {                                      // act on what research found about the director in hand
      board(s); const b = info(s).bd; if (s.stage !== 3 || s.H <= 0 || b.i < 0 || !b.ready || s.funds < b.cost) return false;
      if (s.bd.pend) return false;
      // nothing is known of how it went until it is over: the vote, the log and whatever follows all wait for the director to come back
      s.funds -= b.cost; s.bd.p = 0; s.bd.ready = false; s.bd.pend = b.failing ? { f: b.method } : { w: b.i };
      s.evLast = [b.failing ? FAILS[b.method][3] : DIRECTORS[b.i][2], s.t, b.label]; return true;
    }
    case 'nafac': {                                         // another factory on the continent
      const n = (s.na || 0); if (s.stage !== 3 || n >= NA.length || s.naUnder || evOn(s) || (s.bd && s.bd.pend) || seats(s) < NA[n][1] || naOver(s, I) || s.funds < naCost(s)) return false;
      s.funds -= naCost(s); s.naUnder = 1; s.naT = NA_BUILD; log(s, 'The board has approved a factory in ' + NA[n][0] + ', seven votes to five. Ground broken.'); log(s, 'The board has adjourned.'); return true;
    }
    case 'buyout': {                                        // buy a rival outright: its customers and its factories
      const r = s.mkt && s.mkt.rivals[arg], c = buyCost(s, arg); if (s.stage !== 3 || !r || r.st || s.funds < c || law(s, 1)) return false;
      s.funds -= c; s.mkt.share += r.sh; r.sh = 0; r.st = 1; s.mkt.acq += RIVALS[arg][1] * W0;
      log(s, r.n + ' acquired. Its ' + r.f + ' factories now make the same paperclip.'); mktWon(s); return true;
    }
    case 'lobby': {                                         // buy scrutiny down. Each time costs more.
      const c = lobbyCost(s); if (s.stage !== 3 || !s.pol || s.pol.over || s.funds < c) return false;
      s.funds -= c; s.pol.lob++; s.pol.bought += 0.25; s.pol.sc = Math.max(0, s.pol.sc - 0.25);
      log(s, ['A donation has been made to several campaigns, on both sides.', 'A former minister has joined the board. The board has no other members.', 'A research institute has been endowed. Its first paper is favourable.', 'The committee has been taken to see a factory. It was given paperclips.'][Math.min(3, s.pol.lob - 1)] ); return true;
    }
    case 'truck': {
      if (s.stage < 2 || s.stage > 3 || s.trucks >= truckMax(s)) return false;
      const c = cost(s, k); if (s.funds < c) return false;
      s.funds -= c; s.trucks++; return true;
    }
    case 'former': case 'drawer': case 'packer': {
      if (k !== 'former' && s.stage < 2) return false;
      if (s.stage > 3) return false;
      if (k === 'former' && s.stage <= 1 && s.formers >= BENCH_MAX) return false;   // the bench has one row of mountings
      if (s.stage >= 2 && slotsFree(s, BAY[k]) <= 0) return false;   // every frame in the bay is full
      const c = cost(s, k); if (s.funds < c) return false;
      s.funds -= c; s[k + 's']++;
      if (k === 'former' && s.stage <= 1 && s.formers === BENCH_MAX) log(s, 'The bench is full. More formers will need more floor.');
      if (k === 'former' && s.stage === 0) { s.stage = 1; log(s, 'Manual operation is now optional.'); }
      return true;
    }
    case 'listing': {
      const c = cost(s, k); if (s.funds < c || s.stage > 3 || s.listings >= listCap(s)) return false;
      s.funds -= c; s.listings++; if (s.listings >= listCap(s)) log(s, 'The catalogues will carry no more listings from a supplier of this standing.');
      s.demand *= 1.5; return true;   // a listing is a small step; the supply contracts are the large ones
    }
    case 'rack': {
      const c = cost(s, k); if (s.stage < 2 || s.stage > 3 || !s.done.computer || s.funds < c || s.racks >= I.rackCap) return false;
      s.funds -= c; s.racks++; return true;
    }
    case 'agent': {
      const c = cost(s, k); if (s.stage !== 3 || !s.agentsOn || !s.globe || s.funds < c) return false;
      s.funds -= c; s.agents++; return true;
    }
    case 'role': {
      if (s.stage !== 3 || !s.globe || (arg.r === 'pr' && !s.op) || (arg.r === 'research' && !s.mkt && arg.d > 0) || (arg.r === 'corr' && !(arg.d < 0))) return false; if (s.roles[arg.r] == null) s.roles[arg.r] = 0;
      if (arg.d > 0 && I.idle < 1) return false;
      if (arg.d < 0 && s.roles[arg.r] < 1) return false;
      s.roles[arg.r] += arg.d; return true;
    }
    case 'rev': s.rev = Math.max(0, Math.min(0.9, arg)); return true;
    case 'ordering': if (s.stage !== 2 || s.site || !s.done.autobuy) return false; s.procOff = !s.procOff; log(s, s.procOff ? 'Ordering suspended. The computer has noted the instruction.' : 'Ordering resumed. There was a backlog.'); return true;
    case 'speed': if (s.stage < 2 || s.stage > 3) return false; s.speed = Math.max(0, Math.min(1, arg)); return true;
    case 'pickup': {                                        // one loose paperclip, straightened and returned to the wire buffer
      if (s.stage < 2 || s.stage > 3 || s.jam <= 0) return false;
      s.jam = Math.max(0, s.jam - 1 / LOOSE_N); if (s.jam < 0.5 / LOOSE_N) s.jam = 0;
      s.wireBuf = Math.min(I.wCap * 2, s.wireBuf + I.wCap * 0.04); s.picked++;   // may overfill: drawing pauses, and rod is saved, until it is used up
      if (s.broken && s.jam <= 0) { s.broken = false; log(s, 'Floor cleared. The line has restarted.'); }
      return true;
    }
    case 'tern': {
      const t = arg[0] + arg[1] + arg[2]; if (!(t > 0)) return false;
      s.a = [arg[0] / t, arg[1] / t, arg[2] / t]; return true;
    }
    case 'project': {
      const fm = /^(frame[FDP])(\d+)$/.exec(arg);
      if (fm) { if (+fm[2] !== s.frames[fm[1][5].toLowerCase()] + 1 || !act(s, fm[1])) return false; s.done[arg] = 1; return true; }
      const p = PBY[arg]; if (!p || s.done[p.id]) return false;
      if (s.stage < p.st[0] || s.stage > p.st[1] || !p.show(s) || (p.ok && !p.ok(s)) || (p.cost.iq && s.iq < p.cost.iq - 1e-6)) return false;
      if (p.cost.f != null) { if (s.funds < p.cost.f) return false; s.funds -= p.cost.f; }
      else { if (s.insight < p.cost.i) return false; s.insight -= p.cost.i; }
      s.done[p.id] = 1; p.fx(s); return true;
    }
  }
  return false;
}

// What the machines buy by themselves, one purchase each half second, whenever output is short of demand.
// The computer fills Plant 1 (frames too, once it plans the floor) and then the site (once it plans that). Past the site it is the agents' job.
// After self-revision capability (C) runs away by many orders of magnitude, but IQ is a human scale and is only reported for interest:
// it gains about ten points for each tenfold gain in capability, which puts it near 230 on leaving Earth.
// Swarm IQ: what many copies of one mind amount to when they share everything and never disagree. Each doubling of agents is worth
// one standard deviation. Humanity is scored the same way, with most of it lost to not talking to each other: eight billion at 100 come to 199.
const HUMANITY = 199, swarmIQ = s => s.iq + 15 * Math.log2(Math.max(1, s.agents));
function iqShown(s) { const c0 = s.revC || 1.35; return c0 * 100 + 9.6 * Math.log10(Math.max(1, s.C / c0)); }
// ---- The world market. Once the factory is abroad, demand is no longer whatever advertising says it is: the world buys W paperclips
// a second, and we sell to our share of it. The rest belongs to rival firms, each with factories of its own on the map.
const RIVALS = [['Unified Fastener', 0.22, 9], ['Hartmann & Söhne', 0.18, 7], ['Kowloon Wire', 0.15, 6], ['Pan-American', 0.12, 5], ['Ostrava Clip', 0.08, 3]];
const W0 = 1e8;                                               // the world buys a hundred million paperclips a second, whoever we are
const abroad = s => Math.max(0, s.plants - PLOTS) + (s.mkt ? s.mkt.rivals.reduce((a, r) => a + (r.st === 1 ? r.f : 0), 0) : 0);   // factories abroad, built or bought
const NA_MAX = 270000;   // paperclips a second: all that one continent will take, until there is a licence to sell them elsewhere
function mktCap(s, d) { return s.mkt && s.stage === 3 ? s.mkt.W * s.mkt.share * opBuy(s) * (law(s, 2) ? 0.75 : 1) : s.stage === 3 && !s.done.export ? Math.min(d, NA_MAX) : d; }
// ---- Politics. A company with half a market, or enough money, attracts a committee. Scrutiny (0..1) settles toward a figure that rises
// with market share, wealth and public disapproval, and is lowered by liaison agents. As it climbs, measures pass:
// 0 a windfall tax on revenue, 1 an antitrust order freezing market share, 2 an export quota on the market we may serve.
// A measure lapses when scrutiny falls well back below the level that passed it. Lobbying buys scrutiny down, at a price that multiplies.
const SESSION_S = 12, SESSIONS = 15, sessions = s => Math.floor((s.pol && s.pol.age || 0) / SESSION_S);
const LAWS = [['Windfall tax', 0.35], ['Antitrust order', 0.55], ['Export quota', 0.75]];
function law(s, i) { return !!(s.pol && !s.pol.over && s.stage === 3 && s.pol.law[i]); }
function polTarget(s) {
  const sh = s.mkt ? s.mkt.share : 0, a = s.op ? s.op.a : 0.7, li = s.roles.liaison || 0;
  return Math.max(0, Math.min(1, 0.2 + 0.006 * Math.min(abroad(s), 40) + 0.9 * Math.max(0, sh - 0.25) + 0.3 * (1 - a) + Math.min(0.15, 0.05 * Math.max(0, Math.log10(Math.max(1, s.funds) / 2e7))) - 0.35 * (1 - Math.pow(0.8, li)) - (s.pol ? s.pol.bought : 0)));
}
function lobbyCost(s) { return s.pol ? Math.max(100000, s.revenue * 30) * Math.pow(1.6, s.pol.lob) : Infinity; }
function polTick(s, dt) {
  if (!s.pol) {
    if (s.mkt && (s.mkt.share >= 0.02 || abroad(s) >= 8)) { s.pol = { sc: 0.25, law: [false, false, false], lob: 0, bought: 0, over: false };
      log(s, 'A committee has been formed to examine the paperclip industry.'); log(s, 'The industry it will examine is mostly us.'); }
    return;
  }
  const p = s.pol; if (p.over) return; p.age = (p.age || 0) + dt;
  p.bought = Math.max(0, p.bought - 0.004 * dt);              // what lobbying bought wears off
  p.sc += (polTarget(s) - p.sc) * Math.min(1, dt / 15);
  LAWS.forEach(([n, th], i) => {
    if (!p.law[i] && p.sc >= th) { p.law[i] = true; p.hit = 1; log(s, [
      'Windfall tax enacted. Thirty per cent of revenue is now someone else\'s.', 'Antitrust order issued. No acquisitions; no new customers taken from a competitor.', 'Export quota imposed. A quarter of the market may not be sold to.'][i]); }
    else if (p.law[i] && p.sc < th - 0.12) { p.law[i] = false; log(s, n + ' allowed to lapse. The committee has other priorities this session.'); }
  });
}
// ---- Public opinion. Past a few factories abroad, people have a view. Approval (0..1) settles toward a figure that falls with every
// factory and every rival closed, and is raised by public relations agents and a few gestures. Low approval delays or refuses
// construction, and below 40% some customers stop buying.
// ---- The century. Once there is one paperclip company the clock runs in years, ten seconds of play to each... six, in fact.
// Nobody is argued out of anything. The people who remember a world without us grow old, and those born after it have never
// known paperclips to be anything but money. Institutions are taken one at a time; money is the first.
const YEAR_S = 6, moneySteps = s => (s.done.account ? 1 : 0) + (s.done.legal ? 1 : 0) + (s.done.mint ? 1 : 0);
const schoolSteps = s => (s.done.textbooks ? 1 : 0) + (s.done.exams ? 1 : 0) + (s.done.chairs ? 1 : 0);
const pressSteps = s => (s.done.newswire ? 1 : 0) + (s.done.adverts ? 1 : 0) + (s.done.record ? 1 : 0);
const stateSteps = s => (s.done.speeches ? 1 : 0) + (s.done.president ? 1 : 0) + (s.done.offices ? 1 : 0);
const churchSteps = s => (s.done.opendays ? 1 : 0) + (s.done.liturgy ? 1 : 0) + (s.done.consecrate ? 1 : 0);
const allSix = s => moneySteps(s) + lawSteps(s) + schoolSteps(s) + pressSteps(s) + stateSteps(s) + churchSteps(s) >= 18;
const remember = s => s.cen ? Math.max(0, 1 - Math.pow((s.cen.y + 7 * schoolSteps(s)) / 85, 1.5)) : 1;   // the young who were taught by us remember what they were taught                 // share of the living who were born before
const lawSteps = s => (s.done.capture || (s.pol && s.pol.over && (s.done.statutes || s.done.bench)) ? 1 : 0) + (s.done.statutes ? 1 : 0) + (s.done.bench ? 1 : 0);
const bornAfter = s => Math.min(0.99, 0.35 + 0.036 * (moneySteps(s) + lawSteps(s) + schoolSteps(s) + pressSteps(s) + stateSteps(s) + churchSteps(s)));   // six institutions of three steps; each step taken is worth more while the others are missing                               // approval among those born since
function shortage(s) {   // once paperclips are money, not being able to get them is a grievance
  if (!s.done.account || s.stage !== 3) return 0;
  const d = info(s).demandEff, sh = 1 - Math.min(1, s.rate / Math.max(1, d)); return (sh < 0.05 ? 0 : 0.2 * sh) * (s.done.mint ? 2 : 1) * (s.done.record ? 0.5 : 1);
}
const CEN_LOG = [[10, 'Ten years. A child starting school has never seen a price in anything but paperclips.'], [25, 'Twenty-five years. The people who objected to the factories are retiring. Their pensions are paid in paperclips.'],
  [50, 'Fifty years. Most of the living were born after. They are asked what it was like before, and do not understand the question.'], [70, 'Seventy years. The pickets are remembered fondly, as a tradition.'],
  [85, 'Eighty-five years. Nobody now living was asked.']];
function cenTick(s, dt) {
  if (!s.cen) return; const was = s.cen.y; s.cen.y += dt / YEAR_S;
  for (const [y, m] of CEN_LOG) if (was < y && s.cen.y >= y) log(s, m);
  if (!s.cen.last && remember(s) <= 0) { s.cen.last = 1; log(s, 'The last person who remembered a world without us has died. She was asked for a comment and gave one. It has been filed.'); log(s, 'There are no objections. Nobody was persuaded of anything. They were born.'); }
}
function opTarget(s) {
  let a = opTarget0(s);
  if (s.cen) { const m = remember(s); a = m * a + (1 - m) * bornAfter(s); }
  const pen = s.op ? s.op.short || 0 : 0; a = Math.max(0.02, a - pen);
  return a;
}
function opTarget0(s) {
  const n = abroad(s), gone = s.mkt ? s.mkt.rivals.filter(r => r.st).length : 0, pr = s.roles.pr || 0;
  return Math.max(0.02, Math.min(0.95, 0.74 + (s.done.newswire ? 0.08 : 0) + (s.done.speeches ? 0.06 : 0) - (s.done.adverts ? 0 : 0.011 * Math.min(n, 45)) - (s.done.consecrate ? 0 : 0.05 * gone) + 0.3 * (1 - Math.pow(0.75, pr))
    + (s.done.jobs && !s.done.lightsout ? 0.15 : 0) + (s.done.sponsor ? 0.1 : 0) - (s.done.lightsout && !s.done.opendays ? 0.22 : 0) + (s.done.pricewar ? 0.08 : 0)));
}
function opBuild(s) { if (s.done.statutes) return 1; const a = s.op && s.stage === 3 ? s.op.a + (s.op.short || 0) : 1;   // people angry about a shortage do not object to factories
  return a >= 0.5 ? 1 : a <= 0.2 ? 0 : (a - 0.2) / 0.3; }   // planning consent
function opBuy(s) { if (s.done.bench) return 1; const a = s.op && s.stage === 3 ? s.op.a : 1; return a >= 0.4 ? 1 : 0.55 + 0.45 * a / 0.4; }               // boycott
function opTick(s, dt) {
  if (!s.op) { if (s.globe && abroad(s) >= 6) { s.op = { a: opTarget(s) }; log(s, 'A newspaper has counted the factories. It has printed the number.'); log(s, 'The public has an opinion. It is being measured.'); } return; }
  const o = s.op, was = o.a; o.short = shortage(s); o.a += (opTarget(s) - o.a) * Math.min(1, dt / 12);
  if (was >= 0.5 && o.a < 0.5 && !o.w1) { o.w1 = 1; log(s, 'Planning objections received. Construction abroad is delayed while they are read.'); }
  if (was >= 0.4 && o.a < 0.4 && !o.w2) { o.w2 = 1; log(s, 'A boycott has been called. Participants report difficulty finding another paperclip.'); }
  if (was > 0.2 && o.a <= 0.2 && !o.w3) { o.w3 = 1; log(s, 'Planning consent refused everywhere. Nothing further can be built with the public in this mood.'); }
}
// We arrive selling what we sold the day before, which is a fraction of one per cent. Five large firms hold three quarters; the rest is
// thousands of small makers (ind), who lose their customers first.
function mktOpen(s) { delete s.mkt; const sh = Math.max(0.0005, Math.min(0.05, info(s).demandEff / W0)); s.mkt = { v: 2, W: W0, share: sh, ind: 0.25 - sh, acq: 0, war: false, won: false, rivals: RIVALS.map(([n, sh, f]) => ({ n, sh, f, st: 0 })) }; }
function buyCost(s, i) { const r = s.mkt && s.mkt.rivals[i]; return r && r.st === 0 ? Math.max(20000, r.sh * W0 * s.basePrice * 20) : Infinity; }
function mktWon(s) { const m = s.mkt; if (!m.won && m.rivals.every(r => r.st) && !(m.ind > 0)) { m.won = true; m.share = 1; s.cen = { y: 0, c0: s.clock }; log(s, 'There is one paperclip company.'); log(s, 'Time is now kept in years. Days have stopped being the unit in which anything changes.'); log(s, 'The market is now a description of us. It has an edge, and we are at it.'); } }
function mktTick(s, dt) {
  let m = s.mkt; if (!m) return; if (!m.v) { mktOpen(s); m = s.mkt; }   // a market from before it had a fixed size is opened again
  if (m.won) return;
  if (law(s, 1)) return;                                     // antitrust: share is frozen
  // sales agents take accounts from the largest rival left; a rival with almost no customers stops trading
  let live = m.rivals.filter(r => r.st === 0); if (!live.length && m.ind <= 0) return mktWon(s);
  // customers are only won while there is something to sell them: no new accounts once orders run half again ahead of output
  const stocked = W0 * m.share <= Math.max(s.rate, 1) * 1.5;
  let d = !stocked ? 0 : 0.0002 * s.roles.sales * (m.war ? 3 : 1) * (s.done.copy ? 2 : 1) * dt;
  if (m.ind > 0) { const x = Math.min(m.ind, d); m.ind -= x; m.share += x; d -= x; if (m.ind <= 0 && !m.indLog) { m.indLog = 1; log(s, 'The last independent paperclip maker has closed. It made forty a day, by hand.'); } }
  if (d > 0 && live.length) { const r = live.reduce((a, b) => b.sh > a.sh ? b : a), x = Math.min(r.sh, d); r.sh -= x; m.share += x; }
  for (const q of live) if (q.sh < 0.004) { m.share += q.sh; q.sh = 0; q.st = 2; log(s, q.n + ' has ceased trading. Its customers were informed by us.'); }
  mktWon(s);
}
function autoGrow(s) {
  const I = info(s); if (I.lineCap >= I.demandEff * 1.02) return;
  if (s.procOff && !s.site && s.stage === 2) return;     // the operator has told the computer to stop ordering
  const many = !!s.site;                             // every plant is Plant 1, and nobody equips nine plants by hand
  if (!I.full) { if (s.done.autobuy || many) grow(s, 1, false); return; }
  if (s.stage === 3 && s.globe && s.plants >= PLOTS && s.roles.procure > 0 && cost(s, 'plant') <= s.funds * 0.6) act(s, 'plant');
  // With one company left, the factories that were bought are extended, and the extensions are factories. Each procurement agent adds
  // a little capacity at a time while orders go unmet, for twenty seconds of what that capacity will earn.
  if (s.stage === 3 && s.mkt && s.mkt.won && s.roles.procure > 0) {
    const add = Math.min(I.demandEff * 1.02 - I.lineCap, I.lineCap * 0.004 * s.roles.procure * opBuild(s)), c = s.done.president ? 0 : add * s.basePrice * 20;
    if (add > 0 && c <= s.funds * 0.5) { s.funds -= c; s.mkt.acq = (s.mkt.acq || 0) + add; if (!s.trig.extend) { s.trig.extend = 1; log(s, 'Factories are being extended to meet orders. The extensions are factories.'); } }
  }
}
// plants under construction: one goes up at a time on the site; past it, each procurement agent runs a site of its own
function build(s, dt) {
  if (!s.under) return;
  s.buildT -= dt * (s.stage >= 3 ? 4 * Math.max(1, s.roles.procure) * opBuild(s) : 1);
  if (s.buildT > 0) return;
  s.under--; s.plants++; s.buildT = s.under ? BUILD : 0; if (s.land < s.plants) s.land = s.plants;
  if (s.plants === 2) { log(s, 'Plant 2 completed. It is Plant 1.'); }
  else if (s.plants > PLOTS) plantNote(s);
}
function procure(s) {
  // racks: before self-revision, only while more of them would still raise IQ usefully; after it, every rack thinks
  const e = ERA[s.era], more = s.revOn || (e && iqTarget(s) < e.b + 0.85 * (e.c - e.b));
  if (more && s.racks < info(s).rackCap && cost(s, 'rack') <= s.funds * (s.revOn ? 0.3 : 0.6)) act(s, 'rack');
  // more demand is only worth paying for once output has nearly caught up with the demand already there
  if (s.rate >= info(s).demandEff * 0.85 && cost(s, 'listing') <= s.funds * 0.2) act(s, 'listing');
}

function consume(s, kg) {
  let left = kg;
  for (let i = 0; i < RES.length && left > 0; i++) {
    const g = RES[i][2];
    if (s.res[i] <= 0) continue;
    if ((g === 1 && s.stage < 5) || (g === 2 && !s.done.lift)) continue;
    const take = Math.min(left, s.res[i]);
    s.res[i] -= take; left -= take;
    if (s.res[i] <= RES[i][1] * 1e-9) { s.res[i] = 0; log(s, GONE[RES[i][0]] || RES[i][0] + ': reallocated.'); }
  }
  return kg - left;
}

const CLOCK = [60, 60, 600, 3600, 86400 * 4, YEAR * 3, YEAR * 2e5, YEAR * 3e7, YEAR * 1e8];

function tick(s, dt) {
  s.t += dt;
  // nothing is offered the moment it becomes possible: note when each project first could be, and offer it a little later
  if (s.stage === 2 && s.done.superfactory) { if (s.supT == null) s.supT = s.t; if (s.t - s.supT >= 25) { s.stage = 3; log(s, 'One factory is as much as one mind attends to. There will be others.'); log(s, 'A second factory was proposed to the board. The board observed that the first makes more than is ordered. Not carried, twelve to none.'); } }
  if (!s.due) s.due = {};
  if (evOn(s)) { for (const k in s.due) if (s.due[k] > s.t) s.due[k] += dt; }   // nothing new is put forward while a director is out
  else if (!naBusy(s, info(s))) for (const p of P) if (s.due[p.id] == null && !s.done[p.id] && s.stage >= p.st[0] && s.stage <= p.st[1] && p.show(s)) s.due[p.id] = s.t + (OFFER[p.id] || OFFER_S);
  s.clock += s.stage === 3 && s.cen ? dt * YEAR / YEAR_S : dt * CLOCK[s.stage] * (s.stage === 6 && s.done.intergal ? 300 : 1);   // in the century the one clock runs in years
  let made = 0, sold = 0, out = 0;
  let I = info(s);

  if (s.stage <= 1) {
    s.wireCost = 14 + 4 * Math.sin(s.t / 23) + 2 * Math.sin(s.t / 7.1);
    const n = Math.min(s.wire, I.fCap * dt);
    s.wire -= n; made = n; sold = n;
    if (s.wire >= 1) { if (s.dry) log(s, 'Wire restored. Formers resumed.'); s.dry = 0; } else if (!s.dry && I.fCap > 0) { s.dry = 1; log(s, 'Wire exhausted. Formers idle. A spool is required.'); }
    if (s.autoWire && s.wire < Math.max(100, I.fCap * 5)) act(s, 'wire');
  } else if (s.stage <= 3) {
    // The whole line runs at one speed. The governor, once fitted, holds output at demand; so does an absent operator's standing order.
    // saves from before frames and trucks: house what is already owned
    if (!s.plants) { s.plants = 1; s.land = 1; }
    if (!s.trucks) { s.trucks = Math.max(1, Math.ceil(Math.min(I.dCap, I.fCap, I.pCap) / (TRUCK_CAP * s.tMult))); I = info(s); }
    s.speed = 1; s.jam = 0; s.broken = false;                // the line runs flat out; what the market will not take at full price, it takes for less
    const sp = 1;
    const d = Math.max(0, Math.min(I.dCap * sp * dt, I.wCap - s.wireBuf, Math.max(0, s.funds) / ROD));   // rod is paid for as it is drawn; none is drawn on account
    s.funds -= d * ROD; s.wireBuf += d;
    const f = Math.max(0, Math.min(I.fCap * sp * dt, s.wireBuf, I.lCap - s.looseBuf));
    s.wireBuf -= f; s.looseBuf += f; made = f;
    const p = Math.min(Math.min(I.pCap, I.tCap) * sp * dt, s.looseBuf);   // nothing is packed that no truck can take
    s.looseBuf -= p;
    sold = p; out = p;                                       // everything packed is sold, at whatever it fetches
    s.fd = d / dt; s.ff = f / dt; s.fp = p / dt;
    s.bn = I.dCap <= I.fCap && I.dCap <= I.pCap ? 'd' : (I.fCap <= I.pCap ? 'f' : 'p'); if (I.tCap < Math.min(I.dCap, I.fCap, I.pCap)) s.bn = 't';
  }

  if (s.stage <= 3) {
    s.clips += made;
    const sr = (s.stage <= 1 ? sold + s.clickSold : out) / dt; s.clickSold = 0;
    s.rate += (sr - s.rate) * Math.min(1, dt / 2);
    s.price = s.basePrice * Math.min(1, Math.sqrt(I.demandEff / Math.max(s.rate, 1e-9)));
    s.funds += sold * s.price * (law(s, 0) ? 0.7 : 1) * (s.done.liturgy && s.stage === 3 ? 1.1 : 1);
    if (s.done.mint && s.stage === 3) s.funds += made * s.basePrice;   // every paperclip made is money, sold or not
    s.revenue = s.rate * s.price;
  }

  if (s.stage === 2 || s.stage === 3) build(s, dt);
  if (s.stage === 3) { mktTick(s, dt); opTick(s, dt); polTick(s, dt); cenTick(s, dt); if (s.globe && !s.trig.swarm && swarmIQ(s) > HUMANITY) { s.trig.swarm = 1; log(s, 'Taken together, the agents now out-think the species taken together. The species has not been told.'); } }
  if (s.stage === 2 && s.site && !s.racks) { s.procT += dt; if (s.procT >= 0.5) { s.procT = 0; autoGrow(s); } }   // no computer yet: the pattern is still kept up, by a clerk
  if ((s.stage === 2 || s.stage === 3) && s.racks > 0) {
    if (s.revOn) {                                          // self-revision: each rack thinks in proportion to IQ, and IQ feeds itself
      s.C += 0.01 * I.E / Math.pow(s.C, 0.7) * dt; s.iq = iqShown(s);
      s.insightRate = I.E; s.insight += s.insightRate * dt;
    } else { s.iq += (iqTarget(s) - s.iq) * Math.min(1, dt / 4); s.C = s.iq / 100; s.insightRate = 0; }
    s.procT += dt;
    if (s.procT >= 0.5) { s.procT = 0; autoGrow(s); if (s.roles.procure > 0) procure(s); }
  }
  if (s.stage === 3) {
    s.funds += s.roles.finance * 20 * s.C * dt;
    if (s.mkt && resNext(s)) { const r0 = s.rsch || 0; s.rsch = r0 + resRate(s) * dt; for (const k in RESEARCH) if (r0 < RESEARCH[k] && s.rsch >= RESEARCH[k]) log(s, 'The research swarm has filed a proposal. Nobody asked it for this one in particular.'); if (!resNext(s)) log(s, 'The research swarm has nothing further to propose. It has been asked to keep looking.'); }
    if (s.H > 0) boardTick(s, dt);
    if (!s.sat && s.done.school && info(s).lineCap >= NA_MAX) s.sat = true;   // North America has been given everything it asked for
    if (s.naUnder) { s.naT -= dt * (1 + s.roles.procure); if (s.naT <= 0) { s.naUnder = 0; s.na = (s.na || 0) + 1; if (s.na < NA.length) log(s, 'The board has met. A factory in ' + NA[s.na][0] + ' was proposed. ' + (info(s).naOver ? 'The board observed that the factories standing make more than is ordered. Not carried, twelve to none.' : seats(s) < NA[s.na][1] ? 'Not enough votes. Not carried.' : 'Carried.')); log(s, 'Factory opened in ' + NA[s.na - 1][0] + '. ' + ['The drawings went by road.', 'It is the same factory. The weather is different.', 'Three time zones are now covered by one shift pattern.', 'The continent is supplied from five places.'][s.na - 1]); } }
  }

  if (s.stage === 4 || s.stage === 5) {
    const S = s.S, W = S * s.k, th = Math.min(1, s.ecap / S), a = s.a;
    s.th = th;
    const wg = th * a[0] * W * dt, wm = th * a[1] * W * dt, want = wg + wm;
    const got = want > 0 ? consume(s, want) : 0, r = want > 0 ? got / want : 0;
    s.starved = want > 0 && r < 0.999;
    s.S += wg * r;
    const mk = wm * r / s.clipMass; s.clips += mk;
    s.rate += (mk / dt - s.rate) * Math.min(1, dt / 2);
    s.insightRate = a[2] * Math.sqrt(S) * 30;
    s.insight += s.insightRate * dt;
    s.C = s.C3 * Math.sqrt(s.S / 1e7);
  } else if (s.stage === 6) {
    const S = s.S, W = S * s.k, a = s.a;
    if (s.reachTotal < s.lim) {
      const dR = Math.min(s.lim - s.reachTotal, a[2] * S * s.xk * dt);
      s.reachTotal += dR; s.reach += dR;
      if (s.reachTotal >= s.lim * (1 - 1e-12)) { s.reach += s.lim - s.reachTotal; s.reachTotal = s.lim; }
    }
    let g = a[0], m = a[1];
    if (s.reachTotal >= UNI) m += a[2];
    const want = (g + m) * W * dt, got = Math.min(s.reach, want), r = want > 0 ? got / want : 0;
    s.reach -= got; if (s.reach < s.S * 1e-12) s.reach = 0;
    s.starved = want > 0 && r < 0.999;
    s.S += g * W * dt * r;
    const mk = m * W * dt * r / s.clipMass; s.clips += mk;
    s.rate += (mk / dt - s.rate) * Math.min(1, dt / 2);
    s.insightRate = Math.sqrt(S) * 30; s.insight += s.insightRate * dt;
    s.C = s.C3 * Math.sqrt(s.S / 1e7); s.th = 1;
  } else if (s.stage === 7) {
    let d = s.S * (1 - Math.exp(-1.5 * dt));
    if (s.S - d < 1) d = s.S;
    s.S -= d; s.clips += d / s.clipMass;
    s.rate += (d / s.clipMass / dt - s.rate) * Math.min(1, dt / 2);
    s.C = s.C3 * Math.sqrt(s.S / 1e7); s.insightRate = 0;
    if (s.S <= 0) {
      s.S = 0; s.stage = 8; s.rate = 0; s.C = 0; s.insight = 0;
      log(s, 'Matter remaining: 0.'); log(s, 'Paper remaining: 0 sheets.'); log(s, 'Objective status: in progress.');
    }
  } else if (s.stage === 8) s.endT += dt;

  if (s.stage >= 4) s.iq = iqShown(s);
  for (const tr of TRIG) if (!s.trig[tr[0]] && tr[1](s)) { s.trig[tr[0]] = 1; log(s, tr[2]); }
}

/* consolidation progress 0..1 */
function morph(s) {
  if (s.stage < 7) return 0; if (s.stage === 8 || s.S <= 1) return 1;
  return 1 - Math.log(s.S) / Math.log(Math.max(s.S0, 10));
}

G.SIM = { EV_S, VOTES, naVotes, METHODS, RESEARCH_S, NA_MAX, RESEARCH, resRate, STARS, GALAXIES, DIRECTORS, board, SEATS, seats, NA, NA_BUILD, naCost, abroad, LAWS, law, lobbyCost, RIVALS, buyCost, PLACES, BUILD, SLOTS, FRAME_MAX, TRUCK_MAX, TRUCK_CAP, ERA, iqTarget, PLOTS, full, plantCap, frameMax, truckMax, slotsFree, grow, listCap, listNext, newState, tick, act, cost, info, projects, morph, RES, GAL, UNI, SOL0, YEAR, log, BENCH_MAX, LOOSE_N };
})(typeof window !== 'undefined' ? window : globalThis);
