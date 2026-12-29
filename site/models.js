// Shapes for the settlement: people, tools, buildings, vehicles and the things that a shift collects.
// Every model is a list of parts. bake() merges the parts into one mesh for each material, with a color at each corner,
// so that a detailed model costs one or two draw calls.
import * as T from './vendor/three.js';

import { runs, pipeHeight, outlet } from './methane.js';

const PI = Math.PI, TAU = 2 * PI;
export const mats = () => ({
  body: new T.MeshStandardMaterial({ vertexColors: true, roughness: .68 }),
  visor: new T.MeshStandardMaterial({ color: 0x1c233b, roughness: .21, emissive: 0x151120 }),
  lit: new T.MeshLambertMaterial({ color: 0xffd98a, emissive: 0xffc45a, emissiveIntensity: 1 }), // windows and lamps
  grow: new T.MeshLambertMaterial({ color: 0xc77bd6, emissive: 0xb04fc8, emissiveIntensity: 0.75, side: T.DoubleSide }), // plant lamps
  pane: new T.MeshLambertMaterial({ color: 0xe0b4ea, emissive: 0xb04fc8, emissiveIntensity: 0.35, side: T.DoubleSide, transparent: true, opacity: 0.34, depthWrite: false }),
  dishes: new T.MeshLambertMaterial({ color: 0xe9e2f2, side: T.DoubleSide }),
  glow: new T.MeshBasicMaterial({ vertexColors: true }), // small signs of life that need no lamp
  shade: new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide }),
});
// A part is [shape, color or material name, x, y, z, rx, ry, rz, sx, sy, sz]. A color of the form ['glow', 0xffffff] picks both.
export function bake(parts) {
  const by = {}, o = new T.Object3D(), c = new T.Color(), v = new T.Vector3(), n = new T.Vector3();
  for (const [g, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx] of parts) {
    const [m, hex] = Array.isArray(col) ? col : typeof col === 'string' ? [col, 0xffffff] : ['body', col], b = by[m] ||= { p: [], n: [], c: [], i: [] }, at = b.p.length / 3, P = g.attributes.position, N = g.attributes.normal;
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.set(sx, sy, sz); o.updateMatrix(); c.set(hex); const turn = o.matrix.clone().invert().transpose();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrix); b.p.push(v.x, v.y, v.z); n.fromBufferAttribute(N, i).transformDirection(turn); b.n.push(n.x, n.y, n.z); b.c.push(c.r, c.g, c.b); }
    const idx = g.index; for (let i = 0, k = idx ? idx.count : P.count; i < k; i++) b.i.push(at + (idx ? idx.getX(i) : i));
  }
  return Object.entries(by).map(([m, b]) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); return [m, g]; });
}
const memo = new Map(), once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
const box = (w, h, d) => once(`b${w},${h},${d}`, () => new T.BoxGeometry(w, h, d)), ball = (r, a = 14, b = 10) => once(`s${r},${a},${b}`, () => new T.SphereGeometry(r, r >= .1 ? a*2 : a, r >= .1 ? b*2 : b));
const cyl = (a, b, h, n = 12) => once(`c${a},${b},${h},${n}`, () => new T.CylinderGeometry(a, b, h, n >= 10 ? n*2 : n)), pill = (r, l, n = 10) => once(`p${r},${l},${n}`, () => new T.CapsuleGeometry(r, l, 7, n*2));
const ring = (R, r, n = 24, arc = TAU) => once(`t${R},${r},${n},${arc}`, () => new T.TorusGeometry(R, r, 8, n*2, arc)), cone = (r, h, n = 12) => once(`k${r},${h},${n}`, () => new T.ConeGeometry(r, h, n)), rock = (r, d = 0) => once(`i${r},${d}`, () => new T.IcosahedronGeometry(r, d));
const around = (n, f, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + i * TAU / n; return f(Math.cos(a), Math.sin(a), a, i); }).flat();
const rod = (a, b, r, col, n = 6) => { const v = new T.Vector3(...b).sub(new T.Vector3(...a)), L = v.length(), o = new T.Object3D(); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()); // a bar between two points
  return [cyl(r, r, 1, n), col, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, o.rotation.x, o.rotation.y, o.rotation.z, 1, L, 1]; };

const WHITE = 0xe9e2f2, SHELL = 0xf6f2fa, DECK = 0x5d4b77, DARK = 0x3a2f4a, POST = 0x4a3b5c, METAL = 0xb8b2c4, RED = 0xc9402f, WARN = 0xf4c93c, FROST = 0xd6eef7, SOIL = 0x5a3b26, LEAF = 0x5fae4a, GOLD = 0xc99a3c;
const mix = (hex, k) => new T.Color(hex).multiplyScalar(k).getHex();
const hazard = (r, y, n = 16, h = 0.18) => around(n, (c, s, a, i) => [[box(0.06, h, TAU * r / n), i % 2 ? WARN : DARK, c * r, y, s * r, 0, -a, 0]]);
const legs = (r, h, k = 0.09) => around(4, (c, s) => [[cyl(k, k, h, 6), POST, c * r, h / 2, s * r], [cyl(k * 2.6, k * 3, 0.1, 10), METAL, c * r, 0.05, s * r]], 0.785);
const wheel = (r, w, x, y, z) => [[cyl(r, r, w, 14), DARK, x, y, z, 0, 0, PI / 2], [cyl(r * 0.55, r * 0.55, w + 0.04, 10), METAL, x, y, z, 0, 0, PI / 2]];
const crate = (x, y, z, s, col) => [[box(s, s, s), col, x, y, z], [box(s * 1.04, s * 0.14, s * 1.04), DARK, x, y + s * 0.3, z], [box(s * 1.04, s * 0.14, s * 1.04), DARK, x, y - s * 0.3, z]];
const handwheel = (x, y, z, r, rx = 0) => [[ring(r, r * 0.16, 16), RED, x, y, z, rx], [box(r * 2, r * 0.2, r * 0.2), RED, x, y, z, rx], [box(r * 0.2, r * 2, r * 0.2), RED, x, y, z, rx]];
// Insulated seed cargo with a recessed green status strip.
const capsule = (x,y,z) => [
  [cyl(.14,.14,.32),WHITE,x,y,z],
  ...[-.14,.14].map(h=>[cyl(.16,.16,.07),DECK,x,y+h,z]),
  [cyl(.145,.145,.06),['glow',0x82e692],x,y,z]
];

// ---------------------------------------------------------------- what each shift collects, about one meter wide
export const ITEMS = {
  homes: () => [ // a curved section of dome wall with a window and two handles
    ...[-0.36, 0, 0.36].map((a) => [box(0.4, 0.95, 0.09), SHELL, Math.sin(a) * 1.05, 0, Math.cos(a) * 1.05 - 1.05, 0, a, 0]), ...[-0.54, -0.18, 0.18, 0.54].map((a) => [box(0.07, 1.05, 0.15), 0x7a5fb0, Math.sin(a) * 1.05, 0, Math.cos(a) * 1.05 - 1.05, 0, a, 0]),
    [box(1.12, 0.07, 0.14), 0x7a5fb0, 0, 0.5, -0.06], [box(1.12, 0.07, 0.14), 0x7a5fb0, 0, -0.5, -0.06], [cyl(0.17, 0.17, 0.08, 16), 'lit', 0, 0.12, 0.03, PI / 2], [ring(0.18, 0.035, 18), DECK, 0, 0.12, 0.07], ...[-0.36, 0.36].map((x) => [ring(0.1, 0.022, 10, PI), METAL, x, -0.2, 0.0, PI / 2])],
  food: () => [
    [box(1.16,.5,.74),WHITE,0,0,0],
    [box(1.2,.09,.78),DECK,0,.17,0],
    ...[-.4,.4].map(x=>[box(.1,.53,.8),0xd98be0,x,0,0]),
    [box(.4,.1,.05),['glow',0x82e692],0,0,.37]
  ],
  power: () => [ // a fuel bundle: a ring of rods between two plates, with a lifting eye
    ...around(7, (c, s) => [[cyl(0.075, 0.075, 1.05, 8), ['glow', 0xa8f0b4], c * 0.22, 0, s * 0.22], [cyl(0.085, 0.085, 0.1, 8), METAL, c * 0.22, 0.52, s * 0.22]]), [cyl(0.07, 0.07, 1.05, 8), METAL, 0, 0, 0],
    ...[-0.48, 0, 0.48].map((y) => [cyl(0.36, 0.36, 0.07, 12), DECK, 0, y, 0]), ...hazard(0.37, 0.48, 12, 0.13), ...hazard(0.37, -0.48, 12, 0.13), [ring(0.13, 0.035, 12), WARN, 0, 0.68, 0]],
  ice: () => [ // a sawn block with a rough top, in a lifting strap
    [box(0.85, 0.62, 0.7), 0xc4e6f4, 0, -0.08, 0], ...[[-0.25, 0.22, 0.1, 0.24], [0.1, 0.24, -0.12, 0.28], [0.3, 0.2, 0.16, 0.18]].map(([x, y, z, s], i) => [rock(1), FROST, x, y, z, i, i * 2, 0, s, s * 0.6, s]), [box(0.86, 0.05, 0.71), 0x9fd0e6, 0, 0.02, 0],
    ...[-0.22, 0.22].map((x) => [box(0.07, 0.68, 0.76), 0xe08a3c, x, -0.08, 0]), [ring(0.24, 0.03, 14, PI), METAL, 0, 0.26, 0], [cyl(0.05, 0.05, 0.02, 6), RED, 0, 0.5, 0]],
  fuel: () => [ // a valve: a length of pipe, two flanges and a red wheel
    [cyl(0.17, 0.17, 1.1, 14), 0x86a8d8, 0, -0.18, 0, 0, 0, PI / 2], ...[-0.52, 0.52].map((x) => [cyl(0.29, 0.29, 0.09, 14), METAL, x, -0.18, 0, 0, 0, PI / 2]), ...[-0.52, 0.52].flatMap((x) => around(6, (c, s) => [[cyl(0.035, 0.035, 0.15, 6), DARK, x, -0.18 + c * 0.22, s * 0.22, 0, 0, PI / 2]])),
    [ball(0.27, 12, 8), 0x6f8fc0, 0, -0.18, 0], [cyl(0.06, 0.08, 0.5, 8), METAL, 0, 0.2, 0], ...handwheel(0, 0.45, 0, 0.3, PI / 2), [box(0.24, 0.12, 0.02), WARN, 0.27, -0.18, 0.18]],
  science: () => [ // a balloon that carries a rack of sample bottles
    [ball(0.62, 18, 14), 0x9fd8b5, 0, 0.45, 0, 0, 0, 0, 1, 1.12, 1], ...around(6, (c, s, a) => [[ring(0.63, 0.018, 20, PI), 0x5b8f74, 0, 0.45, 0, 0, a, PI / 2, 1.12, 1, 1]]), [cone(0.12, 0.18, 10), 0x5b8f74, 0, -0.27, 0],
    ...around(4, (c, s) => [rod([c * 0.3, -0.12, s * 0.3], [c * 0.2, -0.78, s * 0.16], 0.012, DARK, 4)], 0.785), [box(0.5, 0.08, 0.34), WHITE, 0, -0.98, 0], [box(0.5, 0.04, 0.34), METAL, 0, -0.78, 0], ...[-0.16, 0, 0.16].flatMap((x, i) => [[cyl(0.055, 0.055, 0.22, 8), ['glow', [0xf0a868, 0x9fd8ff, 0xe9e27a][i]], x, -0.87, 0], [cyl(0.045, 0.045, 0.05, 8), DARK, x, -0.74, 0]])],
};
export const ITEM_NAMES = { homes: 'Dome panel', food: 'Seed case', power: 'Fuel rods', ice: 'Ice block', fuel: 'Valve', science: 'Air sample' };

// ---------------------------------------------------------------- people
export const personBody = (suit) => { const trim = mix(suit, 0.55); return [
  [pill(0.33, 0.52, 14), suit, 0, 1.02, 0], [cyl(0.345, 0.345, 0.1, 14), trim, 0, 0.82, 0], [box(0.13, 0.1, 0.06), METAL, 0, 0.82, 0.33], [box(0.36, 0.26, 0.12), DARK, 0, 1.17, 0.28], [box(0.12, 0.09, 0.03), ['glow', 0x8fe3c0], -0.08, 1.2, 0.345], [box(0.05, 0.05, 0.03), ['glow', 0xffc45a], 0.06, 1.22, 0.345], [box(0.05, 0.05, 0.03), ['glow', 0xf08a78], 0.13, 1.22, 0.345],
  ...[-1, 1].flatMap((s) => [[ball(0.17, 10, 8), trim, s * 0.36, 1.36, 0], [cyl(0.035, 0.035, 0.42, 6), DARK, s * 0.2, 1.3, 0.2, 0.5, 0, s * 0.35]]), [ring(0.24, 0.06, 18), METAL, 0, 1.47, 0, PI / 2],
  // Sealed helmet, inset panoramic visor and radio earpieces.
  [ball(.355,24,16), SHELL,0,1.78,0],
  [ball(.321,24,16), DARK,0,1.77,.122,0,0,0,1,.81,.9],
  [ball(.31,24,16), 'visor',0,1.77,.147,0,0,0,1,.78,.9],
  [ball(.056,10,6),['glow',0xffdfb4],.147,1.874,.365,-.39,.44,-.25,1.52,.36,.18],
  [ball(.019),['glow',0xfff2d4],.037,1.897,.383],
  ...[-1,1].flatMap(s => [
    [cyl(.131,.131,.056,20),DARK,s*.333,1.772,0,0,0,PI/2],
    [cyl(.107,.107,.055,20),suit,s*.36,1.772,0,0,0,PI/2],
    [cyl(.068,.068,.058,18),METAL,s*.366,1.772,0,0,0,PI/2],
    [ring(.075,.014,18),DARK,s*.39,1.772,0,0,PI/2],
    [ball(.05),METAL,s*.223,1.05,.271],
    rod([s*.22,1.05,.273],[s*.31,.94,.185],.026,POST,10),
    rod([s*.31,.94,.185],[s*.36,.96,-.32],.026,POST,10),
    [box(.08,.28,.29),WHITE,s*.312,.78,0],
    [box(.086,.066,.29),DARK,s*.312,.84,0],
    [box(.1,.13,.26),suit,s*.258,1.15,-.435],
    [cyl(.1,.1,.063,16),DARK,s*.13,1.2,-.56],
    [cyl(.1,.1,.063,16),suit,s*.13,.982,-.56]
  ]),
  [ring(.28,.035,32),DARK,0,1.51,0,PI/2],
  ...[-.1,-.05,0,.05,.1].map(x=>[box(.022,.032,.02),METAL,x,1.114,.343]),
  [box(.42,.09,.07),DARK,0,1.16,-.653],
  [box(.25,.03,.08),['glow',0x72eaff],0,1.16,-.652],
  [box(0.52, 0.66, 0.24), 0xd8cfe6, 0, 1.13, -0.4], [box(0.44, 0.08, 0.26), trim, 0, 1.36, -0.4], ...[-0.13, 0.13].flatMap((x) => [[pill(0.095, 0.4, 8), METAL, x, 1.1, -0.56], [cyl(0.03, 0.03, 0.1, 6), DARK, x, 1.46, -0.52]]), [box(0.08, 0.04, 0.02), ['glow', 0xff8a70], 0, 0.86, -0.53]]; };
export const arm = (suit) => [
  [ball(.143),SHELL,0,-.054,0],
  [cyl(.133,.131,.058),mix(suit,.64),0,-.133,0],
  [cyl(.124,.124,.045),WHITE,0,-.204,0],
  [cyl(.116,.116,.046),DARK,0,-.415,0],
  [ball(.054),POST,0,-.55,.109],
  [pill(0.105, 0.38, 8), suit, 0, -0.24, 0], [cyl(0.118, 0.118, 0.07, 10), mix(suit, 0.55), 0, -0.26, 0], [cyl(0.115, 0.125, 0.08, 10), METAL, 0, -0.47, 0], [ball(0.12, 9, 7), DARK, 0, -0.57, 0.01]];
export const leg = (suit) => [
  [cyl(.14,.14,.052),WHITE,0,-.135,0],
  [ball(.124),POST,0,-.27,.048],
  [box(.21,.099,.09),METAL,0,-.26,.14],
  [box(.255,.055,.385),POST,0,-.709,.046],
  [ball(.12),DARK,0,-.63,.16,0,0,0,1,.65,.75],
  [pill(0.13, 0.36, 8), suit, 0, -0.26, 0], [box(0.17, 0.13, 0.08), mix(suit, 0.55), 0, -0.26, 0.1], [cyl(0.145, 0.15, 0.09, 10), METAL, 0, -0.5, 0], [box(0.22, 0.17, 0.34), DARK, 0, -0.63, 0.05]];
// Tools that show what a person does: on the body, in the left hand and in the right hand.
export const KIT = {
  ines: { body: [rod([0.2, 1.45, -0.42], [0.24, 2.3, -0.48], 0.018, METAL), [ball(0.05, 8, 6), ['glow', 0xff8a70], 0.24, 2.32, -0.48], [cone(0.2, 0.12, 14), SHELL, -0.18, 1.6, -0.45, 1.9, 0, 0]], left: [[box(0.34, 0.26, 0.04), DARK, 0.05, -0.62, 0.16, -0.7], [box(0.29, 0.21, 0.02), ['glow', 0x9fd8ff], 0.05, -0.605, 0.178, -0.7]] },
  tomas: { body: around(12, (c, s, a, i) => [[box(0.05, 0.14, 0.19), i % 2 ? DARK : 0xff9d2e, c * 0.345, 0.98, s * 0.345, 0, -a, 0]]), right: [[box(0.07, 0.6, 0.05), METAL, 0, -0.66, 0.2, 1.2], [ring(0.1, 0.04, 10, 4.4), METAL, 0, -0.55, 0.52, 1.2, 0, 2.5]] },
  maren: { body: [[box(0.42, 0.62, 0.04), 0x4d8f3c, 0, 0.83, 0.345], [box(0.22, 0.13, 0.05), 0x3a6f2e, 0, 0.76, 0.365]], left: capsule(.02,-.6,.18) },
  dev: { body: [[box(0.16, 0.1, 0.1), DARK, 0, 2.07, 0.17], [cyl(0.055, 0.055, 0.05, 10), 'lit', 0, 2.07, 0.24, PI / 2]], right: [rod([0, -0.62, -0.35], [0, -0.62, 0.55], 0.03, 0x8a5a30), [cone(0.05, 0.42, 6), METAL, 0, -0.42, 0.52], [cone(0.05, 0.42, 6), METAL, 0, -0.82, 0.52, PI]] },
  sunniva: { body: [[pill(0.13, 0.55, 10), 0x5f86c4, 0.4, 1.15, -0.42], [cyl(0.135, 0.135, 0.07, 10), SHELL, 0.4, 1.25, -0.42], [cyl(0.03, 0.03, 0.14, 6), RED, 0.4, 1.62, -0.42]], right: handwheel(0, -0.62, 0.16, 0.16) },
  kofi: { body: [-1, 1].flatMap((s) => [[box(0.05, 1.25, 0.42), 0x5b8f74, s * 0.38, 1.12, -0.55, 0.12, s * 0.3, s * 0.1], ...[-0.4, 0, 0.4].map((y) => [box(0.07, 0.04, 0.44), SHELL, s * 0.38 - s * y * 0.1, 1.12 + y, -0.55, 0.12, s * 0.3, s * 0.1])]) },
  ruth: { body: [[cyl(0.35, 0.35, 0.08, 14), SHELL, 0, 0.94, 0]], left: [[box(0.16, 0.3, 0.42), SHELL, 0, -0.82, 0.02], [ring(0.08, 0.02, 8, PI), DARK, 0, -0.67, 0.02, 0, PI / 2], [box(0.02, 0.17, 0.055), 0x2f9e6a, -0.085, -0.82, 0.02], [box(0.02, 0.055, 0.17), 0x2f9e6a, -0.085, -0.82, 0.02], [box(0.02, 0.17, 0.055), 0x2f9e6a, 0.085, -0.82, 0.02], [box(0.02, 0.055, 0.17), 0x2f9e6a, 0.085, -0.82, 0.02]] },
  yusuf: { body: [[box(0.12, 0.86, 0.03), WARN, 0, 1.08, 0.36, -0.03, 0, 0.62], [box(0.12, 0.8, 0.03), WARN, 0, 1.05, -0.36, 0, 0, -0.62]], left: [[box(0.28, 0.36, 0.03), 0x8a5a30, 0.04, -0.6, 0.17, -0.6], [box(0.23, 0.29, 0.02), SHELL, 0.04, -0.6, 0.192, -0.6], [box(0.1, 0.05, 0.05), METAL, 0.04, -0.47, 0.1, -0.6]] },
};
export const wingParts = (s) => [[box(1.95, 0.05, 0.12), WHITE, s * 1.1, 0.02, 0.32], ...[0, 1, 2, 3, 4, 5].map((i) => [box(0.31, 0.03, 0.8 - i * 0.06), i % 2 ? 0x6a50a0 : 0x8b70c2, s * (0.3 + i * 0.32), 0, -0.05 + i * 0.03]), [ball(0.08, 8, 6), METAL, s * 0.12, 0, 0.2]];

// ---------------------------------------------------------------- buildings. They stand on legs, because warm floors would melt the ice below.
// Shared insulated airlock with a 1.5 × 2.5 m opening, six steps and handrails.
// Local +Z points outdoors. The farm entrance faces east.
function lock(edge, east = false) {
  const parts = [
    [box(2, 2.92, 1.4), WHITE, 0, 2.46, edge+.3],
    [box(1.76, 2.7, .12), 0xe47836, 0, 2.4, edge+1],
    [box(1.5, 2.5, .09), DARK, 0, 2.35, edge+1.07],
    [box(.05, 2.5, .1), METAL, 0, 2.35, edge+1.08],
    [box(1, .09, .12), 'lit', 0, 3.78, edge+1],
    ...Array.from({length:6}, (_,i)=>[box(1.78,.14,.32),METAL,0,1.03-i*.18,edge+1.22+i*.3]),
    ...[-.87,.87].flatMap(x=>[
      rod([x,2,edge+1.1],[x,1.1,edge+2.8],.05,WARN),
      ...[0,2,5].map(i=>[cyl(.04,.04,1,8),POST,x,1.53-i*.18,edge+1.22+i*.3])
    ])
  ];
  if (!east) return parts;
  return parts.map(([g,m,x,y,z,rx=0,ry=0,rz=0,...scale]) => {
    const q = new T.Object3D();
    q.rotation.set(rx,ry,rz);
    q.rotateOnWorldAxis(new T.Vector3(0,1,0), PI/2);
    return [g,m,z,y,-x,q.rotation.x,q.rotation.y,q.rotation.z,...scale];
  });
}

export const UNITS = {
  homes(i) {
    const trim = [0xb9a8d6,0x80aaca,0xe9a56b][i%3];
    return [
      ...legs(3.2,.9,.19), [cyl(4,3.8,.35,36),DECK,0,.925,0],
      [cyl(3.96,3.96,2.75,36),WHITE,0,2.475,0],
      ...[1.15,3.8].map(y=>[ring(3.97,.085,40),trim,0,y,0,PI/2]),
      [once('roof',()=>new T.SphereGeometry(4,64,24,0,TAU,0,PI/2)),SHELL,0,3.85,0,0,0,0,1,.5,1],
      ...around(8,(_,s,a)=>[[ring(4,.045,32,PI),METAL,0,3.85,0,0,a,0,1,.5,1]]),
      ...around(12,(c,s,a,k)=>k===0?[]:[
        [ring(.42,.085),DECK,c*3.97,2.65,s*3.97,0,PI/2-a],
        [ball(.4),'lit',c*3.97,2.65,s*3.97,0,PI/2-a,0,1,1,.32],
        [box(.12,2.6,.12),METAL,c*3.94,2.47,s*3.94,0,-a]
      ],PI/2),
      [cyl(.82,1,.34,24),DECK,0,5.86,0], [ring(.8,.06),'lit',0,6,0,PI/2],
      [cyl(.04,.05,1),METAL,0,6.5,0],[ball(.09),RED,0,7,0],
      // The second home links east to the first, eleven metres away.
      ...(i === 1 ? [
        [cyl(1.42,1.42,4),WHITE,5.5,2.35,0,0,0,PI/2],
        ...[4.35,5.5,6.65].map(x=>[ring(1.42,.08),trim,x,2.35,0,0,PI/2])
      ] : []),
      ...lock(4)
    ];
  },
  food() {
    return [
      ...[-3,0,3].flatMap(x=>[-1,1].map(z=>[cyl(.14,.18,.9),POST,x,.45,z])),
      [box(7.2,.3,2.9),DECK,0,.95,0],
      [box(7.2,.42,2.9),WHITE,0,4.55,0],
      ...[-1,1].flatMap(s=>[
        [box(.24,3.3,2.9),WHITE,3.48*s,2.75,0],
        [box(7,.62,.18),WHITE,0,1.41,1.35*s],
        [box(7,.38,.18),WHITE,0,4.16,1.35*s],
        [box(6.8,2.26,.08),'pane',0,2.845,1.35*s],
        ...[-3.3,-1.65,0,1.65,3.3].map(x=>[box(.15,3.3,.2),METAL,x,2.75,1.35*s]),
        ...[1.67,2.45,3.23].flatMap(y=>[
          [box(6.6,.15,.78),DECK,0,y,.84*s],
          [box(6.6,.08,.22),'grow',0,y+.67,s],
          ...Array.from({length:13},(_,k)=>[ball(.24,6,4),k%3?LEAF:0x8fd06a,k*.5-3,y+.25,s*.88,0,k,0,1,k%2?1.24:.9,1.2])
        ])
      ]),
      ...[1.6,2.1].flatMap(x=>[[cyl(.22,.22,.9),0x6fb4d6,x,.5,1.75],rod([x,.95,1.75],[x,1.44,1.3],.07,METAL)]),
      [box(.1,.48,2.6),DECK,3.6,4.16,0],
      ...[-.8,0,.8].map(z=>[box(.12,.21,.68),'grow',3.62,4.16,z]),
      ...[-1,1].flatMap(s=>[
        [box(.15,3,.16),METAL,3.6,2.65,1.3*s],
        [box(.1,1.8,.12),'grow',3.65,2.7,1.13*s]
      ]),
      ...lock(3.6,true)
    ];
  },
  power(i) { return [[cyl(1.35, 1.45, 0.25, 20), DECK, 0, 0.12, 0], ...hazard(1.4, 0.2, 24, 0.16), [cyl(0.8, 1.1, 2.2, 18), 0x6a5a80, 0, 1.3, 0], [ball(0.8, 18, 8), 0x7d6c94, 0, 2.55, 0, 0, 0, 0, 1, 0.55, 1], ...[0.7, 1.4, 1.95].map((y) => [ring(1.13 - y * 0.13, 0.06, 24), METAL, 0, y, 0, PI / 2]), [cyl(0.83, 0.83, 0.26, 18), 'lit', 0, 2.36, 0], [cyl(0.2, 0.24, 0.35, 10), METAL, 0, 3.05, 0],
    // Radiator fins and the hot coolant loop.
    ...[1.45,1.72,1.99,2.26,2.53].map(y=>[ring(1.21,.055),METAL,0,y,0,PI/2]),
    [ring(1.28,.08),0xd96636,0,1.1,0,PI/2],
    ...around(6, (c, s, a) => [[box(1.5, 2.2, 0.07), 0xd8cfe6, c * 1.75, 2.2, s * 1.75, 0, -a, 0], ...[-0.8, -0.27, 0.27, 0.8].map((y) => [box(1.54, 0.05, 0.13), METAL, c * 1.75, 2.2 + y, s * 1.75, 0, -a, 0]), rod([c * 0.75, 1.3, s * 0.75], [c * 1.5, 1.15, s * 1.5], 0.06, 0xc9553d), rod([c * 2.45, 0, s * 2.45], [c * 2.45, 1.3, s * 2.45], 0.04, POST)]),
    [box(0.9, 1.1, 0.5), WHITE, 0.95, 0.55, 2.3], [box(0.6, 0.35, 0.03), ['glow', 0x8fe3c0], 0.95, 0.8, 2.56], [box(0.5, 0.5, 0.04), WARN, -0.75, 1.2, 2.3], rod([-0.75, 0, 2.27], [-0.75, 1, 2.27], 0.03, POST), ...[0, 1, 2].map((k) => [once('fan' + k, () => new T.CircleGeometry(0.19, 8, k * TAU / 3 + 0.52, PI / 3)), DARK, -0.75, 1.2, 2.33])]; },
  ice() { return [...legs(1.5, 0.7), [box(3, 1.7, 2.4), 0x6f86ad, 0, 1.55, 0], [box(3.1, 0.14, 2.5), WHITE, 0, 2.42, 0], [box(3.06, 0.12, 2.46), 0x54688c, 0, 1.2, 0], ...[-0.9, 0, 0.9].map((x) => [box(0.5, 0.4, 0.05), 'lit', x, 1.85, 1.2]), [box(0.75, 1.1, 0.06), DARK, -0.9, 1.25, -1.21],
    ...around(4, (c, s) => [rod([-0.4 + c * 0.75, 2.4, s * 0.75], [-0.4 + c * 0.22, 5, s * 0.22], 0.05, WARN)], 0.785), ...[3, 3.7, 4.4].flatMap((y) => { const r = 0.75 - (y - 2.4) * 0.204; return around(4, (c, s, a) => [rod([-0.4 + c * r, y, s * r], [-0.4 - s * r, y, c * r], 0.03, WARN, 5)], 0.785); }), [cyl(0.2, 0.2, 0.25, 10), DARK, -0.4, 5.05, 0],
    ...[.65,1.2,1.75].map(y=>[ring(.51,.07),0xb7dfff,-.4,y,-1.25,PI/2]),
    [cyl(.46,.46,1.95),0x81acc8,-.4,1.18,-1.25],
    [box(4.4, 0.12, 0.8), POST, 3, 1.5, 0, 0, 0, -0.5], ...[-0.44, 0.44].map((z) => [box(4.4, 0.16, 0.06), WARN, 3, 1.6, z, 0, 0, -0.5]), ...Array.from({ length: 9 }, (_, k) => [box(0.06, 0.09, 0.74), METAL, 1.2 + k * 0.45, 2.56 - k * 0.246, 0, 0, 0, -0.5]), rod([3.4, 0, 0], [3.4, 1.25, 0], 0.07, POST), ...[[2.2, 2.2, 0.26], [3.3, 1.58, 0.22]].map(([x, y, s]) => [box(1, 1, 1), 0xc4e6f4, x, y + 0.05, 0, 0, 0.3, -0.5, s * 1.5, s, s * 1.3]),
    ...[[5, 0.45, 0.2, 0.85], [4.6, 0.3, 1.25, 0.55], [5.7, 0.28, 0.95, 0.5], [5.8, 0.25, -0.7, 0.45], [4.9, 0.2, -1, 0.38]].map(([x, y, z, s], k) => [rock(1), k % 2 ? 0xc4e6f4 : FROST, x, y, z, k, k * 2, 0, s]), ...[[0, 0], [0.75, 0], [0.38, 0.55]].map(([x, y]) => [box(0.7, 0.5, 0.6), 0xc4e6f4, x - 0.4, 0.27 + y, 2.1])]; },
  fuel(i = 0) { return [...pipes(i), ...legs(1.1, 1.3), ...around(4, (c, s) => [rod([c * 1.1, 0.3, s * 1.1], [-s * 1.1, 1.1, c * 1.1], 0.03, METAL, 5)], 0.785), [ball(1.7, 24, 16), 0x86a8d8, 0, 2.4, 0], [cyl(1.69, 1.69, 0.36, 28), SHELL, 0, 2.85, 0, 0, 0, 0, 0.965, 1, 0.965],
    [ring(1.85, 0.05, 30), METAL, 0, 2.35, 0, PI / 2], [ring(1.98, 0.03, 30), WARN, 0, 2.95, 0, PI / 2], ...around(12, (c, s) => [rod([c * 1.85, 2.35, s * 1.85], [c * 1.98, 2.95, s * 1.98], 0.022, WARN, 5)]), [ring(1.72, 0.045, 28, PI), 0x6f8fc0, 0, 2.4, 0, 0, 0.6, 0],
    ...[-0.2, 0.2].map((x) => rod([x, 0, 2.05], [x, 2.4, 1.98], 0.03, METAL)), ...[0.3, 0.7, 1.1, 1.5, 1.9].map((y) => [box(0.4, 0.04, 0.05), METAL, 0, y, 2.04]), [cyl(0.18, 0.22, 0.3, 10), METAL, 0, 4.15, 0], ...handwheel(0, 4.42, 0, 0.26, PI / 2),
    [cyl(0.13, 0.13, 1.1, 10), 0xd8cfe6, 1.3, 0.95, 0], [cyl(0.13, 0.13, outlet - 1.2, 10), 0xd8cfe6, (outlet + 1.2) / 2, pipeHeight, 0, 0, 0, PI / 2], [cyl(0.22, 0.22, 0.08, 12), METAL, 1.6, 0.42, 0, 0, 0, PI / 2], ...handwheel(2.1, 0.85, 0, 0.2, PI / 2), rod([2.1, 0.42, 0], [2.1, 0.85, 0], 0.03, METAL)]; },
  science(i) { const h = 7 + i * 1.5, L = Math.round(h / 0.9); return [...around(3, (c, s) => [rod([c * 0.42, 0, s * 0.42], [c * 0.1, h, s * 0.1], 0.045, WHITE)]), ...Array.from({ length: L }, (_, k) => { const y = (k + 0.5) * h / L, r = 0.42 - 0.32 * y / h; return around(3, (c, s, a) => [rod([c * r, y, s * r], [Math.cos(a + TAU / 3) * r * 0.97, y + h / L * 0.8, Math.sin(a + TAU / 3) * r * 0.97], 0.02, k % 2 ? RED : WHITE, 4)]); }).flat(),
    [box(1.6, 1.2, 1.6), 0x5b8f74, 1.4, 0.8, 0], [box(1.7, 0.1, 1.7), WHITE, 1.4, 1.44, 0], [box(0.6, 0.4, 0.04), ['glow', 0x9fd8ff], 1.2, 0.95, 0.81], [box(0.3, 0.75, 0.04), DARK, 1.85, 0.65, 0.81], [box(0.4, 0.3, 0.4), WHITE, 1.1, 1.64, -0.3], [cyl(0.12, 0.12, 0.3, 10), 0xf0a868, 1.7, 1.64, 0.3], ...[1.35, 1.95].map((x) => [cyl(0.07, 0.07, 0.14, 6), DARK, x - 0.6 + 0.35, 0.12, 0.6]),
    [ball(0.17, 10, 8), 'lit', 0, h + 0.1, 0], [once('dish', () => new T.ConeGeometry(0.75, 0.4, 18, 1, true)), 'dishes', 0.55, h * 0.6, 0, 0, 0, 1.2], rod([0.1, h * 0.6, 0], [0.75, h * 0.55, 0], 0.025, DARK), [box(0.3, 0.22, 0.3), WHITE, -0.2, h * 0.75, 0], [cone(0.24, 0.05, 12), WHITE, 0.55, h * 0.85, 0.1], [cone(0.24, 0.05, 12), WHITE, 0.55, h * 0.85 - 0.12, 0.1], rod([0, h * 0.85, 0], [0.55, h * 0.85, 0.1], 0.02, METAL)]; },
};
export const SPIN = { // parts that turn: [parts, x, y, z, turns each second]
  ice: () => [[...[0, 1, 2, 3, 4, 5].map((k) => [box(0.42, 0.05, 0.12), METAL, 0, -k * 0.35, 0, 0, k * 0.9, 0.25]), [cyl(0.06, 0.06, 2.6, 8), METAL, 0, -0.8, 0]], -0.4, 4.6, 0, 0.35],
  science: (i) => [around(3, (c, s) => [rod([0, 0, 0], [c * 0.35, 0, s * 0.35], 0.014, METAL, 4), [ball(0.08, 8, 6), RED, c * 0.36, 0, s * 0.36]]), -0.42, 7 + i * 1.5 - 0.4, 0, 0.5],
};
export const RACK = (id) => [...[-0.9, 0.9].flatMap((x) => [-0.35, 0.35].map((z) => rod([x, 0, z], [x, 1.5, z], 0.04, POST))), [box(1.9, 0.06, 0.8), METAL, 0, 0.35, 0], [box(1.9, 0.06, 0.8), METAL, 0, 1.05, 0], ...[[-0.5, 0.62], [0.45, 0.62], [0, 1.32]].flatMap(([x, y], k) => ITEMS[id]().filter((p) => p[1] !== 'lit').map((p) => { const s = id === 'science' ? 0.28 : 0.46, q = [...p]; q[2] = (p[2] || 0) * s + x; q[3] = (p[3] || 0) * s + y; q[4] = (p[4] || 0) * s; q[8] = (p[8] ?? 1) * s; q[9] = (p[9] ?? p[8] ?? 1) * s; q[10] = (p[10] ?? p[8] ?? 1) * s; for (let e = 5; e < 8; e++) q[e] ??= 0; return q; }))];

// ---------------------------------------------------------------- lander, rover, lamps
export const LANDER = () => [[cyl(4, 4.3, 0.3, 32), POST, 0, 0.12, 0], [once('pad', () => new T.RingGeometry(3.3, 3.5, 40)), WARN, 0, 0.285, 0, -PI / 2], [once('pad2', () => new T.RingGeometry(1.2, 1.35, 32)), SHELL, 0, 0.285, 0, -PI / 2], ...around(12, (c, s) => [[cyl(0.1, 0.12, 0.14, 8), 'lit', c * 3.85, 0.32, s * 3.85]]),
  ...around(4, (c, s) => [rod([c * 1.5, 2.1, s * 1.5], [c * 2.7, 0.4, s * 2.7], 0.09, METAL), rod([c * 1.2, 1.4, s * 1.2], [c * 2.4, 0.8, s * 2.4], 0.05, METAL), [cyl(0.36, 0.42, 0.12, 14), METAL, c * 2.75, 0.36, s * 2.75]], 0.785),
  [cyl(1.75, 1.6, 0.9, 8), GOLD, 0, 1.85, 0], [cyl(0.35, 0.8, 0.9, 16), DARK, 0, 1.05, 0], [cyl(1.1, 1.75, 1.9, 20), WHITE, 0, 3.25, 0], [ring(1.42, 0.05, 28), 0x7a5fb0, 0, 3.25, 0, PI / 2], [cone(1.1, 1.1, 20), 0x7a5fb0, 0, 4.75, 0], [cyl(0.3, 0.34, 0.3, 12), METAL, 0, 5.25, 0],
  ...around(3, (c, s, a) => [[ball(0.23, 10, 8), 'lit', c * 1.22, 3.65, s * 1.22], [ring(0.24, 0.04, 14), DECK, c * 1.31, 3.65, s * 1.31, 0, PI / 2 - a, 0]], 0.2), ...around(4, (c, s) => [[box(0.3, 0.3, 0.3), DARK, c * 1.62, 2.75, s * 1.62], [cone(0.1, 0.18, 8), METAL, c * 1.82, 2.75, s * 1.82, 0, 0, 0]]),
  [box(0.8, 1.15, 0.08), DARK, 0.6, 3.05, 1.42, -0.32, 0.4, 0], ...[-0.22, 0.22].map((x) => rod([0.65 + x, 0.3, 2.2], [0.62 + x, 2.45, 1.7], 0.03, METAL)), ...[0.6, 1, 1.4, 1.8, 2.2].map((y) => [box(0.46, 0.04, 0.05), METAL, 0.64, y, 2.13 - (y - 0.6) * 0.24])];
export const ROVER = () => [[box(1.9, 0.3, 3.8), DECK, 0, 0.85, 0], ...[-1.35, 0, 1.35].flatMap((z) => [-1.1, 1.1].flatMap((x) => wheel(0.48, 0.36, x, 0.48, z))), ...[-1.35, 0, 1.35].map((z) => rod([-1, 0.5, z], [1, 0.5, z], 0.06, METAL)), [box(1.8, 1.2, 1.5), WHITE, 0, 1.6, 1.05], [box(1.86, 0.12, 1.56), 0x7a5fb0, 0, 2.24, 1.05], [box(1.5, 0.6, 0.06), 0x2e2350, 0, 1.8, 1.81], [box(0.06, 0.5, 0.9), 0x2e2350, 0.91, 1.8, 1.1], [box(0.06, 0.5, 0.9), 0x2e2350, -0.91, 1.8, 1.1],
  ...[-0.65, 0.65].map((x) => [cyl(0.14, 0.14, 0.08, 12), 'lit', x, 1.1, 1.9, PI / 2]), [box(0.5, 0.1, 0.06), RED, 0, 1.05, -1.92], ...[-0.9, 0.9].map((x) => [box(0.06, 0.3, 2), WARN, x, 1.15, -0.85]), ...crate(-0.42, 1.36, -0.4, 0.68, 0xd98be0), ...crate(0.42, 1.36, -0.45, 0.68, 0x86a8d8), ...crate(-0.1, 1.36, -1.3, 0.68, 0xe9c06a), rod([0.7, 2.25, 0.6], [0.7, 3.2, 0.6], 0.03, METAL), [cone(0.32, 0.16, 16), SHELL, 0.7, 3.25, 0.6, 2.4, 0, 0]];
export const LAMP = () => [[cyl(0.12, 0.17, 0.24, 14), METAL, 0, 0.06, 0], [cyl(0.05, 0.06, 0.91, 12), POST, 0, .55, 0], [box(0.5, 0.07, 0.14), POST, 0.2, 1.04, 0], [box(0.34, 0.07, 0.18), 'lit', 0.28, .97, 0]];
function pipes(index) {
  const y = pipeHeight, shell = 0xd8cfe6;
  return runs(index).flatMap(({x,z,dx,dz,intake}) => {
    const length = dx || dz, angle = dx ? [0,0,PI/2] : [PI/2,0,0];
    const end = [x+dx/2,y,z+dz/2];
    const parts = [
      [cyl(.15,.15,length,12),shell,x,y,z,...angle],
      ...[-1,1].map(s=>[ball(.17),shell,x+s*dx/2,y,z+s*dz/2])
    ];
    // Keep every collar and support between the two ends of its run.
    for (let d = 1.5; d < length-.25; d += 3) {
      const u = x + dx*(d/length-.5), v = z + dz*(d/length-.5);
      parts.push([cyl(.21,.21,.12,12),0x86a8d8,u,y,v,...angle],
        [box(.18,y,.18),POST,u,y/2,v]);
    }
    if (intake) parts.push(rod(end,[end[0],-1.5,end[2]],.15,shell,12));
    return parts;
  });
}



// ---------------------------------------------------------------- the transit ship of a plan. It spins about the z axis; R and thick are drawn sizes, not real ones.
export function SHIP(p, R, thick) {
  const seam = (c, s, a) => { const o = new T.Object3D(); o.lookAt(-s, c, 0); return [ring(thick * 1.02, 0.035, 20), 0xb9a8d6, c * R, s * R, 0, o.rotation.x, o.rotation.y, o.rotation.z]; };
  const wheelShip = p.crew >= 30, arms = wheelShip ? 4 : 2, along = (z, g, col, x = 0, y = 0) => [g, col, x, y, z, PI / 2], chem = p.prop === 'chem', out = [];
  out.push(along(0, cyl(0.8, 0.8, 5, 20), DECK), along(2.6, cyl(0.45, 0.8, 0.5, 20), METAL), along(3, cyl(0.42, 0.42, 0.4, 16), SHELL), along(3.2, cyl(0.3, 0.3, 0.06, 16), DARK), ...[-2, -0.9, 0.9, 2].map((z) => [ring(0.82, 0.06, 24), METAL, 0, 0, z]), ...around(8, (c, s) => [[ball(0.09, 8, 6), 'lit', c * 0.79, s * 0.79, 1.5]]));
  for (let i = 0; i < arms; i++) { const a = i * TAU / arms, c = Math.cos(a), s = Math.sin(a), at = (d, w, z = 0) => [c * d - s * w, s * d + c * w, z];
    out.push(rod(at(0.7, 0), at(R, 0), 0.15, WHITE, 10)); for (const [w, z] of [[-0.3, 0], [0.3, 0], [0, 0.3], [0, -0.3]]) out.push(rod(at(0.7, w, z), at(R - thick * 0.6, w, z), 0.03, METAL)); for (let d = 1.2; d < R - thick; d += 0.6) out.push(rod(at(d, -0.3), at(d + 0.3, 0, 0.3), 0.02, METAL, 4), rod(at(d + 0.3, 0, 0.3), at(d + 0.6, 0.3), 0.02, METAL, 4));
    if (!wheelShip) { const k = thick + 0.35, x = c * R, y = s * R; out.push([pill(k, 2.2, 18), WHITE, x, y, 0, PI / 2], ...[-1.1, 0, 1.1].map((z) => [ring(k * 1.01, 0.05, 28), 0x7a5fb0, x, y, z]), ...[-0.65, 0.65].flatMap((z) => around(8, (c2, s2) => [[ball(0.11, 8, 6), 'lit', x + c2 * k * 0.97, y + s2 * k * 0.97, z]]))); } }
  if (wheelShip) { out.push([once(`wheel${R},${thick}`, () => new T.TorusGeometry(R, thick, 16, 96)), WHITE]);
    out.push(...around(24, (c, s, a) => [seam(c, s, a)]), ...around(48, (c, s) => [[ball(0.1, 7, 5), 'lit', c * (R - thick * 0.72), s * (R - thick * 0.72), thick * 0.68]], 0.06), ...around(48, (c, s) => [[ball(0.1, 7, 5), 'lit', c * (R - thick * 0.72), s * (R - thick * 0.72), -thick * 0.68]], 0.06), [ring(R + thick * 0.99, 0.07, 90), 0x7a5fb0, 0, 0, 0]); }
  out.push(...around(4, (c, s) => [rod([c * 0.55, s * 0.55, -2.5], [c * 0.55, s * 0.55, -5.2], 0.05, METAL), rod([c * 0.55, s * 0.55, -2.5], [-s * 0.55, c * 0.55, -3.8], 0.03, METAL), rod([c * 0.55, s * 0.55, -3.8], [-s * 0.55, c * 0.55, -5.2], 0.03, METAL)], 0.785), ...around(chem ? 6 : 4, (c, s) => [along(-3.8, pill(chem ? 0.62 : 0.48, 1.3, 14), chem ? 0x86a8d8 : GOLD, c * 1.3, s * 1.3), [ring(chem ? 0.64 : 0.5, 0.04, 18), METAL, c * 1.3, s * 1.3, -3.8]]));
  if (chem) out.push(...around(4, (c, s) => [[cone(0.55, 0.95, 16), 0x8a5a44, c * 0.7, s * 0.7, -5.7, PI / 2]], 0.785)); else {
    out.push([cyl(0.95, 0.6, 0.35, 20), DARK, 0, 0, -5.35, PI / 2], [cyl(0.5, 0.5, 1, 16), 0x6a5a80, 0, 0, -6, PI / 2], ...[-5.75, -6.05, -6.35].map((z) => [ring(0.56, 0.07, 20), 0xc9553d, 0, 0, z]), [cone(0.85, 1.1, 20), METAL, 0, 0, -6.9, PI / 2], [ball(0.3, 12, 8), ['glow', p.prop === 'fusion' ? 0xb9a8ff : 0x9fd8ff], 0, 0, -7.5, 0, 0, 0, 1, 1, 2.2]);
    for (const s of [-1, 1]) { out.push([box(0.08, 3.6, 2.2), 0xc9553d, 0, s * 3.9, -4.4], ...[-1.4, -0.7, 0, 0.7, 1.4].map((y) => [box(0.12, 0.05, 2.24), METAL, 0, s * 3.9 + y, -4.4]), rod([0, s * 0.5, -4.4], [0, s * 2.2, -4.4], 0.07, METAL)); } }
  out.push(rod([0.5, -0.5, 2.2], [1.7, -1.7, 2.9], 0.04, METAL), [once('shipdish', () => new T.ConeGeometry(0.6, 0.26, 20, 1, true)), 'dishes', 1.75, -1.75, 3.05, -PI / 2 + 0.3, 0, 0]);
  return out;
}

// ---------------------------------------------------------------- robots. A blue light means that a person drives it from indoors; a green light means that it decides for itself.
const REMOTE = ['glow', 0x7fc4ff], SELF = ['glow', 0x8ff0a8];
export const remoteBody = (suit) => { const trim = mix(suit, 0.55); return [
  ...[-1,1].flatMap(s=>[
    [cyl(.103,.103,.125),trim,s*.24,1.72,0,0,0,PI/2],
    [cyl(.07,.07,.13),'lit',s*.245,1.72,0,0,0,PI/2],
    [box(.125,.34,.14),METAL,s*.23,1.21,.127],
    ...[1.12,1.2,1.28].map(y=>[box(.092,.028,.03),DARK,s*.23,y,.197])
  ]),
  [box(0.6, 0.5, 0.36), suit, 0, 1.2, 0], [box(0.64, 0.07, 0.4), trim, 0, 1.43, 0], [cyl(0.13, 0.13, 0.2, 12), METAL, 0, 0.9, 0], [box(0.42, 0.16, 0.3), DARK, 0, 0.78, 0], ...[0.86, 0.94].map((y) => [ring(0.135, 0.02, 14), DARK, 0, y, 0, PI / 2]), [box(0.3, 0.22, 0.03), DARK, 0, 1.22, 0.185], [box(0.24, 0.04, 0.02), REMOTE, 0, 1.27, 0.2], [box(0.16, 0.03, 0.02), REMOTE, -0.04, 1.19, 0.2],
  ...[-1, 1].map((s) => [cyl(0.12, 0.12, 0.16, 14), METAL, s * 0.38, 1.35, 0, 0, 0, PI / 2]), [cyl(0.07, 0.09, 0.14, 10), METAL, 0, 1.52, 0], [box(0.46, 0.27, 0.3), SHELL, 0, 1.72, 0], [box(0.4, 0.17, 0.03), DARK, 0, 1.72, 0.155], ...[-0.1, 0.1].flatMap((x) => [[cyl(0.055, 0.055, 0.05, 12), METAL, x, 1.72, 0.18, PI / 2], [ball(0.036, 8, 6), REMOTE, x, 1.72, 0.205]]),
  rod([0.17, 1.84, -0.08], [0.2, 2.3, -0.1], 0.013, METAL), [ball(0.045, 8, 6), REMOTE, 0.2, 2.32, -0.1], [box(0.46, 0.46, 0.2), DARK, 0, 1.18, -0.28], ...[1.05, 1.18, 1.31].map((y) => [box(0.48, 0.03, 0.22), WARN, 0, y, -0.28])]; };
export const remoteArm = (suit) => [[cyl(0.055, 0.065, 0.28, 8), METAL, 0, -0.14, 0], [ball(0.09, 10, 8), DARK, 0, -0.29, 0], [cyl(0.08, 0.06, 0.24, 10), suit, 0, -0.42, 0], [box(0.13, 0.06, 0.1), DARK, 0, -0.56, 0], ...[-0.05, 0.05].map((x) => [box(0.03, 0.13, 0.06), METAL, x, -0.64, 0])];
export const remoteLeg = (suit) => [[cyl(0.08, 0.07, 0.3, 8), METAL, 0, -0.14, 0], [ball(0.1, 10, 8), DARK, 0, -0.31, 0.02], [cyl(0.09, 0.06, 0.28, 10), suit, 0, -0.47, 0], [box(0.2, 0.08, 0.34), DARK, 0, -0.67, 0.05]];
const eye = (x, y, z, w = 0.3) => [[box(w, 0.13, 0.05), DARK, x, y, z], ...[-1, 1].map((s) => [ball(0.032, 8, 6), SELF, x + s * w * 0.27, y, z + 0.03])];
export const ROBOTS = { // body, and the legs or rotors that move
  mule: { move: 'walk', tall: 1.9, legs: [[0.33, 0.62, 0.55], [-0.33, 0.62, -0.55], [0.33, 0.62, -0.55], [-0.33, 0.62, 0.55]], leg: (suit) => [[ball(0.11, 10, 8), DARK, 0, 0, 0], [box(0.1, 0.34, 0.15), suit, 0, -0.17, -0.04, 0.3], [cyl(0.035, 0.045, 0.34, 8), METAL, 0, -0.42, -0.03, -0.3], [ball(0.065, 8, 6), DARK, 0, -0.57, 0.02]],
    body: (suit) => [[box(0.52, 0.28, 1.35), suit, 0, 0.74, 0], [box(0.54, 0.06, 1.38), DARK, 0, 0.74, 0], [box(0.34, 0.26, 0.3), SHELL, 0, 0.9, 0.8], ...eye(0, 0.92, 0.955, 0.26), [box(0.6, 0.05, 1), METAL, 0, 0.92, -0.12], ...crate(0, 1.15, -0.36, 0.42, 0xd98be0), ...crate(0, 1.13, 0.12, 0.38, 0x86a8d8), rod([0.2, 0.9, -0.62], [0.24, 1.45, -0.72], 0.012, METAL), [ball(0.045, 8, 6), SELF, 0.24, 1.47, -0.72]] },
  hauler: { move: 'roll', tall: 2.1, body: () => [...[-0.7, 0, 0.7].flatMap((z) => [-0.62, 0.62].flatMap((x) => wheel(0.27, 0.2, x, 0.27, z))), [box(1, 0.2, 1.8), 0x54688c, 0, 0.5, 0], ...[-0.48, 0.48].map((x) => [box(0.05, 0.3, 1.1), WARN, x, 0.72, -0.3]), [box(0.95, 0.3, 0.05), WARN, 0, 0.72, -0.86], ...[[-0.18, 0.78, -0.5, 0.26], [0.2, 0.76, -0.25, 0.24], [-0.1, 0.76, -0.02, 0.2], [0.05, 0.98, -0.36, 0.2]].map(([x, y, z, s], k) => [rock(1), k % 2 ? 0xc4e6f4 : FROST, x, y, z, k, k, 0, s]),
    [cyl(0.07, 0.09, 0.8, 10), METAL, 0.3, 1, 0.55], [box(0.36, 0.2, 0.2), SHELL, 0.3, 1.46, 0.55], ...eye(0.3, 1.46, 0.66), [cyl(0.13, 0.13, 0.12, 12), DARK, -0.28, 0.68, 0.62], rod([-0.28, 0.7, 0.62], [-0.28, 1.2, 0.85], 0.05, 0x6fb4d6), [ball(0.085, 8, 6), DARK, -0.28, 1.2, 0.85], rod([-0.28, 1.2, 0.85], [-0.28, 0.55, 1.3], 0.045, 0x6fb4d6), [cyl(0.14, 0.05, 0.22, 10), METAL, -0.28, 0.42, 1.34, 0.5], [ball(0.045, 8, 6), SELF, 0.3, 1.62, 0.55]] },
  drone: { move: 'fly', tall: 1.1, body: (suit) => [[pill(0.2, 0.62, 12), suit, 0, 0.3, 0, PI / 2], [box(0.3, 0.07, 0.5), DARK, 0, 0.5, -0.05], ...eye(0, 0.31, 0.5, 0.22), ...around(4, (c, s) => [rod([c * 0.12, 0.38, s * 0.12], [c * 0.78, 0.5, s * 0.78], 0.035, METAL), [cyl(0.07, 0.08, 0.16, 10), DARK, c * 0.78, 0.5, s * 0.78], [ring(0.42, 0.02, 26), WARN, c * 0.78, 0.58, s * 0.78, PI / 2]], 0.785), ...[-0.24, 0.24].flatMap((x) => [rod([x * 0.6, 0.2, 0.2], [x, -0.1, 0.24], 0.02, METAL), rod([x * 0.6, 0.2, -0.2], [x, -0.1, -0.24], 0.02, METAL), rod([x, -0.1, 0.4], [x, -0.1, -0.4], 0.025, METAL)]), [cyl(0.05, 0.05, 0.2, 8), 0xf0a868, 0, 0, 0], [cone(0.13, 0.08, 14), SHELL, 0, 0.62, -0.1], [ball(0.045, 8, 6), SELF, 0, 0.58, -0.35]],
    rotors: around(4, (c, s) => [[c * 0.78, 0.6, s * 0.78]], 0.785), rotor: () => [[box(0.78, 0.015, 0.07), DARK], [cyl(0.03, 0.03, 0.05, 8), METAL]] },
  tender: { move: 'roll', tall: 2, body: (suit) => [[cyl(0.4, 0.46, 0.24, 18), 0x4d8f3c, 0, 0.24, 0], [cyl(0.47, 0.47, 0.08, 18), DARK, 0, 0.12, 0], [cyl(0.1, 0.13, 0.8, 12), METAL, 0, 0.75, 0], [cyl(0.23, 0.26, 0.4, 16), SHELL, 0, 0.95, 0], [ring(0.25, 0.03, 20), suit, 0, 1.02, 0, PI / 2], [ball(0.22, 16, 10), SHELL, 0, 1.36, 0, 0, 0, 0, 1.15, 0.8, 1], ...eye(0, 1.37, 0.2, 0.26), [ball(0.045, 8, 6), SELF, 0, 1.57, 0], [cyl(.04,.04,.24),METAL,0,1.63,0], [ball(.07),LEAF,0,1.76,0],
    rod([0.24, 1.05, 0], [0.45, 0.85, 0.28], 0.04, METAL), rod([0.45, 0.85, 0.28], [0.4, 0.98, 0.55], 0.035, METAL), ...capsule(.4,.94,.62), rod([-0.24, 1.05, 0], [-0.46, 0.82, 0.25], 0.04, METAL), rod([-0.46, 0.82, 0.25], [-0.38, 0.86, 0.56], 0.035, METAL), ...capsule(-.38,.89,.68)] },
  welder: { move: 'roll', tall: 1.8, body: () => [...[-0.38, 0.38].flatMap((x) => [[box(0.2, 0.26, 0.95), DARK, x, 0.2, 0], [cyl(0.13, 0.13, 0.21, 12), METAL, x, 0.2, 0.36, 0, 0, PI / 2], [cyl(0.13, 0.13, 0.21, 12), METAL, x, 0.2, -0.36, 0, 0, PI / 2], ...[-0.3, -0.15, 0, 0.15, 0.3].map((z) => [box(0.22, 0.03, 0.05), 0x6a5a80, x, 0.34, z])]), [box(0.6, 0.32, 0.75), 0xc4b2e6, 0, 0.5, 0], [box(0.62, 0.06, 0.77), 0x7a5fb0, 0, 0.6, 0], ...[-0.14, 0.14].map((x) => [pill(0.09, 0.34, 8), x > 0 ? 0x6f8fc0 : RED, x, 0.86, -0.24]), [cyl(0.06, 0.07, 0.4, 10), METAL, -0.12, 0.84, 0.12], [box(0.36, 0.22, 0.22), SHELL, -0.12, 1.12, 0.14], ...eye(-0.12, 1.12, 0.26), [ball(0.045, 8, 6), SELF, -0.12, 1.28, 0.14],
    [cyl(0.1, 0.1, 0.12, 12), DARK, 0.2, 0.72, 0.24], rod([0.2, 0.74, 0.24], [0.28, 1.15, 0.45], 0.045, WARN), [ball(0.075, 8, 6), DARK, 0.28, 1.15, 0.45], rod([0.28, 1.15, 0.45], [0.22, 0.9, 0.85], 0.04, WARN), [cone(0.045, 0.16, 8), METAL, 0.2, 0.84, 0.95, 2], [ball(0.035, 8, 6), ['glow', 0xfff0c0], 0.19, 0.8, 1.02]] },
};
