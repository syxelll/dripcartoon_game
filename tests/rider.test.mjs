import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Scene, Vector3} from '../vendor/three.module.js';
import {loadCharacters} from '../character.js';
import {startAttack, attackStats} from '../combo.js';

test('Riders balance on independent wheels while sharing the original animation pack', async t => {
  // Load the real rig through the embedded asset path. Only texture decoding
  // needs a browser, and pixel data isn't needed to verify the pose.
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

  const models = await loadCharacters(new Scene(), ['rider', 'rider', 'character1']);
  t.after(() => models.forEach(model => model.dispose()));
  const [first, second, orange] = models;
  assert.equal(orange.root.getObjectByName('Monowheel'), undefined);
  assert.equal(orange.mesh.getObjectByName('RiderHead'), undefined);
  assert.notEqual(first.mesh.getObjectByName('shoes1').material, orange.mesh.getObjectByName('shoes1').material);
  assert.notEqual(first.head, second.head);

  for (const [model, facing] of [[first, 1], [second, -1]]) {
    const f = {hp:100, x:600-facing*100, y:528, facing, jumpPhase:'ground'};
    const board = model.root.getObjectByName('Monowheel');
    const tyre = board.getObjectByName('Motor and tyre');
    const ankles = ['footl','footr'].map(name => model.mesh.getObjectByName(name));
    const onBoard = bone => board.worldToLocal(bone.getWorldPosition(new Vector3()));
    const step = () => model.update(f, 1/60, 528);
    model.root.scale.setScalar(facing > 0 ? 1 : .92);
    step();
    const resting = ankles.map(onBoard);
    const assertPlanted = () => ankles.forEach((bone,i) =>
      assert.ok(onBoard(bone).distanceTo(resting[i]) < .001, bone.name));
    assert.ok(resting[0].z < -.14 && resting[1].z > .14);
    f.moving = true;
    for (let frame = 0; frame < 20; frame++) {
      f.x += facing*4;
      step();
      assertPlanted();
    }
    assert.ok(tyre.rotation.z < 0);
    f.moving = false;
    assert.ok(startAttack(f,'wheel'));
    f.attack.time = attackStats(f.attack).active;
    step();
    assert.ok(board.position.y > .2);
    assertPlanted();

    f.attack = null;
    f.throwPose = {role:'thrown', time:.5, receiver:true, offsetX:-90*facing};
    for (let frame = 0; frame < 15; frame++) step();
    assert.ok(Math.abs(board.rotation.x) > 1);
    f.throwPose = null;
    for (let frame = 0; frame < 20; frame++) step();
    assertPlanted();
  }
});
