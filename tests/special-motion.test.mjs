import assert from 'node:assert/strict';
import test from 'node:test';
import {motionRigs} from './motion-rigs.mjs';
import {Vector3} from '../vendor/three.module.js';
import {attackStats, startAttack} from '../combo.js';

// Sample the shipped skeleton in fighter space at the combat clock's exact
// damage ticks. Advance through the preceding clip transitions as in a round.
function play(model,facing,type) {
  const fighter={id:model.id,hp:100,charge:1,x:600,y:528,facing,jumpPhase:'ground'};
  model.update(fighter,1/60,528);
  assert.ok(startAttack(fighter,type));
  const attack=fighter.attack;
  function sample(time) {
    do {
      const dt=Math.min(1/60,time-attack.time);
      attack.time+=dt;
      model.update(fighter,dt,528);
    } while(attack.time<time-1e-8);
  }
  const point=name=>model.root.worldToLocal(model.root.getObjectByName(name).getWorldPosition(new Vector3()));
  return {point,sample,...attackStats(attack)};
}

test('Signature moves deliver on contact with either facing',async t=>{
  const [rider,slider]=await motionRigs(t,['rider','slider']);
  for(const sign of [-1,1]) {
    for(const type of ['wheel','super']) {
      const {sample,point,active,duration}=play(rider,sign,type);
      sample(type==='wheel' ? .06 : .13);
      const head=point('headx');
      sample(active);
      assert.ok(point('headx').y>head.y+.11,'compress before takeoff');
      assert.ok(point('Monowheel').x>.47 && point('Monowheel').y>(type==='wheel' ? .3 : .57));
      sample(duration);
      assert.ok(point('Monowheel').y<.01);
    }

    const check=play(rider,sign,'shoulder');
    check.sample(check.active);
    assert.ok(check.point('arm_twistr').x>.36 && check.point('Monowheel').y<.01);

    const spin=play(rider,sign,'spinKick');
    const board=rider.root.getObjectByName('Monowheel');
    const ankle=side=>board.worldToLocal(rider.mesh.getObjectByName('foot'+side).getWorldPosition(new Vector3()));
    const planted=ankle('l'), pedal=ankle('r');
    spin.sample(spin.active);
    const boot=spin.point('toes_01r');
    assert.ok(boot.x>1.1 && boot.y>1.1 && Math.abs(boot.z)<.2);
    assert.ok(ankle('l').distanceTo(planted)<.001);
    spin.sample(.67);
    assert.ok(ankle('r').distanceTo(pedal)<.001,'return to the pedal on landing');

    const shove=play(slider,sign,'shove');
    shove.sample(shove.active);
    for (const side of ['l','r']) {
      const wrist=shove.point('hand'+side);
      assert.ok(wrist.x>.35 && shove.point('c_middle3'+side).y>wrist.y+.13,'both palms open');
      shove.sample(shove.active);
      assert.ok(wrist.distanceTo(shove.point('hand'+side))<.0001,'hit stop');
    }

    const slide=play(slider,sign,'slide');
    slide.sample(slide.active);
    const hand=slide.point('handl');
    slide.sample(slide.end);
    assert.ok(slide.point('handl').y<hand.y-.14,'lower the leading hand while braking');
    const kick=play(slider,sign,'rebound');
    kick.sample(kick.active-.065);
    const chamber=kick.point('toes_01r');
    kick.sample(kick.active);
    assert.ok(kick.point('toes_01r').x>chamber.x+.4 && kick.point('toes_01r').y>1.1);

    const {sample,point,contacts}=play(slider,sign,'super');
    sample(contacts[0].active);
    assert.ok(point('toes_01l').x>.8 && point('toes_01l').y<.55);
    sample(contacts[1].active);
    assert.ok(point('middle1r').x>.77 && point('middle1l').y>1.2);
    sample(contacts[2].active);
    const contact=point('middle1l');
    assert.ok(contact.x>.65 && contact.y>1.25);
    sample(contacts[2].end);
    assert.ok(point('middle1l').y>contact.y+.24,'uppercut rises through contact');
  }
});
