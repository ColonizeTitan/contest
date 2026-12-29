// The 3D settlement and the transit ship. One instance per visible view.
import * as T from './vendor/three.js';
import { titanSky, ridges } from './sky.js?v=10';
import { drive, navigation, route, solids } from './navigation.js?v=13';
import * as M from './models.js?v=13';

import { tanks } from './methane.js';

export const JOBS = {
  homes:   { name: 'Homes',         verb: 'Raise a dome',       item: 'panels',         at: [-15, -8],  door: [-8, -4],  color: 0xe9e2f2 },
  food:    { name: 'Greenhouse',    verb: 'Plant a bed',        item: 'seed cases',     at: [-25, 9],   door: [-17, 9],   color: 0xd98be0 },
  power:   { name: 'Reactor',       verb: 'Service the reactor', item: 'fuel rods',     at: [25, -17],  door: [19, -12],  color: 0xf4d06f },
  ice:     { name: 'Ice works',     verb: 'Haul ice',           item: 'ice blocks',     at: [19, 9],    door: [14, 6],    color: 0xbfe3f2 },
  fuel:    { name: 'Methane plant', verb: 'Fill the tanks',     item: 'valves',         at: [6, -26],   door: [5, -18],   color: 0x86a8d8 },
  science: { name: 'Science mast',  verb: 'Catch air samples',  item: 'sample balloons', at: [-12, -27], door: [-9, -21], color: 0x9fd8b5, fly: true },
};
export const hasWebGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2')); } catch { return false; } };

const SKY = 0xffc172, GROUND = 0xae603b;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const noise = (x, z) => Math.sin(x * 0.11) * Math.cos(z * 0.09) + 0.5 * Math.sin(x * 0.27 + z * 0.19);
const height = (x, z) => { const d = Math.hypot(x, z); return d < 46 ? 0 : Math.min(1, (d - 46) / 19) * (1.4 + 1.6 * noise(x, z)); };

export function createTown(box, opts) {
  const { people = [], onTalk = () => {}, onShiftDone = () => {}, onHud = () => {}, onExplore = () => {}, playable = true } = opts;
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', playable ? 'Titan settlement. Up and Down or W and S move forward and back. Left and Right or A and D turn. Space flies. Enter talks to the nearest person.' : 'Animated view of the mission.');
  const labels = document.createElement('div'); labels.className = 'labels'; labels.setAttribute('aria-hidden', 'true');
  box.append(canvas, labels);

  const scene = new T.Scene(), cam = new T.PerspectiveCamera(50, 2, 0.1, 400);
  const mats = new Map();
  const mat = (color, glow = 0) => { const k = color + ':' + glow; if (!mats.has(k)) mats.set(k, new T.MeshLambertMaterial({ color, emissive: glow ? color : 0, emissiveIntensity: glow })); return mats.get(k); };
  const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); return o; };
  const skin = M.mats(), { lit, grow, pane } = skin, baked = new Map();
  const model = (key, parts) => { if (!baked.has(key)) baked.set(key, M.bake(parts())); const g = new T.Group(); for (const [m, geo] of baked.get(key)) g.add(Object.assign(new T.Mesh(geo, skin[m]), { castShadow: m === 'body' })); return g; };
  // Soft shadows: the haze scatters the light, so things darken the ground below them without a sharp edge.
  const blot = (() => { const p = [0, 0, 0], c = [0.16, 0.08, 0.05, 0.5], idx = [], n = 20; for (const [r, a] of [[0.55, 0.34], [1, 0]]) for (let i = 0; i < n; i++) { const t = i * 2 * Math.PI / n; p.push(Math.cos(t) * r, 0, Math.sin(t) * r); c.push(0.16, 0.08, 0.05, a); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(0, 1 + j, 1 + i, 1 + i, 1 + j, 1 + n + i, 1 + j, 1 + n + j, 1 + n + i); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 4)); g.setIndex(idx); return g; })();
  const shade = (g, x, z, w, d = w) => { const o = mesh(blot, skin.shade, x, 0.03, z); o.scale.set(w, 1, d); g.add(o); return o; };

  const spread = { homes: [[0, 0], [-11, 0], [-3, -10], [-14, -10], [-21, 1], [-21, 11]],
    food: [[0, 0], [0, 5], [0, 10], [-12, 0], [-12, 5], [-12, 10]], power: [[0, 0], [5, 0], [0, -6], [5, -6], [10, -1], [10, -7]],
    ice: [[0, 0], [2, 7], [10, 1], [11, 8], [3, 14], [12, 15]], fuel: tanks, science: [[0, 0], [-5, -3], [4, -4], [-9, 1], [-3, -8], [-11, -6]] };
  const built = Object.entries(JOBS).flatMap(([k, j]) => spread[k].map(([x, z]) => [j.at[0] + x, j.at[1] + z]));

  const PLAZA = [0, 0], routes = Object.values(JOBS).map((j) => [PLAZA, j.door]).concat([[PLAZA, [-13.4, 20]]]);
  const onPath = (x, z) => routes.some(([[ax, az], [bx, bz]]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - t * dx, z - az - t * dz) < 1.5; });
  // ------------------------------------------------------------ ground
  const world = navigation();
  const land = new T.Group(); scene.add(land);
  const sky = titanSky();
  land.add(sky, ridges(), new T.HemisphereLight(0xfff4eb, 0xb67b79, 1.7));
  const sun = new T.DirectionalLight(0xffd298, 2.55);
  sun.position.set(42, 29, -24);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left:-38, right:38, top:38, bottom:-38, near:1, far:125 });
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.normalBias = .032;
  sun.shadow.radius = 2;
  land.add(sun);
  const fill = new T.DirectionalLight(0xd2deff, 1.05);
  fill.position.set(-6,10,14);
  land.add(fill);
  {
    const g = new T.PlaneGeometry(320, 320, 180, 180); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, x > 42 + 5 * Math.sin(z / 14) ? -2.5 : height(x, z)); }
    const tint = [], c = new T.Color(), dark = new T.Color(0x803c2c), pale = new T.Color(0xdb9154);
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
diffuseColor.rgb *= 1.0 + 0.14 * ripple + 0.45 * grain + 0.22 * (patchy - 0.5) - 0.20 * stone;`); };
    const surface = new T.Mesh(g, sand); surface.receiveShadow = true; land.add(surface);
    const lake = new T.Mesh(new T.PlaneGeometry(160, 320), new T.MeshStandardMaterial({ color: 0x1d2440, roughness: 0.18, metalness: 0.5 }));
    lake.rotation.x = -Math.PI / 2; lake.position.set(118, -0.35, 0); land.add(lake);
    const rock = new T.InstancedMesh(new T.IcosahedronGeometry(0.5, 2), new T.MeshLambertMaterial(), 260), o = new T.Object3D(), tone = new T.Color();
    // Seeded, so every visitor sees and walks around the same rocks. An even spiral or grid shows up as rows.
    let seed = 1655;
    const random = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
    const scatter = (near, far) => { const a = random() * 2 * Math.PI, r = Math.sqrt(near * near + random() * (far * far - near * near)); return [Math.cos(a) * r, Math.sin(a) * r]; };
    const keepClear = [...built, ...Object.values(JOBS).map((j) => j.door), [-17, 24], [-8.5, 17.5]]; // buildings, supply racks, lander, rover
    for (let i = 0; i < rock.count; i++) { // rounded ice cobbles, as in the Huygens landing picture
      let x, z; do [x, z] = scatter(12, 74); while (x > 40 || onPath(x, z) || keepClear.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 5));
      const s = 0.22 + 0.8 * random() ** 1.6;
      o.position.set(x, height(x, z) + 0.05, z);
      if (playable && s > .65 && Math.hypot(x, z) < 46) {
        world.add([{ x, z, c:1, s:0, w:0, d:0, radius:s*.6, top:o.position.y+s*.35 }]);
      }
      o.scale.set(s * 1.4, s * 0.7, s); o.rotation.y = random() * 2 * Math.PI; o.updateMatrix(); rock.setMatrixAt(i, o.matrix); rock.setColorAt(i, tone.set(random() < 1 / 9 ? 0xc5cfde : 0xb87a59).multiplyScalar(0.78 + 0.45 * random()));
    }
    rock.castShadow = true; land.add(rock);
    // Small angular ice fragments alongside the main tracks.
    const chips = new T.InstancedMesh(new T.IcosahedronGeometry(.5,0), rock.material,800);
    for (let i=0; i<chips.count; i++) {
      const [x, z] = scatter(2, 33), a = random() * 2 * Math.PI;
      const s = .035 + .22*Math.pow(.5+.5*Math.sin(random()*2*Math.PI),4);
      o.position.set(x,0,z); o.rotation.set(random()*2*Math.PI,a,0);
      o.scale.set(s*1.45,s*.9,s); o.updateMatrix();
      chips.setMatrixAt(i,o.matrix);
      chips.setColorAt(i,tone.set(0x914c39).multiplyScalar(.6+random()*1.44));
    }
    chips.castShadow = true; land.add(chips);
  }

  // ------------------------------------------------------------ buildings
  const sites = {}, turning = [], racks = [];
  for (const [id, j] of Object.entries(JOBS)) {
    const g = new T.Group(); g.position.set(j.at[0], 0, j.at[1]); land.add(g);
    const pad = mesh(new T.RingGeometry(2.1, 2.3, 28), new T.MeshBasicMaterial({ color: 0xffe0a6 })); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.04; g.add(pad);
    const same = { food: 1, power: 1, ice: 1 }[id], units = spread[id].map(([x, z], i) => { const u = model(id + (same ? '' : i), () => M.UNITS[id](i)); u.position.set(x, 0, z);
      // Align the passage with the first home and turn the west stairs into the gap.
      if (id === 'homes') u.rotation.y = i === 1 ? 0 : i === 4 ? Math.PI/4 : Math.atan2(-j.at[0] - x, -j.at[1] - z);
      if (playable) world.add(solids(id, j.at[0]+x, j.at[1]+z, u.rotation.y, i), u);
      shade(u, id === 'ice' ? 0.8 : 0, 0, ...({ homes: [5.6], food: [5, 2.6], power: [3.6], ice: [4.2, 2.8], fuel: [3], science: [2.4] })[id]);
      const turn = M.SPIN[id]?.(i); if (turn) { const o = model('spin' + id, () => turn[0]); o.position.set(turn[1], turn[2], turn[3]); o.userData.turn = turn[4]; u.add(o); turning.push(o); }
      u.visible = false; u.userData.grow = 1; g.add(u); return u; });
    { const dx = j.door[0], dz = j.door[1], L = Math.hypot(dx, dz), k = model('rack' + id, () => M.RACK(id)); k.position.set(dx - dz / L * 2.6, 0, dz + dx / L * 2.6); k.rotation.y = Math.atan2(-k.position.x, -k.position.z); shade(k, 0, 0, 1.5, 0.9); land.add(k); racks.push(k.position); if (playable) world.add(solids('rack', k.position.x, k.position.z, k.rotation.y)); } // a rack of the goods that this place needs
    const el = document.createElement('div'); el.className = 'sign'; el.textContent = j.name; labels.append(el);
    sites[id] = { g, pad, units, el, level: 0 };
  }
  const setLevels = (lv, animate = false) => { for (const id in sites) { const s = sites[id], n = Math.min(6, lv[id] || 0); s.units.forEach((u, i) => { if (i < n && !u.visible && id !== 'fuel' && animate && !calm.matches) u.userData.grow = 0.02; u.visible = i < n; }); s.pad.visible = n === 0; s.level = n; } };
  { // landing pad, lander, rover, lamps and paths
    const put = (key, parts, x, z, a = 0) => { const g = model(key, parts); g.position.set(x, 0, z); g.rotation.y = a; land.add(g); if (playable) world.add(solids(key,x,z,a)); return g; };
    put('lander', M.LANDER, -17, 24, 0.6); shade(put('rover', M.ROVER, -8.5, 17.5, 2.2), 0, 0, 1.9, 2.7);
    for (let i = 0; i < 6; i++) { if (i === 1) continue; const a = i * Math.PI / 3 + 0.35; put('lamp', M.LAMP, Math.cos(a) * 6.2, Math.sin(a) * 6.2, -a + Math.PI); }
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
    const el = document.createElement('button'); el.className = 'name'; el.textContent = n.name;
    el.tabIndex = -1; // Keyboard-accessible equivalents are in the crew list.
    el.onclick = () => open(crowd.find(c => c.n === n)); labels.append(el);
    const radius = n.kind === 'mule' || n.kind === 'drone' ? .86 : .55;
    world.register(g, radius, g.userData.tall-.35);
    return { g, n, el, radius, home: new T.Vector3(n.at[0], 0, n.at[1]), goal: null, wait: 1 + Math.random() * 5, talk: false }; });
  const me = person(0xff861f); me.position.set(0, 0, 7); me.rotation.y = -.1; land.add(me); me.visible = playable;
  if (playable) world.register(me, .55, 2.15);
  const obstacle = (x,z,y = 0) => world.hit(x,z,y,.55,me);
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
    for (const [m, geo] of M.bake(M.SHIP(p, R, thick))) ring.add(Object.assign(new T.Mesh(geo, skin[m]), { castShadow: m === 'body' }));
  }
  let working = true;
  function setYear(row, p) { // plan films
    const ship = row.phase === 'transit'; land.visible = !ship; space.visible = ship; labels.hidden = ship;
    scene.fog = ship ? null : fog; scene.background = new T.Color(ship ? 0x120c22 : SKY);
    if (ship) return;
    const size = row.pop ? Math.min(6, 1 + Math.floor(Math.log2(Math.max(1, row.pop / 6)))) : Math.min(6, Math.max(1, Math.round(Math.log2(p.crew / 6)) + 1));
    setLevels({ homes: size, food: p.garden ? Math.max(1, Math.round(size * p.garden / 40)) : 0, power: Math.max(1, Math.round(size * Math.min(1.5, p.power / 14))), ice: Math.ceil(size / 2), fuel: Math.ceil(size / 2), science: 1 });
    const on = row.pop > 0, dim = row.events.some((e) => (e.id === 'reactor' && !e.ok) || e.id === 'cold');
    lit.emissiveIntensity = on ? (dim ? 0.25 : 1) : 0; lit.color.set(on ? 0xffd98a : 0x4a4055);
    // As in sim.js, life support gets the first 3 kW per person.
    const lamps = on ? Math.min(dim ? .15 : 1, Math.max(0, (p.power-3)/8)) : 0;
    grow.emissiveIntensity = .75 * lamps;
    grow.color.set(0xc77bd6).multiplyScalar(.1 + .9 * lamps);
    pane.emissiveIntensity = .35 * lamps;
    const most = Math.min(10, p.crew), shown = Math.min(PEOPLE_MAX, Math.ceil(row.pop / Math.max(1, p.crew) * most)), bots = Math.min(CREW - PEOPLE_MAX, Math.max(3, Math.ceil(Math.max(most, shown) * 1.5)));
    crew.forEach((g, i) => { g.visible = i < PEOPLE_MAX ? i < shown : i - PEOPLE_MAX < bots; }); working = on;
  }

  // ------------------------------------------------------------ shifts
  let shift = null;
  function endShift() { if (!shift) return; for (const o of shift.items) land.remove(o); for (const o of shift.goods) o.userData.halo.geometry.dispose(); shift.spot.geometry.dispose(); goal = null; for (const el of shift.tags) el.remove(); for (const o of shift.held) me.remove(o); land.remove(shift.beacon, shift.spot); shift.beacon.geometry.dispose(); shift.beacon.material.dispose(); shift = null; onHud(''); }
  const free = (x, z) => Math.hypot(x, z) < 30 && !obstacle(x,z) && ![...built, [-17, 24], [-8.5, 17.5]].some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 4.6) && !racks.some((k) => Math.hypot(k.x - x, k.z - z) < 2.4);
  function startShift(id) {
    endShift(); explore(); pitch = .46; const j = JOBS[id], a0 = Math.random() * 6.28;
    const items = Array.from({ length: 4 }, (_, i) => { let x, z, n = 0; do { const a = a0 + i * 1.57 + Math.random() * 0.6 + n * 0.1, r = 7 + Math.random() * 8; x = j.door[0] * 0.4 + Math.cos(a) * r; z = j.door[1] * 0.4 + Math.sin(a) * r; } while (!free(x, z) && ++n < 60);
      if (!free(x,z)) {
        // Fall back to the open plaza, avoiding any crew in the way.
        for (let k = 0; k < 12; k++) {
          x = 3*Math.cos(i*1.57+k*.5);
          z = 3*Math.sin(i*1.57+k*.5);
          if (free(x,z)) break;
        }
      }
      const o = model('item' + id, M.ITEMS[id]); o.position.set(x, j.fly ? 4 + Math.random() * 3.5 : 0.95, z); o.userData.y = o.position.y; o.userData.halo = mesh(new T.RingGeometry(0.85, 1, 28), haloMat, x, 0.06, z); o.userData.halo.rotation.x = -Math.PI / 2; o.scale.setScalar(1.15); land.add(o, o.userData.halo); return o; });
    // Keep one pickup in the player's field of view whenever the path is clear.
    for (const distance of [5, 7, 3.5]) {
      const x = me.position.x - distance*Math.sin(yaw+.29);
      const z = me.position.z - distance*Math.cos(yaw+.29);
      if (!free(x,z) || items.slice(1).some(o => Math.hypot(x-o.position.x,z-o.position.z)<4)) continue;
      const first = items[0];
      first.position.set(x,j.fly ? 4 : .95,z);
      first.userData.y = first.position.y;
      first.userData.halo.position.set(x,.06,z);
      break;
    }
    const tags = items.map((o) => { const el = document.createElement('div'); el.className = 'target'; el.textContent = M.ITEM_NAMES[id]; el.onclick = () => guide(o); labels.append(el); return el; });
    const beacon = mesh(new T.CylinderGeometry(1.2, 1.2, 14, 20, 1, true), new T.MeshBasicMaterial({ color: j.color, transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false }), j.door[0], 7, j.door[1]); beacon.visible = false; land.add(beacon);
    const spot = mesh(new T.RingGeometry(1.2, 1.45, 32), haloMat, j.door[0], 0.06, j.door[1]); spot.rotation.x = -Math.PI / 2; land.add(spot);
    shift = { id, items: items.flatMap((o) => [o, o.userData.halo]), goods: items, tags, held: [], beacon, spot, got: 0 }; hud(); canvas.focus({ preventScroll: true });
  }
  const haloMat = new T.MeshBasicMaterial({ color: 0xffe0a6, transparent: true, opacity: 0.8, depthWrite: false });
  function pick(o) { o.visible = o.userData.halo.visible = false; const i = shift.got++, h = model('item' + shift.id, M.ITEMS[shift.id]); h.scale.setScalar(shift.id === 'science' ? 0.3 : 0.42); h.position.set(i % 2 ? 0.27 : -0.27, 0.85 + (i >> 1) * 0.52, -0.95); me.add(h); shift.held.push(h); } // carried on the pack
  function hud() {
    const j = JOBS[shift.id];
    onHud(shift.got < 4 ? `Collect ${j.item} · ${shift.got} of 4` : `Deliver to ${j.name}`,shift.got);
  }
  function guide(item) {
    if (!shift) return;
    const target = item || shift.goods.filter(o => o.visible).sort((a,b) =>
      a.position.distanceToSquared(me.position)-b.position.distanceToSquared(me.position))[0] || shift.spot;
    const end = target.position.clone();
    end.y = Math.max(0, end.y-1);
    travelTo(end, true);
    canvas.focus({preventScroll:true});
  }

  // ------------------------------------------------------------ input
  const keys = new Set();
  let goal = null, vy = 0, flying = false, yaw = playable ? .55 : 0, pitch = playable ? .09 : .36, dist = 6.75, drag = null, step = 0;
  let intro = playable, framing = intro ? 1 : 0;
  function travelTo(end, guided = false, retries = 2) {
    const p = me.position;
    // Prefer paths that remain clear when we glide down. A player already
    // standing on a roof needs to be able to walk off it.
    const level = obstacle(p.x,p.z) ? p.y : 0;
    const path = route(p, end, (x,z) => obstacle(x,z,level));
    goal = null;
    if (!path.length) return;
    if (guided && calm.matches) {
      const stop = path.at(-1);
      p.set(stop.x, Math.max(end.y, height(stop.x,stop.z), obstacle(stop.x,stop.z)?.top ?? 0), stop.z);
      vy = 0;
      return;
    }
    goal = { path, end, guided, retries, stalled:0, face:guided };
  }

  function explore() {
    if (!intro) return;
    intro = false; pitch = .34; onExplore();
  }
  function reset() {
    goal = null; vy = 0; flying = false; keys.clear();
    me.position.set(0,0,7); me.rotation.y = -.1;
    yaw = .55; intro = !shift; pitch = shift ? .46 : .09;
    look.copy(me.position); look.y = 2.18;
  }
  const KEYS = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'up' };
  const talkNear = () => {
    const nearest = [...crowd].sort((a,b) => a.g.position.distanceToSquared(me.position)-b.g.position.distanceToSquared(me.position))[0];
    if (nearest) open(nearest);
  };
  const open = (c) => {
    explore(); goal = null; c.talk = true;
    c.g.lookAt(me.position.x, c.g.position.y, me.position.z);
    onTalk(c.n, () => { c.talk = false; });
  };
  const on = (t, e, f, o) => { t.addEventListener(e, f, o); off.push(() => t.removeEventListener(e, f, o)); }, off = [];
  if (playable) {
    on(canvas, 'keydown', (e) => { if (KEYS[e.code]) { explore(); keys.add(KEYS[e.code]); goal = null; e.preventDefault(); } else if (e.code === 'Enter' || e.code === 'KeyE') { talkNear(); e.preventDefault(); } });
    on(window, 'keyup', (e) => keys.delete(KEYS[e.code])); on(canvas, 'blur', () => keys.clear());
  }
  const ray = new T.Raycaster();
  on(canvas, 'pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, far: 0, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); });
  on(canvas, 'pointermove', (e) => { if (!drag || drag.id !== e.pointerId) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.far > 6) { explore(); if (goal) goal.face = false; yaw -= dx * 0.006; pitch = Math.min(1.2, Math.max(-.12, pitch + dy * 0.005)); } });
  on(canvas, 'pointercancel', () => { drag = null; });
  on(canvas, 'pointerup', (e) => { const d = drag; drag = null; if (!d || d.far > 6 || !playable) return;
    const r = canvas.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
    if (shift) {
      const item = shift.goods.find(o => o.visible && ray.ray.distanceToPoint(o.position) < .95);
      if (item) return guide(item);
      if (shift.got === 4 && ray.intersectObject(shift.beacon).length) return guide();
    }
    const hit = ray.intersectObjects(crowd.map((c) => c.g), true)[0];
    if (hit) { let o = hit.object; while (o && !o.userData.npc) o = o.parent; const c = crowd.find((c) => c.g === o); if (c) return open(c); }
    const dir = ray.ray.direction, y = ray.ray.origin.y;
    if (dir.y < -.02) {
      explore();
      const end = ray.ray.origin.clone().addScaledVector(dir, y/-dir.y);
      end.y = 0;
      if (end.length() > 44) end.setLength(44);
      end.x = Math.min(end.x,38);
      travelTo(end);
    }
  });

  // ------------------------------------------------------------ loop
  const fog = new T.Fog(SKY, 15, 139), clock = new T.Clock(), v = new T.Vector3(), look = new T.Vector3(0, 2.18, 7);
  scene.fog = fog; scene.background = new T.Color(SKY);
  let slowFrames = 0, limited = false;
  let wide = false, width = 0, heightPx = 0;
  function size() {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h || (width === w && heightPx === h)) return;
    width = w; heightPx = h; wide = w >= 800;
    renderer.setPixelRatio(Math.min(Math.max(1, devicePixelRatio), limited ? 1.25 : 2.5, Math.sqrt(3200000/(w*h))));
    renderer.setSize(w, h, false);
    cam.aspect = w/h; cam.fov = wide ? 50 : 59; cam.updateProjectionMatrix();
    sky.material.userData.bearing.value = wide ? .36 : .50;
  }
  const ro = new ResizeObserver(() => {
    if (dead || (width === box.clientWidth && heightPx === box.clientHeight)) return;
    size(); tick(0,clock.elapsedTime); draw();
  });
  ro.observe(box); size();
  let seen = true, dead = false, raf = 0; const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) loop(); }); io.observe(box);
  function tick(dt, t) {
    if (playable) {
      framing += ((intro ? 1 : 0) - framing) * (calm.matches ? 1 : Math.min(1,dt*9));
      dist = 10.5 - framing * 3.75;
      cam.setViewOffset(width,heightPx,wide ? -width*.135*framing : 0,0,width,heightPx);
      const input = drive(keys, yaw, dt);
      yaw = input.yaw;
      const p = me.position, up = keys.has('up') || flying;
      const x0 = p.x, z0 = p.z, speed = p.y > .3 ? 9 : 6;
      if (input.forward || input.turn) {
        // The suit faces local +Z. Backing up keeps the same heading.
        me.rotation.y = yaw + Math.PI;
        world.move(me, input.x*speed*dt, input.z*speed*dt);
      } else if (goal) {
        const next = goal.path[0], dx = next.x-p.x, dz = next.z-p.z;
        const distance = Math.hypot(dx,dz);
        if (distance < .025) {
          if (goal.path.length > 1) goal.path.shift();
          else if (!goal.end.y || Math.abs(p.y-goal.end.y) < .35) goal = null;
        } else {
          const facing = Math.atan2(dx,dz);
          const angle = a => Math.atan2(Math.sin(a),Math.cos(a));
          if (goal.face) yaw += angle(facing-Math.PI-yaw)*Math.min(1,dt*4);
          me.rotation.y += angle(facing-me.rotation.y)*Math.min(1,dt*10);
          const k = Math.min(1,speed*dt/distance);
          world.move(me, dx*k, dz*k);
          // A new building or a wandering crew member may have cut off the route.
          const progress = distance - Math.hypot(next.x-p.x,next.z-p.z);
          goal.stalled = progress < dt*.3 ? goal.stalled+dt : 0;
          if (goal.stalled > .25) {
            if (goal.retries) travelTo(goal.end, goal.guided, goal.retries-1);
            else goal = null;
          }
        }
      }
      const moved = Math.hypot(p.x-x0,p.z-z0);
      step += moved * 7/6 * (input.forward < 0 ? -1 : 1);
      // 1.35 m/s2 of gravity and air four times as dense as Earth's: strapped-on wings work.
      vy += (up ? 5.5 : -1.35) * dt; vy = Math.max(-2.6, Math.min(4.2, vy)); me.position.y += vy * dt;
      if (goal?.end.y && !up) {
        vy = 0;
        me.position.y += Math.max(-4*dt,Math.min(4*dt, goal.end.y-me.position.y));
      }
      const floor = Math.max(height(p.x,p.z), obstacle(p.x,p.z,p.y-.001)?.top ?? -Infinity);
      if (p.y <= floor) { p.y = floor; vy = 0; }
      if (p.y > 16) { p.y = 16; vy = Math.min(0, vy); }
      const air = me.position.y > floor + 0.2; stride(me, step, moved && !air ? 0.7 : 0);
      me.userData.shadow.position.y = floor + 0.03 - me.position.y; me.userData.shadow.scale.setScalar(0.75 + (me.position.y - floor) * 0.06);
      wings.forEach((w, i) => { w.visible = air; w.rotation.z = (i ? 1 : -1) * (air ? (up ? Math.sin(t * 9) * 0.6 : 0.2) : -1.2); });
      if (shift) {
        shift.goods.forEach((o) => { if (o.visible) { if (!calm.matches) o.rotation.y = t * 0.6; if (!calm.matches) o.position.y = o.userData.y + Math.sin(t * 2 + o.position.x) * 0.1; if (o.position.distanceTo(v.copy(me.position).setY(me.position.y + 1)) < 2.1) { pick(o); goal = null; hud(); shift.beacon.visible = shift.got === 4; } } });
        if (shift.got === 4 && Math.hypot(me.position.x - JOBS[shift.id].door[0], me.position.z - JOBS[shift.id].door[1]) < 1.9) { const id = shift.id; endShift(); onShiftDone(id); }
      }
      for (const c of crowd) {
        if (c.talk || (intro && c.n.id === 'ines')) { stance(c.g,t,false); continue; }
        if (c.goal) {
          v.copy(c.goal).sub(c.g.position);
          const d = Math.hypot(v.x,v.z);
          if (d < .2) {
            c.goal = null; c.wait = 3 + Math.random()*7;
          } else {
            const k = Math.min(1,1.3*dt/d);
            world.move(c.g,v.x*k,v.z*k,c.radius);
            if (dt && Math.hypot(c.goal.x-c.g.position.x,c.goal.z-c.g.position.z) >= d-.01*dt) {
              c.goal = null; c.wait = 2;
            }
            c.g.rotation.y = Math.atan2(v.x,v.z);
          }
        } else if (!calm.matches && (c.wait -= dt) < 0) {
          c.goal = new T.Vector3(c.home.x + Math.random()*6-3, 0, c.home.z + Math.random()*6-3);
          // Keep the shift delivery circles clear while people wander.
          if (Object.values(JOBS).some(({door}) => Math.hypot(door[0]-c.goal.x, door[1]-c.goal.z) < 2.4)) c.goal = null;
        }
        stance(c.g,t,!!c.goal);
      }
      look.lerp(v.copy(me.position).setY(me.position.y + 1.38 + framing*.8), calm.matches ? 1 : Math.min(1, dt * 7));
      cam.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * dist, Math.max(0.6, look.y + Math.sin(pitch) * dist), look.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    } else {
      if (!calm.matches && !drag) yaw += dt * 0.04;
      if (space.visible) { ring.rotation.z += shipRpm * 2 * Math.PI / 60 * dt; look.set(0, 0, 0); cam.position.set(Math.sin(yaw * 0.6 + 0.5) * 24, 6 + pitch * 8, Math.cos(yaw * 0.6 + 0.5) * 24); }
      else { look.set(-2, 1, -7); cam.position.set(Math.sin(yaw) * 44 * Math.cos(pitch) - 2, 6 + Math.sin(pitch) * 34, Math.cos(yaw) * 44 * Math.cos(pitch) - 5);
        crew.forEach((g, i) => { if (!g.visible) return; if (working) g.userData.a += dt * 0.03 * (i % 2 ? 1 : -1); const a = g.userData.a, r = 3 + (i * 37 % 100) / 20; g.position.set(Math.cos(a) * r - 2, 0, Math.sin(a) * r); g.rotation.y = -a + (i % 2 ? 0 : Math.PI); stance(g, t + i, working); }); }
    }
    sky.position.copy(cam.position);
    cam.lookAt(look);
    if (!calm.matches) for (const o of turning) o.rotation.y += o.userData.turn * 6.283 * dt;
    for (const s of Object.values(sites)) for (const u of s.units) if (u.visible) { if (u.userData.grow < 1) u.userData.grow = Math.min(1, u.userData.grow + dt * 0.7); u.scale.setScalar(u.userData.grow); }
  }
  // Keep labels clear of one another and the welcome text. Items take priority.
  const occupied = [];
  function place(el,x,y,z,far) {
    v.set(x,y,z);
    const d = v.distanceTo(cam.position);
    v.project(cam);
    const px = (v.x+1)*width/2, py = (1-v.y)*heightPx/2;
    const half = el.textContent.length*3.6+18;
    el.hidden = !(v.z < 1 && d < far && px > (intro && wide ? width*.42 : 0)+half &&
      px < width-half && py > (shift ? (wide ? 115 : 176) : 40) && py < heightPx-64 &&
      !occupied.some(([a,b,w]) => Math.abs(a-px)<w+half && Math.abs(b-py)<37));
    if (!el.hidden) {
      occupied.push([px,py,half]);
      el.style.transform = `translate(-50%,-100%) translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`;
    }
  }
  function draw() {
    renderer.render(scene,cam);
    if (!playable) return;
    occupied.length = 0;
    if (shift) shift.goods.forEach((o,i) => {
      if (o.visible) place(shift.tags[i],o.position.x,o.position.y+(JOBS[shift.id].fly ? 1.5 : 1.1),o.position.z,35);
      else shift.tags[i].hidden = true;
    });
    for (const c of crowd) place(c.el,c.g.position.x,c.g.position.y+c.g.userData.tall,c.g.position.z,shift ? 0 : intro ? 13 : 21);
    for (const [id,j] of Object.entries(JOBS)) {
      place(sites[id].el,j.at[0],id === 'science' ? 8.5 : id === 'homes' ? 7.6 : 5.6,j.at[1],(intro && id === "science") || (shift && shift.id !== id) ? 0 : 55);
    }
  }
  function loop() {
    cancelAnimationFrame(raf);
    if (dead || !seen) return;
    raf = requestAnimationFrame(loop);
    const elapsed = clock.getDelta();
    // On slow GPUs keep the model detail and reduce the cost of dynamic shadows.
    if (elapsed < .06) slowFrames = 0;
    if (!limited && elapsed > .09 && ++slowFrames === 8) {
      limited = true; renderer.shadowMap.enabled = false;
      if (renderer.getPixelRatio() > 1.25) renderer.setPixelRatio(1.25);
    }
    // Substep long frames to keep motion and automatic pickups consistent.
    const dt = Math.min(.45,elapsed), steps = Math.max(1, Math.ceil(dt/.06));
    for (let i = 0; i < steps; i++) tick(dt/steps, clock.elapsedTime-dt+(i+1)*dt/steps);
    draw();
  }
  loop();
  return { cam, setLevels, setYear, setShip, startShift, endShift, guide, reset, talkNear, fly: (b) => { if (b) explore(); flying = b; }, warp: (x, z) => me.position.set(x, 0, z), me, get shift() { return shift; },
    talkTo: (id) => { const c = crowd.find((c) => c.n.id === id); if (c) open(c); },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); off.forEach((f) => f()); scene.traverse((o) => { o.geometry && o.geometry.dispose(); }); sun.shadow.dispose(); renderer.dispose(); renderer.forceContextLoss(); box.replaceChildren(); } };
}
