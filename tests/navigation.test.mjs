import test from 'node:test';
import assert from 'node:assert/strict';
import { drive, navigation, route, solids } from '../site/navigation.js';

const suit = (x, z, y = 0) => ({ position:{ x, y, z }, visible:true });

test('turning in place changes the heading and forward/back follow it', () => {
  const left = drive(new Set(['l']), 0, .5);
  const right = drive(new Set(['r']), 0, .5);
  assert.equal(Math.hypot(left.x,left.z), 0);
  assert.equal(Math.hypot(right.x,right.z), 0);
  assert.ok(left.yaw > 0);
  assert.equal(left.yaw, -right.yaw);
  const forward = drive(new Set(['f','r']), 0, .5);
  const reverse = drive(new Set(['b']), right.yaw, .5);
  assert.ok(forward.x > 0 && forward.z < 0);
  assert.equal(forward.x, -reverse.x);
  assert.equal(forward.z, -reverse.z);
  assert.equal(drive(new Set(['l','r']), 1, .2).yaw, 1);
});

test('all scenery stops walking even in a long frame, with clearance to fly above it', () => {
  for (const kind of ['homes','food','power','ice','fuel','science','rack','rover','lamp','lander']) {
    const world = navigation();
    world.add(solids(kind,0,0));
    const player = suit(kind === "lamp" ? .11 : 0,8);
    world.move(player,0,-16);
    assert.ok(player.position.z > 0, kind);
    assert.equal(world.hit(player.position.x,player.position.z,0),null,kind);
    player.position.y = 10;
    world.move(player,0,-16);
    assert.ok(player.position.z < -6,kind);
  }
});

test('walk along the wall, turn away, and clear the roof only when high enough', () => {
  const world = navigation(), player = suit(-3,3);
  world.add(solids('food',0,0));
  world.move(player,3,-4);
  assert.ok(player.position.z >= 2 && player.position.z < 2.2);
  assert.ok(player.position.x > -.1);
  world.move(player,0,1);
  assert.ok(player.position.z >= 3);
  assert.equal(world.hit(0,0,2.4).top,4.76);
  assert.equal(world.hit(0,0,4.76),null);
});

test('hidden units stay passable and rotated equipment has the correct footprint', () => {
  const world = navigation(), unit = { visible:false };
  world.add(solids('homes',-12,5,Math.PI/2),unit);
  assert.equal(world.hit(-12,5,0),null);
  unit.visible = true;
  assert.ok(world.hit(-12,5,0));
  assert.ok(world.hit(-5.5,5,0));
  assert.equal(world.hit(-12,10,0),null);
  world.add(solids('rover',5,5,Math.PI/2));
  assert.ok(world.hit(7.4,5,0));
  assert.equal(world.hit(5,7.4,0),null);
});

test('moving people block the player and cannot walk through them', () => {
  const world = navigation(), player = suit(0,3), npc = suit(0,0);
  for (const p of [player,npc]) world.register(p,.55,2.15);
  world.move(player,0,-6);
  assert.ok(player.position.z >= 1.1);
  world.move(npc,0,5);
  assert.ok(player.position.z-npc.position.z >= 1.1);
  world.move(npc,3,0);
  world.move(player,0,-5);
  assert.ok(player.position.z < 0);
});

test('guided travel detours around a greenhouse and a rack without cutting through them', () => {
  const world = navigation(), player = suit(0,6), end = {x:0,z:-7};
  world.add(solids('food',0,0));
  world.add(solids('rack',-4,2,.7));
  const path = route(player.position,end,(x,z) => world.hit(x,z,0));
  assert.ok(path.length > 1);
  for (const p of path) {
    const pos = player.position;
    world.move(player,p.x-pos.x,p.z-pos.z);
    assert.ok(Math.hypot(p.x-pos.x,p.z-pos.z)<.025);
  }
  assert.ok(Math.hypot(player.position.x,player.position.z+7)<.025);
});

test('a tap inside a building stops at its near wall', () => {
  const world = navigation(), player = suit(0,6);
  world.add(solids('food',0,0));
  const path = route(player.position,{x:0,z:0},(x,z) => world.hit(x,z,0));
  assert.ok(path.length);
  assert.ok(path.at(-1).z >= 2 && path.at(-1).z < 2.2);
});

test('a route can pass over an obstacle when its height is cleared', () => {
  const world = navigation(), player = suit(0,3,5);
  world.add(solids('food',0,0));
  const end = {x:0,z:-3};
  assert.deepEqual(route(player.position,end,(x,z) => world.hit(x,z,5)),[end]);
});

test('passage follows the second home and farm stairs face east', () => {
  const world = navigation(), second = { visible:false };
  world.add(solids('homes',-11,0,0,1),second);
  assert.equal(world.hit(-5.5,0,0),null);
  second.visible = true;
  assert.ok(world.hit(-5.5,0,0));
  assert.equal(world.hit(-5.5,0,4),null);
  world.add(solids('food',10,0));
  assert.ok(world.hit(16,0,0));
  assert.equal(world.hit(18,0,0),null);
});

test('methane branches meet the lake line as their tanks appear', async () => {
  const { tanks, runs, outlet, pipeHeight } = await import('../site/methane.js');
  const world = navigation();
  const units = tanks.map(([x,z], i) => {
    const unit = {visible:false};
    world.add(solids('fuel',6+x,-26+z,0,i),unit);
    return unit;
  });
  assert.equal(world.hit(18,-29.5,0),null);
  for (const [i,[x,z]] of tanks.entries()) {
    units[i].visible = true;
    const branch = runs(i)[0];
    assert.equal(branch.x,outlet);
    assert.equal(Math.abs(branch.z),branch.dz/2);
    assert.equal(z + 2*branch.z,-3.5);
    for (let d = 0; d <= 3.5; d += .25) {
      assert.ok(world.hit(6+x+outlet,-26+z+Math.sign(branch.z)*d,0));
    }
    for (let u = 6+x+outlet; u < 35; u += .25) {
      assert.ok(world.hit(u,-29.5,0));
      assert.equal(world.hit(u,-29.5,pipeHeight+.22),null);
    }
  }
});
