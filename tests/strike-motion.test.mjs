import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from '../vendor/three.module.js';
import {CHARACTER_ROSTER} from '../character.js';
import {strikePhase} from '../strike-motion.js';
import {ATTACKS, SUPERS, attackStats, startAttack} from '../combo.js';
import {motionRigs} from './motion-rigs.mjs';

test('Retiming keeps contact continuous on early and late blocks and ends on the last frame',()=>{
  for (const [type,name,extra] of [
    ['punch','Jab'],['punch','Shared_Cross',{chained:true}],
    ['punch','Uppercut',{duration:.73,finisher:true,chained:true}],
    ['super','Uppercut',{id:'character1'}],['super','Cross',{id:'rookie'}],
    ['kick','Front_Kick'],['kick','Shared_Low_Kick'],
    ['jumpKick','Jump_Kick'],['crouchKick','Shared_SitDown_Kick']
  ]) {
    const stats=type==='super' ? SUPERS[extra.id] : ATTACKS[type];
    const a={type,duration:stats.duration,...extra};
    const {active,end}=attackStats(a);
    const sample=(time,contact)=>strikePhase({...a,time,contact},name);
    for(const time of [active,(active+end)/2,end]) {
      const block={time,blocked:true};
      assert.equal(sample(time),sample(time,block));
      const after=(end+a.duration)/2;
      assert.ok(sample(after,block)>sample(after),name+' retracts on guard');
      assert.ok(sample(after,{time,blocked:false})>sample(after),name+' follows through longer on miss');
      for(const contact of [block,undefined]) {
        let last=0;
        for(let i=0;i<=120;i++) {
          const phase=sample(i*a.duration/120,contact);
          assert.ok(phase>=last && phase<=1,name+' advances monotonically');
          last=phase;
        }
        assert.ok(Math.abs(last-1)<1e-6);
      }
    }
  }
});

test('The actual striking joint matches range, mirrors and stays still during hit stop',async t=>{
  const models=await motionRigs(t,['rookie','bomzh']);
  for (const model of models) {
    for (const facing of [-1,1]) {
      const scale=facing<0 ? .92 : 1;
      model.root.scale.setScalar(scale);
      const f={id:model.id,x:600,y:528,hp:100,facing,jumpPhase:'ground',
        animationDurations:CHARACTER_ROSTER[model.id].durations};
      const joint=name=>{
        const p=model.mesh.getObjectByName(name).getWorldPosition(new Vector3()).divideScalar(scale);
        p.x*=facing;
        return p;
      };
      for (const [type,bone,reach] of [
        ['punch','middle1l',.88],['kick','toes_01r',1.18],['kick','toes_01l',1.02],
        ['crouchKick','toes_01l',.96],['jumpKick','toes_01l',1.04]
      ]) {
        f.attack=null;
        f.cooldown=0;
        model.update(f,.2,528);
        assert.ok(startAttack(f,type));
        const active=attackStats(f.attack).active;
        const far=attackStats(f.attack).reach/125;
        for(let i=1;i<=8;i++) {
          f.attack.time=i*active/8;
          model.update(f,active/8,528,null,far);
        }
        const label=model.id+' '+model.activeClip;
        const extended=joint(bone);
        assert.ok(extended.x>reach,label+' reaches target at contact');
        model.update(f,0,528,null,.58);
        const tucked=joint(bone);
        assert.ok(tucked.x<extended.x-.18,label+' bends at short range');
        if (model.activeClip.endsWith('Front_Kick')) {
          assert.ok(joint('leg_stretchr').y>joint('footr').y+.30,'short kick leads with knee');
        }
        f.attack.contact={time:active,gap:.58,blocked:true};
        for(let i=0;i<4;i++) model.update(f,0,528,null,far);
        assert.ok(joint(bone).distanceTo(tucked)<.0001,label+' remains at the initial contact');
      }

      f.attack=null;
      f.block=true;
      model.update(f,.25,528);
      const guard=joint('headx');
      f.recoil={age:0,slide:0,guard:true};
      model.update(f,0,528);
      const flinch=joint('headx');
      assert.ok(flinch.x<guard.x-.025);
      f.recoil=null;
      model.update(f,0,528);
      assert.ok(joint('headx').distanceTo(guard)<.0001,'guard resets without bone drift');
    }
  }
});
