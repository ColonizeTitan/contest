// Mission simulation and budget generator. Pure functions, no DOM.
// Observed values carry a source. Everything marked "assumed" is a contest assumption
// that you can change here; the site shows the same labels.

export const FACTS = {
  gravity: 0.138,        // Titan surface gravity, Earth g (1.352 m/s2, NASA)
  tempK: 94,             // surface temperature (Huygens, 2005)
  pressureBar: 1.47,     // surface pressure (Huygens, 2005)
  gcrSvPerYear: 0.67,    // deep-space cosmic ray dose, 1.84 mSv/day in cruise (Zeitlin et al. 2013)
  careerLimitSv: 0.6,    // NASA-STD-3001 career limit
  shieldLength: 257,     // g/cm2 for a dose 1/e as large: fitted to Janhunen (2020), 904 g/cm2 for 20 mSv a year
  deathPerSv: 0.05,      // about 5% added lifetime fatal cancer risk per Sv (ICRP 103)
};

export const PROPULSION = {
  chem:   { name: 'Chemical, with gravity assists', min: 6, leo: 9, trl: 8 },   // Cassini took 6.7 years
  ntr:    { name: 'Nuclear thermal', min: 4, leo: 5.5, trl: 5 },
  nep:    { name: 'Nuclear electric', min: 3, leo: 3.5, trl: 4 },
  fusion: { name: 'Fusion', min: 2, leo: 2.5, trl: 2 },
};

// key: [label, min, max, step, unit, group, help]
export const SLIDERS = {
  crew:      ['People on board', 4, 10000, 1, 'people', 'Voyage', ''],
  transit:   ['Travel time', 2, 9, 0.5, 'years', 'Voyage', 'Each propulsion type has a shortest time. A faster trip needs more propellant.'],
  spinG:     ['Artificial gravity', 0, 1.2, 0.01, 'g', 'Voyage', 'Titan itself gives 0.138 g.'],
  radius:    ['Spin radius', 5, 1000, 1, 'm', 'Voyage', 'A short radius needs a fast spin. Most people are comfortable at 2 rpm or less.'],
  shield:    ['Radiation shield', 0, 1000, 5, 'g/cm²', 'Voyage', 'Water or equivalent mass around the cabin. 100 g/cm² is one tonne on each square meter.'],
  closure:   ['Water and air recycled', 50, 99, 1, '%', 'Life support', ''],
  reserve:   ['Food reserve at landing', 3, 72, 1, 'months', 'Life support', ''],
  garden:    ['Greenhouse per person', 0, 60, 1, 'm²', 'Life support', 'About 40 m² feeds one person if there is power for the lamps.'],
  power:     ['Power per person', 1, 40, 0.5, 'kW', 'Life support', 'Sunlight on the ground is about 1/1000 of Earth\'s, so crops need lamps.'],
  spares:    ['Spare parts', 2, 40, 1, '% of dry mass', 'Settlement', ''],
  resupply:  ['Years between supply ships', 0, 12, 1, 'years', 'Settlement', '0 means that no ship ever comes.'],
  arrivals:  ['New colonists on each ship', 0, 100, 5, '% of first crew', 'Settlement', ''],
  births:    ['Births per 1,000 people', 0, 30, 1, 'a year', 'Settlement', 'Nobody knows whether pregnancy is safe at 0.138 g.'],
  launch:    ['Launch cost to low Earth orbit', 100, 5000, 50, '$/kg', 'Cost', ''],
};
export const DEFAULTS = {
  prop: 'nep', crew: 24, transit: 5, spinG: 0.5, radius: 60, shield: 60, closure: 92, reserve: 24, garden: 30, power: 14,
  spares: 12, resupply: 4, arrivals: 25, births: 0, launch: 1500,
  shelter: true, reactor2: true, medbay: true, suits: true, lander2: false, psych: true, seeds: true, hull2: true,
};

// deaths: [without, with] share of the people that one event kills. All rates are assumed.
export const HAZARDS = [
  { id: 'storm',   when: 'transit', p: 0.10, fix: 'shelter',  deaths: [0.06, 0], health: 8, name: 'Solar particle storm', bad: 'The crew had no storm shelter.', good: 'Everyone waited in the storm shelter.' },
  { id: 'landing', when: 'landing', p: 0.12, fix: 'lander2',  deaths: [0.30, 0.02], health: 4, name: 'Lander failure during descent', bad: 'There was no spare lander.', good: 'The spare lander took over.' },
  { id: 'reactor', when: 'surface', p: 0.05, fix: 'reactor2', deaths: [0.15, 0], power: 0.5, name: 'Reactor shutdown', bad: 'The heaters lost power at 94 K.', good: 'The second reactor carried the load.' },
  { id: 'leak',    when: 'surface', p: 0.06, fix: 'hull2',    deaths: [0.05, 0.002], health: 4, name: 'Nitrogen and methane leak into a habitat', bad: 'Methane mixed with the cabin oxygen and burned.', good: 'The double hull contained it.' },
  { id: 'crop',    when: 'surface', p: 0.10, fix: 'seeds',    food: [9, 3], name: 'Crop disease in the greenhouse', bad: 'Every bed grew the same variety.', good: 'The seed bank replaced the crop.' },
  { id: 'medical', when: 'surface', p: 0.16, fix: 'medbay',   deaths: [0.03, 0.003], name: 'Medical emergency', bad: 'Earth is more than an hour away by radio, and there was no surgeon.', good: 'The clinic treated the patients.' },
  { id: 'suit',    when: 'surface', p: 0.12, fix: 'suits',    deaths: [0.025, 0.002], name: 'Suit heater failure outdoors', bad: 'The suits had one heater circuit.', good: 'The second heater circuit held.' },
  { id: 'social',  when: 'surface', p: 0.12, fix: 'psych',    morale: [25, 8], name: 'Serious conflict in the settlement', bad: 'There was no privacy and no mediator.', good: 'Private rooms and a mediator helped.' },
];
export const FIXES = {
  shelter: ['Storm shelter', 4], lander2: ['Spare lander', 30], reactor2: ['Second reactor', 0], hull2: ['Double hull', 0],
  seeds: ['Seed bank with mixed crops', 0.5], medbay: ['Clinic and surgeon', 5], suits: ['Two-circuit suit heaters', 1], psych: ['Private rooms and a mediator', 3],
}; // [name, tonnes for 24 people]; reactor2 and hull2 scale with the design

// Presets. "stated" facts come from each document; the rest are contest assumptions.
// The worker passes these files on from the GitHub repository, so that browsers show them. Newer papers stay with their publishers.
const PDFS = '/PDFs/';
export const BASES = [
  { id: 'benton2012', plan: 'A', name: 'Benton et al. (2012)', title: 'Modular vehicle with a magnetic shield', pdf: PDFS + 'Benton2012.pdf', link: 'Read the PDF (4.0 MB)',
    pic: { src: 'vehicles/benton.webp', note: 'Crew vehicle with its magnetic coil and six round solar arrays, after Figure 3.', alt: 'A long spacecraft with rocket stages at both ends, two drum-shaped cabins, a copper coil and six round solar arrays' },
    stated: 'Crew of 4; about 3.4 rpm for 0.38 g; designed for Mars.', set: { prop: 'chem', crew: 4, transit: 6.5, spinG: 0.38, radius: 29, shield: 30, garden: 10, power: 10, reserve: 48, resupply: 3 } },
  { id: 'sorensen2005', plan: 'B', name: 'Sorensen (2005)', title: 'Tethered spinning station', pdf: PDFS + 'Sorensen2005.pdf', link: 'Read the PDF (1.1 MB)',
    pic: { src: 'vehicles/sorensen.webp', note: 'Inflatable module, capsule and solar arrays, with a used rocket stage at the far end of the tether, after Figure 15.', alt: 'A round cabin and capsule in front, joined by a long thin tether to a small used rocket stage' },
    stated: '1 g at 4 rpm on a 55.9 m arm; designed for low Earth orbit.', set: { prop: 'ntr', crew: 8, transit: 5, spinG: 1, radius: 56, shield: 40, garden: 20 } },
  { id: 'clarke2001', plan: 'C', name: 'Ashmore et al. (2001)', title: 'Clarke Station', pdf: PDFS + 'ClarkeStation2001.pdf', link: 'Read the PDF (0.3 MB)',
    pic: { src: 'vehicles/clarke.webp', note: 'Two habitats, and the used boosters that balance them, around a hub, after Figure 2.', alt: 'A station with two long truss arms that end in cabins, a third arm with used boosters, and a mast with solar arrays' },
    stated: 'Crew of 8; radius 68.4 m; up to 1.2 g at 4 rpm; designed for Earth-Moon L1.', set: { prop: 'nep', crew: 8, transit: 5, spinG: 1.2, radius: 68, shield: 50, garden: 25 } },
  { id: 'carroll2010', name: 'Carroll (2010)', title: 'Long, slow dumbbell', pdf: PDFS + 'Carroll2010.pdf', link: 'Read the PDF (0.9 MB)',
    pic: { src: 'vehicles/carroll.webp', note: 'Fourteen cabins on inflatable tunnels, after Figure 9. The cabins are drawn larger than scale, and the solar arrays are assumed.', alt: 'A long dumbbell: a row of seven cabins at one end, three at the other, and four more along the tunnel between them' },
    stated: 'A 760 m facility at 0.8 rpm, with Mars gravity at one end; designed for low Earth orbit.', set: { prop: 'nep', crew: 16, transit: 4.5, spinG: 0.38, radius: 531, shield: 50 } },
  { id: 'longman2013', name: 'Longman and Skelton (2014)', title: 'Tensegrity torus that grows', pdf: PDFS + 'Longman2013.pdf', link: 'Read the PDF (21.0 MB)',
    pic: { src: 'vehicles/longman.webp', note: 'The first ring inside its water shield, with the mirror that sends it sunlight, after Figures 4.1 and 5.14.', alt: 'A ring-shaped habitat inside a faceted blue shield, behind a wide ring of yellow mirrors and four solar panels' },
    stated: 'Starts at 10 m radius and 1/3 g for 10 people, with water shielding, and then grows.', set: { prop: 'nep', crew: 10, transit: 5, spinG: 0.33, radius: 10, shield: 250, garden: 40, power: 18, arrivals: 60, resupply: 3 } },
  { id: 'hall2016', name: 'Hall (2016)', title: 'Artificial gravity in theory and practice', pdf: PDFS + 'Hall2016.pdf', link: 'Read the PDF (3.6 MB)',
    pic: { src: 'vehicles/hall.webp', note: 'A NASA concept that the paper reviews, from Figure 6.', alt: 'A long truss with a gold crew cabin at one end, a reactor with blue radiators at the other, and tanks in the middle' },
    stated: 'A review: 1 g at 3 rpm needs a 99.4 m radius.', set: { prop: 'nep', crew: 40, transit: 4, spinG: 1, radius: 100, shield: 80, garden: 40, power: 18 } },
  { id: 'summerford2012', name: 'Summerford (2012)', title: 'Colonized interstellar vessel', pdf: PDFS + 'Colonized_Interstellar_Vessel.pdf', link: 'Read the PDF (9.1 MB)',
    pic: { src: 'vehicles/summerford.webp', note: 'Eight bays of five modules around a central core, after Figures 6B and 6C.', alt: 'Eight long bays arranged in a circle around a central core, with round fuel tanks, engines and gold radiators at the back' },
    stated: '10,000 people; 1 g at about 1.5 rpm on a 400 m radius.', set: { prop: 'fusion', crew: 10000, transit: 3, spinG: 1, radius: 400, shield: 450, closure: 98, garden: 45, power: 20, spares: 20, resupply: 8, arrivals: 10, births: 12 } },
  { id: 'armstrong2017', name: 'Armstrong, editor (2017)', title: 'Star Ark, a living spaceship', pdf: PDFS + 'Armstrong2017.pdf', link: 'Read the PDF (18.7 MB)',
    stated: 'A book of essays on self-sustaining habitats; it gives no single vehicle design.', set: { prop: 'fusion', crew: 150, transit: 4, spinG: 0.9, radius: 200, shield: 200, closure: 99, garden: 55, power: 24, resupply: 0, arrivals: 0, births: 10 } },
  { id: 'nixon2026', topic: 'titan', name: 'Nixon, Lu and Ruliffson (2026)', title: 'Living off Titan', pdf: 'https://arxiv.org/pdf/2606.06608', link: 'Read the paper on arXiv',
    stated: 'An inventory of what Titan offers: fuel, water, air, plastics and food. Power must be nuclear, and metals must come from elsewhere. It gives no single vehicle design.', set: { prop: 'ntr', crew: 24, transit: 5, spinG: 0.38, radius: 90, shield: 150, garden: 45, power: 20, spares: 25, reserve: 24, resupply: 3, arrivals: 40 } },
  { id: 'oleson2022', topic: 'titan', name: 'Oleson, Landis, Lorenz et al. (2022)', title: 'Rocket fuel from Titan', pdf: 'https://ntrs.nasa.gov/api/citations/20220016292/downloads/TM-20220016292.pdf', link: 'Read the NASA report',
    pic: { src: 'vehicles/oleson.webp', note: 'The return rocket, fueled and ready to leave Titan, after Figure 1.1.', alt: 'A slim rocket that stands in an open cargo shell on an orange plain, next to a small fuel plant with a dish antenna' },
    stated: 'A robotic mission: a 7-year trip, then about 3,000 kg of methane and oxygen made on Titan in less than 3 years with 1 kW, for the flight home.', set: { prop: 'chem', crew: 6, transit: 7, spinG: 0.38, radius: 60, shield: 200, garden: 40, power: 16, reserve: 60, resupply: 4, lander2: true, trl_ice: 5 } },
  { id: 'gajeri2020', topic: 'titan', name: 'Gajeri, Aime and Kezerashvili (2020)', title: 'Fusion engine to Titan', pdf: 'https://arxiv.org/pdf/2009.12621', link: 'Read the paper on arXiv',
    pic: { src: 'vehicles/gajeri.webp', note: 'Our own idea of the ship: the paper describes the engine but does not draw the vehicle.', alt: 'A spacecraft with a heat shield, gold tanks, two white radiators and an engine wrapped in copper coils' },
    stated: 'A robotic mission: a 2 MW fusion engine reaches Titan in 2.6 years with 1,800 kg of payload, or in less than 2 years with 1,000 kg.', set: { prop: 'fusion', crew: 12, transit: 2.5, spinG: 0.38, radius: 60, shield: 60, garden: 40, power: 25, resupply: 2 } },
  { id: 'janhunen2020', name: 'Janhunen (2020)', title: 'Shielded dumbbell colony', pdf: 'https://arxiv.org/pdf/2004.02241', link: 'Read the paper on arXiv',
    pic: { src: 'vehicles/janhunen.webp', note: 'Two shielded spheres, with a ring road, solar panels and greenhouses, after Figure 1.', alt: 'Two rocky spheres joined by a long shaft, inside a wide ring of solar panels with two green sections' },
    stated: '200 people; 1 g at 2 rpm on a 230 m radius; about 9 tonnes of shield on each square meter; 16 kW for each person; designed for Earth-Moon L5.', set: { prop: 'nep', crew: 200, transit: 5, spinG: 1, radius: 230, shield: 905, garden: 53, power: 16, closure: 97, resupply: 4 } },
  { id: 'chrysalis2025', name: 'Infelise et al. (2025)', title: 'Chrysalis, a generation ship', pdf: 'https://www.canva.com/design/DAGmr3ubC8E/LHHAeeAIGGQe_TkZVs-PXA/view', link: 'Open the design on Canva',
    pic: { src: 'vehicles/chrysalis.webp', note: 'Our own idea, from published descriptions: a very long ship of nested layers with a dome in front.', alt: 'A long cylinder with rows of lit windows, a stepped front that ends in a glass dome, and engines at the back' },
    stated: 'Winner of the Project Hyperion contest: about 1,000 people, give or take 500, on a 58 km fusion ship that travels for about 400 years.', set: { prop: 'fusion', crew: 1000, transit: 3, spinG: 0.9, radius: 1000, shield: 400, closure: 99, garden: 55, power: 24, spares: 20, resupply: 0, arrivals: 0, births: 12 } },
  { id: 'blank', name: 'Blank plan', title: 'Start with the default settings', pdf: null, stated: '', set: {} },
];
export const baseOf = (id) => BASES.find((b) => b.id === id) || BASES[BASES.length - 1];

export function clean(p) { // saved settings are untrusted: clamp every value
  const o = { ...DEFAULTS };
  for (const [k, [, lo, hi]] of Object.entries(SLIDERS)) if (typeof p?.[k] === 'number' && isFinite(p[k])) o[k] = Math.min(hi, Math.max(lo, p[k]));
  for (const k of Object.keys(FIXES)) if (typeof p?.[k] === 'boolean') o[k] = p[k];
  if (Object.hasOwn(PROPULSION, p?.prop)) o.prop = p.prop;
  o.crew = Math.round(o.crew);
  o.transit = Math.max(o.transit, PROPULSION[o.prop].min);
  for (const k of Object.keys(TECH)) { const v = p?.['trl_' + k]; if (Number.isInteger(v) && v >= 1 && v <= 9) o['trl_' + k] = v; }
  return o;
}
export const rpm = (g, r) => Math.sqrt(g * 9.80665 / r) * 60 / (2 * Math.PI);
export const doseRate = (shield) => FACTS.gcrSvPerYear * Math.exp(-shield / FACTS.shieldLength); // one exponential: only a rough guide for thin shields

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const cap = (x, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, x));

export const YEARS = 30;
// changes: [{ year, set }] in order of year. A mission in progress is the same run with later decisions added, so the
// years before a decision never change. Year 0 is before departure.
export function runMission(input, seed = 1, changes = []) {
  let p = clean(input), next = 0;
  while (changes[next]?.year < 1) p = clean({ ...p, ...changes[next++].set });
  const r = rng(seed), rows = [];
  let pop = p.crew, dead = 0, health = 100, morale = 85, parts = 100, food = p.reserve, dose = 0, landed = false, lostPower = 0;
  let spin = rpm(p.spinG, p.radius); const land = Math.ceil(p.transit), trip = p.transit;
  const kill = (share) => { // whole people; the remainder is decided by chance
    const x = pop * share, n = Math.min(pop, Math.floor(x) + (r() < x % 1 ? 1 : 0)); pop -= n; dead += n; return n;
  };
  for (let y = 1; y <= YEARS; y++) {
    while (changes[next]?.year <= y) { // cargo that a decision adds or uses up is on hand at once
      const was = p; p = clean({ ...p, ...changes[next++].set });
      food = cap(food + p.reserve - was.reserve, 0, 72); parts = cap(parts + 2 * (p.spares - was.spares)); spin = rpm(p.spinG, p.radius);
    }
    const events = [], hit = (h) => {
      const ok = p[h.fix], i = ok ? 1 : 0;
      const lost = h.deaths ? kill(h.deaths[i]) : 0;
      if (h.food) food = Math.max(0, food - h.food[i]);
      if (h.morale) morale -= h.morale[i];
      if (h.health) health -= h.health * (ok ? 0.25 : 1);
      if (h.power && !ok) lostPower = h.power;
      if (lost) morale -= Math.min(25, 200 * lost / (pop + lost));
      events.push({ id: h.id, name: h.name, ok, text: ok ? h.good : h.bad, lost });
    };
    const chance = (h) => r() < h.p * (h.when === 'surface' ? 1 + Math.max(0, 50 - parts) / 25 : 1);
    lostPower = 0;
    if (y <= land) {
      const share = Math.min(1, trip - (y - 1));
      dose += doseRate(p.shield) * share;
      health -= share * (9 * Math.max(0, 1 - p.spinG / 0.38) + (spin > 6 ? 6 : spin > 4 ? 3 : spin > 2 ? 1 : 0));
      morale -= share * 3;
      HAZARDS.filter((h) => h.when === 'transit' && chance(h)).forEach(hit);
      if (y === land && pop) {
        landed = true;
        events.push({ id: 'arrive', name: 'Landing on Titan', ok: true, text: 'The first crew is on the ground.', lost: 0 });
        HAZARDS.filter((h) => h.when === 'landing' && chance(h)).forEach(hit);
      }
    } else if (pop) {
      const since = y - land;
      if (p.resupply && since % p.resupply === 0) {
        const n = Math.round(p.crew * p.arrivals / 100);
        pop += n; food += 12 * p.crew / Math.max(1, pop); parts = cap(parts + 25); morale += 5;
        events.push({ id: 'ship', name: 'Supply ship', ok: true, text: n ? `${n.toLocaleString('en-US')} new colonists arrive with cargo.` : 'Cargo arrives.', lost: 0 });
      }
      HAZARDS.filter((h) => h.when === 'surface' && chance(h)).forEach(hit);
      // Power goes to heat and air first, then lamps. 3 kW and 8 kW per person are assumed.
      const wear = parts < 30 ? 0.75 : 1, kw = p.power * (1 - lostPower) * wear;
      const lamps = cap((kw - 3) / 8, 0, 1), grown = Math.min(1.2, p.garden / 40) * lamps * (lostPower ? 0.5 : 1);
      if (kw < 3) { const n = kill(0.12 * (1 - kw / 3)); events.push({ id: 'cold', name: 'Not enough power for heat', ok: false, text: 'People are cold and equipment is freezing.', lost: n }); }
      food = Math.min(72, food + 12 * (grown - 1));
      if (food < 0) {
        const n = kill(Math.min(0.5, -food / 24)); food = 0; health -= 12; morale -= 15;
        events.push({ id: 'hunger', name: 'Food shortage', ok: false, text: 'The reserve is empty and the greenhouse is too small.', lost: n });
      }
      parts = cap(parts - 10 * (1 - p.closure / 200) * (12 / (p.spares + 4)) * (120 / (120 + pop)) - (p.closure > 96 ? 1 : 0)); // bigger towns make parts
      health += (grown > 0.7 ? 1.5 : 0) + (p.medbay ? 1.5 : 0) - 1.5;
      morale += (grown > 0.5 ? 2 : 0) + (p.psych ? 2 : 0) - 2;
      const b = p.births / 1000 * pop; pop += Math.floor(b) + (r() < b % 1 ? 1 : 0);
      const base = 0.004 + 0.03 * Math.max(0, 50 - health) / 50 + 0.02 * Math.max(0, 30 - morale) / 30 + 0.02 * Math.max(0, 25 - parts) / 25;
      const n = kill(base + FACTS.deathPerSv * dose / YEARS);
      if (n / (pop + n) > 0.05) events.push({ id: 'illness', name: 'Illness and accidents', ok: false, text: 'Poor health or worn equipment raised the death rate.', lost: n });
    }
    health = cap(health); morale = cap(morale);
    rows.push({ year: y, phase: y < land ? 'transit' : y === land ? 'landing' : 'surface', pop, dead, food: Math.round(food), health: Math.round(health), morale: Math.round(morale), parts: Math.round(parts), dose, events });
  }
  const end = rows[YEARS - 1], brought = rows.reduce((s, x) => s + x.events.filter((e) => e.id === 'ship').length, 0) * Math.round(p.crew * p.arrivals / 100);
  return { rows, params: p, spin, dose, landed, pop: end.pop, dead: end.dead, came: p.crew + brought,
    selfFed: Math.min(1.2, p.garden / 40) * cap((p.power - 3) / 8, 0, 1) >= 1 };
}

export function manyMissions(input, n = 200) {
  const runs = Array.from({ length: n }, (_, i) => runMission(input, 1000 + i));
  const q = (arr, f) => arr[Math.min(n - 1, Math.floor(f * n))];
  const band = Array.from({ length: YEARS }, (_, y) => { const v = runs.map((m) => m.rows[y].pop).sort((a, b) => a - b); return { year: y + 1, lo: q(v, 0.1), mid: q(v, 0.5), hi: q(v, 0.9) }; });
  const alive = runs.map((m) => m.pop / (m.pop + m.dead)).sort((a, b) => a - b);
  const blame = {};
  for (const m of runs) for (const row of m.rows) for (const e of row.events) if (e.lost) { (blame[e.id] ||= { name: e.name, lost: 0 }).lost += e.lost / n; }
  return { band, holds: runs.filter((m) => m.pop >= m.params.crew * 0.5).length / n, survive: q(alive, 0.5), low: q(alive, 0.1), high: q(alive, 0.9),
    blame: Object.values(blame).sort((a, b) => b.lost - a.lost).slice(0, 4) };
}

// ---------------------------------------------------------------- BUDGET
// [name, readiness today (assumed), first-step cost in $ billions (assumed), used when]
export const TECH = {
  prop:    ['Propulsion', null, 0.9, () => true],
  spin:    ['Spinning cabin', 4, 0.25, (p) => p.spinG > 0.02],
  shield:  ['Radiation shield', 6, 0.15, (p) => p.shield > 0],
  loop:    ['Closed life support', 5, 0.3, (p) => p.closure > 85],
  lander:  ['Heavy Titan lander', 4, 0.6, () => true],
  reactor: ['Surface reactor', 5, 0.5, () => true],
  ice:     ['Ice and methane plant', 4, 0.25, () => true],
  farm:    ['Lamp-lit greenhouse', 5, 0.15, (p) => p.garden > 0],
  cold:    ['Habitat for 94 K ground', 3, 0.2, () => true],
};
export const trlOf = (p, k) => p['trl_' + k] ?? (k === 'prop' ? PROPULSION[p.prop].trl : TECH[k][1]);

export function budget(input) {
  const p = clean(input), n = p.crew, k = PROPULSION[p.prop], people = n ** 0.85;
  // Consumables: 1.8 kg of packed food and 12 kg of water and oxygen per person per day before recycling.
  const kgMonth = 30.4 * (1.8 + 12 * (1 - p.closure / 100)), usdMonth = kgMonth * (50 + p.launch * k.leo);
  const t = { // tonnes sent to Titan
    cabin: 9 * people * (p.hull2 ? 1.12 : 1),
    spin: p.spinG > 0.02 ? 0.03 * p.radius * p.spinG * Math.sqrt(n) : 0,
    shield: 60 * n ** 0.75 * p.shield / 100,       // cabin area assumed 60 m2 x people^0.75
    supplies: n * kgMonth * (p.transit * 12 + p.reserve) / 1000,
    power: 0.1 * p.power * n * (p.reactor2 ? 1.5 : 1),
    garden: 0.06 * p.garden * n,
    lander: 5 * people,
    safety: Object.entries(FIXES).reduce((s, [f, [, m]]) => s + (p[f] ? m : 0), 0) * (n / 24) ** 0.85,
  };
  const dry = t.cabin + t.spin + t.power + t.garden + t.lander + t.safety;
  t.spares = dry * p.spares / 100;
  const mass = Object.values(t).reduce((a, b) => a + b, 0);
  const leo = mass * k.leo * Math.max(1, (k.min + 1) / p.transit) ** 1.5; // tonnes in low Earth orbit
  const rate = 20000 * (Math.max(100, dry) / 100) ** -0.25;               // $/kg of hardware, falling with scale
  const research = Object.entries(TECH).filter(([, [, , , used]]) => used(p)).map(([id, [name, , first]]) => {
    const trl = trlOf(p, id); let cost = 0;
    for (let s = trl; s < 9; s++) cost += first * 1.7 ** Math.max(0, s - 3);  // later steps cost more
    return { id, name, trl, cost: cost * 1e9 };
  });
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const lines = [
    ['Goods', 'Ship, landers and base hardware', (dry + t.spares) * 1000 * rate],
    ['Goods', 'Shield water', t.shield * 1000 * 100],
    ['Goods', 'Food, water and oxygen', t.supplies * 1000 * 50],
    ['Services', 'Launch and propellant to low Earth orbit', leo * 1000 * p.launch],
    ['Services', 'Mission control for 30 years', 30 * (1.5e8 + 2e5 * n)],
    ['Services', 'Crew training', n * 2e6],
    ['Research', 'Technology development to readiness level 9', sum(research.map((x) => x.cost))],
  ].map(([kind, name, cost]) => ({ kind, name, cost }));
  const ships = p.resupply ? Math.floor((YEARS - Math.ceil(p.transit)) / p.resupply) : 0;
  if (ships) lines.push({ kind: 'Services', name: `${ships} supply ships`, cost: ships * (n * kgMonth * 12 + 1000 * dry * 0.05 * (1 + p.arrivals / 20)) * (rate * 0.2 + p.launch * k.leo) });
  const base = sum(lines.map((l) => l.cost));
  lines.push({ kind: 'Reserve', name: 'Contingency, 30%', cost: base * 0.3 });
  const total = base * 1.3;
  return { lines, research, tonnes: t, mass, leo, total, fare: total / n, kgMonth, usdMonth };
}
