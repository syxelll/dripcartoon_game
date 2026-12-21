import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Scene, Vector3} from '../vendor/three.module.js';
import {loadCharacters, CHARACTER_ROSTER} from '../character.js';
import {beginGrapple} from '../grapple.js';

test('A lifted waist and sweeping foot track their targets on both rigs and all costumes', async t => {
  const data={};
  for (const id of ['character1','bomzh']) {
    data['embedded-'+id]=readFileSync(new URL('../assets/'+id+'.glb', import.meta.url),'base64');
    data['animations-'+id]=readFileSync(new URL('../assets/animations/'+id+'-updated.json', import.meta.url),'utf8');
  }
  globalThis.document={getElementById:id=>({textContent:data[id]})};
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:1,height:1});
  t.after(()=>{
    delete globalThis.document;
    delete globalThis.self;
    delete globalThis.createImageBitmap;
  });

  const models=await loadCharacters(new Scene(),Object.keys(CHARACTER_ROSTER));
  t.after(()=>models.forEach(m=>m.dispose()));
  for (const [i,attacker] of models.entries()) {
    const receiver=models[(i+1)%models.length];
    const facing=i%2 ? 1 : -1;
    const scale=i%2 ? 1 : .92;
    const local=(model,name)=>attacker.root.worldToLocal(
      model.mesh.getObjectByName(name).getWorldPosition(new Vector3()));
    for (const kind of ['lift','sweep']) {
      const pair=[attacker,receiver].map(({id},slot)=>({
        id,x:600+slot*72*facing,y:528,facing:slot ? -facing : facing,hp:100,
        jumpPhase:'ground',animationDurations:CHARACTER_ROSTER[id].durations
      }));
      const move=beginGrapple(...pair,528,scale);
      const update=()=>{
        [attacker,receiver].forEach((model,j)=>{
          model.root.scale.setScalar(scale);
          model.update(pair[j],1/30,528);
        });
      };
      update();
      let checked=false;
      for (let n=0;n<120;n++) {
        const {done}=move.advance(1/30,n===1?kind:null);
        update();
        if (done) break;
        const {grip}=pair[0].throwPose;
        if (checked || grip.kind!==kind) continue;
        if (kind==='lift' && grip.t>=.75) {
          const waist=local(receiver,'c_spine_01x');
          assert.ok(waist.distanceTo(new Vector3(-.07,1.96,0))<.07,receiver.id);
          for (const name of ['handl','handr']) {
            assert.ok(waist.distanceTo(local(attacker,name))<.48,attacker.id);
          }
          checked=true;
        } else if (kind==='sweep' && grip.t>=.30) {
          const toe=local(attacker,'toes_01l');
          assert.ok(toe.x>.53 && toe.y>0 && toe.y<.24,attacker.id);
          checked=true;
        }
      }
      assert.ok(checked);
      assert.equal(pair[1].throwPose,null);
      assert.ok(local(receiver,'headx').y>1.18,'Receiver must return to standing');
    }
  }
});
