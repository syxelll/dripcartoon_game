import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Scene, Vector3} from '../vendor/three.module.js';
import {loadCharacters} from '../character.js';
import {attackContact, attackStats, attackTravel, startAttack} from '../combo.js';

function slider(facing=1) {
  return {id:'slider',charge:1,hp:100,x:600,y:528,speed:0,facing,jumpPhase:'ground'};
}

test('Glitch has three independent windows and only the uppercut launches', () => {
  for (const fps of [30,60,90,144]) {
    const f=slider();
    assert.ok(startAttack(f,'super'));
    const a=f.attack;
    const contacts=[];
    for (let frame=0;frame<fps*a.duration;frame++) {
      a.time=frame/fps;
      const stats=attackContact(a);
      if (!stats) continue;
      contacts.push(stats);
      a.lastContact=stats.index;
      a.hit=!stats.partial;
    }
    assert.deepEqual(contacts.map(s=>s.damage),[7,8,15]);
    assert.deepEqual(contacts.map(s=>!!s.launch),[false,false,true]);
    assert.equal(contacts.reduce((sum,c)=>sum+c.damage,0),attackStats(a).damage);
    assert.equal(contacts.reduce((sum,c)=>sum+c.blockDamage,0),4);
  }
  const f=slider();
  startAttack(f,'super');
  f.attack.time=.52;
  assert.equal(attackContact(f.attack),null);
  f.attack.time=.60;
  assert.equal(attackContact(f.attack).damage,8);
});

test('Rebound retreats before accelerating forward, and Glitch pulls back between hits', () => {
  for (const [type,points] of [
    ['slide',[[0,0],[.36,133]]],
    ['shove',[[0,0],[.205,54]]],
    ['rebound',[[0,0],[.2,-55],[.47,45]]],
    ['super',[[0,0],[.36,200],[.48,174],[.6,232],[.75,205],[.87,283]]]
  ]) {
    const f=slider();
    startAttack(f,type);
    for(const [t,x] of points) assert.equal(attackTravel(f.attack,t),x);
  }
});

test('Mirrored Sliders glide without walking and use the correct rig at each contact', async t => {
  const files = {
    'embedded-character1': readFileSync(new URL('../assets/character1.glb', import.meta.url), 'base64'),
    'animations-character1': readFileSync(new URL('../assets/animations/character1-updated.json', import.meta.url), 'utf8')
  };
  globalThis.document = {getElementById: id => ({textContent:files[id]})};
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({width:1, height:1});
  t.after(() => {
    delete globalThis.document;
    delete globalThis.self;
    delete globalThis.createImageBitmap;
  });
  const models = await loadCharacters(new Scene(),['slider','slider','character1']);
  t.after(()=>models.forEach(m=>m.dispose()));
  const [first,second,orange]=models;
  assert.notEqual(first.head,second.head);
  assert.notEqual(first.mesh.getObjectByName('hoodie').material,orange.mesh.getObjectByName('hoodie').material);
  assert.ok(orange.mesh.getObjectByName('hair').visible);
  for(const [model,sign] of [[first,1],[second,-1]]) {
    const f=slider(sign);
    const step=(dt=1/60)=>model.update(f,dt,528);
    const bone=name=>model.mesh.getObjectByName(name);
    const pos=name=>bone(name).getWorldPosition(new Vector3());
    assert.ok(bone('SliderHead') && bone('SliderBeltAndBoots') && bone('SliderCoatTails'));
    assert.equal(bone('hairchel').visible,false);
    const checkSlide=()=>{
      for(const side of ['r','l']) {
        const knee=pos('leg_stretch'+side);
        assert.ok(knee.y>.05 && knee.y<.23);
      }
      assert.ok(pos('headx').y>.6 && pos('headx').y<1.05);
      assert.ok(pos('handr').y<.28);
      assert.ok(sign*(pos('handl').x-pos('handr').x)>.35);
    };
    for(let i=0;i<=90;i++) model.update(f,1/60,528,i/60);
    checkSlide();
    for(let i=91;i<=Math.ceil(model.introDuration*60);i++) model.update(f,1/60,528,i/60);
    assert.ok(pos('headx').y>1.2);
    f.moving=true;
    f.speed=sign*320;
    for(let i=0;i<12;i++){
      f.x+=sign*5;
      step();
      assert.equal(model.activeClip,'Idle_Fight');
      assert.ok(pos('handl').y<pos('forearml').y);
    }
    const hand=pos('handl');
    step(0);
    assert.ok(hand.distanceTo(pos('handl'))<1e-5);
    f.moving=false;
    for (const [type,clip,time] of [
      ['shove','Idle_Fight',.2], ['slide','Idle_Fight',.3], ['rebound','Front_Kick',.47],
      ['super','SitDown_Kick',.33], ['super','Cross',.6], ['super','Uppercut',.89]
    ]) {
      if(f.attack?.type!==type) {
        f.cooldown=0; f.attack=null;
        assert.ok(startAttack(f,type));
      }
      f.attack.time=time;
      for(let i=0;i<5;i++)step();
      assert.equal(model.activeClip,clip);
      assert.ok(Number.isFinite(pos('headx').y));
      if(type==='slide') checkSlide();
      if(type==='shove') for(const side of ['l','r']) {
        assert.ok(sign*(pos('hand'+side).x-pos('arm_twist'+side).x)>.35);
      }
    }
  }
});
