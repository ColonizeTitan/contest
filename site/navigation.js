import { runs, pipeHeight } from './methane.js';

// Metres in the settlement's XZ plane. A suit needs clearance for arms and a pack.
const SUIT = .55;
const inside = (x, z) => x <= 38 && x*x + z*z <= 45*45;
const clamp = (n, extent) => Math.max(-extent, Math.min(extent, n));

export function drive(keys, yaw, dt) {
  const turn = Number(keys.has('l')) - Number(keys.has('r'));
  const forward = Number(keys.has('f')) - Number(keys.has('b'));
  yaw += turn * 2.1 * dt;
  return { yaw, forward, turn, x: -Math.sin(yaw)*forward, z: -Math.cos(yaw)*forward };
}

// A circle or a rotated rectangle with a roof. Offsets are in the model's local axes.
export function solids(kind, x, z, angle = 0, index = 0) {
  const parts = [], c = Math.cos(angle), s = Math.sin(angle);
  function add(dx, dz, top, radius, w = 0, d = 0) {
    parts.push({ x: x + dx*c + dz*s, z: z + dz*c - dx*s, c, s, top, radius, w, d });
  }
  const box = (dx, dz, w, d, top) => add(dx, dz, top, 0, w/2, d/2);
  switch (kind) {
    case 'homes':
      if (index === 1) box(5.5, 0, 4, 3, 3.85);
      add(0, 0, 6.1, 4.08);
      add(0, 0, 7.1, .1);
      box(0, 4.4, 2, 1.5, 3.92);
      box(0, 6, 1.85, 1.8, 2.05);
      break;
    case 'food':
      box(0, 0, 7.2, 2.9, 4.76);
      box(4, 0, 1.5, 2, 3.92);
      box(5.6, 0, 1.8, 1.85, 2.05);
      box(1.85, 1.75, 1, .45, 1.5);
      break;
    case 'power': add(0, 0, 3.4, 2.65); break;
    case 'fuel':
      for (const run of runs(index)) {
        box(run.x, run.z, run.dx + .42, run.dz + .42, pipeHeight + .21);
      }
      add(0, 0, 4.5, 2.08);
      box(2.25, 0, 1, .5, 1.1);
      break;
    case 'ice':
      box(0, 0, 3.1, 2.5, 2.5);
      add(-.4, -1.25, 2.16, .58);
      add(-.4, 0, 5.2, .7);
      box(3, 0, 4, 1, 2.7);
      box(5.2, 0, 2.1, 3.5, 1.3);
      box(0, 2.1, 1.6, .6, 1.1);
      break;
    case 'science':
      add(0, 0, 7.3 + 1.5*index, .77);
      box(1.4, 0, 1.7, 1.7, 1.9);
      break;
    case 'rack': box(0, 0, 2, .9, 1.8); break;
    case 'rover':
      box(0, 0, 2.6, 4, 2.35);
      add(.7, .6, 3.45, .32);
      break;
    case 'lander':
      add(0, 0, .4, 4.3);
      add(0, 0, 5.4, 1.85);
      for (const a of [-1, 1]) for (const b of [-1, 1]) add(a*1.75, b*1.75, 2, .67);
      box(.65, 1.9, .65, .7, 2.5);
      break;
    case 'lamp': add(.11, 0, 1.1, .34); break;
  }
  return parts;
}

// Narrow phase shared by walking, landing and route planning. Return the
// outward normal as well as the contact so an oblique step can slide.
function contact(body, x, z, radius) {
  const dx = x - body.x, dz = z - body.z;
  const u = body.c*dx - body.s*dz, v = body.s*dx + body.c*dz;
  const a = u - clamp(u, body.w), b = v - clamp(v, body.d);
  const length2 = a*a + b*b;
  if (length2 >= (radius + body.radius)**2) return null;
  const length = Math.sqrt(length2) || 1;
  return { x: (a*body.c + b*body.s)/length, z: (b*body.c - a*body.s)/length, top: body.top };
}

export function navigation() {
  // Index fixed scenery in 5 m cells. Moving crew have live positions.
  const cells = new Map(), crew = [];
  const cell = n => Math.floor(n/5);
  const nearby = (x,z) => cells.get(cell(x)*100 + cell(z)) || [];
  function add(parts, model) {
    for (const body of parts) {
      body.model = model;
      const reach = Math.hypot(body.w,body.d) + body.radius + 1;
      for (let i = cell(body.x-reach); i <= cell(body.x+reach); i++) {
        for (let j = cell(body.z-reach); j <= cell(body.z+reach); j++) {
          const key = i*100 + j;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(body);
        }
      }
    }
  }
  function register(person, radius, height) {
    crew.push({ person, radius, height });
  }
  function hit(x, z, y, radius = SUIT, ignore = null) {
    let highest = null;
    for (const body of nearby(x,z)) {
      if (body.model?.visible === false || body.top <= (highest?.top ?? y)) continue;
      const normal = contact(body,x,z,radius);
      if (normal) highest = normal;
    }
    for (const { person, radius: r, height } of crew) {
      if (person === ignore || !person.visible) continue;
      const p = person.position, top = p.y + height;
      if (top <= (highest?.top ?? y) || p.y > y + 2.15) continue;
      const dx = x-p.x, dz = z-p.z, distance = Math.hypot(dx,dz);
      if (distance < radius+r) highest = { x: dx/(distance || 1), z: dz/(distance || 1), top };
    }
    return highest;
  }
  // Split long moves so even a narrow pole cannot be crossed in a frame.
  function move(person, dx, dz, radius = SUIT) {
    const p = person.position;
    const steps = Math.ceil(Math.hypot(dx,dz)/.15);
    for (let i = 0; i < steps; i++) {
      let x = dx/steps, z = dz/steps;
      const n = hit(p.x+x,p.z+z,p.y,radius,person);
      if (n) {
        const inward = Math.min(0,x*n.x+z*n.z);
        x -= inward*n.x; z -= inward*n.z;
      }
      if (inside(p.x+x,p.z+z) && (!n || !hit(p.x+x,p.z+z,p.y,radius,person))) {
        p.x += x; p.z += z;
      }
    }
  }
  return { add, register, hit, move };
}

// Find a short walk around obstacles for tap-to-walk and shift guidance.
// Most trips have a clear straight line. Only search the half-metre grid on
// obstruction. For a tap inside a wall, approach its near side.
export function route(start, end, blocked) {
  function clear(a,b) {
    const dx = b.x-a.x, dz = b.z-a.z;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx,dz)/.16));
    for (let i = 1; i <= steps; i++) {
      if (blocked(a.x + dx*i/steps, a.z + dz*i/steps)) return false;
    }
    return true;
  }
  // Move an occupied destination just outside its footprint. Otherwise a
  // tap in the middle of a building could force a search of the whole town.
  if (blocked(end.x,end.z)) {
    const dx = start.x-end.x, dz = start.z-end.z;
    const steps = Math.max(1,Math.ceil(Math.hypot(dx,dz)/.12));
    let i = 1;
    while (i <= steps && blocked(end.x+dx*i/steps,end.z+dz*i/steps)) i++;
    if (i > steps) return [];
    end = { x:end.x+dx*i/steps, z:end.z+dz*i/steps };
  }
  if (clear(start,end)) return [end];
  const queue = [{ x:start.x, z:start.z, prev:null }], visited = new Set();
  const distance = p => Math.hypot(end.x-p.x, end.z-p.z);
  let best = queue[0];
  visited.add(0);
  const directions = [[.5,0],[-.5,0],[0,.5],[0,-.5]];
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    if (distance(p) < distance(best)) best = p;
    if (distance(p) <= .36) break;
    for (const [dx,dz] of directions) {
      const x = p.x+dx, z = p.z+dz;
      const key = Math.round((x-start.x)*2)*400 + Math.round((z-start.z)*2);
      if (visited.has(key) || !inside(x,z) || blocked(x,z)) continue;
      if (!clear(p,{x,z})) continue;
      visited.add(key);
      queue.push({ x, z, prev:p });
    }
  }
  const path = [];
  if (distance(best) > .001 && clear(best,end)) path.push(end);
  while (best.prev) {
    const {x,z} = best;
    path.push({x,z});
    do { best = best.prev; } while (best.prev && clear(best.prev,{x,z}));
  }
  return path.reverse();
}
