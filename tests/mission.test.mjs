import test from 'node:test';
import assert from 'node:assert/strict';
import * as Sim from '../site/sim.js';
import * as Story from '../site/story.js';

test('a later decision changes the future of a mission and never its past', () => {
  const start = { ...Sim.DEFAULTS, reactor2:false, medbay:false };
  for (let seed = 1; seed < 40; seed++) {
    const plain = Sim.runMission(start,seed);
    const changed = Sim.runMission(start,seed,[{ year:12, set:{ garden:0, reserve:3 } }]);
    assert.deepEqual(changed.rows.slice(0,11),plain.rows.slice(0,11));
    assert.notDeepEqual(changed.rows.slice(11),plain.rows.slice(11));
  }
});

test('choices before departure are the same as starting with those settings', () => {
  const start = { ...Sim.DEFAULTS, medbay:false }, set = { medbay:true, crew:40, reserve:36 };
  assert.deepEqual(Sim.runMission(start,7,[{ year:0, set }]).rows,Sim.runMission({ ...start, ...set },7).rows);
});

test('extra cargo is on hand in the year it is added', () => {
  const start = { ...Sim.DEFAULTS, garden:0 }, land = 6;
  const plain = Sim.runMission(start,3).rows[land-1], more = Sim.runMission(start,3,[{ year:land, set:{ reserve:start.reserve+12 } }]).rows[land-1];
  assert.equal(more.food,plain.food+12);
});

test('every story choice that sets something survives the server rules and can be described', () => {
  for (const [s,scene] of Object.entries(Story.SCENES)) for (const x of scene.choices) {
    assert.match(s,/^[a-z0-9]{1,16}$/); assert.match(x.id,/^[a-z0-9]{1,16}$/);
    if (x.nav) continue;
    const start = Sim.clean(Sim.DEFAULTS), { step } = Story.choose(s,x.id,start);
    assert.ok(Story.describe(step,{ start, steps:[step] },0).label);
  }
});

const Mission = await import('../site/mission.js');
function fly(base, seed, choose) { // plays a whole mission without a screen
  let S = Mission.takeShip(Mission.fresh(seed),base);
  for (let i = 0; i < 60 && S.stage !== 'end'; i++) {
    if (S.stage === 'shift') S = Mission.pass(S);
    else if (S.stage === 'pass') S = Mission.carryOn(S);
    else {
      const list = Mission.options(S);
      assert.ok(list.length > 1,`${S.stage} ${S.event} has no real choice`);
      S = Mission.decide(S,choose(list,i).id);
    }
  }
  return S;
}

test('a mission always moves forward, ends, and leaves a draft that the editor can replay', () => {
  for (const { base } of Mission.SHIPS) for (let seed = 1; seed < 40; seed++) {
    const S = fly(base,seed,(list,i) => list[(seed*7+i*3)%list.length]);
    assert.equal(S.stage,'end');
    assert.ok(S.steps.length <= 40); // the limit on the server
    assert.deepEqual(S.when,[...S.when].sort((a,b) => a-b));
    const d = Mission.draft(S);
    assert.deepEqual(d.params,Story.replay(d.path));
    assert.ok(d.mods && d.risks);
    assert.equal(Mission.ending(Mission.run(S).rows[S.year-1]).length,2);
  }
});

test('years that the player has seen do not change after the next decision', () => {
  let S = Mission.takeShip(Mission.fresh(11),'nixon2026');
  for (let i = 0; i < 60 && S.stage !== 'end'; i++) {
    const before = Mission.run(S).rows.slice(0,S.year), was = S;
    S = S.stage === 'shift' ? Mission.pass(S) : S.stage === 'pass' ? Mission.carryOn(S) : Mission.decide(S,Mission.options(S)[0].id);
    if (was.year > 1) assert.deepEqual(Mission.run(S).rows.slice(0,was.year),before,`${was.stage} in year ${was.year}`);
  }
});

test('no event repeats, and going back while planning undoes one choice', () => {
  const seen = [];
  while (seen.length < Object.keys(Mission.EVENTS).length) {
    const id = Mission.pickEvent([],seen);
    assert.ok(id in Mission.EVENTS && !seen.includes(id)); seen.push(id);
  }
  const S = Mission.takeShip(Mission.fresh(1),'gajeri2020'), next = Mission.decide(S,'few');
  assert.deepEqual(Mission.back(next),S);
});

test('every event can come up, and the worst news is answered first', () => {
  const seen = new Set();
  for (const { base } of Mission.SHIPS) for (let seed = 1; seed < 60; seed++) fly(base,seed,(list) => list[seed%list.length]).seen.forEach((k) => seen.add(k));
  assert.deepEqual([...seen].sort(),Object.keys(Mission.EVENTS).sort());
  assert.equal(Mission.pickEvent([{ id:'ship', ok:true, lost:0 },{ id:'crop', ok:false, lost:0 },{ id:'reactor', ok:false, lost:3 }],[]),'lamps');
});
