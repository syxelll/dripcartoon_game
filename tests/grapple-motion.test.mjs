import assert from 'node:assert/strict';
import test from 'node:test';
import {motionRigs} from './motion-rigs.mjs';
import {Vector3} from '../vendor/three.module.js';
import {CHARACTER_ROSTER} from '../character.js';
import {beginGrapple} from '../grapple.js';

const floor=528;
const fighter=(id,x)=>({
  id,x,y:floor,hp:100,facing:x===600?1:-1,jumpPhase:'ground',
  animationDurations:CHARACTER_ROSTER[id].durations
});

test('Breaking on first contact preserves the approach distance before the push', () => {
  const a=fighter('character1',600), b=fighter('bomzh',698);
  const move=beginGrapple(a,b,floor);
  move.advance(.001,'break');
  assert.ok(Math.abs((b.x-a.x)-98)<1);
  move.advance(.065);
  assert.ok(b.x-a.x<80);
  assert.ok(move.advance(.17).done);
  assert.ok(b.x-a.x>98);
});

test('Wrist and head contact survives the handoff to each throw on both rigs', async t => {
  const ids=['character1','bomzh'];
  const models=await motionRigs(t,ids);
  const point=(m,name)=>m.mesh.getObjectByName(name).getWorldPosition(new Vector3());
  for (const pair of [models,[...models].reverse()]) {
    for (const kind of ['throw','lift','reverse','sweep']) {
      const fighters=pair.map((m,i)=>fighter(m.id,600+i*89));
      const move=beginGrapple(...fighters,floor);
      function step(dt,command) {
        move.advance(dt,command);
        pair.forEach((m,i)=>m.update(fighters[i],dt,floor));
      }
      const contact=()=>pair.flatMap(m=>['handl','handr','headx'].map(name=>point(m,name)));
      step(.47);
      const before=contact();
      step(1/120,kind);
      step(1/120);
      contact().forEach((p,i)=>{
        assert.ok(p.distanceTo(before[i])<.10,kind+' joint '+i);
      });
      if (kind==='reverse') {
        // Sample either side of the change in facing in the gameplay plane.
        step(.8-1/120);
        step(.33);
        const boot=point(pair[0],'footr');
        step(.02);
        assert.ok(Math.abs(boot.x-point(pair[0],'footr').x)<.10,pair[0].id);
      }
    }
  }
});
