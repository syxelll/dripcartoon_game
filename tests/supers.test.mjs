import assert from 'node:assert/strict';
import test from 'node:test';
import {CHARACTER_ROSTER} from '../character.js';
import {startAttack, finishAttack, attackStats, attackTravel, chargeSuper, brakeTravel, SUPERS} from '../combo.js';

const ready = id => ({id, charge:1, hp:100, jumpPhase:'ground', speed:120, punchQueue:1});

test('Each fighter has an independent, single-use super with its own hit window', () => {
  const values = {rider:29,bomzh:25,character1:32,slider:30,rookie:28};
  assert.deepEqual(Object.keys(SUPERS).sort(),Object.keys(CHARACTER_ROSTER).sort());
  for (const id of Object.keys(CHARACTER_ROSTER)) {
    const f = ready(id), opponent = ready(id);
    assert.ok(startAttack(f,'super'));
    assert.equal(f.charge,0);
    assert.equal(f.punchQueue,0);
    assert.equal(f.speed,0);
    const stats = attackStats(f.attack);
    assert.equal(stats.damage,values[id]);
    assert.ok(stats.active>0 && stats.active<stats.end && stats.end<f.attack.duration);
    chargeSuper(f,.2,.3);
    assert.equal(f.charge,0);
    assert.equal(opponent.charge,1);
    f.attack.time = f.attack.duration;
    finishAttack(f);
    f.cooldown = 0;
    assert.equal(startAttack(f,'super'),false);
    for(let i=0;i<900;i++) chargeSuper(f,1/90);
    assert.ok(Math.abs(f.charge-.5)<1e-8);
    chargeSuper(f,0,.2);
    for(let i=0;i<540;i++) chargeSuper(f,1/90);
    assert.equal(f.charge,1);
    assert.ok(startAttack(f,'super'));
  }
});

test('Rejected commands preserve the meter and pending punch', () => {
  for (const state of [{charge:.99},{block:true},{stun:.1},{hp:0},{getupTime:.2},
    {throwPose:{}},{jumpPhase:'air'},{dodgeTime:.3},{cooldown:.1},{attack:{}},{crouching:true}]) {
    const f={...ready('rider'),...state}, before={...f};
    assert.equal(startAttack(f,'super'),false);
    assert.deepEqual(f,before);
  }
});

test('Dashes stop at their design distances regardless of tick frequency', () => {
  for (const [id,type,total] of [['rookie','super',145],['rider','super',210],['character1','super',82],['bomzh','super',0],
    ['rider','wheel',68],['rider','shoulder',72],['rider','spinKick',0]]) {
    const f=ready(id);
    assert.ok(startAttack(f,type));
    for (const fps of [30,60,90,144]) {
      let x=0;
      for(let i=0;i<2*fps;i++) {
        const step=attackTravel(f.attack,(i+1)/fps)-attackTravel(f.attack,i/fps);
        assert.ok(step>=0);
        x+=step;
      }
      assert.ok(Math.abs(total-x)<1e-6);
    }
  }
  assert.equal(brakeTravel(0),0);
  assert.equal(brakeTravel(.46),62);
});
