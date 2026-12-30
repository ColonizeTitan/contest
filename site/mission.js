// The mission: one playthrough in a fixed order. Plan the trip, choose the people, fly, land, and then run the
// settlement until year 30, with a decision now and then. Each decision is a step of the same kind that the editor
// saves (story.js), so a finished mission is also a draft for the contest.
import * as Sim from './sim.js';
import * as Story from './story.js';
import { PEOPLE, STORY } from './content.js?v=12';

export const PARTS = [['Plan', ['intro', 'ship']], ['People', ['crew', 'seats', 'hold']], ['Voyage', ['storm', 'spin']], ['Landing', ['landing', 'first']], ['Titan', ['work', 'shift', 'pass', 'event', 'end']]];
export const SHIPS = [
  { base: 'oleson2022', name: 'Patience', line: 'Chemical rockets and a long fall past the planets. Engines like these have flown before.' },
  { base: 'nixon2026', name: 'Middle Way', line: 'Nuclear thermal engines and the largest greenhouse. Tested on the ground, never with people.' },
  { base: 'gajeri2020', name: 'Short Cut', line: 'A fusion engine that nobody has built yet. You would land years before the others.' },
];
const SEATS = 3, ROUNDS = 4;
const SPECIALISTS = { ruth: 'medbay', tomas: 'reactor2', yusuf: 'psych', maren: 'seeds', kofi: 'lander2', dev: 'suits' };
// Events on Titan: the picture for each, and the news from the simulation that leads to it.
export const EVENTS = {
  lamps:     { shot: 'dark',    after: ['reactor', 'cold'] },
  breakdown: { shot: 'leak',    after: ['leak', 'medical', 'suit', 'illness'] },
  beds:      { shot: 'garden',  after: ['crop', 'hunger'] },
  people:    { shot: 'meeting', after: ['social'] },
  late:      { shot: 'signal',  after: ['ship'] },
  grow:      { shot: 'photo',   after: ['ship'] },
};
const SHOT = { intro: 'ship', ship: 'ship', crew: 'ship', seats: 'ship', hold: 'ship', storm: 'storm', spin: 'ship', landing: 'landing', first: 'footprint', work: 'town', pass: 'town' };
// Choices that make sense in the editor but not on the way down, or on the ground.
const NOT_NOW = { landing: ['spare'], breakdown: [], beds: [], lamps: [], late: [], people: [], grow: [] };
// Words that suit a mission better than the editor's: c.p has the people and food of this year.
const TELL = {
  work: { say: (c, S) => [S.round ? 'There is always more to do than there are people to do it. What comes first?' : 'The robots that came ahead left one building of each kind. The rest is up to you. What comes first?'] },
  grow: { title: 'The photograph', say: (c) => [`Someone wants a picture of everyone. It takes a while to find all ${c.p.crew.toLocaleString('en-US')} of you.`, 'A couple at the back ask you whether they may have a child here.'] },
};
const SAY = { landing: { cargo: 'Send the cargo down first, and wait until it reports' }, late: { law: 'Pay for the next ships in advance, through escrow' } };

export const fresh = (seed = 1 + Math.floor(Math.random() * 1e6)) => ({ v: 1, seed, base: null, start: null, steps: [], when: [], stage: 'intro', year: 0, round: 0, seen: [], built: {}, job: null, event: null });
export const settings = (S) => S.start ? Story.replay({ start: S.start, steps: S.steps }) : Sim.clean({});
export const run = (S) => Sim.runMission(S.start, S.seed, S.steps.map((x, i) => ({ year: S.when[i], set: x.set })));
export const landing = (S) => Math.ceil(S.start.transit);
export const news = (rows, from, to) => rows.slice(Math.max(0, from - 1), to).flatMap((r) => r.events.map((e) => ({ ...e, year: r.year })));

// Which decision comes next? recent: what the simulation did since the last one, [{ id, year, ok, lost }].
// seen: the events that this mission has already used. Returns a key of EVENTS that is not in seen.
export function pickEvent(recent, seen) {
  const open = Object.keys(EVENTS).filter((k) => !seen.includes(k));
  const weight = (k) => Math.max(-1, ...recent.filter((e) => EVENTS[k].after.includes(e.id)).map((e) => e.lost + (e.ok ? 0 : 1)));
  return open.sort((a, b) => weight(b) - weight(a))[0];
}
export function options(S) { // the choices on the current card
  const scene = S.stage === 'event' ? S.event : S.stage;
  let list = Story.options(scene, settings(S)).filter((x) => !x.nav && !NOT_NOW[scene]?.includes(x.id)).map((x) => ({ ...x, label: SAY[scene]?.[x.id] || x.label }));
  if (scene === 'work') { // three jobs at a time: what the settlement lacks comes first, and nothing is offered twice
    const p = settings(S), need = { food: p.garden < 44, power: p.power < 14, homes: !p.psych, science: !p.suits, fuel: p.spares < 20, ice: p.closure < 94 };
    list = list.filter((x) => !S.built[x.id]).sort((a, b) => need[b.id] - need[a.id]).slice(0, 3);
  }
  return list;
}
export function takeShip(S, base) {
  const start = Sim.clean({ ...Sim.DEFAULTS, ...Sim.baseOf(base).set, ...Object.fromEntries(Object.values(SPECIALISTS).map((k) => [k, false])) });
  return { ...S, base, start, steps: [], when: [], stage: 'crew' };
}
export function decide(S, id) { // one choice: record it, and move to the next card
  const scene = S.stage === 'event' ? S.event : S.stage, L = landing(S);
  const step = Story.choose(scene, id, settings(S)).step;
  const at = { crew: 0, seats: 0, hold: 0, storm: 1, spin: 2, landing: L }[scene] ?? Math.min(Sim.YEARS, S.year + 1);
  S = { ...S, steps: [...S.steps, step], when: [...S.when, at] };
  switch (scene) {
    case 'crew': return { ...S, stage: 'seats' };
    case 'seats': return { ...S, stage: S.steps.filter((x) => x.s === 'seats').length < SEATS ? 'seats' : 'hold' };
    case 'hold': return { ...S, stage: 'storm', year: 1 };
    case 'storm': return { ...S, stage: 'spin', year: Math.min(2, L - 1) };
    case 'spin': return { ...S, stage: 'landing', year: L - 1 };
    case 'landing': return { ...S, stage: 'first', year: L };
    case 'first': return { ...S, stage: 'work' };
    case 'work': return { ...S, stage: 'shift', job: id };
    default: return { ...S, stage: 'work', seen: [...S.seen, scene], round: S.round + 1 };
  }
}
export function pass(S) { // the work is done, and some years go by
  const L = landing(S), year = L + Math.round((Sim.YEARS - L) * (S.round + 1) / ROUNDS);
  const rows = run(S).rows, last = rows.findIndex((r) => r.pop === 0) + 1;
  return { ...S, built: { ...S.built, [S.job]: 1 }, stage: 'pass', since: S.year, year: last ? Math.min(last, year) : year };
}
export function carryOn(S) {
  const rows = run(S).rows;
  if (S.year >= Sim.YEARS || !rows[S.year - 1].pop) return { ...S, stage: 'end' };
  return { ...S, stage: 'event', event: pickEvent(news(rows, S.since + 1, S.year), S.seen) };
}
export function back(S) { // only while planning: nothing has happened yet
  if (!S.steps.length) return { ...S, stage: 'ship', base: null, start: null };
  return { ...S, stage: S.steps.at(-1).s, steps: S.steps.slice(0, -1), when: S.when.slice(0, -1) };
}
export function draft(S) { // what the editor opens
  const path = { start: S.start, steps: S.steps }, w = Story.writeUp(path);
  return { title: '', base: S.base, summary: '', mods: w.mods, risks: w.risks, params: Story.replay(path), path, scene: 'end', mode: 'story', auto: w };
}
export function ending(row) {
  const alive = row.pop / Math.max(1, row.pop + row.dead);
  return !row.pop ? ['Nobody answers the radio', 'Earth keeps calling for a year. The lamps in the greenhouse are still on a timer.']
    : alive >= .85 ? ['A town with a name', 'The children argue about what to call the lake. Nobody has asked for a seat home since the spring.']
    : alive >= .6 ? ['You held on', 'There is a wall by the airlock with names on it, and a dining hall where people talk too loudly.']
    : ['The ones who stayed', 'You know everyone here by their footsteps. Most of the rooms are closed, to save the heat.'];
}

// People without a specialty, so that the settlement looks lived in.
const one = (say) => ({ start: { say, go: [['Back to work.', null]] } });
const OTHERS = [
  { id: 'amara', name: 'Amara', role: 'Cook', suit: 0xe58f6a, at: [4, -3], talk: one('Beans again. If you find anything out here that is not beans, I will name a dish after you.') },
  { id: 'jonas', name: 'Jonas', role: 'Pipefitter', suit: 0x7fb0a0, at: [6.5, 4], talk: one('I sold a house for this seat. It had a garden. I think about the hose, mostly.') },
  { id: 'li', name: 'Li', role: 'Teacher', suit: 0xc9b458, at: [-4, 6.5], talk: one('No pupils yet. I am teaching the hauler to read.') },
  { id: 'paz', name: 'Paz', role: 'Welder', kind: 'welder', suit: 0xc4b2e6, at: [2.5, -7], talk: one('Hot joint. Stand over there.') },
];
const CAST = [...PEOPLE, ...OTHERS];

export function makeMission({ $, $$, h, raw, put, api, icon, usd, many, main, store, live, town3d, converse }) {
  return async function mission() {
    let S = store.get('mission'); if (S?.v !== 1 || (S.stage !== 'intro' && S.stage !== 'ship' && !S.start)) S = fresh();
    const tap = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'; let town = null, shown = '', levelsAt = '', picked = SHIPS[1].base, timer = 0;
    main.innerHTML = put(h`<section class="stage" id="stage" data-mission aria-label="Mission to Titan"><div id="gl"></div>
      <div class="top"><ol class="track" aria-label="Progress"></ol><dl class="vitals"></dl></div>
      <div class="card" id="card"></div>
      <div id="mission" hidden><div><strong role="status" id="hud"></strong><span id="hint"></span></div><button id="guide">Take me there</button><button id="cancel" aria-label="Leave it to the crew" title="Leave it to the crew">×</button></div>
      <div class="controls" hidden><div class="keys"><span>${icon('walk')}${tap} to walk</span><span>${icon('look')}Drag to look</span></div><div class="pad"><button id="talkB">${icon('talk')} Talk</button><button id="flyB">${icon('fly')} Hold to fly</button></div></div>
      <div class="talk" id="talk" role="dialog" aria-label="Conversation" hidden></div></section>`);
    const stage = $('#stage'), card = $('#card'), keep = () => store.set('mission', S);
    const go = (next) => { S = next; keep(); view(true); };
    const seats = () => S.steps.filter((x) => x.s === 'seats').map((x) => x.c);
    const levels = () => Object.fromEntries(['homes', 'food', 'power', 'ice', 'fuel', 'science'].map((k) => [k, 1 + (S.built[k] || 0) + (k === 'homes' || k === 'food' ? Math.floor(S.round / 2) : 0)]));
    let release = null; const hush = () => { $('#talk').hidden = true; release?.(); release = null; };
    const talk = (p, done) => { hush(); release = done; converse($('#talk'), p, { boarded: S.start.crew, ...Object.fromEntries(Object.keys(levels()).map((k) => [k, S.built[k] || 0])) }, () => { hush(); $('#gl canvas')?.focus({ preventScroll: true }); }); };

    function vitals(rows) {
      const p = S.start && settings(S), out = [];
      if (p) { const r = S.year && rows[S.year - 1];
        if (r) out.push(['Year', S.year], ['Alive', r.pop.toLocaleString('en-US')], ['Food', many(r.food, 'month')], ['Morale', r.morale < 30 ? 'Low' : r.morale < 65 ? 'Fair' : 'Good']);
        else out.push(['Crew', p.crew.toLocaleString('en-US')], ['Trip', `${p.transit} years`], ['Odds at year 30', `${Math.round(100 * Sim.manyMissions(p, 120).survive)}%`]);
        out.push(['Cost', usd(Sim.budget(p).total)]); }
      $('.vitals').innerHTML = put(out.map(([k, v]) => h`<div><dt>${k}</dt><dd>${v}</dd></div>`));
      const now = PARTS.findIndex(([, list]) => list.includes(S.stage));
      $('.track').innerHTML = put(PARTS.map(([name], i) => h`<li class="${i < now ? 'done' : ''}" ${i === now && raw('aria-current="step"')}>${name}</li>`));
    }
    const report = (list) => { // the worst first, and no more than a card can hold
      const bad = list.filter((e) => e.lost || !e.ok), fine = list.filter((e) => !e.lost && e.ok && e.id !== 'arrive' && e.id !== 'ship'), ships = list.filter((e) => e.id === 'ship').length;
      const rows = [...bad.sort((a, b) => b.lost - a.lost).slice(0, 3), ...fine.slice(0, 2)].sort((a, b) => a.year - b.year);
      return h`<ul class="news">${rows.map((e) => h`<li class="${e.ok ? '' : 'bad'}"><b>Year ${e.year}. ${e.name}.</b> ${e.text}${e.lost > 0 && ` ${many(e.lost, 'person dies', 'people die')}.`}</li>`)}${ships > 0 && h`<li>${ships === 1 ? 'A supply ship came.' : `${ships} supply ships came.`}</li>`}</ul>`;
    };
    const buttons = (list) => list.map((x) => h`<button class="a" data-c="${x.id}">${x.label}${x.note && h`<small>${x.note}</small>`}</button>`);

    function show(name) { // a camera shot, or the player's own view
      if (!town) { stage.dataset.shot = name || ''; return; }
      { const p = S.start ? settings(S) : Sim.clean({ ...Sim.DEFAULTS, ...Sim.baseOf(picked).set }), key = [p.prop, p.crew, p.radius, p.shield, p.spinG].join(); if (key !== levelsAt) { levelsAt = key; town.setShip(p, Sim.rpm(Math.max(.01, p.spinG), p.radius)); } }
      if (name !== shown || !name) town.film(name); shown = name;
    }
    function view(moved) {
      clearTimeout(timer); hush();
      const rows = S.start ? run(S).rows : [], playing = S.stage === 'shift', row = rows[S.year - 1];
      stage.classList.toggle('exploring', playing); $('.controls').hidden = !playing || !town; card.hidden = playing && !!town; if (!playing) $('#mission').hidden = true;
      vitals(rows);
      if (town) { town.endShift(); town.cast(['ines', 'sunniva', ...seats(), ...OTHERS.map((x) => x.id)]); if (S.year) town.setLevels(levels()); }
      show(playing ? null : S.stage === 'event' ? EVENTS[S.event].shot : S.stage === 'end' ? (row.pop ? 'photo' : 'dark') : SHOT[S.stage]);
      if (S.stage === 'intro') paint(STORY.nav.title, h`<p>${STORY.nav.text[0]}</p><p>You are going to help colonize Titan. Choose a ship, choose who comes, get them down alive, and keep them that way until year 30.</p>`, h`<button class="main" data-go>Choose a ship</button>`);
      else if (S.stage === 'ship') ship();
      else if (playing) work();
      else if (S.stage === 'pass') paint(row.pop ? `Year ${S.year}` : `Year ${S.year}, the last entry`, h`${report(news(rows, S.since + 1, S.year))}<p>${row.pop ? `There are ${row.pop.toLocaleString('en-US')} of you now.` : 'There is no one left to write it down.'}</p>`, h`<button class="main" data-go>${S.year >= Sim.YEARS || !row.pop ? 'See how it ended' : 'Carry on'}</button>`);
      else if (S.stage === 'end') end(row, rows);
      else scene(rows);
      const next = $('[data-go]', card); if (next) next.onclick = () => go(S.stage === 'intro' ? { ...S, stage: 'ship' } : carryOn(S));
      $$('[data-c]', card).forEach((b) => { b.onclick = () => { if (S.stage === 'hold') api('board', 'POST', {}).catch(() => {}); go(decide(S, b.dataset.c)); }; });
      if ($('#undo')) $('#undo').onclick = () => go(back(S));
      if ($('#over')) $('#over').onclick = () => { if (S.stage === 'end' || confirm('Leave this mission and start another?')) go({ ...fresh(), stage: 'ship' }); };
      if (moved && !card.hidden) { card.scrollTop = 0; $('h1', card)?.focus({ preventScroll: true }); if (innerWidth < 800) scrollTo(0, 0); }
    }
    const planning = () => ['crew', 'seats', 'hold'].includes(S.stage);
    function paint(title, body, foot) {
      card.innerHTML = put(h`<h1 tabindex="-1">${title}</h1><div class="say">${body}</div><div class="do">${foot}</div>${S.stage !== 'intro' && S.stage !== 'ship' && h`<p class="small">${planning() && h`<button class="link" id="undo">Go back</button>`}<button class="link" id="over">Start over</button></p>`}`);
    }
    function scene(rows) {
      const id = S.stage === 'event' ? S.event : S.stage, c = Story.look(settings(S)), sc = { ...Story.SCENES[id], ...TELL[id] };
      const present = (t) => PEOPLE.reduce((a, x) => SPECIALISTS[x.id] && !seats().includes(x.id) ? a.replaceAll(x.name, 'Ines') : a, t); // nobody who stayed behind speaks
      if (S.year && rows[S.year - 1]) c.p = { ...c.p, reserve: rows[S.year - 1].food, crew: rows[S.year - 1].pop };
      const left = SEATS - seats().length, L = S.start && landing(S);
      const recent = S.stage === 'spin' ? news(rows, 1, 1) : S.stage === 'landing' ? news(rows, 2, L - 1) : S.stage === 'first' ? news(rows, L, L).filter((e) => e.id !== 'arrive') : [];
      paint(id === 'seats' ? ['One seat left', 'Two seats left', sc.title][left - 1] : sc.title,
        h`${recent.length > 0 && report(recent)}${(id === 'seats' && left < SEATS ? [`${seats().map((k) => PEOPLE.find((x) => x.id === k).name).join(' and ')} ${left === 1 ? 'are' : 'is'} packing.`] : id === 'seats' ? sc.say(c) : sc.say(c, S).map(present)).map((t) => h`<p>${t}</p>`)}`, h`<div class="${id === 'seats' ? 'faces' : ''}">${buttons(options(S))}</div>`);
    }
    function ship() {
      const facts = (x) => { const p = Sim.clean({ ...Sim.DEFAULTS, ...Sim.baseOf(x.base).set }); return `${p.transit} years, ${p.crew} people, ${usd(Sim.budget(p).total)}`; };
      paint('Choose a ship', h`<p>There are three on the pad. Each one starts from a real study.</p>`, h`${SHIPS.map((x) => h`<button class="a" data-ship="${x.base}" aria-pressed="${x.base === picked}"><b>${x.name}</b> <span>${facts(x)}</span><small>${x.line}</small></button>`)}<button class="main" id="take">Take the ${SHIPS.find((x) => x.base === picked).name}</button>`);
      $$('[data-ship]').forEach((b) => { b.onclick = () => { picked = b.dataset.ship; ship(); show('ship'); $(`[data-ship=${picked}]`).focus({ preventScroll: true }); }; });
      $('#take').onclick = () => go(takeShip(S, picked));
    }
    function work() {
      const x = Story.SCENES.work.choices.find((x) => x.id === S.job);
      if (town) return town.startShift(S.job);
      paint(x.label, h`<p>This browser cannot show the settlement in 3D, so the crew does this one without you.</p>`, h`<button class="main" id="auto">See how it goes</button>`); $('#auto').onclick = () => go(pass(S));
    }
    function hud(text, n, phase) {
      $('#mission').hidden = !text; if (!text) return;
      $('#hud').textContent = `${text} · ${n} of 4`; $('#hint').textContent = phase === 'collect' ? `${tap} one to walk over and pick it up.` : 'Walk to a marked place to set one down.';
      $('#guide').hidden = $('#cancel').hidden = false;
    }
    function finished(job) { // let the player see what they built before the years go by
      const next = pass(S), done = { homes: 'The dome is up', food: 'The beds are in', power: 'The reactor is hot', ice: 'The melter is full', fuel: 'The line is open', science: 'The balloons are up' }[job];
      S = { ...S, built: next.built }; town.setLevels(levels(), true);
      $('#mission').hidden = false; $('#hud').textContent = done; $('#hint').textContent = ''; $('#guide').hidden = $('#cancel').hidden = true;
      S = next; keep(); timer = setTimeout(() => { if (stage.isConnected) view(true); }, 2600);
    }
    function end(row, rows) {
      const [title, text] = ending(row), lost = row.dead, p = settings(S), what = {}; for (const e of news(rows, 1, S.year)) if (e.lost) what[e.name] = (what[e.name] || 0) + e.lost;
      const worst = Object.entries(what).sort((a, b) => b[1] - a[1])[0];
      paint(title, h`<p>${text}</p><p>${row.pop ? `${row.pop.toLocaleString('en-US')} people live on Titan in year ${S.year}.` : `It lasted ${S.year} years.`} ${lost ? `${many(lost, 'person', 'people')} died${worst ? `. The worst single cause was this: ${worst[0].toLowerCase()}.` : ', a few at a time.'}` : 'Nobody died.'} It cost ${usd(Sim.budget(p).total)}.</p><p>Your decisions are already written up as a plan. On paper it is flown 200 times, not once, and people judge it.</p>`,
        h`<button class="main" id="enter">Enter this plan in the contest</button><button class="a" id="over">Fly again</button><a href="#/">Visit the shared settlement</a>`);
      $('.small', card)?.remove();
      $('#enter').onclick = () => { if (store.get('draft_mission') && !confirm('Replace the draft from your earlier mission?')) return; store.set('draft_mission', draft(S)); location.hash = '#/edit/new?mission=1'; };
    }
    $('#guide').onclick = () => town?.guide();
    $('#cancel').onclick = () => { town?.endShift(); go(pass(S)); };
    $('#talkB').onclick = () => town?.talkNear();
    $('#talk').addEventListener('keydown', (e) => { if (e.key === 'Escape') { hush(); $('#gl canvas')?.focus({ preventScroll: true }); } });
    const f = $('#flyB'); for (const e of ['pointerdown', 'keydown']) f.addEventListener(e, (x) => { if (e === 'keydown' && x.key !== ' ' && x.key !== 'Enter') return; x.preventDefault(); town?.fly(true); }); for (const e of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) f.addEventListener(e, () => town?.fly(false));
    live.push({ destroy: () => { clearTimeout(timer); town?.destroy(); } });
    const lib = await town3d().catch(() => null); if (!stage.isConnected) return;
    try { if (lib?.hasWebGL()) town = lib.createTown($('#gl'), { people: CAST, welcome: false, onTalk: talk, onShiftDone: finished, onHud: hud }); } catch (e) { console.error(e); }
    if (!town) { $('#gl').replaceChildren(); stage.classList.add('flat'); }
    if (S.stage !== 'intro' && S.stage !== 'ship') picked = S.base;
    view(false);
  };
}
