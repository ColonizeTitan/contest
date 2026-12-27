// The 3D settlement and the transit ship. One instance per visible view.
import * as T from './vendor/three.js';
import * as M from './models.js';

export const JOBS = {
  homes:   { name: 'Homes',         verb: 'Raise a dome',       item: 'panels',         at: [-15, -8],  door: [-10, -4],  color: 0xe9e2f2 },
  food:    { name: 'Greenhouse',    verb: 'Plant a bed',        item: 'seed trays',     at: [-25, 9],   door: [-18, 9],   color: 0xd98be0 },
  power:   { name: 'Reactor',       verb: 'Service the reactor', item: 'fuel rods',     at: [25, -17],  door: [19, -12],  color: 0xf4d06f },
  ice:     { name: 'Ice works',     verb: 'Haul ice',           item: 'ice blocks',     at: [19, 9],    door: [14, 6],    color: 0xbfe3f2 },
  fuel:    { name: 'Methane plant', verb: 'Fill the tanks',     item: 'valves',         at: [6, -26],   door: [5, -18],   color: 0x86a8d8 },
  science: { name: 'Science mast',  verb: 'Catch air samples',  item: 'sample balloons', at: [-12, -27], door: [-9, -21], color: 0x9fd8b5, fly: true },
};
export const hasWebGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2')); } catch { return false; } };

const SKY = 0xc98f3f, GROUND = 0xb07a42;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const noise = (x, z) => Math.sin(x * 0.11) * Math.cos(z * 0.09) + 0.5 * Math.sin(x * 0.27 + z * 0.19);
const height = (x, z) => { const d = Math.hypot(x, z); return d < 34 ? 0 : Math.min(1, (d - 34) / 25) * (1.4 + 1.6 * noise(x, z)); };

export function createTown(box, opts) {
  const { people = [], onTalk = () => {}, onShiftDone = () => {}, onHud = () => {}, playable = true } = opts;
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', playable ? 'Titan settlement. Arrow keys walk, space flies, Enter talks to the nearest person.' : 'Animated view of the mission.');
  const labels = document.createElement('div'); labels.className = 'labels'; labels.setAttribute('aria-hidden', 'true');
  box.append(canvas, labels);

  const scene = new T.Scene(), cam = new T.PerspectiveCamera(50, 2, 0.1, 400);
  const mats = new Map();
  const mat = (color, glow = 0) => { const k = color + ':' + glow; if (!mats.has(k)) mats.set(k, new T.MeshLambertMaterial({ color, emissive: glow ? color : 0, emissiveIntensity: glow })); return mats.get(k); };
  const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); return o; };
  const skin = M.mats(), { lit, grow, pane } = skin, baked = new Map();
  const model = (key, parts) => { if (!baked.has(key)) baked.set(key, M.bake(parts())); const g = new T.Group(); for (const [m, geo] of baked.get(key)) g.add(new T.Mesh(geo, skin[m])); return g; };
  // Soft shadows: the haze scatters the light, so things darken the ground below them without a sharp edge.
  const blot = (() => { const p = [0, 0, 0], c = [0.16, 0.08, 0.05, 0.5], idx = [], n = 20; for (const [r, a] of [[0.55, 0.34], [1, 0]]) for (let i = 0; i < n; i++) { const t = i * 2 * Math.PI / n; p.push(Math.cos(t) * r, 0, Math.sin(t) * r); c.push(0.16, 0.08, 0.05, a); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(0, 1 + j, 1 + i, 1 + i, 1 + j, 1 + n + i, 1 + j, 1 + n + j, 1 + n + i); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 4)); g.setIndex(idx); return g; })();
  const shade = (g, x, z, w, d = w) => { const o = mesh(blot, skin.shade, x, 0.03, z); o.scale.set(w, 1, d); g.add(o); return o; };

  const spread = { homes: [[0, 0], [-6, -2], [-2, -7], [-8, 5], [-9, -8], [-14, -1]], food: [[0, 0], [0, 4], [0, 8], [-9, 0], [-9, 4], [-9, 8]], power: [[0, 0], [5, 0], [0, -6], [5, -6], [10, -1], [10, -7]],
    ice: [[0, 0], [2, 7], [10, 1], [11, 8], [3, 14], [12, 15]], fuel: [[0, 0], [5, -1], [-5, -1], [2.5, -6], [-2.5, -6], [7.5, -6]], science: [[0, 0], [-5, -3], [4, -4], [-9, 1], [-3, -8], [-11, -6]] };
  const built = Object.entries(JOBS).flatMap(([k, j]) => spread[k].map(([x, z]) => [j.at[0] + x, j.at[1] + z]));

  const PLAZA = [0, 0], routes = Object.values(JOBS).map((j) => [PLAZA, j.door]).concat([[PLAZA, [-13.4, 20]]]);
  const onPath = (x, z) => routes.some(([[ax, az], [bx, bz]]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - t * dx, z - az - t * dz) < 1.5; });
  // ------------------------------------------------------------ ground
  const land = new T.Group(); scene.add(land);
  land.add(new T.HemisphereLight(0xfff0dc, 0x8a6a5c, 2.3));
  const sun = new T.DirectionalLight(0xffdfb0, 1.6); sun.position.set(-30, 40, 20); land.add(sun);
  {
    const g = new T.PlaneGeometry(320, 320, 110, 110); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, x > 42 + 5 * Math.sin(z / 14) ? -2.5 : height(x, z)); }
    const tint = [], c = new T.Color(), dark = new T.Color(0x8a5a30), pale = new T.Color(0xc4935a);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); c.set(GROUND).lerp(noise(x * 1.7, z * 1.3) > 0 ? pale : dark, Math.min(0.75, Math.abs(noise(x * 1.7 + z * 0.4, z * 1.3)) * 0.6)); tint.push(c.r, c.g, c.b); }
    g.setAttribute('color', new T.Float32BufferAttribute(tint, 3));
    g.computeVertexNormals(); const sand = new T.MeshLambertMaterial({ vertexColors: true });
    sand.onBeforeCompile = (sh) => { // grain, small stones and wind ripples that fade out with distance
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vAt;
float dot2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dot2(i), dot2(i + vec2(1, 0)), f.x), mix(dot2(i + vec2(0, 1)), dot2(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
vec2 at = vAt.xz; float wide = max(length(fwidth(at)), 0.0001), patchy = soft(at * 0.22);
float ripple = sin(at.x * 2.6 + at.y * 1.1 + 5.0 * soft(at * 0.35)) * smoothstep(0.35, 0.7, patchy) * (1.0 - smoothstep(0.25, 0.9, wide));
float grain = (soft(at * 17.0) - 0.5) * (1.0 - smoothstep(0.02, 0.1, wide));
vec2 cell = floor(at * 1.3), mid = 0.3 + 0.4 * vec2(dot2(cell), dot2(cell + 9.7)); float size = 0.03 + 0.13 * pow(dot2(cell + 3.3), 3.0), stone = (1.0 - smoothstep(size * 0.7, size, length(fract(at * 1.3) - mid))) * (1.0 - smoothstep(0.1, 0.35, wide));
diffuseColor.rgb *= 1.0 + 0.10 * ripple + 0.20 * grain + 0.22 * (patchy - 0.5) - 0.20 * stone;`); };
    land.add(new T.Mesh(g, sand));
    const lake = new T.Mesh(new T.PlaneGeometry(160, 320), new T.MeshStandardMaterial({ color: 0x1d2440, roughness: 0.18, metalness: 0.5 }));
    lake.rotation.x = -Math.PI / 2; lake.position.set(118, -0.35, 0); land.add(lake);
    const rock = new T.InstancedMesh(new T.IcosahedronGeometry(0.5, 1), new T.MeshLambertMaterial(), 260), o = new T.Object3D(), tone = new T.Color();
    for (let i = 0; i < 260; i++) { // rounded ice cobbles, as in the Huygens landing picture
      const a = i * 2.399, r = 12 + 62 * Math.sqrt(i / 260), x = Math.cos(a) * r, z = Math.sin(a) * r, s = built.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 5) || onPath(x, z) ? 0 : 0.25 + ((i * 7919) % 100) / 130;
      o.position.set(x > 40 ? 40 - (x - 40) : x, height(x, z) + 0.05, z); o.scale.set(s * 1.4, s * 0.7, s); o.rotation.y = a; o.updateMatrix(); rock.setMatrixAt(i, o.matrix); rock.setColorAt(i, tone.set(0xb99a78).multiplyScalar(0.78 + ((i * 5231) % 100) / 220));
    }
    land.add(rock);
    const dome = new T.Mesh(new T.SphereGeometry(190, 24, 12), new T.MeshBasicMaterial({ side: T.BackSide, vertexColors: true, fog: false }));
    const pos = dome.geometry.attributes.position, col = [], lo = new T.Color(SKY), hi = new T.Color(0x8b5a3c), top = new T.Color(0x5b4a86);
    for (let i = 0; i < pos.count; i++) { const h = Math.max(0, pos.getY(i) / 190), c = lo.clone().lerp(hi, Math.min(1, h * 1.7)).lerp(top, Math.max(0, h - 0.55) * 1.6); col.push(c.r, c.g, c.b); }
    dome.geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3)); land.add(dome);
  }

  // ------------------------------------------------------------ buildings
  const sites = {}, turning = [], racks = [];
  for (const [id, j] of Object.entries(JOBS)) {
    const g = new T.Group(); g.position.set(j.at[0], 0, j.at[1]); land.add(g);
    const pad = mesh(new T.RingGeometry(2.1, 2.3, 28), new T.MeshBasicMaterial({ color: 0xffe0a6 })); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.04; g.add(pad);
    const same = { food: 1, power: 1, ice: 1, fuel: 1 }[id], units = spread[id].map(([x, z], i) => { const u = model(id + (same ? '' : i), () => M.UNITS[id](i)); u.position.set(x, 0, z); if (id === 'homes') u.rotation.y = Math.atan2(-j.at[0] - x, -j.at[1] - z); // doors face the plaza
      shade(u, id === 'ice' ? 0.8 : 0, 0, ...({ homes: [3.6], food: [5, 2.6], power: [3.6], ice: [4.2, 2.8], fuel: [3], science: [2.4] })[id]);
      const turn = M.SPIN[id]?.(i); if (turn) { const o = model('spin' + id, () => turn[0]); o.position.set(turn[1], turn[2], turn[3]); o.userData.turn = turn[4]; u.add(o); turning.push(o); }
      u.visible = false; u.userData.grow = 1; g.add(u); return u; });
    { const dx = j.door[0], dz = j.door[1], L = Math.hypot(dx, dz), k = model('rack' + id, () => M.RACK(id)); k.position.set(dx - dz / L * 2.6, 0, dz + dx / L * 2.6); k.rotation.y = Math.atan2(-k.position.x, -k.position.z); shade(k, 0, 0, 1.5, 0.9); land.add(k); racks.push(k.position); } // a rack of the goods that this place needs
    const el = document.createElement('div'); el.className = 'sign'; el.textContent = j.name; labels.append(el);
    sites[id] = { g, pad, units, el, level: 0 };
  }
  const setLevels = (lv, animate = false) => { for (const id in sites) { const s = sites[id], n = Math.min(6, lv[id] || 0); s.units.forEach((u, i) => { if (i < n && !u.visible && animate && !calm.matches) u.userData.grow = 0.02; u.visible = i < n; }); s.pad.visible = n === 0; s.level = n; } };
  { // landing pad, lander, rover, lamps, paths and the pipe to the lake
    const put = (key, parts, x, z, a = 0) => { const g = model(key, parts); g.position.set(x, 0, z); g.rotation.y = a; land.add(g); return g; };
    put('lander', M.LANDER, -17, 24, 0.6); shade(put('rover', M.ROVER, -8.5, 17.5, 2.2), 0, 0, 1.9, 2.7); put('pipe', () => M.PIPE(30), 11.5, -29);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.35; put('lamp', M.LAMP, Math.cos(a) * 6.2, Math.sin(a) * 6.2, -a + Math.PI); }
    const p = [], c = [], idx = [], across = [[-1.35, 0], [-0.9, 0.32], [-0.5, 0.16], [0, 0.3], [0.5, 0.16], [0.9, 0.32], [1.35, 0]]; // trodden paths with two wheel tracks
    for (const [[ax, az], [bx, bz]] of routes) { const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, n = Math.ceil(L / 1.2); for (let i = 0; i <= n; i++) { const t = i / n * L, w = Math.sin(t * 0.5 + ax) * 0.25, fade = Math.min(1, Math.max(0, (t - 3.2) / 3), (L - t) / 2 + 0.2);
      for (const [q, k] of across) { p.push(ax + ux * t - uz * (q + w), 0.02, az + uz * t + ux * (q + w)); c.push(0.17, 0.09, 0.045, k * fade); }
      if (i) for (let q = 0; q < 6; q++) { const b = p.length / 3 - 7 + q, a = b - 7; idx.push(a, a + 1, b, a + 1, b + 1, b); } } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 4)); g.setIndex(idx); const o = mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide })); o.renderOrder = -1; land.add(o);
  }

  // ------------------------------------------------------------ people, and robots that people drive from indoors
  const person = (suit, id, remote) => { const [k, body, arm, leg] = remote ? ['r', M.remoteBody, M.remoteArm, M.remoteLeg] : ['', M.personBody, M.arm, M.leg], g = model('body' + k + suit, () => body(suit)), kit = M.KIT[id] || {}; if (kit.body && !remote) g.add(model('kit' + id, () => kit.body)); shade(g, 0, 0, 0.75);
    const limb = (key, parts, x, y, hold) => { const o = model(key + k + suit, () => parts(suit)); o.position.set(x, y, 0); if (hold) o.add(model(hold + id, () => kit[hold])); g.add(o); return o; };
    g.userData = { shadow: g.children.at(-1), la: limb('arm', arm, 0.42, 1.35, kit.left && 'left'), ra: limb('arm', arm, -0.42, 1.35, kit.right && 'right'), ll: limb('leg', leg, 0.17, 0.74), rl: limb('leg', leg, -0.17, 0.74), move: 'walk', tall: 2.6 }; return g; };
  const robot = (kind, suit) => { const R = M.ROBOTS[kind], g = model(kind + suit, () => R.body(suit)), u = g.userData; u.move = R.move; u.tall = R.tall + 0.35; u.up = R.move === 'fly' ? 2 : 0; u.shadow = shade(g, 0, 0, 0.95);
    if (R.legs) [u.la, u.ra, u.ll, u.rl] = R.legs.map(([x, y, z]) => { const o = model(kind + 'leg' + suit, () => R.leg(suit)); o.position.set(x, y, z); g.add(o); return o; });
    if (R.rotors) R.rotors.forEach(([x, y, z], i) => { const o = model(kind + 'rotor', R.rotor); o.position.set(x, y, z); o.userData.turn = i % 2 ? 3.1 : -3.1; g.add(o); turning.push(o); });
    return g; };
  const make = (n) => (n.kind === 'person' || n.kind === 'remote' || !n.kind ? person(n.suit, n.id, n.kind === 'remote') : robot(n.kind, n.suit));
  const stance = (g, t, going) => { const u = g.userData; g.position.y = u.move === 'fly' ? u.up + (calm.matches ? 0 : Math.sin(t * 1.3 + g.id) * 0.18) : u.move === 'walk' && going ? Math.abs(Math.sin(t * 2.4)) * 0.16 : 0; u.shadow.position.y = 0.03 - g.position.y; stride(g, going ? t * 4.8 : 0, going ? 0.5 : 0); };
  const stride = (g, t, amp) => { const u = g.userData; if (!u.la) return; const s = Math.sin(t) * amp; u.la.rotation.x = -s; u.ra.rotation.x = s; u.ll.rotation.x = s; u.rl.rotation.x = -s; };
  const crowd = people.map((n) => { const g = make(n); g.position.set(n.at[0], 0, n.at[1]); g.userData.npc = n; land.add(g);
    const el = document.createElement('div'); el.className = 'name'; el.textContent = n.name; labels.append(el);
    return { g, n, el, home: new T.Vector3(n.at[0], 0, n.at[1]), goal: null, wait: 1 + Math.random() * 5, talk: false }; });
  const me = person(0xffc24d); me.position.set(0, 0, 9); me.rotation.y = Math.PI; land.add(me); me.visible = playable;
  const wing = (s) => { const g = model('wing' + s, () => M.wingParts(s)); g.position.set(0, 1.4, -0.42); me.add(g); return g; };
  const wings = [wing(-1), wing(1)];
  // Plan films: people first, then the machines. More than half of the figures outdoors are robots.
  const PEOPLE_MAX = 16, CREW = 40, KINDS = ['remote', 'mule', 'remote', 'tender', 'welder', 'remote', 'hauler', 'drone'];
  const crew = playable ? [] : Array.from({ length: CREW }, (_, i) => { const suit = [0xb48ae0, 0x86a8d8, 0x9fd8b5, 0xf0a868][i % 4], g = make({ suit, kind: i < PEOPLE_MAX ? 'person' : KINDS[(i - PEOPLE_MAX) % KINDS.length] }); g.visible = false; land.add(g); g.userData.a = i * 2.399; return g; });

  // ------------------------------------------------------------ ship
  const space = new T.Group(); space.visible = false; scene.add(space);
  const ring = new T.Group(); space.add(ring); let shipRpm = 0;
  { const s = new T.DirectionalLight(0xffffff, 2.6); s.position.set(20, 10, 15); space.add(s, new T.HemisphereLight(0x9a8fd0, 0x1a1230, 0.9));
    const v = []; for (let i = 0; i < 900; i++) { const a = i * 2.399, y = 1 - 2 * (i + 0.5) / 900, r = Math.sqrt(1 - y * y); v.push(Math.cos(a * 1.7) * r * 170, y * 170, Math.sin(a * 1.7) * r * 170); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); space.add(new T.Points(g, new T.PointsMaterial({ color: 0xe9e2f2, size: 0.7 })));
    const saturn = new T.Group(); saturn.add(mesh(new T.SphereGeometry(16, 32, 20), mat(0xe0c48a)));
    [[20, 25, 0xcdb58a], [25.7, 31, 0xa89272]].forEach(([a, b, c]) => { const r = mesh(new T.RingGeometry(a, b, 64), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })); r.rotation.x = 1.35; saturn.add(r); });
    saturn.position.set(-62, 22, -95); saturn.rotation.z = 0.35; space.add(saturn); }
  function setShip(p, spin) {
    ring.traverse((o) => o.geometry && o.geometry.dispose()); ring.clear(); shipRpm = spin;
    const R = 5 + 5 * Math.log10(p.radius / 5) / Math.log10(200), thick = 0.55 + p.shield / 1000 * 1.1;
    for (const [m, geo] of M.bake(M.SHIP(p, R, thick))) ring.add(new T.Mesh(geo, skin[m]));
  }
  let working = true;
  function setYear(row, p) { // plan films
    const ship = row.phase === 'transit'; land.visible = !ship; space.visible = ship; labels.hidden = ship;
    scene.fog = ship ? null : fog; scene.background = new T.Color(ship ? 0x120c22 : SKY);
    if (ship) return;
    const size = row.pop ? Math.min(6, 1 + Math.floor(Math.log2(Math.max(1, row.pop / 6)))) : Math.min(6, Math.max(1, Math.round(Math.log2(p.crew / 6)) + 1));
    setLevels({ homes: size, food: p.garden ? Math.max(1, Math.round(size * p.garden / 40)) : 0, power: Math.max(1, Math.round(size * Math.min(1.5, p.power / 14))), ice: Math.ceil(size / 2), fuel: Math.ceil(size / 2), science: 1 });
    const on = row.pop > 0, dim = row.events.some((e) => (e.id === 'reactor' && !e.ok) || e.id === 'cold');
    lit.emissiveIntensity = on ? (dim ? 0.25 : 1) : 0; lit.color.set(on ? 0xffd98a : 0x4a4055); grow.emissiveIntensity = on && !dim ? 0.75 : 0.05; pane.emissiveIntensity = on && !dim ? 0.35 : 0.02;
    const most = Math.min(10, p.crew), shown = Math.min(PEOPLE_MAX, Math.ceil(row.pop / Math.max(1, p.crew) * most)), bots = Math.min(CREW - PEOPLE_MAX, Math.max(3, Math.ceil(Math.max(most, shown) * 1.5)));
    crew.forEach((g, i) => { g.visible = i < PEOPLE_MAX ? i < shown : i - PEOPLE_MAX < bots; }); working = on;
  }

  // ------------------------------------------------------------ shifts
  let shift = null;
  function endShift() { if (!shift) return; for (const o of shift.items) land.remove(o); for (const el of shift.tags) el.remove(); for (const o of shift.held) me.remove(o); land.remove(shift.beacon, shift.spot); shift.beacon.geometry.dispose(); shift.beacon.material.dispose(); shift = null; onHud(''); }
  const free = (x, z) => Math.hypot(x, z) < 30 && ![...built, [-17, 24], [-8.5, 17.5]].some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 4.6) && !racks.some((k) => Math.hypot(k.x - x, k.z - z) < 2.4);
  function startShift(id) {
    endShift(); const j = JOBS[id], a0 = Math.random() * 6.28;
    const items = Array.from({ length: 4 }, (_, i) => { let x, z, n = 0; do { const a = a0 + i * 1.57 + Math.random() * 0.6 + n * 0.1, r = 7 + Math.random() * 8; x = j.door[0] * 0.4 + Math.cos(a) * r; z = j.door[1] * 0.4 + Math.sin(a) * r; } while (!free(x, z) && ++n < 60);
      const o = model('item' + id, M.ITEMS[id]); o.position.set(x, j.fly ? 4 + Math.random() * 3.5 : 0.95, z); o.userData.y = o.position.y; o.userData.halo = mesh(new T.RingGeometry(0.85, 1, 28), haloMat, x, 0.06, z); o.userData.halo.rotation.x = -Math.PI / 2; o.scale.setScalar(1.15); land.add(o, o.userData.halo); return o; });
    const tags = items.map(() => { const el = document.createElement('div'); el.className = 'name'; el.textContent = M.ITEM_NAMES[id]; labels.append(el); return el; });
    const beacon = mesh(new T.CylinderGeometry(1.2, 1.2, 14, 20, 1, true), new T.MeshBasicMaterial({ color: j.color, transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false }), j.door[0], 7, j.door[1]); beacon.visible = false; land.add(beacon);
    const spot = mesh(new T.RingGeometry(1.2, 1.45, 32), haloMat, j.door[0], 0.06, j.door[1]); spot.rotation.x = -Math.PI / 2; land.add(spot);
    shift = { id, items: items.flatMap((o) => [o, o.userData.halo]), goods: items, tags, held: [], beacon, spot, got: 0 }; hud(); canvas.focus({ preventScroll: true });
  }
  const haloMat = new T.MeshBasicMaterial({ color: 0xffe0a6, transparent: true, opacity: 0.8, depthWrite: false });
  function pick(o) { o.visible = o.userData.halo.visible = false; const i = shift.got++, h = model('item' + shift.id, M.ITEMS[shift.id]); h.scale.setScalar(shift.id === 'science' ? 0.3 : 0.42); h.position.set(i % 2 ? 0.27 : -0.27, 0.85 + (i >> 1) * 0.52, -0.95); me.add(h); shift.held.push(h); } // carried on the pack
  const hud = () => { const j = JOBS[shift.id]; onHud(shift.got < 4 ? `Collect ${j.item}: ${shift.got} of 4.${j.fly ? ' Hold space or Fly to go up.' : ''}` : `Take them to the ${j.name.toLowerCase()}: go to the column of light.`); };

  // ------------------------------------------------------------ input
  const keys = new Set(); let goal = null, vy = 0, flying = false, yaw = 0, pitch = 0.36, dist = 13, drag = null, step = 0;
  const KEYS = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'up' };
  const talkNear = () => { const c = crowd.map((c) => [c, c.g.position.distanceTo(me.position)]).sort((a, b) => a[1] - b[1])[0]; if (c && c[1] < 6) open(c[0]); };
  const open = (c) => { c.talk = true; goal = null; c.g.lookAt(me.position.x, c.g.position.y, me.position.z); onTalk(c.n, () => { c.talk = false; }); };
  const on = (t, e, f, o) => { t.addEventListener(e, f, o); off.push(() => t.removeEventListener(e, f, o)); }, off = [];
  if (playable) {
    on(canvas, 'keydown', (e) => { if (KEYS[e.code]) { keys.add(KEYS[e.code]); goal = null; e.preventDefault(); } else if (e.code === 'Enter' || e.code === 'KeyE') { talkNear(); e.preventDefault(); } });
    on(window, 'keyup', (e) => keys.delete(KEYS[e.code])); on(canvas, 'blur', () => keys.clear());
  }
  const ray = new T.Raycaster();
  on(canvas, 'pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, far: 0, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); });
  on(canvas, 'pointermove', (e) => { if (!drag || drag.id !== e.pointerId) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.far > 6) { yaw -= dx * 0.006; pitch = Math.min(1.2, Math.max(0.08, pitch + dy * 0.005)); } });
  on(canvas, 'pointercancel', () => { drag = null; });
  on(canvas, 'pointerup', (e) => { const d = drag; drag = null; if (!d || d.far > 6 || !playable) return;
    const r = canvas.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
    const hit = ray.intersectObjects(crowd.map((c) => c.g), true)[0];
    if (hit) { let o = hit.object; while (o && !o.userData.npc) o = o.parent; const c = crowd.find((c) => c.g === o); if (c) return open(c); }
    const dir = ray.ray.direction, y = ray.ray.origin.y; if (dir.y < -0.02) { const t = y / -dir.y; goal = new T.Vector3(ray.ray.origin.x + dir.x * t, 0, ray.ray.origin.z + dir.z * t); if (goal.length() > 44) goal.setLength(44); } });

  // ------------------------------------------------------------ loop
  const fog = new T.Fog(SKY, 34, 125), clock = new T.Clock(), v = new T.Vector3(), look = new T.Vector3(0, 1.5, 0);
  scene.fog = fog; scene.background = new T.Color(SKY);
  function size() { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < 600 ? 62 : 50; cam.updateProjectionMatrix(); }
  const ro = new ResizeObserver(size); ro.observe(box); size();
  let seen = true, dead = false, raf = 0; const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) loop(); }); io.observe(box);
  function tick(dt, t) {
    if (playable) {
      const f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0), s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0); let mx = 0, mz = 0;
      if (f || s) { mx = -Math.sin(yaw) * f + Math.cos(yaw) * s; mz = -Math.cos(yaw) * f - Math.sin(yaw) * s; }
      else if (goal) { mx = goal.x - me.position.x; mz = goal.z - me.position.z; if (Math.hypot(mx, mz) < 0.4) { goal = null; mx = mz = 0; } }
      const m = Math.hypot(mx, mz), up = keys.has('up') || flying, speed = me.position.y > 0.3 ? 9 : 6;
      if (m) { me.position.x += mx / m * speed * dt; me.position.z += mz / m * speed * dt; const want = Math.atan2(mx, mz); me.rotation.y += Math.atan2(Math.sin(want - me.rotation.y), Math.cos(want - me.rotation.y)) * Math.min(1, dt * 10); step += dt * 7; }
      const d = Math.hypot(me.position.x, me.position.z); if (d > 45) { me.position.x *= 45 / d; me.position.z *= 45 / d; }
      if (me.position.x > 38) me.position.x = 38;
      // 1.35 m/s2 of gravity and air four times as dense as Earth's: strapped-on wings work.
      vy += (up ? 5.5 : -1.35) * dt; vy = Math.max(-2.6, Math.min(4.2, vy)); me.position.y += vy * dt;
      const floor = height(me.position.x, me.position.z); if (me.position.y <= floor) { me.position.y = floor; vy = 0; } if (me.position.y > 16) { me.position.y = 16; vy = Math.min(0, vy); }
      const air = me.position.y > floor + 0.2; stride(me, step, m && !air ? 0.7 : 0.08);
      me.userData.shadow.position.y = floor + 0.03 - me.position.y; me.userData.shadow.scale.setScalar(0.75 + (me.position.y - floor) * 0.06);
      wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (air ? (up ? Math.sin(t * 9) * 0.6 : 0.2) : -1.2); });
      if (shift) {
        shift.goods.forEach((o) => { if (o.visible) { o.rotation.y = t * 0.6; if (!calm.matches) o.position.y = o.userData.y + Math.sin(t * 2 + o.position.x) * 0.1; if (o.position.distanceTo(v.copy(me.position).setY(me.position.y + 1)) < 2.1) { pick(o); hud(); shift.beacon.visible = shift.got === 4; } } });
        if (shift.got === 4 && Math.hypot(me.position.x - JOBS[shift.id].door[0], me.position.z - JOBS[shift.id].door[1]) < 1.9) { const id = shift.id; endShift(); onShiftDone(id); }
      }
      for (const c of crowd) { if (c.talk) { stance(c.g, t, false); continue; }
        if (c.goal) { v.copy(c.goal).sub(c.g.position); v.y = 0; const d = v.length(); if (d < 0.2) { c.goal = null; c.wait = 3 + Math.random() * 7; } else { c.g.position.addScaledVector(v, 1.3 * dt / d); c.g.rotation.y = Math.atan2(v.x, v.z); } }
        else if (!calm.matches && (c.wait -= dt) < 0) c.goal = new T.Vector3(c.home.x + Math.random() * 6 - 3, 0, c.home.z + Math.random() * 6 - 3); stance(c.g, t, !!c.goal); }
      look.lerp(v.copy(me.position).setY(me.position.y + 1.8), Math.min(1, dt * 6));
      cam.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * dist, Math.max(0.6, look.y + Math.sin(pitch) * dist), look.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    } else {
      if (!calm.matches && !drag) yaw += dt * 0.04;
      if (space.visible) { ring.rotation.z += shipRpm * 2 * Math.PI / 60 * dt; look.set(0, 0, 0); cam.position.set(Math.sin(yaw * 0.6 + 0.5) * 24, 6 + pitch * 8, Math.cos(yaw * 0.6 + 0.5) * 24); }
      else { look.set(-2, 1, -7); cam.position.set(Math.sin(yaw) * 44 * Math.cos(pitch) - 2, 6 + Math.sin(pitch) * 34, Math.cos(yaw) * 44 * Math.cos(pitch) - 5);
        crew.forEach((g, i) => { if (!g.visible) return; if (working) g.userData.a += dt * 0.03 * (i % 2 ? 1 : -1); const a = g.userData.a, r = 4 + (i * 37 % 100) / 7; g.position.set(Math.cos(a) * r - 2, 0, Math.sin(a) * r); g.rotation.y = -a + (i % 2 ? 0 : Math.PI); stance(g, t + i, working); }); }
    }
    cam.lookAt(look);
    if (!calm.matches) for (const o of turning) o.rotation.y += o.userData.turn * 6.283 * dt;
    for (const s of Object.values(sites)) for (const u of s.units) if (u.visible) { if (u.userData.grow < 1) u.userData.grow = Math.min(1, u.userData.grow + dt * 0.7); u.scale.setScalar(u.userData.grow); }
  }
  function place(el, x, y, z, far) { v.set(x, y, z); const d = v.distanceTo(cam.position); v.project(cam); const show = v.z < 1 && d < far && Math.abs(v.x) < 0.97 && v.y > -0.95 && v.y < 0.93; el.hidden = !show; if (show) el.style.transform = `translate(-50%,-100%) translate(${((v.x + 1) / 2 * box.clientWidth).toFixed(1)}px,${((1 - v.y) / 2 * box.clientHeight).toFixed(1)}px)`; }
  function draw() { renderer.render(scene, cam); if (!labels.hidden) { for (const id in sites) { const j = JOBS[id]; place(sites[id].el, j.at[0], id === 'science' ? 8.2 : 5, j.at[1], playable ? 62 : 0); } for (const c of crowd) place(c.el, c.g.position.x, c.g.position.y + c.g.userData.tall, c.g.position.z, 26); if (shift) shift.goods.forEach((o, i) => { if (o.visible) place(shift.tags[i], o.position.x, o.position.y + (JOBS[shift.id].fly ? 1.5 : 1.1), o.position.z, 30); else shift.tags[i].hidden = true; }); } }
  function loop() { cancelAnimationFrame(raf); if (dead || !seen) return; raf = requestAnimationFrame(loop); const dt = Math.min(0.05, clock.getDelta()); tick(dt, clock.elapsedTime); draw(); }
  loop();
  return { cam, setLevels, setYear, setShip, startShift, endShift, talkNear, fly: (b) => { flying = b; }, warp: (x, z) => me.position.set(x, 0, z), me, get shift() { return shift; },
    talkTo: (id) => { const c = crowd.find((c) => c.n.id === id); if (c) open(c); },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); off.forEach((f) => f()); scene.traverse((o) => { o.geometry && o.geometry.dispose(); }); renderer.dispose(); renderer.forceContextLoss(); box.replaceChildren(); } };
}
