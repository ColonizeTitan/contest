// The 3D settlement and the transit ship. One instance per visible view.
import * as T from './vendor/three.js';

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

  const spread = { homes: [[0, 0], [-6, -2], [-2, -7], [-8, 5], [-9, -8], [-14, -1]], food: [[0, 0], [0, 4], [0, 8], [-9, 0], [-9, 4], [-9, 8]], power: [[0, 0], [5, 0], [0, -6], [5, -6], [10, -1], [10, -7]],
    ice: [[0, 0], [2, 7], [10, 1], [11, 8], [3, 14], [12, 15]], fuel: [[0, 0], [5, -1], [-5, -1], [2.5, -6], [-2.5, -6], [7.5, -6]], science: [[0, 0], [-5, -3], [4, -4], [-9, 1], [-3, -8], [-11, -6]] };
  const built = Object.entries(JOBS).flatMap(([k, j]) => spread[k].map(([x, z]) => [j.at[0] + x, j.at[1] + z]));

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
    g.computeVertexNormals(); land.add(new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true })));
    const lake = new T.Mesh(new T.PlaneGeometry(160, 320), new T.MeshStandardMaterial({ color: 0x1d2440, roughness: 0.18, metalness: 0.5 }));
    lake.rotation.x = -Math.PI / 2; lake.position.set(118, -0.35, 0); land.add(lake);
    const rock = new T.InstancedMesh(new T.IcosahedronGeometry(0.5, 1), mat(0xb99a78), 260), o = new T.Object3D();
    for (let i = 0; i < 260; i++) { // rounded ice cobbles, as in the Huygens landing picture
      const a = i * 2.399, r = 12 + 62 * Math.sqrt(i / 260), x = Math.cos(a) * r, z = Math.sin(a) * r, s = built.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 5) ? 0 : 0.25 + ((i * 7919) % 100) / 130;
      o.position.set(x > 40 ? 40 - (x - 40) : x, height(x, z) + 0.05, z); o.scale.set(s * 1.4, s * 0.7, s); o.rotation.y = a; o.updateMatrix(); rock.setMatrixAt(i, o.matrix);
    }
    land.add(rock);
    const dome = new T.Mesh(new T.SphereGeometry(190, 24, 12), new T.MeshBasicMaterial({ side: T.BackSide, vertexColors: true, fog: false }));
    const pos = dome.geometry.attributes.position, col = [], lo = new T.Color(SKY), hi = new T.Color(0x8b5a3c), top = new T.Color(0x5b4a86);
    for (let i = 0; i < pos.count; i++) { const h = Math.max(0, pos.getY(i) / 190), c = lo.clone().lerp(hi, Math.min(1, h * 1.7)).lerp(top, Math.max(0, h - 0.55) * 1.6); col.push(c.r, c.g, c.b); }
    dome.geometry.setAttribute('color', new T.Float32BufferAttribute(col, 3)); land.add(dome);
  }

  // ------------------------------------------------------------ buildings
  // Everything stands on legs, because warm floors would melt the water-ice ground.
  const legs = (g, r, h) => { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; g.add(mesh(new T.CylinderGeometry(0.09, 0.09, h, 6), mat(0x4a3b5c), Math.cos(a) * r, h / 2, Math.sin(a) * r)); } };
  const unit = {
    homes(i) { const g = new T.Group(), r = 2.5 - (i % 3) * 0.3; legs(g, r * 0.75, 0.9);
      g.add(mesh(new T.CylinderGeometry(r, r, 0.35, 20), mat(0x5d4b77), 0, 1, 0), mesh(new T.SphereGeometry(r * 0.96, 20, 10, 0, 6.283, 0, 1.571), mat(0xe9e2f2), 0, 1.15, 0));
      for (let k = 0; k < 6; k++) { const a = k * 1.047; g.add(mesh(new T.SphereGeometry(0.28, 8, 6), lit, Math.cos(a) * r * 0.86, 1.75, Math.sin(a) * r * 0.86)); } return g; },
    food() { const g = new T.Group(); legs(g, 1.2, 0.9);
      const b = mesh(new T.CylinderGeometry(1.35, 1.35, 7, 14, 1, false, 0, Math.PI), grow, 0, 1, 0); b.rotation.set(0, 0, Math.PI / 2); g.add(b, mesh(new T.BoxGeometry(7.2, 0.3, 2.9), mat(0x5d4b77), 0, 0.95, 0));
      for (let k = -3; k <= 3; k++) { const t = mesh(new T.TorusGeometry(1.38, 0.07, 6, 14, Math.PI), mat(0xe9e2f2), k * 1.12, 1, 0); t.rotation.y = Math.PI / 2; g.add(t); } return g; },
    power(i) { const g = new T.Group(); g.add(mesh(new T.CylinderGeometry(0.8, 1.1, 2.6, 12), mat(0x4a3b5c), 0, 1.3, 0), mesh(new T.CylinderGeometry(0.84, 0.84, 0.3, 12), lit, 0, 2.2, 0));
      for (let k = 0; k < 6; k++) { const f = mesh(new T.BoxGeometry(0.08, 2.2, 1.6), mat(0xd8cfe6), 0, 2.2, 0); f.rotation.y = k * 1.047; f.translateZ(1.7); g.add(f); } return g; },
    ice(i) { const g = new T.Group(); g.add(mesh(new T.BoxGeometry(3, 2, 2.4), mat(0x6f86ad), 0, 1.6, 0)); legs(g, 1.5, 0.7);
      const c = mesh(new T.BoxGeometry(4.4, 0.2, 0.8), mat(0x4a3b5c), 3, 1.5, 0); c.rotation.z = -0.5; g.add(c, mesh(new T.IcosahedronGeometry(0.9, 0), mat(0xd6eef7), 5, 0.5, 0.2), mesh(new T.IcosahedronGeometry(0.6, 0), mat(0xd6eef7), 4.4, 0.3, 1.3)); return g; },
    fuel(i) { const g = new T.Group(); legs(g, 1.1, 1.1); g.add(mesh(new T.SphereGeometry(1.7, 18, 12), mat(0x86a8d8), 0, 2.4, 0), mesh(new T.TorusGeometry(1.72, 0.09, 6, 24), mat(0xe9e2f2), 0, 2.4, 0)); g.children.at(-1).rotation.x = Math.PI / 2; return g; },
    science(i) { const g = new T.Group(), h = 7 + i * 1.5; g.add(mesh(new T.CylinderGeometry(0.1, 0.22, h, 8), mat(0xe9e2f2), 0, h / 2, 0), mesh(new T.BoxGeometry(1.6, 1.2, 1.6), mat(0x5b8f74), 0, 0.9, 0), mesh(new T.SphereGeometry(0.3, 8, 6), lit, 0, h, 0));
      const d = mesh(new T.ConeGeometry(0.9, 0.5, 16, 1, true), mat(0xd8cfe6), 0.5, h * 0.6, 0); d.rotation.z = 1.2; g.add(d); return g; },
  };
  const lit = new T.MeshLambertMaterial({ color: 0xffd98a, emissive: 0xffc45a, emissiveIntensity: 1 });
  const grow = new T.MeshLambertMaterial({ color: 0xc77bd6, emissive: 0xb04fc8, emissiveIntensity: 0.75, side: T.DoubleSide });
  const sites = {};
  for (const [id, j] of Object.entries(JOBS)) {
    const g = new T.Group(); g.position.set(j.at[0], 0, j.at[1]); land.add(g);
    const pad = mesh(new T.RingGeometry(2.1, 2.3, 28), new T.MeshBasicMaterial({ color: 0xffe0a6 })); pad.rotation.x = -Math.PI / 2; pad.position.y = 0.04; g.add(pad);
    const units = spread[id].map(([x, z], i) => { const u = unit[id](i); u.position.set(x, 0, z); u.visible = false; u.userData.grow = 1; g.add(u); return u; });
    const el = document.createElement('div'); el.className = 'sign'; el.textContent = j.name; labels.append(el);
    sites[id] = { g, pad, units, el, level: 0 };
  }
  const setLevels = (lv, animate = false) => { for (const id in sites) { const s = sites[id], n = Math.min(6, lv[id] || 0); s.units.forEach((u, i) => { if (i < n && !u.visible && animate && !calm.matches) u.userData.grow = 0.02; u.visible = i < n; }); s.pad.visible = n === 0; s.level = n; } };
  { // landing pad and lander
    const g = new T.Group(); g.position.set(-17, 0, 24); const p = mesh(new T.CylinderGeometry(4, 4.3, 0.3, 28), mat(0x4a3b5c), 0, 0.12, 0); g.add(p);
    legs(g, 1.9, 1.6); g.add(mesh(new T.CylinderGeometry(1.1, 2, 2.6, 14), mat(0xe9e2f2), 0, 2.8, 0), mesh(new T.ConeGeometry(1.1, 1.3, 14), mat(0x7a5fb0), 0, 4.7, 0)); land.add(g);
  }

  // ------------------------------------------------------------ people
  const person = (suit) => { const g = new T.Group(), m = mat(suit);
    g.add(mesh(new T.CapsuleGeometry(0.34, 0.6, 4, 10), m, 0, 1, 0), mesh(new T.SphereGeometry(0.33, 14, 10), mat(0xf6f2fa), 0, 1.75, 0), mesh(new T.SphereGeometry(0.25, 12, 8), mat(0x3a2b5c), 0, 1.77, 0.15), mesh(new T.BoxGeometry(0.5, 0.62, 0.26), mat(0xd8cfe6), 0, 1.15, -0.38));
    const limb = (x, y, w) => { const o = new T.Group(); o.position.set(x, y, 0); o.add(mesh(new T.CapsuleGeometry(w, 0.42, 3, 6), m, 0, -0.28, 0)); g.add(o); return o; };
    g.userData = { la: limb(-0.42, 1.35, 0.1), ra: limb(0.42, 1.35, 0.1), ll: limb(-0.17, 0.72, 0.12), rl: limb(0.17, 0.72, 0.12) }; return g; };
  const stride = (g, t, amp) => { const u = g.userData, s = Math.sin(t) * amp; u.la.rotation.x = -s; u.ra.rotation.x = s; u.ll.rotation.x = s; u.rl.rotation.x = -s; };
  const crowd = people.map((n) => { const g = person(n.suit); g.position.set(n.at[0], 0, n.at[1]); g.userData.npc = n; land.add(g);
    const el = document.createElement('div'); el.className = 'name'; el.textContent = n.name; labels.append(el);
    return { g, n, el, home: new T.Vector3(n.at[0], 0, n.at[1]), goal: null, wait: 1 + Math.random() * 5, talk: false }; });
  const me = person(0xffc24d); me.position.set(0, 0, 9); me.rotation.y = Math.PI; land.add(me); me.visible = playable;
  const wing = (s) => { const w = mesh(new T.BoxGeometry(1.9, 0.05, 0.75), mat(0x7a5fb0), s * 1.1, 0, 0), g = new T.Group(); g.position.set(0, 1.4, -0.3); g.add(w); me.add(g); return g; };
  const wings = [wing(-1), wing(1)];
  const crew = Array.from({ length: 40 }, (_, i) => { const g = person([0xb48ae0, 0x86a8d8, 0x9fd8b5, 0xf0a868][i % 4]); g.visible = false; land.add(g); g.userData.a = i * 2.399; return g; });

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
    const R = 5 + 5 * Math.log10(p.radius / 5) / Math.log10(200), thick = 0.55 + p.shield / 1000 * 1.1, hull = mat(0xe9e2f2), dark = mat(0x5d4b77);
    const hub = mesh(new T.CylinderGeometry(0.8, 0.8, 5, 16), dark); hub.rotation.x = Math.PI / 2; ring.add(hub);
    if (p.crew >= 30) { ring.add(mesh(new T.TorusGeometry(R, thick, 12, 64), hull)); for (let i = 0; i < 24; i++) { const a = i * 0.2618; ring.add(mesh(new T.SphereGeometry(0.16, 6, 5), lit, Math.cos(a) * (R - thick * 0.8), Math.sin(a) * (R - thick * 0.8), thick * 0.65)); } }
    const arms = p.crew >= 30 ? 4 : 2;
    for (let i = 0; i < arms; i++) { const a = i * 2 * Math.PI / arms, arm = mesh(new T.CylinderGeometry(0.16, 0.16, R, 8), dark, Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0); arm.rotation.z = a + Math.PI / 2; ring.add(arm);
      if (arms === 2) { const c = mesh(new T.CapsuleGeometry(thick + 0.35, 2.2, 6, 14), hull, Math.cos(a) * R, Math.sin(a) * R, 0); c.rotation.x = Math.PI / 2; ring.add(c); } }
    if (p.prop !== 'chem') for (const s of [-1, 1]) ring.add(mesh(new T.BoxGeometry(0.08, 3.6, 2), mat(0xc9553d, 0.35), 0, s * 2.2, -4.2));
    ring.add(mesh(new T.ConeGeometry(0.9, 1.6, 16, 1, true), mat(0x86a8d8, p.prop === 'chem' ? 0 : 0.5), 0, 0, -4)); ring.children.at(-1).rotation.x = Math.PI / 2;
  }
  function setYear(row, p) { // plan films
    const ship = row.phase === 'transit'; land.visible = !ship; space.visible = ship; labels.hidden = ship;
    scene.fog = ship ? null : fog; scene.background = new T.Color(ship ? 0x120c22 : SKY);
    if (ship) return;
    const size = row.pop ? Math.min(6, 1 + Math.floor(Math.log2(Math.max(1, row.pop / 6)))) : Math.min(6, Math.max(1, Math.round(Math.log2(p.crew / 6)) + 1));
    setLevels({ homes: size, food: p.garden ? Math.max(1, Math.round(size * p.garden / 40)) : 0, power: Math.max(1, Math.round(size * Math.min(1.5, p.power / 14))), ice: Math.ceil(size / 2), fuel: Math.ceil(size / 2), science: 1 });
    const on = row.pop > 0, dim = row.events.some((e) => (e.id === 'reactor' && !e.ok) || e.id === 'cold');
    lit.emissiveIntensity = on ? (dim ? 0.25 : 1) : 0; lit.color.set(on ? 0xffd98a : 0x4a4055); grow.emissiveIntensity = on && !dim ? 0.75 : 0.05;
    const shown = Math.min(40, Math.ceil(row.pop / Math.max(1, p.crew) * Math.min(24, p.crew)));
    crew.forEach((g, i) => { g.visible = i < shown; });
  }

  // ------------------------------------------------------------ shifts
  let shift = null;
  function endShift() { if (!shift) return; shift.items.forEach((o) => { land.remove(o); o.geometry.dispose(); }); land.remove(shift.beacon); shift = null; onHud(''); }
  function startShift(id) {
    endShift(); const j = JOBS[id], a0 = Math.random() * 6.28;
    const items = Array.from({ length: 4 }, (_, i) => { const a = a0 + i * 1.57 + Math.random() * 0.6, r = 7 + Math.random() * 8;
      const o = mesh(j.fly ? new T.SphereGeometry(0.6, 14, 10) : new T.BoxGeometry(0.8, 0.8, 0.8), mat(j.color, 0.6), j.door[0] * 0.4 + Math.cos(a) * r, j.fly ? 4 + Math.random() * 3.5 : 0.7, j.door[1] * 0.4 + Math.sin(a) * r); land.add(o); return o; });
    const beacon = mesh(new T.CylinderGeometry(1.2, 1.2, 14, 20, 1, true), new T.MeshBasicMaterial({ color: j.color, transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false }), j.door[0], 7, j.door[1]); beacon.visible = false; land.add(beacon);
    shift = { id, items, beacon, got: 0 }; hud(); canvas.focus({ preventScroll: true });
  }
  const hud = () => { const j = JOBS[shift.id]; onHud(shift.got < 4 ? `Collect ${j.item}: ${shift.got} of 4.${j.fly ? ' Hold space or Fly to go up.' : ''}` : `Take them to the ${j.name.toLowerCase()}: go to the column of light.`); };

  // ------------------------------------------------------------ input
  const keys = new Set(); let goal = null, vy = 0, flying = false, yaw = 0, pitch = 0.36, dist = 13, drag = null, step = 0;
  const KEYS = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'up' };
  const talkNear = () => { const c = crowd.map((c) => [c, c.g.position.distanceTo(me.position)]).sort((a, b) => a[1] - b[1])[0]; if (c && c[1] < 6) open(c[0]); };
  const open = (c) => { c.talk = true; goal = null; c.g.lookAt(me.position.x, 0, me.position.z); onTalk(c.n, () => { c.talk = false; }); };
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
      wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (air ? (up ? Math.sin(t * 9) * 0.6 : 0.2) : -1.2); });
      if (shift) {
        shift.items.forEach((o) => { if (o.visible) { o.rotation.y = t; if (o.position.distanceTo(v.copy(me.position).setY(me.position.y + 1)) < 2.1) { o.visible = false; shift.got++; hud(); shift.beacon.visible = shift.got === 4; } } });
        if (shift.got === 4 && Math.hypot(me.position.x - JOBS[shift.id].door[0], me.position.z - JOBS[shift.id].door[1]) < 1.9) { const id = shift.id; endShift(); onShiftDone(id); }
      }
      for (const c of crowd) { if (c.talk) { stride(c.g, 0, 0); continue; }
        if (c.goal) { v.copy(c.goal).sub(c.g.position); const d = v.length(); if (d < 0.2) { c.goal = null; c.wait = 3 + Math.random() * 7; stride(c.g, 0, 0); } else { c.g.position.addScaledVector(v, 1.3 * dt / d); c.g.rotation.y = Math.atan2(v.x, v.z); c.g.position.y = Math.abs(Math.sin(t * 2.4)) * 0.16; stride(c.g, t * 4.8, 0.5); } }
        else if (!calm.matches && (c.wait -= dt) < 0) c.goal = new T.Vector3(c.home.x + Math.random() * 6 - 3, 0, c.home.z + Math.random() * 6 - 3); }
      look.lerp(v.copy(me.position).setY(me.position.y + 1.8), Math.min(1, dt * 6));
      cam.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * dist, Math.max(0.6, look.y + Math.sin(pitch) * dist), look.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    } else {
      if (!calm.matches && !drag) yaw += dt * 0.04;
      if (space.visible) { ring.rotation.z += shipRpm * 2 * Math.PI / 60 * dt; look.set(0, 0, 0); cam.position.set(Math.sin(yaw * 0.6 + 0.5) * 24, 6 + pitch * 8, Math.cos(yaw * 0.6 + 0.5) * 24); }
      else { look.set(-2, 1, -7); cam.position.set(Math.sin(yaw) * 44 * Math.cos(pitch) - 2, 6 + Math.sin(pitch) * 34, Math.cos(yaw) * 44 * Math.cos(pitch) - 5);
        crew.forEach((g, i) => { if (!g.visible) return; const a = g.userData.a + t * 0.03 * (i % 2 ? 1 : -1), r = 4 + (i * 37 % 100) / 7; g.position.set(Math.cos(a) * r - 2, Math.abs(Math.sin(t * 2 + i)) * 0.15, Math.sin(a) * r); g.rotation.y = -a + (i % 2 ? 0 : Math.PI); stride(g, t * 4 + i, 0.5); }); }
    }
    cam.lookAt(look);
    for (const s of Object.values(sites)) for (const u of s.units) if (u.visible) { if (u.userData.grow < 1) u.userData.grow = Math.min(1, u.userData.grow + dt * 0.7); u.scale.setScalar(u.userData.grow); }
  }
  function place(el, x, y, z, far) { v.set(x, y, z); const d = v.distanceTo(cam.position); v.project(cam); const show = v.z < 1 && d < far && Math.abs(v.x) < 0.97 && v.y > -0.95 && v.y < 0.93; el.hidden = !show; if (show) el.style.transform = `translate(-50%,-100%) translate(${((v.x + 1) / 2 * box.clientWidth).toFixed(1)}px,${((1 - v.y) / 2 * box.clientHeight).toFixed(1)}px)`; }
  function draw() { renderer.render(scene, cam); if (!labels.hidden) { for (const id in sites) { const j = JOBS[id]; place(sites[id].el, j.at[0], id === 'science' ? 8.2 : 5, j.at[1], playable ? 62 : 0); } for (const c of crowd) place(c.el, c.g.position.x, 2.5, c.g.position.z, 26); } }
  function loop() { cancelAnimationFrame(raf); if (dead || !seen) return; raf = requestAnimationFrame(loop); const dt = Math.min(0.05, clock.getDelta()); tick(dt, clock.elapsedTime); draw(); }
  loop();
  return { cam, setLevels, setYear, setShip, startShift, endShift, talkNear, fly: (b) => { flying = b; }, warp: (x, z) => me.position.set(x, 0, z), me, get shift() { return shift; },
    talkTo: (id) => { const c = crowd.find((c) => c.n.id === id); if (c) open(c); },
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); off.forEach((f) => f()); scene.traverse((o) => { o.geometry && o.geometry.dispose(); }); renderer.dispose(); renderer.forceContextLoss(); box.replaceChildren(); } };
}
