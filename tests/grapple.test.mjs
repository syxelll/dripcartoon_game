import assert from 'node:assert/strict';
import test from 'node:test';
import {beginGrapple} from '../grapple.js';
import orange from '../assets/animations/character1-updated.json' with {type:'json'};

const floor = 528;
const duration = name => orange.clips.find(c => c.name === name).duration;
const animationDurations = {
  throw:duration('Zahvat'), thrown:duration('Idle_brosok'), block:duration('Block_High'),
  knockdown:duration('KnockDown'), getup:duration('Getup')
};
const fighter = x => ({
  x, y:floor, facing:1, hp:100, jumpPhase:'ground', animationDurations,
  speed:0, cooldown:0, stun:0, getupTime:0, dodgeTime:0, attack:null, throwPose:null
});
const damage = {throw:18,sweep:14,lift:21,reverse:16,hook:3};

test('Only a free grounded fighter can grab, including through a close guard', () => {
  for (const invalid of [{y:floor-1},{jumpPhase:'land'},{hp:0},{attack:{}},{throwPose:{}},
    {stun:.1},{getupTime:.1},{dodgeTime:.2}]) {
    const busy = {...fighter(600), ...invalid};
    assert.equal(beginGrapple(busy,fighter(672),floor),null);
    assert.equal(beginGrapple(fighter(672),busy,floor),null);
  }
  for (const invalid of [{block:true},{cooldown:.2}]) {
    assert.equal(beginGrapple({...fighter(600),...invalid},fighter(672),floor),null);
  }
  assert.equal(beginGrapple(fighter(600),fighter(699),floor),null);
  const a = fighter(600), b = {...fighter(698),block:true};
  const move = beginGrapple(a,b,floor);
  assert.equal(move.kind,'hold');
  assert.ok(move.canBreak);
  assert.equal(b.block,false);
  assert.equal(beginGrapple(b,a,floor),null);
});

// Send a command once per key press. The game applies damage outside the move.
function play(inputs, {fps=90, start=600, direction=1, scale=1, hp=100}={}) {
  const a = fighter(start), b = fighter(start + 72*direction);
  b.hp = hp;
  const move = beginGrapple(a,b,floor,scale);
  const impacts = [];
  let next = 0;
  for (let frame=0; frame<fps*5; frame++) {
    const input = inputs[next];
    const command = input && frame/fps >= input[0] ? inputs[next++][1] : undefined;
    const {impact,done} = move.advance(1/fps,command);
    for (const f of [a,b]) {
      assert.ok(f.x >= 65 && f.x <= 1135 && Number.isFinite(f.y));
      if (!done) assert.ok(Number.isFinite(f.throwPose.time) && Number.isFinite(f.throwPose.offsetX));
    }
    if (impact) {
      assert.ok(impact.kind in damage);
      assert.ok(impact.x >= 65 && impact.x <= 1135);
      assert.equal(impact.damage,damage[impact.kind]);
      assert.equal(impact.direction,impact.kind==='reverse' ? -direction : direction);
      b.hp = Math.max(0,b.hp-impact.damage);
      impacts.push(impact.kind);
    }
    if (!done) continue;
    for (const f of [a,b]) {
      assert.equal(f.throwPose,null);
      assert.equal(f.y,floor);
    }
    assert.equal(a.hp,100);
    assert.equal(a.facing,Math.sign(b.x-a.x));
    assert.equal(b.facing,-a.facing);
    return {a,b,impacts};
  }
  assert.fail('Grapple did not release both fighters within 5 seconds');
}

for (const kind of ['throw','sweep','lift','reverse']) {
  test(kind + ' lands once at either wall and releases on the intended side', () => {
    for (const direction of [-1,1]) {
      for (const [distance,scale,fps] of [[0,1,90],[463,.92,23],[-535,1,144]]) {
        const start = 600 + distance*direction;
        const {a,b,impacts} = play([[.15,kind]],{fps,start,direction,scale});
        assert.deepEqual(impacts,[kind]);
        assert.equal(Math.sign(b.x-a.x),kind==='reverse' ? -direction : direction);
      }
    }
  });
}

test('Early escape cancels a buffered throw, late escape fails, and idle hold resolves', () => {
  for (const direction of [-1,1]) {
    for (const start of [600 + 463*direction,600 - 535*direction]) {
      const {impacts,a,b} = play([[.1,'lift'],[.32,'break']],{direction,start});
      assert.deepEqual(impacts,[]);
      assert.ok((b.x-a.x)*direction > 98);
    }
  }
  assert.deepEqual(play([[.45,'break']]).impacts,['throw']);
  assert.deepEqual(play([]).impacts,['throw']);
});

test('A hook reopens the escape window even if the next move is queued', () => {
  assert.deepEqual(play([[.4,'hook'],[.65,'lift'],[.95,'break']]).impacts,['hook']);
});

test('Short body punches are limited to two before a chosen throw', () => {
  assert.deepEqual(play([[.4,'hook'],[.65,'sweep']]).impacts,['hook','sweep']);
  const {impacts} = play([[.4,'hook'],[.93,'hook'],[1.47,'hook'],[1.56,'reverse']]);
  assert.deepEqual(impacts,['hook','hook','reverse']);
});

test('A lethal hook cancels subsequent damage and a lethal throw releases the pair', () => {
  for (const kind of ['hook','sweep','lift','reverse','throw']) {
    const {b,impacts} = play([[.45,kind],[.57,'lift']],{hp:1});
    assert.deepEqual(impacts,[kind]);
    assert.equal(b.hp,0);
  }
});
