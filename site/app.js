import { icon } from './icons.js?v=10';
import * as Sim from './sim.js';
import * as Story from './story.js';
import { STORY, PEOPLE, INTRO } from './content.js?v=12';
import { makeGrants } from './grants.js';
import { makeMission, EVENTS } from './mission.js';

// ---------------------------------------------------------------- basics
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const raw = (s) => ({ raw: s });
const put = (v) => Array.isArray(v) ? v.map(put).join('') : v && typeof v === 'object' && 'raw' in v ? v.raw : v === false || v == null ? '' : esc(v);
const h = (s, ...v) => raw(s.reduce((a, x, i) => a + x + (i < v.length ? put(v[i]) : ''), '')); // escapes everything except h`` results
const main = $('#main');
const store = { get(k) { try { return JSON.parse(localStorage.getItem('titan_' + k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('titan_' + k) : localStorage.setItem('titan_' + k, JSON.stringify(v)); } catch {} } };
const n0 = (x) => Math.round(x).toLocaleString('en-US'), date = (t) => new Date(t).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', ...(typeof t === 'string' ? { timeZone: 'UTC' } : {}) });
const usd = (x) => x >= 1e12 ? `$${(x / 1e12).toFixed(2)} trillion` : x >= 1e9 ? `$${(x / 1e9).toFixed(x < 1e10 ? 1 : 0)} billion` : x >= 1e6 ? `$${(x / 1e6).toFixed(x < 1e7 ? 1 : 0)} million` : `$${n0(x)}`;
const many = (x, one, more = one + 's') => `${n0(x)} ${x === 1 ? one : more}`;
const prose = (s) => raw(esc(s).split(/\n{2,}/).map((p) => `<p>${p.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => u.includes('&#34') || u.includes('&#39') ? u : `<a href="${u}" rel="nofollow ugc noopener">${u}</a>`).replace(/\n/g, '<br>')}</p>`).join(''));
let toastTimer; const toast = (m) => { $('#toast').textContent = m; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 5000); };

let session = store.get('session'), state = null, adminKey = '';
async function api(path, method = 'GET', body, headers = {}) {
  let r; try { r = await fetch('/api/' + path, { method, cache: 'no-store', credentials: 'same-origin', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(session ? { Authorization: 'Bearer ' + session.key } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new Error('Could not reach the server. Check your connection and try again.'); }
  const d = await r.json().catch(() => ({ error: 'The contest server is not running at this address.' }));
  if (!r.ok) { const e = new Error(d.error || 'The request failed.'); e.status = r.status; throw e; }
  return d;
}
const admin = (path, body) => api('admin/' + path, body ? 'POST' : 'GET', body, { 'X-Admin-Key': adminKey });
const menu = $('#menu');
const closeMenu = () => menu.setAttribute('aria-expanded','false');
menu.onclick = () => menu.setAttribute('aria-expanded', menu.getAttribute('aria-expanded') !== 'true');
document.addEventListener('click', e => { if (!menu.contains(e.target)) closeMenu(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { closeMenu(); menu.focus(); }
});
$('.skip').onclick = e => { e.preventDefault(); main.focus(); };
function showWho() { $('#who span').textContent = session ? session.name : 'Sign in'; }
function notice(m) { $('#notice').innerHTML = m ? put(h`<p>${m}</p>`) : ''; }
async function loadState() {
  try { state = await api('state'); const s = state.settings; notice(s.notice || (!s.open ? 'The contest is closed. You can still read the plans.' : s.deadline ? `Entries close at the end of ${date(s.deadline)} (UTC).` : '')); }
  catch (e) { state = state || { settings: { open: true, weights: { judges: 50, votes: 20, elo: 30 } }, counters: {}, you: { boarded: false, shifts: [] }, offline: true }; notice(e.message); }
  return state;
}
const download = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: name.endsWith('.json') ? 'application/json' : 'text/plain' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
const count = (k) => state?.counters?.[k]?.count || 0;

// Any button inside a form: run the job, show the problem next to the form.
function form(el, run) { el.addEventListener('submit', async (e) => { e.preventDefault(); const b = e.submitter || $('button', el), out = $('.err', el) || el.appendChild(Object.assign(document.createElement('p'), { className: 'err' })); out.setAttribute('role', 'alert'); out.textContent = ''; b.disabled = true;
  try { await run(Object.fromEntries(new FormData(el)), b); } catch (x) { out.textContent = x.message; } finally { b.disabled = false; } }); }
const act = (b, run) => b && b.addEventListener('click', async () => { b.disabled = true; try { await run(b); } catch (x) { toast(x.message); } finally { b.disabled = false; } });

// ---------------------------------------------------------------- charts (one series each, table view in <details>)
function nice(max) { const p = 10 ** Math.floor(Math.log10(max || 1)); return [1, 2, 5, 10].map((k) => k * p).find((v) => v >= max) || 1; }
function chart(el, { rows, kind, y, label, tip }) {
  const W = 560, H = 220, L = 52, R = 10, T = 10, B = 26, top = nice(Math.max(1, ...rows.map((r) => r.hi ?? r[y])));
  const X = (i) => kind === 'col' ? L + (i + 0.5) * (W - L - R) / rows.length : L + i * (W - L - R) / Math.max(1, rows.length - 1), Y = (v) => T + (H - T - B) * (1 - v / top);
  const line = (k) => rows.map((r, i) => `${X(i).toFixed(1)},${Y(r[k]).toFixed(1)}`), w = Math.max(1.5, Math.min(22, (W - L - R) / rows.length - 2)), every = Math.ceil(rows.length / 6);
  el.innerHTML = put(h`<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
    ${[0, 0.5, 1].map((f) => h`<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(top * f)}" y2="${Y(top * f)}"/><text x="${L - 8}" y="${Y(top * f) + 4}" text-anchor="end">${top * f >= 1e4 ? n0(top * f / 1e3) + 'k' : (top * f).toLocaleString('en-US')}</text>`)}
    ${kind === 'col' ? rows.map((r, i) => h`<rect class="col" x="${X(i) - w / 2}" y="${Y(r[y])}" width="${w}" height="${Y(0) - Y(r[y])}" rx="${Math.min(2, w / 3)}"/>`) : h`<polygon class="band" points="${[...line('hi'), ...line('lo').reverse()].join(' ')}"/><polyline class="line" points="${line(y).join(' ')}"/>`}
    ${rows.map((r, i) => i % every === 0 && h`<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${r.x}</text>`)}
    <g hidden><line class="cross" y1="${T}" y2="${Y(0)}"/>${kind !== 'col' && h`<circle class="dot" r="4.5"/>`}</g></svg><div class="tip" hidden></div></div>`);
  const svg = $('svg', el), g = $('g', svg), t = $('.tip', el);
  svg.addEventListener('pointermove', (e) => { const b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W, i = Math.max(0, Math.min(rows.length - 1, kind === 'col' ? Math.floor((x - L) / ((W - L - R) / rows.length)) : Math.round((x - L) / ((W - L - R) / Math.max(1, rows.length - 1)))));
    g.removeAttribute('hidden'); $('line', g).setAttribute('x1', X(i)); $('line', g).setAttribute('x2', X(i)); const c = $('circle', g); if (c) { c.setAttribute('cx', X(i)); c.setAttribute('cy', Y(rows[i][y])); }
    t.hidden = false; t.textContent = tip(rows[i]); t.style.left = Math.min(b.width - t.offsetWidth, Math.max(0, X(i) / W * b.width - t.offsetWidth / 2)) + 'px'; });
  svg.addEventListener('pointerleave', () => { g.setAttribute('hidden', ''); t.hidden = true; });
}

// ---------------------------------------------------------------- shared settlement
let live = []; // things to destroy when the page changes
let Town = null; const town3d = async () => Town ||= await import('./town.js?v=15');
const JOB_NAMES = { homes: ['Homes', 'Raise a dome'], food: ['Greenhouse', 'Plant a bed'], power: ['Reactor', 'Service the reactor'], ice: ['Ice works', 'Haul ice'], fuel: ['Methane plant', 'Fill the tanks'], science: ['Science mast', 'Catch air samples'] };
const STAGES = [3, 10, 30, 80, 200]; // shifts that add a building; every job starts with one

function converse(box, p, c, close) { // one crew member; c has the numbers that some lines mention
  const go = (id) => { const t = p.talk[id]; box.hidden = false; box.innerHTML = put(h`<button class="x" aria-label="End the conversation">&times;</button><h3>${p.name}</h3><small>${p.role}</small><p aria-live="polite">${typeof t.say === 'function' ? t.say(c) : t.say}</p>${t.go.map(([text], i) => h`<button class="a" data-i="${i}">${text}</button>`)}`);
    $('.x', box).onclick = close; $$('.a', box).forEach((b) => { b.onclick = () => { const [, next, link] = t.go[b.dataset.i]; next ? go(next) : close(); if (link) location.hash = link; }; }); $('.a', box).focus({ preventScroll: true }); };
  go('start');
}
const guidedPlan = '#/edit/new?base=nixon2026';
async function home() {
  const touch = matchMedia('(pointer: coarse)').matches;
  const action = touch ? 'Tap' : 'Click';
  const saved = store.get('mission'), going = saved?.start && saved.stage !== 'end' && (saved.year ? `year ${saved.year}` : 'before departure');
  main.innerHTML = put(h`<section class="stage" id="stage" aria-label="Shared settlement">
    <div id="gl"></div>
    <div class="hail" id="hail">
      <div class="eyebrow">Saturn’s largest moon</div>
      <h1>Build a home <br>on <em>Titan</em></h1>
      <p>Choose a ship. Choose who comes. Get them down alive, and keep them that way for 30 years.</p>
      <div class="row"><a class="btn" id="play" href="#/mission">${going ? `Continue: ${going}` : 'Start your mission'} ${icon('arrow')}</a>
        <button id="first" disabled>Work a shift</button></div>
    </div>
    <div id="mission" hidden><div><strong role="status" id="hud"></strong><span id="hint"></span></div>
      <button id="guide"></button><button id="cancel" aria-label="Cancel shift" title="Cancel shift">×</button>
    </div>
    <div class="controls">
      <button id="help">${icon('guide')} How to play</button>
      <div class="keys"><span>${icon('walk')}${action} to walk</span><span>${icon('look')}Drag to look</span></div>
      <div class="pad"><button id="reset" title="Return to the starting view" aria-label="Return to the starting view">${icon('reset')}</button>
        <button id="talkB">${icon('talk')} Talk</button><button id="flyB">${icon('fly')} Hold to fly</button></div>
    </div>
    <div class="talk" id="talk" role="dialog" aria-label="Conversation" hidden></div>
    <dialog id="instructions" aria-labelledby="helpTitle"><form method="dialog"><button class="x" aria-label="Close instructions">×</button></form>
      <h2 id="helpTitle">How to play</h2>
      <h3>Explore the settlement</h3>
      <p>You’re in the orange suit. ${action} the ground to walk, drag to look around and hold Fly to rise. Release to glide down. Select a crew member to talk.</p>
      <p>With the scene focused, use ↑ and ↓ or W and S to move forward and back. Use ← and → or A and D to turn. Hold Space to fly over obstacles and press Enter to talk. The circular arrow returns you to the starting view.</p>
      <h3>Work a shift</h3><p>Choose a job, pick up four items where they were unloaded and set each one in its marked place. The guide button walks you there. Each shift counts toward a new building for everyone.</p>
      <h3>Fly a mission</h3><p>This settlement is shared by everyone. <a href="#/mission">Your own mission</a> starts on Earth and takes about ten minutes. At the end you can enter it in the contest.</p>
      <button class="link" id="toNew">Learn more about Titan</button>
    </dialog>
    <p id="fallback" hidden>3D is unavailable. Choose a shift below to contribute or select a crew member to talk.</p>
    </section>
    <div class="wrap page settlement">
    <section style="margin-top:0" id="work"><div class="top"><h2 tabindex="-1">Choose a shift</h2><span id="today"></span></div>
    <p id="sum">Loading today’s shifts…</p><div class="jobs" id="jobs"></div></section>
    <section id="contest" class="box"><h2>Think you can do better on paper?</h2>
      <p>Judges and visitors rank the plans, and the simulator flies each one 200 times. Finish a mission and enter it, or write a plan yourself.</p>
      <div class="row"><a class="btn" href="#/plans">See the plans</a><a href="${guidedPlan}">Write a plan</a></div>
    </section>
    <section><details id="about"><summary>About Titan, the crew and the numbers</summary><div>
    <div id="new"><h2 tabindex="-1">New to Titan?</h2><p>It is Saturn's largest moon, and the only moon with a thick atmosphere. Methane rain feeds rivers, lakes and seas there. The air pressure is about 1.5 times Earth's, so outside you would need oxygen and a heated suit for the extreme cold, but not a pressure suit.</p>
      <div class="intro">${INTRO.map((g) => h`<div><h3 class="kind">${g.kind}</h3><ul>${g.links.map(([u, t, d]) => h`<li><a href="${u}" rel="noopener">${t}</a><br><small>${d}</small></li>`)}</ul></div>`)}</div></div>
    <div class="split" style="margin-top:40px"><div><h2>Shifts each day</h2><p id="totals"></p><div id="hist"></div><details><summary>Show the numbers</summary><div class="scroll" id="histT"></div></details></div><div><h2 id="crew" tabindex="-1">Meet the crew</h2><p>They know the place, and not all of them are people.</p><div class="row" id="folk">${PEOPLE.map((p) => h`<button data-id="${p.id}">${p.name}, ${p.role.toLowerCase()}</button>`)}</div></div></div>
    <div class="top" style="margin-top:40px"><h3>Page colors</h3><div class="seg pill" role="group" aria-label="Page colors">${['System', 'Light', 'Dark'].map((t) => h`<button type="button" data-theme-set="${t.toLowerCase()}">${t}</button>`)}</div></div></div></details></section></div>`);
  const stage = $('#stage'), first = $('#first'), mission = $('#mission'), help = $('#instructions');
  let town = null, busy = false, retry = null;
  const nextJob = () => Object.keys(JOB_NAMES).filter(k => !state.you.shifts.includes(k)).sort((a,b) => count(a)-count(b))[0];
  const jump = el => { el.scrollIntoView({block:'start'}); el.focus({preventScroll:true}); };
  const explore = () => { stage.classList.add('exploring'); $('#hail').hidden = true; };
  function hud(text, n, phase) {
    mission.hidden = !text;
    $('#hud').textContent = phase ? `${text} · ${n} of 4` : text;
    $('#hint').textContent = phase === 'place' ? 'Walk to a marked place to set one down.' : `${action} one to walk over and pick it up.`;
    $('#guide').textContent = 'Take me there';
    $('#guide').hidden = $('#cancel').hidden = false;
  }
  function welcome() {
    closeTalk(); town?.reset(); mission.hidden = true;
    stage.classList.remove('exploring'); $('#hail').hidden = false;
  }
  const levels = () => Object.fromEntries(Object.keys(JOB_NAMES).map((k) => [k, 1 + STAGES.filter((x) => count(k) >= x).length]));
  function numbers() {
    const total = Object.keys(JOB_NAMES).reduce((s, k) => s + count(k), 0);
    $('#totals').textContent = `${many(count('boarded'), 'person has', 'people have')} boarded. Visitors have worked ${many(total, 'shift')} in all.`;
    $('#today').textContent = `${state.you.shifts.length} of 6 done today`;
    $('#sum').textContent = town ? 'This settlement belongs to everyone who visits. Each job is available once a day.' : 'Choose a job and confirm your contribution. You can do each job once a day.';
    first.disabled = busy;
    first.textContent = nextJob() ? 'Work a shift' : 'All shifts done today';
    if (!nextJob()) first.disabled = true;
    $('#jobs').innerHTML = put(Object.entries(JOB_NAMES).map(([k, [name, verb]]) => { const c = count(k), next = STAGES.find((x) => x > c), prev = STAGES.filter((x) => x <= c).at(-1) || 0, done = state.you.shifts.includes(k);
      return h`<div class="job ${k}"><span class="jobIcon">${icon(k)}</span><div><b>${name}</b><br><small>${next ? `${many(next - c, 'shift')} until expansion` : 'Fully built'}</small></div>
        <button data-job="${k}" ${(busy || done) && raw('disabled')}>${done ? 'Done today' : verb}</button>
        <div class="meter"><i style="width:${next ? Math.round(100 * (c - prev) / (next - prev)) : 100}%"></i></div></div>`; }));
    $$('[data-job]').forEach((b) => b.addEventListener('click', () => begin(b.dataset.job)));
    const days = {}; for (const k in JOB_NAMES) for (const r of state.counters[k]?.history || []) days[r.day] = (days[r.day] || 0) + r.count;
    const firstDay = Object.keys(days).sort()[0], rows = []; if (firstDay) for (let t = Math.max(Date.parse(firstDay), Date.parse(state.today) - 59 * 864e5); t <= Date.parse(state.today); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10); rows.push({ d, x: date(d).replace(/, \d+$/, ''), n: days[d] || 0 }); }
    if (rows.length) { chart($('#hist'), { rows, kind: 'col', y: 'n', label: 'Shifts per day, last 60 days', tip: (r) => `${r.x}: ${many(r.n, 'shift')}` }); $('#histT').innerHTML = put(h`<table><thead><tr><th>Day (UTC)<th class="num">Shifts</thead>${rows.filter((r) => r.n).reverse().map((r) => h`<tr><td>${date(r.d)}<td class="num">${n0(r.n)}`)}</table>`); }
    else $('#hist').innerHTML = '<p>No one has worked yet. The landers left one building of each kind, and the rest is up to visitors.</p>';
  }
  async function finish(job) {
    busy = true; retry = null; numbers();
    hud('Saving your shift…'); $('#hint').textContent = '';
    $('#guide').hidden = $('#cancel').hidden = true;
    try {
      const d = await api('shift', 'POST', { job });
      if (!stage.isConnected) return;
      Object.assign(state, d); town?.setLevels(levels(), true);
      $('#hud').textContent = d.incremented ? `Shift complete · ${JOB_NAMES[job][0]}` : 'Already completed today';
      $('#hint').textContent = `${many(count(job),'shift')} contributed here. ${nextJob() ? 'Try another job, or fly your own mission.' : 'Come back tomorrow to work again.'}`;
      $('#guide').textContent = nextJob() ? 'Choose another shift' : 'Start a mission';
    } catch (err) {
      if (!stage.isConnected) return;
      retry = job; $('#hud').textContent = 'Shift not saved'; $('#hint').textContent = err.message;
      $('#guide').textContent = 'Retry';
    } finally {
      if (stage.isConnected) {
        busy = false; numbers(); $('#guide').hidden = $('#cancel').hidden = false;
        $('#cancel').title = 'Dismiss'; $('#cancel').setAttribute('aria-label','Dismiss');
      }
    }
  }
  function begin(job) {
    if (!job || busy || state.you.shifts.includes(job)) return;
    if (town?.shift && !confirm('Leave your current shift and start a new one?')) return;
    if (!town && !confirm(`3D is unavailable. Count one shift for ${JOB_NAMES[job][0]} today?`)) return;
    closeTalk(); retry = null; stage.scrollIntoView({block:'start'});
    $('#cancel').title = 'Cancel shift'; $('#cancel').setAttribute('aria-label','Cancel shift');
    if (!town) { explore(); return finish(job); }
    town.startShift(job); stage.scrollIntoView({block:'start'});
  }
  $('#guide').onclick = () => {
    if (retry) return finish(retry);
    if (town?.shift) return town.guide();
    welcome();
    if (nextJob()) jump($('#work h2')); else location.hash = '#/mission';
  };
  $('#cancel').onclick = () => { town?.endShift(); welcome(); first.disabled ? jump($('#work h2')) : first.focus({preventScroll:true}); };
  $('#reset').onclick = () => { if (town?.shift) town.reset(); else if (!busy) welcome(); };
  let release = null;
  function closeTalk() {
    $('#talk').hidden = true; release?.(); release = null;
    if (!town) { $('#hail').hidden = false; stage.classList.remove('exploring'); }
    else if (stage.classList.contains('exploring')) $('#gl canvas').focus({preventScroll:true});
  }
  function talk(p, done) {
    closeTalk(); explore(); release = done;
    const c = Object.fromEntries(['boarded', ...Object.keys(JOB_NAMES)].map((k) => [k, count(k)]));
    converse($('#talk'), p, c, closeTalk); }
  $('#talk').addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeTalk(); $('canvas')?.focus({ preventScroll: true }); } });
  const colors = () => { const now = store.get('theme') || 'system'; $$('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.themeSet === now)); };
  $$('[data-theme-set]').forEach((b) => { b.onclick = () => { const t = b.dataset.themeSet; store.set('theme', t === 'system' ? null : t); dispatchEvent(new Event('titan-theme')); colors(); }; }); colors();
  $('#help').onclick = () => help.showModal();
  $('#toNew').onclick = () => { help.close(); $('#about').open = true; jump($('#new h2')); };
  first.onclick = () => begin(nextJob());
  $('#folk').addEventListener('click', (e) => { const p = PEOPLE.find((x) => x.id === e.target.dataset.id); if (!p) return; $('#stage').scrollIntoView({ block: 'start' }); town ? town.talkTo(p.id) : talk(p, null); });
  const [lib] = await Promise.all([town3d().catch(() => null),loadState()]);
  if (!stage.isConnected) return;
  try {
    if (lib?.hasWebGL()) town = lib.createTown($('#gl'), {people:PEOPLE, onTalk:talk, onShiftDone:finish, onHud:hud, onExplore:explore});
  } catch (e) { console.error(e); }
  if (town) {
    live.push(town); town.setLevels(levels());
  } else {
    $('#gl').replaceChildren(); stage.classList.add('flat'); $('#fallback').hidden = false;
    $('.keys').remove(); $('.pad').remove();
    $('#instructions h3').nextElementSibling.textContent = 'This browser cannot show the 3D view. Select any name under About Titan to start a conversation.';
    $('#instructions p:nth-of-type(2)').remove();
    $('#instructions h3:nth-of-type(2)').nextElementSibling.textContent = 'Choose a job and confirm your contribution. It counts toward a new building for everyone.';
  }
  numbers();
  const f = $('#flyB'); if (f) { for (const e of ['pointerdown', 'keydown']) f.addEventListener(e, (x) => { if (e === 'keydown' && x.key !== ' ' && x.key !== 'Enter') return; x.preventDefault(); town.fly(true); }); for (const e of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) f.addEventListener(e, () => town.fly(false)); f.oncontextmenu = (e) => e.preventDefault(); $('#talkB').onclick = () => town.talkNear(); }
  const poll = setInterval(async () => { if (document.hidden) return; try { const d = await api('state'); if (!stage.isConnected || busy) return; Object.assign(state, d); numbers(); town?.setLevels(levels(), true); } catch {} }, 45000); live.push({ destroy: () => clearInterval(poll) });
}

// ---------------------------------------------------------------- mission film
function film(el, params) {
  let seed = 1, m, y = 1, timer = null, town = null; const p = Sim.clean(params);
  el.innerHTML = put(h`<div class="film"><div class="stage"><div class="gl" style="position:absolute;inset:0"></div><div class="hud"></div></div><div class="play"><button class="main go">Play</button><input type="range" min="1" max="${Sim.YEARS}" value="1" aria-label="Year of the mission"><button class="again">New chance</button></div><p class="now" style="margin:12px 0 0"></p><ol></ol></div>`);
  const range = $('input', el), stop = () => { clearInterval(timer); timer = null; $('.go', el).textContent = 'Play'; };
  function show() { const r = m.rows[y - 1]; range.value = y; range.setAttribute('aria-valuetext', `Year ${y}`); town?.setYear(r, p); $('.hud', el).textContent = `Year ${y}: ${r.phase === 'transit' ? 'on the way to Titan' : r.phase === 'landing' ? 'landing' : 'on Titan'}`;
    $('.now', el).textContent = r.pop ? `${many(r.pop, 'person', 'people')} alive. Health ${r.health}%, morale ${r.morale}%, food for ${many(r.food, 'month')}, spare parts ${r.parts}%, travel dose ${r.dose.toFixed(2)} Sv.` : 'No one is alive.';
    const ev = m.rows.slice(0, y).flatMap((x) => x.events.map((e) => ({ ...e, y: x.year }))).reverse(); $('ol', el).innerHTML = put(ev.map((e) => h`<li><small>Year ${e.y}</small><div><span class="tag ${e.ok ? 'good' : 'bad'}">${e.name}.</span> ${e.text}${e.lost ? ` ${many(e.lost, 'person dies', 'people die')}.` : ''}</div></li>`)); }
  const run = () => { m = Sim.runMission(p, seed); y = 1; show(); };
  $('.go', el).onclick = () => { if (timer) return stop(); if (y >= Sim.YEARS) y = 1; $('.go', el).textContent = 'Pause'; timer = setInterval(() => { if (y >= Sim.YEARS) return stop(); y++; show(); }, 1100); };
  $('.again', el).onclick = () => { stop(); seed = 1 + Math.floor(Math.random() * 1e6); run(); }; range.oninput = () => { stop(); y = +range.value; show(); };
  live.push({ destroy: () => { clearInterval(timer); town?.destroy(); } }); run();
  town3d().then((lib) => { const box = $('.gl', el); if (!box?.isConnected || !lib.hasWebGL()) return; town = lib.createTown(box, { playable: false }); town.setShip(p, m.spin); show(); }).catch(() => {});
}

// ---------------------------------------------------------------- outcome and budget
const amount = (k, v) => { const u = Sim.SLIDERS[k][4], n = v.toLocaleString('en-US'); return u === '$/kg' ? `$${n}/kg` : u[0] === '%' ? n + u : `${n} ${v === 1 ? u.replace(/^(year|month)s$/, '$1') : u}`; };
const pc = (x) => `${Math.round(x * 100)}%`;
function outcome(el, params, estimate) {
  const p = Sim.clean(params), s = Sim.manyMissions(p), b = Sim.budget(p), one = Sim.runMission(p, 1);
  const verdict = s.survive < 0.5 && s.holds >= 0.25 ? `Supply ships only replace the dead: ${pc(1 - s.survive)} of the people die.` : s.holds >= 0.95 && s.survive > 0.8 ? 'The settlement almost always lasts 30 years.' : s.holds >= 0.75 ? `The settlement usually lasts, but ${pc(1 - s.survive)} of the people die.` : s.holds >= 0.25 ? `The settlement lasts in ${pc(s.holds)} of the runs.` : 'The settlement usually fails.';
  el.innerHTML = put(h`<p class="result">${verdict}</p><div class="pop"></div><small>People alive, from departure to year 30. The line is the middle of 200 simulated missions; 8 in 10 fall in the shaded band.</small>
    <dl class="facts" style="margin-top:16px"><dt>Survive to year 30 (middle run)<dd>${pc(s.survive)}<dt>Spin rate<dd>${p.spinG > 0.01 ? one.spin.toFixed(1) + ' rpm' : 'none'}<dt>Radiation dose on the trip<dd>${one.dose.toFixed(2)} Sv<dt>Grows all of its food<dd>${one.selfFed ? 'Yes' : 'No'}<dt>Total cost<dd>${usd(b.total)}<dt>Cost per passenger<dd>${usd(b.fare)}</dl>
    ${estimate > 0 && h`<p>Your estimate was ${usd(estimate)}, which is ${estimate > b.total ? (estimate / b.total).toFixed(1) + ' times the generated budget.' : pc(estimate / b.total) + ' of the generated budget.'}</p>`}
    ${s.blame.length > 0 && h`<h3>What kills people</h3><p>${s.blame.map((x) => `${x.name} (${x.lost < 1 ? x.lost.toFixed(1) : n0(x.lost)})`).join('; ')}. These are average deaths in one mission.${one.dose > 0.6 ? ' The trip also exceeds the 0.6 Sv career limit that NASA sets.' : ''}</p>`}
    <details><summary>Budget</summary><div class="scroll"><table><thead><tr><th>Item<th>Type<th class="num">2026 dollars</thead>${b.lines.map((l) => h`<tr><td>${l.name}<td>${l.kind}<td class="num">${usd(l.cost)}`)}<tr><th>Total<td><td class="num"><b>${usd(b.total)}</b></table></div><p><small>${n0(b.mass)} tonnes go to Titan, which needs ${n0(b.leo)} tonnes in low Earth orbit. Each person uses ${n0(b.kgMonth)} kg a month, at ${usd(b.usdMonth)}. Prices are contest assumptions.</small></p></details>
    <details><summary>Technology readiness</summary><div class="scroll"><table><thead><tr><th>Technology<th class="num">Level now<th class="num">Cost to reach 9</thead>${b.research.map((r) => h`<tr><td>${r.name}<td class="num">${r.trl}<td class="num">${usd(r.cost)}`)}</table></div></details>
    <details><summary>Population numbers</summary><div class="scroll"><table><thead><tr><th>Year<th class="num">Low<th class="num">Middle<th class="num">High</thead>${s.band.filter((r) => r.year % 3 === 0).map((r) => h`<tr><td>${r.year}<td class="num">${n0(r.lo)}<td class="num">${n0(r.mid)}<td class="num">${n0(r.hi)}`)}</table></div></details>`);
  chart($('.pop', el), { rows: s.band.map((r) => ({ ...r, x: r.year })), kind: 'line', y: 'mid', label: 'People alive by year', tip: (r) => `Year ${r.year}: ${n0(r.mid)} (${n0(r.lo)} to ${n0(r.hi)})` });
}

// ---------------------------------------------------------------- story
function board() {
  const S = { est: store.get('estimate') || '', seats: 24 };
  const paint = (html) => { main.innerHTML = put(h`<div class="wrap page"><div class="story">${html}</div></div>`); main.focus({ preventScroll: true }); scrollTo(0, 0); };
  const intro = () => { paint(h`<h1>${STORY.intro.title}</h1><p class="soft" style="margin-top:12px">Optional story · Step 1 of 3</p><div style="margin-top:22px">${STORY.intro.text.map((t) => h`<p>${t}</p>`)}</div><form><div class="field"><label for="est">Cost of the colony, in billions of dollars</label><input id="est" name="est" type="number" min="0.001" max="1000000" step="any" required value="${S.est && S.est / 1e9}" style="max-width:220px"></div><div class="field"><label for="seats">People on the first ship</label><input id="seats" name="seats" type="number" min="4" max="10000" required value="${S.seats}" style="max-width:220px"></div><button class="main">Estimate ticket price</button></form><p style="margin-top:16px">This is a simulation. No purchase or bid is required. <a href="${guidedPlan}">Skip to the plan editor</a></p>`);
    form($('form'), async (f) => { S.est = f.est * 1e9; S.seats = +f.seats; store.set('estimate', S.est); fare(); }); };
  const fare = () => { const b = Sim.budget({ ...Sim.DEFAULTS, crew: S.seats }); paint(h`<h1>${STORY.fare.title}</h1><p class="soft" style="margin-top:12px">Optional story · Step 2 of 3</p><p class="result" style="margin-top:22px">${usd(S.est / S.seats)} for each passenger</p><p>That is your ${usd(S.est)} divided among ${many(S.seats, 'passenger')}. The contest's budget generator puts a middle-of-the-road design of that size at ${usd(b.total)}, or ${usd(b.fare)} each. It is only a model, and your plan can beat it.</p><div class="row"><button class="main" id="go">Board and choose a plan</button><button id="bk">Change my estimate</button><a href="#/fares">Place a fare bid</a></div>`); $('#go').onclick = nav; $('#bk').onclick = intro; };
  const nav = async () => { paint(h`<h1>${STORY.nav.title}</h1><p class="soft" style="margin-top:12px">Optional story · Step 3 of 3</p><div style="margin-top:22px">${STORY.nav.text.map((t) => h`<p>${t}</p>`)}</div><p id="seat" class="soft">Registering your boarding pass...</p><h2 style="margin-top:32px">Choose a plan to change</h2><p>The voyage continues in the plan editor. Ines flies the plan with you, and each decision that you make changes it. You can also <a href="#/plans">fork another person's plan</a>, or <a href="#/edit/new">start from nothing</a>.</p>${baseList()}`);
    try { const d = await api('board', 'POST', {}); state && Object.assign(state, d); if ($('#seat')) $('#seat').textContent = d.incremented ? `You are passenger number ${n0(d.counters.boarded.count)}.` : `You have already boarded. ${many(d.counters.boarded.count, 'person has', 'people have')} boarded in total.`; } catch (e) { if ($('#seat')) $('#seat').textContent = e.message; } };
  intro();
}
const baseItem = (b) => h`<li class="${b.pic ? 'pictured' : ''}"><div><h3>${b.plan && `Plan ${b.plan}: `}${b.title}</h3><p>${b.id !== 'blank' && b.name + '. '}${b.stated}</p><div class="row"><a class="btn" href="#/edit/new?base=${b.id}">${b.id === 'blank' ? 'Open in the editor' : 'Use this plan'}</a>${b.pdf && h`<a href="${b.pdf}" rel="noopener">${b.link}</a>`}</div></div>${b.pic && h`<figure><img src="${b.pic.src}" alt="${b.pic.alt}" width="960" height="600" loading="lazy"><figcaption>${b.pic.note}</figcaption></figure>`}</li>`;
const baseList = () => { const blank = Sim.baseOf('blank'), rest = Sim.BASES.filter((b) => b !== blank); // newest work about Titan first, then habitats and ships
  return h`<p><small>The vehicle pictures were made for this site. They are not figures from the documents.</small></p><h3 class="kind">About Titan</h3><ul class="bases">${rest.filter((b) => b.topic === 'titan').map(baseItem)}</ul><h3 class="kind">Habitats and ships</h3><ul class="bases">${rest.filter((b) => b.topic !== 'titan').map(baseItem)}</ul><h3 class="kind">From nothing</h3><ul class="bases">${baseItem(blank)}</ul>`; };

// ---------------------------------------------------------------- plans
async function plans() {
  main.innerHTML = put(h`<div class="wrap page"><h1>Plans</h1><p style="margin-top:14px">Explore public entries by score or start a draft. You only need an account to submit. <a href="#/rules">How the score works</a></p><div class="row"><a class="btn main" href="${guidedPlan}">Start with Ines</a><a class="btn" href="#/edit/new">Start from scratch</a><a class="btn" href="#/compare">Compare two plans</a></div><section id="list"><p>Loading plans...</p></section></div>`);
  try { const { plans: L } = await api('plans'); if (!$('#list')) return;
    $('#list').innerHTML = put(L.length ? h`<div class="scroll"><table><thead><tr><th class="num" style="width:3rem">Rank<th>Plan<th class="num">Score<th class="num">Reviewers<th class="num">Votes<th class="num">Comparisons<th class="num">Rating</thead>${L.map((p, i) => h`<tr><td class="num"><b>${i + 1}</b><td style="min-width:240px"><a class="t" href="#/plan/${p.id}">${p.title}</a><br><small>${p.author}; from ${Sim.baseOf(p.base).name}; ${many(p.comments, 'comment')}</small><td class="num"><b>${p.score.toFixed(1)}</b><td class="num">${p.judge == null ? 'none yet' : `${p.judge} (${p.judgeN})`}<td class="num">${n0(p.votes)}<td class="num">${n0(p.games)}<td class="num">${n0(p.elo)}`)}</table></div>` : h`<h2>No plans are public yet</h2><p>Be the first. Choose one of the documents that started the contest, change it, and submit it.</p>`) + put(h`<section style="margin-top:48px"><h2>Starting documents</h2>${baseList()}</section>`); }
  catch (e) { $('#list').innerHTML = put(h`<p class="err">${e.message}</p>`); }
}

async function plan(id) {
  main.innerHTML = '<div class="wrap page"><p>Loading the plan...</p></div>';
  let d; try { d = await api('plans/' + id); } catch (e) { main.innerHTML = put(h`<div class="wrap page"><h1>This plan is not available</h1><p style="margin-top:14px">${e.message}</p><a class="btn" href="#/plans">See all plans</a></div>`); return; }
  const cur = d.revisions.find((r) => r.id === d.live_rev) || d.revisions[0], base = Sim.baseOf(cur.base), s = d.standing, judge = !!store.get('judge');
  const wait = d.mine && d.revisions[0].status !== 'live' && d.revisions[0];
  main.innerHTML = put(h`<div class="wrap page"><h1 style="max-width:24ch">${cur.title}</h1><p style="margin-top:12px" class="soft">By ${d.author}. Based on ${base.pdf ? h`<a href="${base.pdf}">${base.name}</a>` : 'a blank plan'}.${d.parent && h` Forked from <a href="#/plan/${d.parent.id}">${d.parent.title}</a>.`}</p>
    ${wait && h`<p class="err">${wait.status === 'pending' ? 'Your latest version is waiting for approval. Only you can see it.' : wait.status === 'returned' ? `Your latest version was returned${wait.note ? ': ' + wait.note : '.'}` : ''}</p>`}
    ${s && h`<p><b>Rank ${s.rank} of ${s.of}, with a score of ${s.score.toFixed(1)}.</b> ${many(s.votes, 'vote')}; ${s.judgeN ? `${s.judge} of 100 from ${many(s.judgeN, 'reviewer')}` : 'no reviewer marks yet'}; rating ${n0(s.elo)} after ${many(s.games, 'comparison')}.</p>`}
    <div class="row">${s && !d.mine && h`<button class="${d.voted ? '' : 'main'}" id="vote" aria-pressed="${d.voted}">${d.voted ? 'Remove my vote' : 'Vote for this plan'}</button>`}${d.mine && h`<a class="btn main" href="#/edit/${id}">Edit</a>`}<a class="btn" href="#/edit/new?fork=${id}">Fork this plan</a></div>
    ${cur.path && h`<section><h2>Decisions in the story</h2><p>${d.author} played these decisions, in this order. Fork the plan from any of them, and choose differently.</p><ol class="steps" style="max-width:820px">${cur.path.steps.map((x, k) => { const t = Story.describe(x, cur.path, k); return t && h`<li><div><b>${t.label}</b><small>${t.scene}. <a href="#/edit/new?fork=${id}&at=${k}">Fork here and choose differently</a></small></div></li>`; })}</ol></section>`}
    <section class="split wide"><div><h2>Watch the mission</h2><div id="film"></div></div><div class="box"><h2>30-year simulation</h2><div id="out"></div></div></section>
    <section class="split wide"><div class="prose"><h2>Summary</h2>${prose(cur.summary)}${cur.mods && h`<h2 style="margin-top:28px">Changes to the base plan</h2>${prose(cur.mods)}`}<h2 style="margin-top:28px">Risks and what to do about them</h2>${prose(cur.risks)}</div>
      <div><h2>Settings</h2><dl class="facts">${(() => { const p = Sim.clean(cur.params); return [h`<dt>Propulsion<dd>${Sim.PROPULSION[p.prop].name}`, ...Object.entries(Sim.SLIDERS).map(([k, v]) => h`<dt>${v[0]}<dd>${amount(k, p[k])}`), ...Object.entries(Sim.FIXES).map(([k, v]) => h`<dt>${v[0]}<dd>${p[k] ? 'Yes' : 'No'}`)]; })()}</dl>${d.forks.length > 0 && h`<h3>Forks</h3><p>${d.forks.map((f, i) => h`${i > 0 && '; '}<a href="#/plan/${f.id}">${f.title}</a>`)}</p>`}</div></section>
    ${judge && s && !d.mine && h`<section class="box"><h2>Review this plan</h2><form id="mark"><div class="split">${[['survival', 'Survival', 'Would the people live?'], ['engineering', 'Engineering', 'Could it be built?'], ['living', 'Living conditions', 'Is it fair and bearable?'], ['cost', 'Cost', 'Is the budget honest and low?']].map(([k, l, q]) => h`<div class="field"><label for="m-${k}">${l}</label><small>${q} 0 is worst and 10 is best.</small><input id="m-${k}" name="${k}" type="number" min="0" max="10" required value="${d.mark?.[k]}"></div>`)}</div><button class="main">${d.mark ? 'Change my marks' : 'Save my marks'}</button></form></section>`}
    <section><h2>Versions</h2><div class="scroll"><table>${d.revisions.map((r, i) => h`<tr><td>${date(r.created)}<td>${r.title}${d.mine && r.status !== 'live' && ` (${r.status === 'pending' ? 'waiting' : r.status})`}<td>${d.revisions[i + 1] && h`<button class="link" data-diff="${i}">Show changes</button>`}`)}</table></div><div id="diff" class="diff"></div></section>
    <section><h2>Comments</h2>${d.comments.length ? d.comments.map((c) => h`<div class="prose" style="border-top:1px solid var(--rule);padding-top:12px"><b>${c.author}</b> <small>${date(c.created)}${c.status === 'pending' && '; waiting for approval'}</small>${prose(c.body)}</div>`) : s && h`<p>No comments yet. Ask the author something.</p>`}
      ${s && (session ? h`<form id="say"><div class="field"><label for="c">Your comment</label><textarea id="c" name="body" maxlength="2000" required></textarea></div><button class="main">Post comment</button></form>` : h`<p><a href="#/account">Sign in</a> to comment.</p>`)}</section></div>`);
  outcome($('#out'), cur.params); film($('#film'), cur.params);
  act($('#vote'), async () => { if (!session) { location.hash = '#/account'; return; } await api(`plans/${id}/vote`, 'POST', { on: !d.voted }); toast(d.voted ? 'Vote removed.' : 'Voted.'); route(); });
  if ($('#say')) form($('#say'), async (f) => { const r = await api(`plans/${id}/comments`, 'POST', f); toast(r.comments.at(-1).status === 'pending' ? 'Your first comment is waiting for approval.' : 'Comment posted.'); route(); });
  if ($('#mark')) form($('#mark'), async (f) => { await api(`plans/${id}/mark`, 'POST', f); toast('Marks saved.'); route(); });
  $$('[data-diff]').forEach((b) => { b.onclick = () => { const a = d.revisions[+b.dataset.diff + 1], z = d.revisions[+b.dataset.diff], flat = (r) => [r.title, r.summary, r.mods, r.risks, ...Object.entries(r.params).sort().map(([k, v]) => `${Sim.SLIDERS[k]?.[0] || Sim.FIXES[k]?.[0] || k}: ${v}`)].join('\n').split('\n'); $('#diff').innerHTML = put(diff(flat(a), flat(z)).map(([t, x]) => t === '+' ? h`<div><ins>+ ${x}</ins></div>` : h`<div><del>- ${x}</del></div>`)) || '<p>Nothing changed.</p>'; }; });
}
function diff(a, b) { // longest common subsequence, changed lines only
  a = a.slice(0, 800); b = b.slice(0, 800); const L = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1)); for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0; while (i < a.length || j < b.length) { if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; } else if (j >= b.length || (i < a.length && L[i + 1][j] >= L[i][j + 1])) out.push(['-', a[i++]]); else out.push(['+', b[j++]]); } return out; }

// ---------------------------------------------------------------- editor
// A small picture for the scenes that have one, from the same camera shots as the mission.
const STILLS = { dose: 'ship', spin: 'ship', storm: 'storm', landing: 'landing', first: 'footprint', food: 'garden', vote: 'meeting', ...Object.fromEntries(Object.entries(EVENTS).map(([k, x]) => [k, x.shot])) };
async function edit(id, q) {
  const isNew = id === 'new', flown = isNew && q.get('mission'), slot = 'draft_' + (flown ? 'mission' : isNew ? (q.get('fork') ? 'fork' + q.get('fork') + (q.get('at') === null ? '' : 'at' + q.get('at')) : q.get('base') ? 'base_' + Sim.baseOf(q.get('base')).id : 'new') : id); // one draft for each starting point
  let f = { title: '', base: 'blank', summary: '', mods: '', risks: '', params: {}, path: null, scene: 'hub', mode: 'story', auto: { mods: '', risks: '' } }, parent = null;
  const at = q.get('at') === null ? null : Math.max(0, Math.floor(+q.get('at')) || 0);
  try {
    if (!isNew || q.get('fork')) { const d = await api('plans/' + (isNew ? q.get('fork') : id)); const r = isNew ? d.revisions.find((x) => x.id === d.live_rev) : d.revisions[0]; f = { ...f, title: isNew ? `${r.title} (fork)`.slice(0, 120) : r.title, base: r.base, summary: r.summary, mods: r.mods, risks: r.risks, params: r.params, path: isNew ? null : r.path };
      if (isNew && at !== null && r.path && at < r.path.steps.length) { // fork from one decision: replay the ones before it, and ask that question again
        f.path = { start: r.path.start, steps: r.path.steps.slice(0, at) }; f.params = Story.replay(f.path); f.scene = r.path.steps[at].s;
        const was = Story.writeUp(r.path), now = Story.writeUp(f.path); f.auto = now; for (const k of ['mods', 'risks']) f[k] = f[k].includes(was[k]) ? f[k].replace(was[k], () => now[k]).trim() : f[k];
      } if (isNew) parent = d.id; else if (!d.mine) throw new Error('You can edit only your own plans. You can fork this one.'); }
    else if (q.get('base')) { f.base = Sim.baseOf(q.get('base')).id; f.params = { ...Sim.DEFAULTS, ...Sim.baseOf(f.base).set }; }
  } catch (e) { main.innerHTML = put(h`<div class="wrap page"><h1>This plan cannot be opened</h1><p style="margin-top:14px">${e.message}</p></div>`); return; }
  const saved = store.get(slot), useSaved = !!saved;
  const restored = useSaved && !flown && JSON.stringify(saved) !== JSON.stringify(f); if (useSaved) f = { ...f, ...saved };
  f.params = Sim.clean({ ...Sim.DEFAULTS, ...f.params }); if (!Story.SCENES[f.scene]) f.scene = 'hub'; if (f.base === 'blank' && !parent && !useSaved) f.mode = 'all';
  const groups = [...new Set(Object.values(Sim.SLIDERS).map((s) => s[5]))], est = store.get('estimate') || 0;
  // People and radius cover several orders of magnitude, so those sliders are logarithmic.
  const LOG = { crew: 1, radius: 1 }, toR = (k, v) => LOG[k] ? 1000 * Math.log(v / Sim.SLIDERS[k][1]) / Math.log(Sim.SLIDERS[k][2] / Sim.SLIDERS[k][1]) : v, fromR = (k, v) => LOG[k] ? Math.round(Sim.SLIDERS[k][1] * (Sim.SLIDERS[k][2] / Sim.SLIDERS[k][1]) ** (v / 1000)) : +v;
  const slider = (k) => { const [name, lo, hi, step, , , help] = Sim.SLIDERS[k]; return h`<div class="slider"><div class="top"><label for="s-${k}">${name}</label><output id="o-${k}" for="s-${k}"></output></div>${help && h`<small>${help}</small>`}<input type="range" id="s-${k}" data-k="${k}" min="${LOG[k] ? 0 : lo}" max="${LOG[k] ? 1000 : hi}" step="${LOG[k] ? 1 : step}"></div>`; };
  main.innerHTML = put(h`<div class="wrap page"><h1>${flown ? 'Your mission, on paper' : isNew ? 'Write a plan' : 'Edit your plan'}</h1><p style="margin-top:14px">${f.base !== 'blank' && h`Starting point: <b>${Sim.baseOf(f.base).title}</b>. `}${flown ? 'Your decisions are below, already written up. Give the plan a title and a summary, change what you would do differently, and submit it.' : 'Make decisions with Ines or adjust the settings yourself. Check the 30-year results, then complete the written plan.'} Your draft stays in this browser until you submit it.</p>${restored && h`<p>This is your saved draft. <button class="link" id="fresh">Discard draft</button></p>`}
    <div class="seg" role="group" aria-label="How to change the plan"><button type="button" data-mode="story">Play the story</button><button type="button" data-mode="all">All settings</button></div>
    <div class="row" style="margin-bottom:22px"><button class="link" id="toResult">See results</button><button class="link" id="toWritten">Go to written plan</button></div>
    <form class="split" id="ed"><div id="tale"></div><div id="dials">
      <div class="field"><label for="base">Base plan</label><select id="base">${Sim.BASES.map((b) => h`<option value="${b.id}" ${b.id === f.base && raw('selected')}>${b.id === 'blank' ? b.name : `${b.name}: ${b.title}`}</option>`)}</select><small id="stated"></small></div>
      <div class="field"><label for="prop">Propulsion</label><select id="prop">${Object.entries(Sim.PROPULSION).map(([k, v]) => h`<option value="${k}">${v.name} (${v.min} years or more)</option>`)}</select></div>
      ${groups.map((g, i) => h`<details ${i < 2 && raw('open')}><summary>${g}</summary><div>${Object.keys(Sim.SLIDERS).filter((k) => Sim.SLIDERS[k][5] === g).map(slider)}</div></details>`)}
      <details open><summary>Safety equipment</summary><div>${Object.entries(Sim.FIXES).map(([k, [n]]) => h`<label class="check"><input type="checkbox" data-fix="${k}">${n}</label>`)}</div></details>
      <details><summary>Technology readiness today</summary><div><p><small>1 is an idea and 9 is proven in flight. Lower levels cost more research. The defaults are contest assumptions; change them if you have better evidence, and say why in your text.</small></p>${Object.entries(Sim.TECH).map(([k, [n]]) => h`<div class="row" style="justify-content:space-between;padding:4px 0"><label for="t-${k}">${n}</label><input id="t-${k}" data-trl="${k}" type="number" min="1" max="9" style="width:84px"></div>`)}</div></details>
    </div><div class="stick box"><h2>30-year simulation</h2><div id="out"></div></div>
    <div style="grid-column:1/-1"><h2>Watch the mission</h2><div id="film"><button type="button" id="watch">Watch with these settings</button></div></div>
    <div style="grid-column:1/-1"><h2 tabindex="-1" id="written">The written plan</h2>
      <div class="field"><label for="title">Title</label><input id="title" name="title" required minlength="3" maxlength="120" value="${f.title}"></div>
      <div class="field"><label for="summary">Summary</label><small>What the plan is, in a few sentences.</small><textarea id="summary" name="summary" required maxlength="4000">${f.summary}</textarea></div>
      <div class="field"><label for="mods">Changes to the base plan (optional)</label><textarea id="mods" name="mods" maxlength="20000">${f.mods}</textarea></div>
      <div class="field"><label for="risks">Risks and what to do about them</label><small>Include the problems that the simulation does not cover. <button type="button" class="link" id="seed">Insert the main risks from the simulation</button></small><textarea id="risks" name="risks" required maxlength="20000" style="min-height:200px">${f.risks}</textarea></div>
      ${session ? h`<button class="main">Submit for approval</button><p style="margin-top:12px"><small>A person reads each version before it becomes public. By submitting, you release your text under the contest licenses (AGPL-3.0-or-later or Apache-2.0).</small></p>` : h`<p><a href="#/account">Sign in or create an account</a> to submit. Your draft will be here when you come back.</p>`}</div></form></div>`);
  for (const [id,selector] of [['#toResult','.stick h2'], ['#toWritten','#written']]) {
    $(id).onclick = () => { const el = $(selector); el.tabIndex = -1; el.focus(); el.scrollIntoView({block:'start'}); };
  }
  const P = f.params; let due;
  const setP = (p) => { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, p); };
  const mode = (m) => { f.mode = m; $('#tale').hidden = m !== 'story'; $('#dials').hidden = m === 'story'; $$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === m)); keep(); if (m === 'story') tale(); };
  // The story writes its own part of the text. It replaces only text that it wrote, and never the player's words.
  const write = () => { const w = f.path ? Story.writeUp(f.path) : { mods: '', risks: '' }; for (const k of ['mods', 'risks']) { const old = f.auto[k]; f[k] = old && f[k].includes(old) ? f[k].replace(old, () => w[k]).trim() : [f[k].trim(), w[k]].filter(Boolean).join('\n\n'); f.auto[k] = w[k]; $('#' + k).value = f[k]; } };
  let told = null;
  function tale(focus) {
    const c = Story.look(P), sc = Story.SCENES[f.scene], steps = f.path ? f.path.steps : [], hubby = f.scene === 'hub', been = new Set(steps.map((x) => x.s));
    const visited = { trip: ['dose', 'spin'], land: ['landing', 'first'], live: ['food', 'beds'], break: ['breakdown'], people: ['people', 'vote'], grow: ['grow'], money: ['money'] };
    const pic = STILLS[f.scene]; $('#tale').innerHTML = put(h`<div class="scene">${pic && h`<img src="scenes/${pic}.webp" alt="" width="640" height="300">`}<h2 tabindex="-1">${sc.title}</h2>${told && h`<p class="soft"><b>${told}</b></p>`}<div aria-live="polite">${sc.say(c, steps).map((t) => h`<p>${t}</p>`)}</div><div class="${hubby ? 'hubs' : ''}">${Story.options(f.scene, P).map((x) => h`<button type="button" class="a" data-c="${x.id}">${x.label}${hubby && visited[x.id]?.some((v) => been.has(v)) && h`<small>You have been here</small>`}</button>`)}</div>${!hubby && f.scene !== 'end' && h`<p style="margin:14px 0 0"><button type="button" class="link" id="skip">Skip this and go back to Ines</button></p>`}</div>
      ${steps.length > 0 && h`<h2 style="margin-top:32px">Your decisions</h2><ol class="steps">${steps.map((x, k) => { const t = Story.describe(x, f.path, k); return t && h`<li><div><b>${t.label}</b><small>${t.scene}. <button type="button" class="link" data-re="${k}">Go back and choose again</button></small></div></li>`; })}</ol><p><small>Going back also undoes the later decisions, and any setting that you changed by hand.</small></p>`}`);
    $$('#tale [data-c]').forEach((b) => { b.onclick = () => { const was = Story.look(P), x = Story.choose(f.scene, b.dataset.c, P); if (x.step) { f.path ||= { start: { ...P }, steps: [] }; f.path.steps.push(x.step); setP(x.after); write(); const now = Story.look(P), pt = (z) => Math.round(z * 100); const live_ = pt(was.m.survive) !== pt(now.m.survive), bill = usd(was.b.total) !== usd(now.b.total); told = [live_ && `People alive after 30 years: ${pt(was.m.survive)}%, now ${pt(now.m.survive)}%.`, bill && `Cost: ${usd(was.b.total)}, now ${usd(now.b.total)}.`].filter(Boolean).join(' ') || 'The simulation does not change, but the written plan does.'; } else told = null; f.scene = x.next; change(); tale(true); }; });
    $$('#tale [data-re]').forEach((b) => { b.onclick = () => { const k = +b.dataset.re, sc2 = f.path.steps[k].s; f.path = { start: f.path.start, steps: f.path.steps.slice(0, k) }; setP(Story.replay(f.path)); f.scene = sc2; told = null; write(); if (!f.path.steps.length) f.path = null; change(); tale(true); }; });
    if ($('#skip')) $('#skip').onclick = () => { f.scene = 'hub'; told = null; keep(); tale(true); };
    if (focus) { $('#tale h2').focus({ preventScroll: true }); if ($('#tale').getBoundingClientRect().top < 0) $('#tale').scrollIntoView({ block: 'start' }); }
  }
  const sync = () => { for (const k in Sim.SLIDERS) { $('#s-' + k).value = toR(k, P[k]); $('#o-' + k).textContent = amount(k, P[k]); } $('#prop').value = P.prop; for (const k in Sim.FIXES) $(`[data-fix=${k}]`).checked = P[k]; for (const k in Sim.TECH) $('#t-' + k).value = Sim.trlOf(P, k); const b = Sim.baseOf(f.base); $('#stated').innerHTML = put(b.stated && h`In the document: ${b.stated} Other settings are contest assumptions. <a href="${b.pdf}" rel="noopener">${b.link}</a>`); };
  const keep = () => store.set(slot, f), calc = () => { clearTimeout(due); due = setTimeout(() => { if ($('#out')) { const open = $$('#out details').map((d) => d.open); outcome($('#out'), P, est); $$('#out details').forEach((d, i) => { d.open = open[i]; }); } }, 60); };
  const change = () => { Object.assign(P, Sim.clean(P)); sync(); keep(); calc(); };
  $$('[data-k]').forEach((r) => { r.oninput = () => { P[r.dataset.k] = fromR(r.dataset.k, r.value); change(); }; }); $$('[data-fix]').forEach((c) => { c.onchange = () => { P[c.dataset.fix] = c.checked; change(); }; });
  $$('[data-trl]').forEach((c) => { c.onchange = () => { P['trl_' + c.dataset.trl] = Math.min(9, Math.max(1, Math.round(+c.value) || 1)); change(); }; }); $('#prop').onchange = (e) => { P.prop = e.target.value; delete P.trl_prop; change(); };
  $('#base').onchange = (e) => { f.base = e.target.value; for (const k of Object.keys(P)) delete P[k]; Object.assign(P, Sim.clean({ ...Sim.DEFAULTS, ...Sim.baseOf(f.base).set })); if (f.path) { f.path = { start: { ...P }, steps: [] }; write(); f.path = null; } f.scene = 'hub'; change(); };
  for (const k of ['title', 'summary', 'mods', 'risks']) $('#' + k).oninput = (e) => { f[k] = e.target.value; keep(); };
  $('#watch').onclick = () => film($('#film'), P); if ($('#fresh')) $('#fresh').onclick = () => { if (!confirm('Discard this draft and its decisions?')) return; store.set(slot, null); route(); };
  $('#seed').onclick = () => { const s = Sim.manyMissions(P), t = [...s.blame.map((b) => `${b.name}: about ${b.lost.toFixed(1)} deaths in an average mission. Mitigation: `), ...Object.entries(Sim.FIXES).filter(([k]) => !P[k]).map(([, [n]]) => `This plan has no ${n.toLowerCase()}. Reason: `)].join('\n\n'); $('#risks').value = f.risks = (f.risks ? f.risks + '\n\n' : '') + t; keep(); };
  if (session) form($('#ed'), async () => { const body = { title: f.title, base: f.base, summary: f.summary, mods: f.mods, risks: f.risks, params: f.params, path: f.path && f.path.steps.length ? f.path : null, parent }; const r = isNew ? await api('plans', 'POST', body) : await api('plans/' + id, 'PUT', body); store.set(slot, null); toast('Submitted. It becomes public after approval.'); location.hash = '#/plan/' + r.id; }); else $('#ed').addEventListener('submit', (e) => e.preventDefault());
  $$('[data-mode]').forEach((b) => { b.onclick = () => mode(b.dataset.mode); });
  change(); mode(f.mode);
}

// ---------------------------------------------------------------- compare, fares, account
const needName = (why) => h`<div class="wrap page"><h1>${why}</h1><p style="margin-top:14px">You need a name and a secret key first. It takes a few seconds, and no email address is necessary.</p><a class="btn main" href="#/account">Sign in or create an account</a></div>`;
async function compare() {
  if (!session) { main.innerHTML = put(needName('Which plan is better?')); return; }
  main.innerHTML = put(h`<div class="wrap page"><h1>Which plan is better?</h1><p style="margin-top:14px">Each answer moves both plans in the rating. The server chooses the pair, and you see each pair once.</p><div id="pr"><p>Loading two plans...</p></div></div>`);
  const show = (d) => { const el = $('#pr'); if (!el) return; if (!d.a) { el.innerHTML = put(h`<h2 style="margin-top:32px">There is nothing to compare now</h2><p>${d.compared ? 'You have compared every pair. New pairs appear when new plans become public.' : 'This needs at least two public plans by other people.'}</p><a class="btn" href="#/plans">See the plans</a>`); return; }
    const side = (p, k) => { const s = Sim.manyMissions(p.params), b = Sim.budget(p.params), q = Sim.clean(p.params); return h`<div class="box"><h2>${p.title}</h2><div class="prose">${prose(p.summary)}</div><dl class="facts"><dt>People<dd>${n0(q.crew)}<dt>Travel time<dd>${q.transit} years<dt>Survive to year 30<dd>${pc(s.survive)}<dt>Total cost<dd>${usd(b.total)}</dl><div class="row"><button class="main" data-c="${k}">This one is better</button><a href="#/plan/${p.id}">Read it all</a></div></div>`; };
    el.innerHTML = put(h`<div class="pair" style="margin-top:28px">${side(d.a, 'a')}${side(d.b, 'b')}</div><div class="row" style="margin-top:20px"><button data-c="tie">They are equally good</button></div>`); $$('[data-c]', el).forEach((b) => act(b, async () => { $$('[data-c]', el).forEach((x) => { x.disabled = true; }); try { show(await api('pair', 'POST', { choice: b.dataset.c })); toast('Saved.'); } catch (e) { toast(e.message); show(await api('pair')); } })); };
  try { show(await api('pair')); } catch (e) { $('#pr').innerHTML = put(h`<p class="err">${e.message}</p>`); }
}
async function fares() {
  main.innerHTML = put(h`<div class="wrap page"><h1>Fare bids</h1><p style="margin-top:14px">What would you pay for a seat to Titan? A bid is not binding, and nobody will ask you for money. The table shows amounts and dates, but never names.</p><div id="b"><p>Loading bids...</p></div></div>`);
  const show = (d) => { const el = $('#b'), m = d.mine; if (!el) return; const p = d.bids.map((x) => x.price).sort((a, b) => a - b), med = p.length ? p[Math.floor(p.length / 2)] : 0;
    el.innerHTML = put(h`<section class="split" style="margin-top:32px"><div><h2>${d.bids.length ? `${many(d.bids.length, 'bid')} for ${many(d.seats, 'seat')}` : 'No bids yet'}</h2>${d.bids.length > 0 && h`<p>The bids add up to ${usd(d.total)}. The middle bid is ${usd(med)} for each seat.</p><div class="scroll"><table><thead><tr><th class="num">Price per seat<th class="num">Seats<th>Leave<th>Return</thead>${d.bids.slice(0, 100).map((x) => h`<tr><td class="num"><b>$${n0(x.price)}</b><td class="num">${n0(x.passengers)}<td>${x.depart ? date(x.depart) : 'any date'}<td>${x.ret ? date(x.ret) : 'one way'}`)}</table></div>`}</div>
      <div class="box"><h2>${m ? 'Your bid' : 'Place a bid'}</h2>${session ? h`<form><div class="field"><label for="price">Price per seat, in dollars</label><input id="price" name="price" type="number" min="0" max="1000000000000" step="1" required value="${m?.price}"></div><div class="field"><label for="pas">Seats</label><input id="pas" name="passengers" type="number" min="1" max="10000" required value="${m?.passengers ?? 1}"></div><div class="field"><label for="dep">Leave Earth (optional)</label><input id="dep" name="depart" type="date" value="${m?.depart}"></div><div class="field"><label for="ret">Return to Earth (optional)</label><small>Leave this empty to stay.</small><input id="ret" name="ret" type="date" value="${m?.ret}"></div><div class="row"><button class="main">${m ? 'Change my bid' : 'Place a bid'}</button>${m && h`<button type="button" id="wd">Withdraw it</button>`}</div></form>` : h`<p><a href="#/account">Sign in or create an account</a> to bid.</p>`}</div></section>`);
    if (session) form($('form', el), async (f) => { show(await api('bids', 'POST', f)); toast('Bid saved.'); }); act($('#wd'), async () => { show(await api('bids', 'DELETE')); toast('Bid withdrawn.'); }); };
  try { show(await api('bids')); } catch (e) { $('#b').innerHTML = put(h`<p class="err">${e.message}</p>`); }
}
const keyBox = (key) => h`<p class="key">${key}</p><div class="row"><button class="main" id="copy">Copy the key</button><button id="dl">Save it as a file</button></div>`;
function keyActions(name, key) { act($('#copy'), async () => { await navigator.clipboard.writeText(key); toast('Copied.'); }); $('#dl').onclick = () => download('titan-key.txt', `Colonize Titan\nName: ${name}\nSecret key: ${key}\n`); }
async function account() {
  if (!session) {
    main.innerHTML = put(h`<div class="wrap page"><h1>Your account</h1><p style="margin-top:14px">New here? Choose a public name and save the secret key you receive. Returning visitors can sign in with their key.</p><section class="split" style="margin-top:32px"><div class="box"><h2>Create an account</h2><form id="reg"><div class="field"><label for="rn">Public name</label><input id="rn" name="name" required minlength="2" maxlength="40" autocomplete="nickname"></div><div class="field"><label for="re">Email (optional)</label><small>Only the contest administrator can see it. The site never sends mail.</small><input id="re" name="email" type="email" maxlength="200" autocomplete="email"></div><label class="check"><input type="checkbox" name="agree" value="1" required><span>I am at least 13, and I agree to the <a href="/terms">terms</a> and the <a href="/privacy">privacy policy</a>.</span></label><button class="main" style="margin-top:14px">Create account</button></form></div>
      <div class="box"><h2>I have a key</h2><form id="in"><div class="field"><label for="ik">Secret key</label><input id="ik" name="key" required autocomplete="off" spellcheck="false" placeholder="titan-..."></div><button class="main">Sign in</button></form></div></section></div>`);
    form($('#reg'), async (f) => { const r = await api('register', 'POST', { ...f, agree: !!f.agree }); session = r; store.set('session', r); store.set('judge', null); showWho(); main.innerHTML = put(h`<div class="wrap page"><h1>Keep this key</h1><p style="margin-top:14px">You are ${r.name}. This key is the only way to sign in on another device, and the site cannot send it to you again.</p>${keyBox(r.key)}<p style="margin-top:28px"><a href="#/plans">Go to the plans</a></p></div>`); keyActions(r.name, r.key); });
    form($('#in'), async (f) => { const old = session; session = { key: f.key.trim() }; try { const m = await api('me'); session.name = m.name; store.set('session', session); showWho(); route(); } catch (e) { session = old; throw e.status === 401 ? new Error('No account has that key. Check for missing characters.') : e; } });
    return;
  }
  main.innerHTML = '<div class="wrap page"><p>Loading...</p></div>';
  let me; try { me = await api('me'); } catch (e) { if (e.status === 401) { session = null; store.set('session', null); showWho(); toast('That key no longer works. Sign in again.'); return account(); } main.innerHTML = put(h`<div class="wrap page"><p class="err">${e.message}</p></div>`); return; }
  store.set('judge', me.judge || null);
  const word = { pending: 'waiting for approval', live: 'public', returned: 'returned to you', replaced: 'replaced' };
  main.innerHTML = put(h`<div class="wrap page"><h1>${me.name}</h1>${me.judge && h`<p style="margin-top:14px">You are a reviewer. Open any plan to mark it for the leaderboard.</p>`}${me.officer && h`<p style="margin-top:14px"><a class="btn main" href="#/office">Open the grant office</a></p>`}${me.panels.map((p) => h`<p style="margin-top:14px"><b>Grant judge:</b> <a href="#/round/${p.id}">${p.title}</a>${p.status === 'invited' && ' (answer the invitation)'}</p>`)}<section class="split" style="margin-top:32px"><div><h2>Your plans</h2>${me.plans.length ? h`<table>${me.plans.map((p) => h`<tr><td><a class="t" href="#/plan/${p.id}">${p.title}</a><br><small>${p.status === 'removed' ? 'removed by the administrator' : `Latest version: ${word[p.rev_status]}`}${p.note && `. ${p.note}`}</small>`)}</table>` : h`<p>You have not submitted a plan.</p><a class="btn main" href="${guidedPlan}">Start with Ines</a><a class="btn" href="#/edit/new">Start from scratch</a>`}</div><div class="box"><h2>Your secret key</h2><details><summary>Show the key</summary><div>${keyBox(session.key)}</div></details><p><small>Save the key before you sign out. The site cannot send it to you.</small></p><button id="out">Sign out of this browser</button></div></section>
    <section><h2>Your data</h2><p>Download everything that the site stores about you, or delete your account. The <a href="/privacy">privacy policy</a> says what deletion cannot remove.</p><div class="row"><button id="exp">Download my data</button></div><details style="margin-top:18px"><summary>Delete my account</summary><form id="del"><p>This removes your plans, votes, bids, comments, email address and name. It cannot be undone.</p><div class="field"><label for="cf">Type your public name to confirm</label><input id="cf" name="confirm" required autocomplete="off"></div><button>Delete my account</button></form></details></section></div>`);
  act($('#exp'), async () => download('titan-my-data.json', JSON.stringify(await api('me/export'), null, 1)));
  form($('#del'), async (f) => { await api('me/delete', 'POST', f); session = null; store.set('session', null); store.set('judge', null); showWho(); toast('Your account is deleted.'); location.hash = '#/'; });
  keyActions(me.name, session.key); $('#out').onclick = () => { session = null; store.set('session', null); store.set('judge', null); showWho(); route(); };
}

// ---------------------------------------------------------------- rules, admin
async function rules() { await loadState(); const w = state.settings.weights, t = w.judges + w.votes + w.elo, s = (x) => pc(x / t);
  main.innerHTML = put(h`<div class="wrap page"><h1>Rules</h1><div style="margin-top:22px"><p>Anyone can enter, as often as they like. Start from a document, from another person's plan, or from nothing. ${state.settings.deadline ? `Entries close at the end of ${date(state.settings.deadline)} (UTC).` : 'No closing date is set.'} The leaderboard itself offers no prize. Money is awarded only in <a href="#/grants">grant rounds</a>, which have their own official rules.</p></div>
    <section><h2>Leaderboard score</h2><p>This score never affects a grant. Every plan gets a score from 0 to 100 from three parts. A part counts only after it has been used on at least one plan.</p><table style="max-width:68ch"><tr><th>Reviewers<td>${s(w.judges)}<td>Invited reviewers mark survival, engineering, living conditions and cost from 0 to 10.<tr><th>Comparisons<td>${s(w.elo)}<td>People see two plans and choose one. An Elo rating records the results.<tr><th>Votes<td>${s(w.votes)}<td>One vote for each name on each plan. The plan with the most votes gets full marks here.</table><p style="margin-top:14px">You cannot vote for, compare or review your own plan.</p></section>
    <section><h2>Grants</h2><p>A separate panel decides each grant round. Votes and ratings have no part in it, every judge must mark every entry, conflicts are public, ties are settled by the marks, and two officers must approve each important step. <a href="#/grants">See the grants and the money</a></p></section>
    <section><h2>The story in the editor</h2><p>When you change an existing plan, the editor plays the voyage as a branching story. The scenes come from the weak points of that plan. Your decisions change its settings, become part of the written plan, and are saved with it, so another person can fork your plan from any one of them.</p></section>
    <section><h2>What the simulation is</h2><p>It is a simple model that runs one mission year by year, 200 times, with random accidents. Titan's gravity, temperature and pressure, and the cosmic ray dose, are measured values. Accident rates, prices, masses and technology levels are assumptions made for this contest. The radiation shield formula is fitted to one published design (Janhunen, 2020). The result does not change a plan's score; it gives people something to argue with. <a href="sim.js">Read the code</a></p></section>
    <section><h2>What the site keeps</h2><p>It keeps your public name, a hash of your key, your email address if you gave one, and what you submit. A cookie stops a browser from counting a shift twice. A salted hash of your network address limits abuse. There are no trackers. The <a href="/privacy">privacy policy</a> has the details.</p></section>
    <section><h2>Licenses</h2><p>Your text is released under the AGPL-3.0-or-later or Apache-2.0, like the <a href="https://github.com/ColonizeTitan/contest">original contest</a>. The base documents belong to their authors, so this site links to them.</p></section></div>`); }

async function adminPage() {
  if (!adminKey) { main.innerHTML = put(h`<div class="wrap page"><h1>Administration</h1><form style="margin-top:22px"><div class="field"><label for="ak">Admin key</label><small>This is the ADMIN_KEY secret from the Pages settings. It is forgotten when you close or reload this page.</small><input id="ak" name="k" type="password" required autocomplete="off"></div><button class="main">Open</button></form></div>`); form($('form'), async (f) => { adminKey = f.k; try { await admin('queue'); } catch (e) { adminKey = ''; throw e; } adminPage(); }); return; }
  let q; try { q = await admin('queue'); } catch (e) { toast(e.message); return; } const s = q.settings;
  main.innerHTML = put(h`<div class="wrap page"><h1>Administration</h1><section><h2>${q.revisions.length ? many(q.revisions.length, 'plan version') + ' waiting' : 'No plans are waiting'}</h2>${q.revisions.map((r) => h`<div class="box" style="margin-bottom:20px"><h3>${r.title}</h3><p><small>${r.live_rev ? `New version of plan ${r.plan_id}` : 'New plan'} by ${r.author}${r.email && ` (${r.email})`}, ${date(r.created)}, from ${Sim.baseOf(r.base).name}</small></p><div class="prose">${prose(r.summary)}<details><summary>Changes and risks</summary><div>${prose(r.mods)}${prose(r.risks)}</div></details></div><div class="field"><label for="n${r.id}">Note to the author (optional)</label><input id="n${r.id}" maxlength="1000"></div><div class="row"><button class="main" data-rev="${r.id}" data-ok="1">Make public</button><button data-rev="${r.id}">Return to the author</button></div></div>`)}</section>
    <section><h2>${q.comments.length ? many(q.comments.length, 'comment') + ' waiting' : 'No comments are waiting'}</h2>${[...q.comments, ...q.recent].map((c) => h`<div style="border-top:1px solid var(--rule);padding:12px 0" class="prose"><small>${c.author} on <a href="#/plan/${c.plan_id}">plan ${c.plan_id}</a>, ${c.status === 'live' ? 'public' : 'waiting'}</small>${prose(c.body)}<div class="row">${c.status !== 'live' && h`<button class="main" data-com="${c.id}" data-ok="1">Make public</button>`}<button data-com="${c.id}">Remove</button></div></div>`)}</section>
    <section class="split"><div class="box"><h2>Contest settings</h2><form id="set">${[['judges', 'Reviewer weight'], ['votes', 'Vote weight'], ['elo', 'Comparison weight']].map(([k, l]) => h`<div class="field"><label for="w-${k}">${l}</label><input id="w-${k}" name="${k}" type="number" min="0" max="100" required value="${s.weights[k]}"></div>`)}<div class="field"><label for="dl">Closing date (optional, UTC)</label><input id="dl" name="deadline" type="date" value="${s.deadline}"></div><div class="field"><label for="no">Message at the top of every page (optional)</label><input id="no" name="notice" maxlength="500" value="${s.notice}"></div><h3 style="margin-top:26px">Who runs the site</h3><p><small>The terms and the privacy policy show this. It is necessary before grants can start.</small></p>${[['oname', 'Person or organization', s.operator?.name], ['oemail', 'Contact email', s.operator?.email], ['oaddress', 'Postal address', s.operator?.address], ['olaw', 'Governing law, for example: the law of the State of California, USA', s.operator?.law]].map(([k, l, v]) => h`<div class="field"><label for="${k}">${l}</label><input id="${k}" name="${k}" value="${v}"></div>`)}<label class="check"><input type="checkbox" name="closed" ${s.closed && raw('checked')}>Close the contest now</label><button class="main" style="margin-top:14px">Save settings</button></form></div>
    <div><div class="box"><h2>Leaderboard reviewers</h2><p>${q.judges.length ? q.judges.join('; ') : 'There are no reviewers yet. A reviewer needs an account first.'}</p><form id="jud"><div class="field"><label for="jn">Public name</label><input id="jn" name="name" required></div><div class="row"><button class="main" value="1">Make a reviewer</button><button value="">Remove</button></div></form></div><div class="box" style="margin-top:20px"><h2>Grant officers</h2><p>${q.officers.length ? q.officers.join('; ') : 'There are no officers yet.'} Grants need at least two different people, because nobody can approve their own proposal.</p><form id="off"><div class="field"><label for="on">Public name</label><input id="on" name="name" required></div><div class="row"><button class="main" value="1">Make an officer</button><button value="">Remove</button></div></form></div><div class="box" style="margin-top:20px"><h2>Lost keys</h2><form id="key"><div class="field"><label for="kn">Public name</label><small>The old key stops working. Check who is asking first.</small><input id="kn" name="name" required></div><button>Make a new key</button><p id="nk"></p></form></div><div class="box" style="margin-top:20px"><h2>Remove a plan</h2><form id="rem"><div class="field"><label for="ri">Plan number</label><small>The number is at the end of the plan's address.</small><input id="ri" name="id" type="number" min="1" required></div><button>Remove the plan</button></form></div></div></section><p class="soft" style="margin-top:48px">From the <a href="https://github.com/ColonizeTitan/contest">Titan Colonization Plan Contest</a>, started by Jim Salsman in 2016. AGPL-3.0-or-later or Apache-2.0.</p></div>`);
  $$('[data-rev]').forEach((b) => act(b, async () => { await admin('review', { id: +b.dataset.rev, ok: !!b.dataset.ok, note: $('#n' + b.dataset.rev).value }); toast(b.dataset.ok ? 'The plan is public.' : 'Returned.'); adminPage(); }));
  $$('[data-com]').forEach((b) => act(b, async () => { await admin('comment', { id: +b.dataset.com, ok: !!b.dataset.ok }); toast('Done.'); adminPage(); }));
  form($('#set'), async (f) => { await admin('settings', { weights: { judges: +f.judges, votes: +f.votes, elo: +f.elo }, deadline: f.deadline, notice: f.notice, closed: !!f.closed, operator: f.oname || f.oemail ? { name: f.oname, email: f.oemail, address: f.oaddress, law: f.olaw } : null }); await loadState(); toast('Settings saved.'); });
  form($('#jud'), async (f, b) => { await admin('judge', { name: f.name, on: !!b.value }); toast('Saved.'); adminPage(); }); form($('#off'), async (f, b) => { await admin('officer', { name: f.name, on: !!b.value }); toast('Saved.'); adminPage(); }); form($('#key'), async (f) => { const r = await admin('resetkey', f); $('#nk').innerHTML = put(h`Give this to ${f.name}: <span class="key">${r.key}</span>`); }); form($('#rem'), async (f) => { await admin('remove', { id: +f.id }); toast('Removed.'); });
}

const mission = makeMission({ $, $$, h, raw, put, api, icon, usd, many, main, store, live, town3d, converse });
const CONTEST = [['plans', 'Plans', ['plan', 'edit']], ['compare', 'Compare', []], ['fares', 'Fares', ['board']], ['rules', 'Rules', []], ['grants', 'Grants', ['round', 'office', 'audit']]];
const G = makeGrants({ $, $$, h, raw, put, api, form, act, toast, date, n0, many, prose, main, session: () => session, route: () => route(), download });
// ---------------------------------------------------------------- router
async function route() {
  live.splice(0).forEach((x) => { try { x.destroy(); } catch {} });
  const [path, qs] = location.hash.replace(/^#/, '').split('?'), parts = path.split('/').filter(Boolean), q = new URLSearchParams(qs || '');

  if (location.hash === '#main') parts.length = 0;
  const [page = '', id] = parts, table = { '': home, mission, board, plans, plan: () => plan(id), edit: () => edit(id || 'new', q), compare, fares, rules, account, admin: adminPage, grants: G.grants, round: () => G.round(id), office: G.office, audit: G.audit };
  const tab = CONTEST.find(([k, , more]) => k === page || more.includes(page))?.[0];
  $$('#nav a,#who').forEach((a) => { const own = a.getAttribute('href').slice(2); own === page || (own === 'plans' && tab) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  $('#sub').hidden = !tab; $('#sub').innerHTML = tab ? put(CONTEST.map(([k, name]) => h`<a href="#/${k}" ${k === tab && raw('aria-current="page"')}>${name}</a>`)) : '';
  document.body.classList.toggle('playing', page === 'mission');
  closeMenu(); main.focus({preventScroll:true}); scrollTo(0, 0); document.title = ({ '': 'Colonize Titan', mission: 'Your mission', board: 'Board', plans: 'Plans', plan: 'Plan', edit: 'Edit a plan', compare: 'Compare', fares: 'Fare bids', rules: 'Rules', account: 'Your name', admin: 'Administration', grants: 'Grants', round: 'Grant round', office: 'Grant office', audit: 'Record of decisions' }[page] || 'Not found') + (page ? ' | Colonize Titan' : ': plan a colony and build it together');
  if (page && !state) loadState();
  try { await (table[page] || (() => { main.innerHTML = '<div class="wrap page"><h1>There is no page here</h1><p style="margin-top:14px"><a href="#/">Go to the settlement</a></p></div>'; }))(); } catch (e) { console.error(e); main.innerHTML = put(h`<div class="wrap page"><h1>This page did not load</h1><p style="margin-top:14px">${e.message}</p></div>`); }
}
addEventListener('hashchange', route); showWho(); route();
