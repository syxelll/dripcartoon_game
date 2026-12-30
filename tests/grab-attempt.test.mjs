import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from '../vendor/three.module.js';
import {CHARACTER_ROSTER} from '../character.js';
import {advanceGrab,catchGrab,requestGrab} from '../grab-attempt.js';
import {motionRigs} from './motion-rigs.mjs';

const floor=528;
const fighter=(x,id='rookie')=>({
  id,x,y:floor,hp:100,facing:x>600 ? -1 : 1,jumpPhase:'ground',
  cooldown:0,attack:null,block:false,animationDurations:CHARACTER_ROSTER[id].durations
});

test('Miss reaches first, recovers once and never locks or moves a distant or unavailable opponent',()=>{
  for (const obstacle of [{x:852},{jumpPhase:'air',y:420},{attack:{}},{stun:.1},{dodgeTime:.11},{getupTime:.2}]) {
    const a=fighter(600), b={...fighter(675),...obstacle};
    const before=structuredClone(b);
    requestGrab(a);
    for(let i=1;i<=55;i++) {
      advanceGrab(a,.01,floor);
      assert.equal(catchGrab(a,b,floor),null);
      if (i===16) assert.equal(a.grab.weight,1);
      if (i===36) assert.ok(a.grab.weight>0 && a.grab.weight<1);
    }
    assert.equal(a.grab,null);
    assert.ok(!a.throwPose);
    assert.equal(a.x,600);
    assert.deepEqual(b,before);
  }
});

test('The target can retreat before contact or step into the reach, but not during recovery',()=>{
  for (const [initial,step,time,hit] of [[88,120,.09,false],[140,98,.12,true],[120,98,.2,false]]) {
    const a=fighter(600), b=fighter(600+initial);
    b.block=true;
    requestGrab(a,'lift');
    let caught;
    for (let frame=1;frame<=48 && !caught;frame++) {
      if (frame/100>=time) b.x=600+step;
      advanceGrab(a,.01,floor);
      caught=catchGrab(a,b,floor);
      if (frame<11) assert.ok(!caught);
    }
    assert.equal(!!caught,hit);
    if (!hit) continue;
    assert.equal(caught.command,'lift');
    assert.equal(a.grab,null);
    assert.ok(caught.move.canBreak);
    assert.ok(a.throwPose.grip.entry.t>=.11);
    assert.equal(b.block,false);
    caught.move.advance(.39,caught.command);
    assert.equal(caught.move.kind,'lift');
  }
});

test('One buffered attempt survives recovery, while two simultaneous reaches break apart',()=>{
  const a=fighter(600), b=fighter(680);
  a.attack={type:'punch'};
  requestGrab(a);
  advanceGrab(a,.08,floor);
  assert.ok(!a.grab);
  a.attack=null;
  advanceGrab(a,.15,floor);
  requestGrab(a);
  advanceGrab(a,.34,floor);
  assert.equal(a.grab,null);
  requestGrab(b);
  for (const f of [a,b]) advanceGrab(f,.12,floor);
  const {move,command}=catchGrab(a,b,floor);
  assert.equal(command,'break');
  move.advance(.1,command);
  assert.equal(move.kind,'break');
  assert.equal(move.advance(.14).done,true);
  for (const f of [a,b]) {
    assert.equal(f.hp,100);
    assert.equal(f.grabRequest,null);
    assert.equal(f.throwPose,null);
  }
});

test('All five fighters visibly reach on a miss and recover, including mirrored mounts', async t=>{
  const models=await motionRigs(t,Object.keys(CHARACTER_ROSTER));
  for (const model of models) {
    for (const facing of [-1,1]) {
      const f={...fighter(600,model.id),facing};
      model.root.scale.setScalar(facing>0 ? 1 : .92);
      const point=name=>model.root.worldToLocal(model.mesh.getObjectByName(name).getWorldPosition(new Vector3()));
      const step=dt=>{
        advanceGrab(f,dt,floor);
        if (f.grab) f.grab.gap=2;
        model.update(f,dt,floor);
      };
      step(.2);
      const guard=point('c_middle3l');
      requestGrab(f);
      step(.09);
      const ankle=point('footr');
      step(.075);
      const reach=point('c_middle3l');
      assert.ok(reach.x>guard.x+.20,model.id+' extends its leading arm');
      assert.ok(reach.y>point('c_middle3r').y+.14,model.id+' separates hand heights');
      if (model.id!=='rider') assert.ok(ankle.distanceTo(point('footr'))<.002,model.id+' anchors rear foot');
      step(0);
      assert.ok(point('c_middle3l').distanceTo(reach)<.0001,model.id+' freezes in pause');
      for (let i=0;i<32;i++) step(1/60);
      assert.equal(f.grab,null);
      assert.ok(point('c_middle3l').x<reach.x-.20,model.id+' recovers');
    }
  }
});
