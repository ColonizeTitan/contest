// The 3D settlement and the transit ship. One instance per visible view.
import * as T from './vendor/three.js';
import { titanSky, ridges } from './sky.js?v=11';
import { drive, navigation, route, solids } from './navigation.js?v=13';
import * as M from './models.js?v=13';

import { tanks } from './methane.js';

// at: the first building. door: the end of its path. from: where the goods wait.
export const JOBS = {
  homes:   { name: 'Homes',         verb: 'Raise a dome',       item: 'panels',         at: [-15, -8],  door: [-8, -4],  color: 0xe9e2f2, from: 'lander', put: 'Set the panels on the next foundation' },
  food:    { name: 'Greenhouse',    verb: 'Plant a bed',        item: 'seed cases',     at: [-25, 9],   door: [-17, 9],   color: 0xd98be0, from: 'lander', put: 'Set the cases on the next beds' },
  power:   { name: 'Reactor',       verb: 'Service the reactor', item: 'fuel rods',     at: [25, -17],  door: [19, -12],  color: 0xf4d06f, from: 'lander', put: 'Load the rods between the radiators' },
  ice:     { name: 'Ice works',     verb: 'Haul ice',           item: 'ice blocks',     at: [19, 9],    door: [14, 6],    color: 0xbfe3f2, from: 'shore', put: 'Stack the ice by the melter' },
  fuel:    { name: 'Methane plant', verb: 'Fill the tanks',     item: 'valves',         at: [6, -26],   door: [5, -18],   color: 0x86a8d8, from: 'rover', put: 'Fit the valves on the lake line' },
  science: { name: 'Science mast',  verb: 'Catch air samples',  item: 'sample balloons', at: [-12, -27], door: [-9, -21], color: 0x9fd8b5, fly: true, from: 'air', put: 'Tie the balloons down at the mast' },
};
const SOURCES = { lander: ['at the lander', -13.1, 18.4, .82, .58], rover: ['at the rover', -4.6, 14.4, .6, -.8], shore: ['at the lake shore', 34.5, 1, 0, 1], air: ['in the air', -5.5, -15.5] };
// Where each of a shift's four goods belongs: [x, y, z, turn, scale, where to stand (x, z)], in metres.
// Domes and greenhouses go up on the next free foundation. The other jobs supply the first building of their kind.
export function slots(id, [x, z], full = false) {
  // In a full settlement they are spares for the first building, on the side that no neighbor blocks.
  if (id === 'homes') return (full ? [-40, -20, 50, 64] : [45, 135, 225, 315]).map((deg) => { const a = deg * Math.PI / 180, d = full ? 5.4 : 4.7, c = Math.cos(a), s = Math.sin(a); return [x + c * d, .62, z + s * d, Math.PI / 2 - a, 1.1, x + c * (d + .9), z + s * (d + .9)]; });
  if (id === 'food') return [-1.95, -.65, .65, 1.95].map((d) => full ? [x + d, .3, z - 2.6, 0, 1, x + d, z - 3.4] : [x + d, .3, z + .9, 0, 1, x + d, z + 2.3]); // stand clear of the walls that go up next
  if (id === 'power') return [[30, 62], [90, 90], [150, 150], [210, 210]].map(([a, b]) => { const c = (d) => Math.cos(d * Math.PI / 180), s = (d) => Math.sin(d * Math.PI / 180); return [x + c(a) * 2, .75, z + s(a) * 2, 0, .95, x + c(b) * 3.5, z + s(b) * 3.5]; });
  if (id === 'ice') return [-1.8, -.6, .6, 1.8].map((d) => [x + d, .42, z - 2.5, 0, 1, x + d, z - 3.6]);
  if (id === 'fuel') return [11, 13, 15, 17].map((d) => [x + d, .6, z - 3.5, 0, .9, x + d, z - 2.3]);
  return [[-1.7, 1.2], [-.5, 2.3], [1.1, 2.6], [2.9, 1.7]].map(([a, b]) => [x + a, 1.6, z + b, 0, .8, x + a * 1.35, z + b + .9]);
}
export const hasWebGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2')); } catch { return false; } };

const SKY = 0xffc172, GROUND = 0xae603b;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const noise = (x, z) => Math.sin(x * 0.11) * Math.cos(z * 0.09) + 0.5 * Math.sin(x * 0.27 + z * 0.19);
const height = (x, z) => { const d = Math.hypot(x, z); return d < 46 ? 0 : Math.min(1, (d - 46) / 19) * (1.4 + 1.6 * noise(x, z)); };

export function createTown(box, opts) {
  const { people = [], onTalk = () => {}, onShiftDone = () => {}, onHud = () => {}, onExplore = () => {}, playable = true, welcome = true } = opts;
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
  const land = new T.Group(); scene.add(land); let lander;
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
  const placed = {}; // goods from finished shifts, until the building that they are for goes up
  const tidy = (id) => { for (const o of placed[id] || []) land.remove(o); placed[id] = []; };
  const setLevels = (lv, animate = false) => { for (const id in sites) { const s = sites[id], n = Math.min(6, lv[id] || 0); if (n !== s.level && (id === 'homes' || id === 'food')) tidy(id); s.units.forEach((u, i) => { if (i < n && !u.visible && id !== 'fuel' && animate && !calm.matches) u.userData.grow = 0.02; u.visible = i < n; }); s.pad.visible = n === 0; s.level = n; } };
  { // landing pad, lander, rover, lamps and paths
    const put = (key, parts, x, z, a = 0) => { const g = model(key, parts); g.position.set(x, 0, z); g.rotation.y = a; land.add(g); if (playable) world.add(solids(key,x,z,a)); return g; };
    lander = put('lander', M.LANDER, -17, 24, 0.6); shade(put('rover', M.ROVER, -8.5, 17.5, 2.2), 0, 0, 1.9, 2.7);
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
  const aboard = (ship) => { land.visible = !ship; space.visible = ship; labels.hidden = ship || !playable; scene.fog = ship ? null : fog; scene.background = new T.Color(ship ? 0x120c22 : SKY); };
  function setYear(row, p) { // plan films
    const ship = row.phase === 'transit'; aboard(ship);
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
  function endShift(done = false) {
    if (!shift) return;
    for (const o of shift.goods) { land.remove(o, o.userData.halo); o.userData.halo.geometry.dispose(); }
    for (const k of shift.slots) { land.remove(k.ghost, k.ring); k.ring.geometry.dispose(); k.tag.remove(); if (k.item) done ? placed[shift.id].push(k.item) : land.remove(k.item); }
    if (shift.pad) { land.remove(shift.pad); shift.pad.geometry.dispose(); }
    for (const el of shift.tags) el.remove(); for (const o of shift.held) me.remove(o);
    land.remove(shift.beacon); shift.beacon.geometry.dispose(); shift.beacon.material.dispose();
    goal = null; shift = null; onHud('');
  }
  const free = (x, z) => Math.hypot(x, z) < 30 && !obstacle(x,z) && ![...built, [-17, 24], [-8.5, 17.5]].some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 4.6) && !racks.some((k) => Math.hypot(k.x - x, k.z - z) < 2.4);
  const ghostMat = new T.MeshBasicMaterial({ color: 0xffe0a6, transparent: true, opacity: .34, depthWrite: false });
  const haloMat = new T.MeshBasicMaterial({ color: 0xffe0a6, transparent: true, opacity: 0.8, depthWrite: false });
  const halo = (r, x, z) => { const o = mesh(new T.RingGeometry(r, r + .15, 28), haloMat, x, .06, z); o.rotation.x = -Math.PI / 2; land.add(o); return o; };
  const label = (text, onclick) => { const el = document.createElement('div'); el.className = 'target'; el.textContent = text; el.onclick = onclick; labels.append(el); return el; };
  function startShift(id) {
    endShift(); explore(); pitch = .46; tidy(id);
    const j = JOBS[id], [, sx, sz, ux, uz] = SOURCES[j.from], n = sites[id].level, building = id === 'homes' || id === 'food', full = n >= 6;
    const [ox, oz] = spread[id][building && !full ? n : 0], site = [j.at[0] + ox, j.at[1] + oz];
    const goods = Array.from({ length: 4 }, (_, i) => {
      // Goods wait in a row where they were unloaded. The balloons drift in a ring next to the mast.
      let x = j.fly ? sx + 4 * Math.cos(i * 1.57 + .4) : sx + ux * 1.7 * (i - 1.5), z = j.fly ? sz + 4 * Math.sin(i * 1.57 + .4) : sz + uz * 1.7 * (i - 1.5);
      for (let k = 0; k < 24 && !j.fly && obstacle(x, z); k++) { x += .35 * Math.cos(k * 2.4); z += .35 * Math.sin(k * 2.4); } // step around a rock or a passer-by
      const o = model('item' + id, M.ITEMS[id]); o.position.set(x, j.fly ? 4 + (i % 2) * 1.6 : .95, z); o.userData.y = o.position.y; o.userData.halo = halo(.85, x, z); o.scale.setScalar(1.15); land.add(o); return o; });
    const places = slots(id, site, full).map(([x, y, z, turn, scale, px, pz]) => {
      const ghost = model('item' + id, M.ITEMS[id]); ghost.traverse((o) => { if (o.isMesh) { o.material = ghostMat; o.castShadow = false; } });
      ghost.position.set(x, y, z); ghost.rotation.y = turn; ghost.scale.setScalar(scale); land.add(ghost);
      const k = { x, y, z, turn, scale, stand: new T.Vector3(px, 0, pz), ghost, ring: halo(.7, px, pz), item: null }; k.ring.visible = false;
      k.tag = label('Place here', () => guide(k)); return k; });
    const tags = goods.map((o) => label(M.ITEM_NAMES[id], () => guide(o)));
    const beacon = mesh(new T.CylinderGeometry(1.2, 1.2, 14, 20, 1, true), new T.MeshBasicMaterial({ color: j.color, transparent: true, opacity: 0.2, side: T.DoubleSide, depthWrite: false }), places.reduce((a, k) => a + k.x / 4, 0), 9, places.reduce((a, k) => a + k.z / 4, 0)); beacon.visible = false; land.add(beacon);
    const pad = building && !full && halo(id === 'homes' ? 4.1 : 3.4, ...site);
    shift = { id, goods, slots: places, pad, tags, held: [], beacon, got: 0, set: 0, wait: 0 };
    yaw = Math.atan2(me.position.x - sx, me.position.z - sz); // face the goods
    hud(); canvas.focus({ preventScroll: true });
  }
  function pick(o) { o.visible = o.userData.halo.visible = false; const i = shift.got++, h = model('item' + shift.id, M.ITEMS[shift.id]); h.scale.setScalar(shift.id === 'science' ? 0.3 : 0.42); h.position.set(i % 2 ? 0.27 : -0.27, 0.85 + (i >> 1) * 0.52, -0.95); me.add(h); shift.held.push(h); // carried on the pack
    if (shift.got === 4) { shift.beacon.visible = true; for (const k of shift.slots) k.ring.visible = true; } }
  function set(k) { // out of the pack and into its place
    me.remove(shift.held.pop()); shift.set++; shift.wait = .45; k.ghost.visible = k.ring.visible = false;
    k.item = model('item' + shift.id, M.ITEMS[shift.id]); k.item.position.set(k.x, k.y + (calm.matches ? 0 : 1.3), k.z); k.item.rotation.y = k.turn; k.item.scale.setScalar(k.scale); land.add(k.item);
  }
  function hud() { const j = JOBS[shift.id]; onHud(shift.got < 4 ? `Collect ${j.item} ${SOURCES[j.from][0]}` : j.put, shift.got < 4 ? shift.got : shift.set, shift.got < 4 ? 'collect' : 'place'); }
  const nearest = (list, at) => list.sort((a, b) => at(a).distanceToSquared(me.position) - at(b).distanceToSquared(me.position))[0];
  function guide(to) {
    if (!shift) return;
    const target = to || (shift.got < 4 ? nearest(shift.goods.filter((o) => o.visible), (o) => o.position) : nearest(shift.slots.filter((k) => !k.item), (k) => k.stand));
    if (!target) return;
    const end = (target.stand || target.position).clone();
    end.y = Math.max(0, end.y - 1);
    travelTo(end, true);
    canvas.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ input
  const keys = new Set();
  let goal = null, vy = 0, flying = false, yaw = playable ? .55 : 0, pitch = playable ? .09 : .36, dist = 6.75, drag = null, step = 0;
  let intro = playable && welcome, framing = intro ? 1 : 0;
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
    yaw = .55; intro = welcome && !shift; pitch = intro ? .09 : shift ? .46 : .3;
    look.copy(me.position); look.y = 2.18;
  }
  const KEYS = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'up' };
  const talkNear = () => {
    const nearest = crowd.filter((c) => c.g.visible).sort((a,b) => a.g.position.distanceToSquared(me.position)-b.g.position.distanceToSquared(me.position))[0];
    if (nearest) open(nearest);
  };
  const open = (c) => {
    explore(); goal = null; c.talk = true;
    c.g.lookAt(me.position.x, c.g.position.y, me.position.z);
    onTalk(c.n, () => { c.talk = false; });
  };
  const on = (t, e, f, o) => { t.addEventListener(e, f, o); off.push(() => t.removeEventListener(e, f, o)); }, off = [];
  if (playable) {
    on(canvas, 'keydown', (e) => { if (shot) return; if (KEYS[e.code]) { explore(); keys.add(KEYS[e.code]); goal = null; e.preventDefault(); } else if (e.code === 'Enter' || e.code === 'KeyE') { talkNear(); e.preventDefault(); } });
    on(window, 'keyup', (e) => keys.delete(KEYS[e.code])); on(canvas, 'blur', () => keys.clear());
  }
  const ray = new T.Raycaster();
  on(canvas, 'pointerdown', (e) => { if (shot) return; drag = { x: e.clientX, y: e.clientY, far: 0, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); });
  on(canvas, 'pointermove', (e) => { if (!drag || drag.id !== e.pointerId) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.far > 6) { explore(); if (goal) goal.face = false; yaw -= dx * 0.006; pitch = Math.min(1.2, Math.max(-.12, pitch + dy * 0.005)); } });
  on(canvas, 'pointercancel', () => { drag = null; });
  on(canvas, 'pointerup', (e) => { const d = drag; drag = null; if (!d || d.far > 6 || !playable) return;
    const r = canvas.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam);
    if (shift) {
      const item = shift.goods.find(o => o.visible && ray.ray.distanceToPoint(o.position) < .95);
      if (item) return guide(item);
      const slot = shift.got === 4 && shift.slots.find(k => !k.item && ray.ray.distanceToPoint(k.ghost.position) < 1);
      if (slot) return guide(slot);
      if (shift.got === 4 && ray.intersectObject(shift.beacon).length) return guide();
    }
    const hit = ray.intersectObjects(crowd.filter((c) => c.g.visible).map((c) => c.g), true)[0];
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

  // ------------------------------------------------------------ shots: short scenes for the events of a mission
  // Each has the time of its still, for people who prefer less motion, and play(t), which moves the camera and the actors.
  let shot = null; const extra = new T.Group(); land.add(extra);
  const puff = (n, color, size) => Array.from({ length: n }, (_, i) => { const o = mesh(new T.IcosahedronGeometry(size, 1), new T.MeshBasicMaterial({ color, transparent: true, opacity: .4, depthWrite: false })); o.userData.i = i; extra.add(o); return o; });
  const from = (x, y, z, a, b, c) => { cam.position.set(x, y, z); look.set(a, b, c); };
  const line = (at) => { me.visible = true; [...crowd.map((c) => c.g).filter((g) => g.visible), me].forEach((g, i, all) => { const [x, z, a] = at(i, all.length); g.position.set(x, g.position.y, z); g.rotation.y = a; }); };
  const ease = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
  const dim = (k) => { sun.intensity = 2.55 * k; fill.intensity = 1.05 * k; sky.material.userData.light.value = k; fog.color.set(SKY).multiplyScalar(k); };
  const lights = (k) => { lit.emissiveIntensity = k; grow.emissiveIntensity = .75 * k; pane.emissiveIntensity = .35 * k; };
  const orbit = (t) => { const a = .5 + t * .05; from(Math.sin(a) * 24, 7, Math.cos(a) * 24, 0, 0, 0); };
  const SHOTS = {
    ship: () => ({ space: true, still: 0, play(t, dt) { orbit(t); if (!calm.matches) ring.rotation.z += shipRpm * 2 * Math.PI / 60 * dt; } }),
    storm: () => { // protons cross the view, and the cabin lights drop
      const g = new T.BufferGeometry(), v = []; for (let i = 0; i < 900; i++) v.push(Math.random() * 50 - 25, Math.random() * 33 - 16, Math.random() * 50 - 25); g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
      const p = new T.Points(g, new T.PointsMaterial({ color: 0xffb46a, size: .16, transparent: true, opacity: .85 })); space.add(p);
      return { space: true, still: 1, play(t, dt) { orbit(t); if (!calm.matches) ring.rotation.z += shipRpm * 2 * Math.PI / 60 * dt; p.position.x = t * 16 % 25 - 12; lit.emissiveIntensity = .45; }, end() { space.remove(p); g.dispose(); p.material.dispose(); } }; },
    landing: () => { // down on its engine, then dust
      const flame = mesh(new T.ConeGeometry(.75, 4.5, 16, 1, true), new T.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: .75, side: T.DoubleSide, depthWrite: false })); flame.rotation.x = Math.PI; extra.add(flame);
      const dust = puff(14, 0xd99a62, 1.1);
      return { still: 4.6, play(t) { const y = 40 * (1 - ease(t / 8)) ** 1.6, near = Math.max(0, 1 - y / 14) * (t < 9.5 ? 1 : Math.max(0, 1 - (t - 9.5) / 2)); lander.position.y = y; flame.visible = y > .15; flame.position.set(-17, y - 1.4, 24); flame.scale.y = .8 + .2 * Math.sin(t * 40);
        dust.forEach((o, i) => { const a = i * 2 * Math.PI / 14, d = 4 + (t * 2.5 + i * .7) % 6; o.position.set(-17 + Math.cos(a) * d, .5, 24 + Math.sin(a) * d); o.material.opacity = .45 * near * (1 - (d - 4) / 6); o.scale.setScalar(.6 + d * .16); });
        from(-1.5, 2.4, 40, -14, Math.max(3.4, y * .8), 24); }, end() { lander.position.y = 0; } }; },
    footprint: () => ({ still: 2, play(t) { me.visible = true; const k = ease(t / 3); me.position.set(-14.1 + k * 1.6, 0, 29.2 + k * 1.2); me.rotation.y = .9; stride(me, k < 1 ? t * 4.8 : 0, k < 1 && t ? .5 : 0); from(-7.5 - t * .06, 1.5, 34.5, -14, 2, 27); } }),
    dark: () => ({ still: 3, play(t) { const k = t < 1 ? 1 : t < 1.8 ? (Math.sin(t * 47) > 0 ? .8 : .1) : .04; lights(k); dim(k > .5 ? .9 : .34); from(8 + t * .08, 3.2, 1, 23, 3, -17); } }),
    garden: () => ({ still: 0, play(t) { from(-19.5 + Math.sin(t * .12) * 1.5, 3, 17.5, -25, 2.1, 9); } }),
    leak: () => { const gas = puff(12, 0xf4ead8, .4); return { still: 1.4, play(t) { gas.forEach((o, i) => { const k = (t * .8 + i / 12) % 1; o.position.set(-11.4 + k * 4.5, 3 + k * 1.6 + Math.sin(i * 2.1) * k * .7, -6.2 + k * 2 + Math.cos(i * 1.7) * k * .6); o.scale.setScalar(.35 + k * 2.4); o.material.opacity = .55 * (1 - k); }); from(-4 + t * .05, 2.6, 2.6, -13, 3, -7); } }; },
    meeting: () => ({ still: 0, play(t) { line((i, n) => { const a = i * 2 * Math.PI / n; return [Math.cos(a) * 2.8, Math.sin(a) * 2.8, -a - Math.PI / 2]; }); from(Math.sin(.5 + t * .05) * 9.5, 3.3, Math.cos(.5 + t * .05) * 9.5, 0, 1.2, 0); } }),
    signal: () => ({ still: 0, play(t) { crowd.slice(1).forEach((c) => c.g.position.setZ(40)); crowd[0].g.position.set(-6.5, 0, -20.5); crowd[0].g.rotation.y = 2.9; from(-4.4, 1.5 + t * .03, -14.6, -9.6, 4.4, -26); } }),
    photo: () => { const flash = mesh(new T.SphereGeometry(.5, 12, 8), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true })); extra.add(flash); return { still: 0, play(t) { line((i, n) => [(i - (n - 1) / 2) * 1.35 - 6, -1.5 + Math.abs(i - (n - 1) / 2) * .25, .35]); flash.position.set(-1.4, 2, 6.2); flash.material.opacity = calm.matches ? 0 : Math.max(0, 1 - Math.abs(t - 2) * 5); from(-3 + t * .04, 2, 7.4, -6, 1.5, -2); } }; },
    town: () => ({ still: 0, play(t) { const a = .5 + t * .045; from(Math.sin(a) * 40 - 2, 17, Math.cos(a) * 40 - 5, -2, 1, -7); } }),
  };
  function film(name) { // null gives the view back to the player
    if (shot) { shot.end?.(); me.position.copy(shot.me); me.visible = true; extra.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); extra.clear(); lights(1); dim(1); crowd.forEach((c) => { c.g.position.copy(c.home); c.goal = null; }); }
    shot = null; aboard(false); goal = null; keys.clear(); drag = null; flying = false;
    if (!name) { explore(); look.copy(me.position); look.y += 1.38; return; }
    shot = { t: 0, me: me.position.clone(), ...SHOTS[name]() }; me.visible = false; aboard(!!shot.space); labels.hidden = true; if (seen) { tick(0, clock.elapsedTime); draw(); }
  }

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
      cam.setViewOffset(width,heightPx,wide ? -width*(shot ? .16 : .135*framing) : 0,0,width,heightPx);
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
        shift.goods.forEach((o) => { if (o.visible) { if (!calm.matches) o.rotation.y = t * 0.6; if (!calm.matches) o.position.y = o.userData.y + Math.sin(t * 2 + o.position.x) * 0.1; if (o.position.distanceTo(v.copy(me.position).setY(me.position.y + 1)) < 2.1) { pick(o); goal = null; hud(); } } });
        shift.wait -= dt;
        for (const k of shift.slots) if (k.item && k.item.position.y > k.y) k.item.position.y = Math.max(k.y, k.item.position.y - 3.6 * dt);
        if (shift.got === 4 && shift.set < 4 && shift.wait <= 0) {
          const k = shift.slots.find((k) => !k.item && Math.hypot(k.stand.x - p.x, k.stand.z - p.z) < 1.8 && p.y < 3);
          if (k) { set(k); if (goal?.guided) goal = null; hud(); }
        }
        if (shift.set === 4 && shift.wait <= 0) { const id = shift.id; endShift(true); onShiftDone(id); }
      }
      for (const c of crowd) {
        if (c.talk || shot || (intro && c.n.id === 'ines')) { stance(c.g,t,false); continue; }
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
      look.lerp(v.copy(me.position).setY(me.position.y + 1.38 + framing*.8), calm.matches || shot ? 1 : Math.min(1, dt * 7));
      cam.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * dist, Math.max(0.6, look.y + Math.sin(pitch) * dist), look.z + Math.cos(yaw) * Math.cos(pitch) * dist);
      if (shot) { shot.t += dt; shot.play(calm.matches ? shot.still : shot.t, dt); }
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
    if (!playable || shot) return;
    occupied.length = 0;
    if (shift) shift.goods.forEach((o,i) => {
      if (o.visible && !shot) place(shift.tags[i],o.position.x,o.position.y+(JOBS[shift.id].fly ? 1.5 : 1.1),o.position.z,35);
      else shift.tags[i].hidden = true;
    });
    if (shift) for (const k of shift.slots) { if (shift.got === 4 && !k.item) place(k.tag,k.x,k.y+1.1,k.z,40); else k.tag.hidden = true; }
    for (const c of crowd) if (!c.g.visible) c.el.hidden = true; else place(c.el,c.g.position.x,c.g.position.y+c.g.userData.tall,c.g.position.z,shift ? 0 : intro ? 13 : 21);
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
  return { cam, setLevels, setYear, setShip, startShift, endShift: () => endShift(), guide, reset, talkNear, film, cast: (ids) => crowd.forEach((c) => { c.g.visible = ids.includes(c.n.id); }), fly: (b) => { if (b) explore(); flying = b; }, warp: (x, z) => me.position.set(x, 0, z), me, get shift() { return shift; },
    talkTo: (id) => { const c = crowd.find((c) => c.n.id === id); if (c) open(c); },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); off.forEach((f) => f()); scene.traverse((o) => { o.geometry && o.geometry.dispose(); }); sun.shadow.dispose(); renderer.dispose(); renderer.forceContextLoss(); box.replaceChildren(); } };
}
