import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Scene, Vector3} from '../vendor/three.module.js';
import {loadCharacters, CHARACTER_ROSTER} from '../character.js';
import {ITEMS, UNLOCKS} from '../progression.js';
import {itemArt} from '../item-art.js';
import {startAttack} from '../combo.js';

test('Each fighter has an unlock rule and every item has an illustration', () => {
  assert.deepEqual(Object.keys(UNLOCKS).sort(),Object.keys(CHARACTER_ROSTER).sort());
  assert.equal(new Set(ITEMS.map(item=>itemArt(item.id))).size,ITEMS.length);
  for(const item of ITEMS)assert.match(itemArt(item.id),/^<svg/);
});

test('Trying on and replacing gear is isolated from other fighters on the same rig',async t=>{
  const files={
    'embedded-character1':readFileSync(new URL('../assets/character1.glb',import.meta.url),'base64'),
    'animations-character1':readFileSync(new URL('../assets/animations/character1-updated.json',import.meta.url),'utf8')
  };
  globalThis.document={getElementById:id=>({textContent:files[id]})};
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:1,height:1});
  t.after(()=>{
    delete globalThis.document;
    delete globalThis.self;
    delete globalThis.createImageBitmap;
  });
  const models=await loadCharacters(new Scene(),['rookie','rookie','character1']);
  t.after(()=>models.forEach(m=>m.dispose()));
  const [preview,opponent,orange]=models;
  const top=m=>m.mesh.getObjectByName('hoodie').material;
  const original=top(orange),basic=top(opponent);
  const clothes={};
  const fighter={id:'rookie',hp:100,charge:1,x:600,y:528,facing:1,jumpPhase:'ground'};
  for (const {id,slot} of ITEMS) {
    clothes[slot]=id;
    preview.setOutfit(clothes);
    const gear=preview.mesh.getObjectByName('RookieGear');
    assert.ok(gear);
    preview.setOutfit(clothes);
    assert.equal(preview.mesh.getObjectByName('RookieGear'),gear);
    assert.equal(preview.mesh.getObjectsByProperty('name','RookieGear').length,1);
    assert.equal(top(preview).customProgramCacheKey(),'street-'+clothes.top);
    preview.update({...fighter,preview:true},1/60,528);
    assert.equal(top(orange),original);
    assert.equal(top(opponent),basic);
    assert.notEqual(opponent.mesh.getObjectByName('RookieGear'),gear);
  }
  assert.ok(startAttack(fighter,'super'));
  fighter.attack.time=.44;
  for (let i=0;i<6;i++) preview.update(fighter,1/60,528);
  assert.equal(preview.activeClip,'Cross');
  const fist=preview.mesh.getObjectByName('middle1r').getWorldPosition(new Vector3());
  assert.ok(fist.x>.7 && fist.y>1.1);
});
